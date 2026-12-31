import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { loadSyncRow, noteFullSyncFailed } from '@/lib/db/save-page';
import type { Account } from '@/lib/model';
import { type FetchResult, type StopKind, type SyncMode, type SyncOutcome, runSync } from '@/lib/sync/engine';
import { pageWait } from '@/lib/sync/pace';
import type { SyncRequest, ToXTab } from '@/lib/sync/messages';
import { IDLE_STATUS, type SyncStatus, accountItem, syncStatusItem } from '@/lib/sync/status';
import { storage } from 'wxt/utils/storage';
import { parseBookmarksPage } from '@/lib/x/parse';
import { type Endpoint, buildBookmarksUrl } from '@/lib/x/request';
import { endpointItem, lastEndpointItem } from './endpoint';
import { type TabDeps, findXTab, openXTab } from './tabs';

export const ENDPOINT_WAIT_MS = 30_000;
export const KEEP_ALIVE_MS = 20_000;
export const FULL_EVERY_MS = 7 * 24 * 3_600_000;
// After a full sync that failed, the dashboard does not start the next one by itself before this time has passed.
export const FULL_RETRY_AFTER_MS = 6 * 3_600_000;
const ENDPOINT_CHECK_MS = 500;

// The X tab that the running sync opened. A new service worker removes a tab that a stopped one left.
export const openedTabItem = storage.defineItem<number | null>('session:openedTab', { fallback: null });
// When the last sync of this browser session ended, finished or not.
const lastEndItem = storage.defineItem<number | null>('session:lastSyncEnd', { fallback: null });

export interface ControllerDeps {
  tabs: TabDeps;
  // null when the tab does not answer.
  ask<T>(tabId: number, message: ToXTab): Promise<T | null>;
  sleep(ms: number): Promise<void>;
  now(): number;
  random(): number;
  // Starts the keep-alive and returns its stop function.
  keepAlive(): () => void;
  // Opens the offscreen document for this library, so that it reads the texts that a sync saved.
  wakeIndex(userId: string): void;
  // Tests replace the sync loop.
  run?: typeof runSync;
}

async function usableEndpoint(): Promise<Endpoint | null> {
  const endpoint = await endpointItem.getValue();
  return endpoint !== null && endpoint.bearer !== '' ? endpoint : null;
}

async function modeFor(kind: SyncRequest, db: LibraryDb, now: number): Promise<SyncMode> {
  if (kind === 'quick' || kind === 'full') return kind;
  const { head, lastFullAt, lastFullFailAt, fullCursor } = await loadSyncRow(db);
  // With no head, a quick sync cannot tell where the library is complete.
  const fullIsDue = lastFullAt === null || now - lastFullAt >= FULL_EVERY_MS || fullCursor !== null || head.length === 0;
  // The Sync button always continues. The dashboard that opens does not repeat a full sync that just failed.
  const mayTryNow = kind === 'resume' || lastFullFailAt === null || now - lastFullFailAt >= FULL_RETRY_AFTER_MS;
  return fullIsDue && mayTryNow ? 'full' : 'quick';
}

// null before the first sync that finished. A later sync that failed counts, so that checks do not repeat it at once.
export async function lastSyncAt(): Promise<number | null> {
  const { finishedAt } = await syncStatusItem.getValue();
  return finishedAt === null ? null : Math.max(finishedAt, (await lastEndItem.getValue()) ?? 0);
}

// A status of "running" or "waiting" with no running sync is left from a service worker that Chrome stopped.
const settled = (status: SyncStatus): SyncStatus =>
  status.status === 'running' || status.status === 'waiting' ? { ...status, status: 'idle', retryAt: null } : status;

// A sync that the user did not ask for. When it fails, the status stays as it was.
interface Check {
  opensTab: boolean;
}

export function createSyncController(deps: ControllerDeps) {
  const run = deps.run ?? runSync;
  let running = false;
  let stopRequested = false;
  let endWait: (() => void) | null = null;

  // null at once when a sync is running. Else how its own sync ended.
  async function request(kind: SyncRequest, preferTabId?: number, check?: Check): Promise<SyncOutcome | null> {
    if (running) return null;
    running = true;
    stopRequested = false;
    const stopped = new Promise<void>((resolve) => {
      endWait = resolve;
    });
    // A wait ends early when the user stops the sync.
    const sleep = (ms: number) => Promise.race([deps.sleep(ms), stopped]);

    const before = settled(await syncStatusItem.getValue());
    let shown: SyncStatus = { ...IDLE_STATUS, status: 'running', finishedAt: before.finishedAt };
    let writing: Promise<void> = Promise.resolve();
    const show = (change: Partial<SyncStatus>): Promise<void> => {
      shown = { ...shown, ...change };
      const status = shown;
      writing = writing.then(() => syncStatusItem.setValue(status));
      return writing;
    };
    await show({});
    const stopKeepAlive = deps.keepAlive();
    let openedTab: number | null = null;
    let usedTab: number | null = null;
    let account: Account | null = null;
    const tabs: TabDeps = {
      ...deps.tabs,
      create: async (url) => {
        const tabId = await deps.tabs.create(url);
        await openedTabItem.setValue(tabId);
        return tabId;
      },
      remove: async (tabId) => {
        await openedTabItem.removeValue();
        await deps.tabs.remove(tabId);
      },
    };

    const endpointFrom = async (tabId: number): Promise<Endpoint | null> => {
      const shownByPage = await deps.ask<Endpoint>(tabId, { type: 'x/endpoint' });
      if (shownByPage !== null) await endpointItem.setValue(shownByPage);
      return shownByPage;
    };

    const attempt = async (): Promise<SyncOutcome> => {
      const stop = (stopKind: StopKind): SyncOutcome => ({ done: false, kind: stopKind, httpStatus: null, added: 0 });

      let tabId = await findXTab(tabs, preferTabId);
      let endpoint = await usableEndpoint();
      if (tabId !== null) endpoint ??= await endpointFrom(tabId);
      if ((tabId === null || endpoint === null) && (check?.opensTab ?? true)) {
        // Loading X's older bookmarks page makes X send the request that shows the endpoint.
        openedTab = await openXTab(tabs);
        tabId = openedTab ?? tabId;
      }
      if (tabId === null) return stop('no-tab');
      if (stopRequested) return stop('stopped');
      usedTab = tabId;

      const seen = await deps.ask<Account>(tabId, { type: 'x/account' });
      if (seen === null) return stop('logged-out');
      // A page that just opened does not show the handle yet. The handle from an earlier sync of this account is kept.
      const known = await accountItem.getValue();
      // Another account is a first load, and the dashboard would change to its library.
      if (check && known?.userId !== seen.userId) return stop('account-changed');
      account = { userId: seen.userId, handle: seen.handle || (known?.userId === seen.userId ? known.handle : '') };
      // Written before anything is saved, so the dashboard opens the library of this account.
      await accountItem.setValue(account);

      if (openedTab !== null) endpoint ??= await endpointFrom(openedTab);
      // Only a tab that this sync opened is about to send X's own request.
      const waitMs = openedTab === null ? 0 : ENDPOINT_WAIT_MS;
      for (let waited = 0; endpoint === null && waited < waitMs && !stopRequested; waited += ENDPOINT_CHECK_MS) {
        await sleep(ENDPOINT_CHECK_MS);
        endpoint = await usableEndpoint();
      }
      if (stopRequested) return stop('stopped');
      // Last, because X may have replaced it.
      endpoint ??= await lastEndpointItem.getValue();
      if (endpoint === null) return stop('no-endpoint');

      const { userId } = account;
      const db = openLibrary(userId);
      const mode = await modeFor(kind, db, deps.now());
      await show({ mode });
      // X's own page has just sent its request from this tab, so the first request waits like any other.
      if (openedTab !== null) await sleep(pageWait(deps.random()));
      const xTab = tabId;
      const { bearer } = endpoint;
      const urlFor = (cursor: string | null) => buildBookmarksUrl(endpoint, cursor);
      const outcome = await run(mode, {
        userId,
        db,
        fetchPage: async (cursor) =>
          (await deps.ask<FetchResult>(xTab, { type: 'x/fetch-page', url: urlFor(cursor), bearer })) ?? {
            ok: false,
            reason: 'no-answer',
          },
        parse: parseBookmarksPage,
        sleep,
        now: deps.now,
        random: deps.random,
        onProgress: ({ status, mode: runMode, pagesRead, added, retryAt }) => {
          void show({ status, mode: runMode, pagesRead, added, retryAt });
          // The sync loop reports "running" after each page that it saved.
          if (status === 'running') deps.wakeIndex(userId);
          else if (check) endSync();
        },
        shouldStop: () => stopRequested,
      });
      if (outcome.done) {
        await lastEndpointItem.setValue(endpoint);
        if ((await usableEndpoint()) === null) await endpointItem.setValue(endpoint);
      }
      if (mode === 'full' && !outcome.done) await noteFullSyncFailed(db, deps.now());
      // The first proposals of tags wait for a full sync that has finished.
      if (mode === 'full' && outcome.done) deps.wakeIndex(userId);
      return outcome;
    };

    // By the end of a sync the page has drawn the profile link, so a handle that was missing can be read.
    const readMissingHandle = async () => {
      if (usedTab === null || account === null || account.handle !== '') return;
      const seen = await deps.ask<Account>(usedTab, { type: 'x/account' });
      if (seen?.userId === account.userId && seen.handle !== '') await accountItem.setValue(seen);
    };

    try {
      let outcome: SyncOutcome;
      try {
        outcome = await attempt();
      } catch (error) {
        console.error('Bookd: the sync failed.', error);
        outcome = { done: false, kind: 'failed', httpStatus: null, added: shown.added };
      }
      await readMissingHandle().catch(() => {});
      // The tab goes first: when the status says that the sync ended, nothing of it is left.
      if (openedTab !== null) await tabs.remove(openedTab).catch(() => {});
      await lastEndItem.setValue(deps.now());
      if (outcome.done) {
        await show({ status: 'idle', retryAt: null, error: null, finishedAt: deps.now() });
      } else {
        // X no longer knows this endpoint, so the next sync must read it again.
        if (outcome.kind === 'no-endpoint') {
          await endpointItem.removeValue();
          await lastEndpointItem.removeValue();
        }
        await show(check ? before : { status: 'error', retryAt: null, error: { kind: outcome.kind, httpStatus: outcome.httpStatus } });
      }
      return outcome;
    } finally {
      stopKeepAlive();
      endWait = null;
      running = false;
    }
  }

  function endSync(): void {
    stopRequested = true;
    endWait?.();
  }

  async function onWorkerStart(): Promise<void> {
    const stored = await syncStatusItem.getValue();
    // The message that started this worker can start a sync before the line above has its answer.
    if (running) return;
    const status = settled(stored);
    if (status !== stored) await syncStatusItem.setValue(status);
    const leftTab = await openedTabItem.getValue();
    if (leftTab !== null && !running) {
      await openedTabItem.removeValue();
      await deps.tabs.remove(leftTab).catch(() => {});
    }
  }

  return { request, stop: endSync, onWorkerStart };
}
