import { beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { openLibrary } from '@/lib/db/library';
import { finishFullSync, loadSyncRow, savePage, startFullSync } from '@/lib/db/save-page';
import type { Account } from '@/lib/model';
import type { SyncOutcome, runSync } from '@/lib/sync/engine';
import type { ToXTab } from '@/lib/sync/messages';
import { IDLE_STATUS, accountItem, syncStatusItem } from '@/lib/sync/status';
import { makeParsedPage } from '@/lib/testing/make-post';
import { BOOKMARKS_PAGE_URL } from '@/lib/x/names';
import type { Endpoint } from '@/lib/x/request';
import { endpointItem, lastEndpointItem } from './endpoint';
import { type ControllerDeps, FULL_EVERY_MS, createSyncController, lastSyncAt, openedTabItem } from './sync-controller';
import { tabDeps } from './testing';

const ENDPOINT: Endpoint = {
  queryId: 'Q1',
  operation: 'Bookmarks',
  variables: '{"count":20}',
  features: '{}',
  fieldToggles: '',
  bearer: 'Bearer T',
};

function setup(
  over: {
    account?: Account | null;
    shown?: Record<number, Endpoint>;
    answering?: number[];
    run?: typeof runSync;
    sleep?: ControllerDeps['sleep'];
  } = {},
) {
  const t = tabDeps(over.answering ?? [5], [{ id: 5, active: true }]);
  const asked: ToXTab[] = [];
  const kept = { started: 0, stopped: 0 };
  const woken: string[] = [];
  let clock = new Date(2026, 11, 25, 10, 0, 0).getTime();
  const account = over.account === undefined ? { userId: '42', handle: 'owner' } : over.account;
  const deps: ControllerDeps = {
    tabs: t.deps,
    ask: async <T>(tab: number, message: ToXTab) => {
      asked.push(message);
      const answer = message.type === 'x/account' ? account : message.type === 'x/endpoint' ? over.shown?.[tab] : null;
      return (answer ?? null) as T | null;
    },
    sleep:
      over.sleep ??
      (async (ms) => {
        clock += ms;
      }),
    now: () => clock,
    random: () => 0,
    keepAlive: () => {
      kept.started++;
      return () => {
        kept.stopped++;
      };
    },
    run: over.run ?? (async () => ({ done: true, added: 0, markedGone: 0 })),
    wakeIndex: (userId) => {
      woken.push(userId);
    },
  };
  // ready() stores the endpoint, as if X's own request was seen.
  return {
    controller: createSyncController(deps),
    deps,
    tabs: t,
    asked,
    kept,
    woken,
    clock: () => clock,
    setClock: (ms: number) => {
      clock = ms;
    },
    ready: () => endpointItem.setValue(ENDPOINT),
  };
}

beforeEach(() => fakeBrowser.reset());

it('runs one sync at a time', async () => {
  let release!: () => void;
  const done: SyncOutcome = { done: true, added: 0, markedGone: 0 };
  const run = vi
    .fn<typeof runSync>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(done);
        }),
    )
    .mockResolvedValue(done);
  const t = setup({ run });
  await t.ready();
  const first = t.controller.request('quick');
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  expect(await t.controller.request('quick')).toBeNull();
  expect(await t.controller.request('full')).toBeNull();
  release();
  expect(await first).toMatchObject({ done: true });
  expect(run).toHaveBeenCalledTimes(1);
  expect(await t.controller.request('quick')).toMatchObject({ done: true });
});

it('takes "auto" as a full sync on the first run and a week after the last one', async () => {
  const modes: string[] = [];
  const run: typeof runSync = async (mode, deps) => {
    modes.push(mode);
    if (mode === 'full') {
      await startFullSync(deps.db, deps.now());
      await savePage(deps.db, makeParsedPage([1]), { mode: 'full', cursorAfter: null, now: deps.now() });
      await finishFullSync(deps.db, deps.now());
    }
    return { done: true, added: 0, markedGone: 0 };
  };
  const t = setup({ run, account: { userId: '4301', handle: 'owner' } });
  await t.ready();
  await t.controller.request('auto');
  const { lastFullAt } = await loadSyncRow(openLibrary('4301'));
  t.setClock(new Date(2026, 11, 26, 0, 5, 0).getTime());
  await t.controller.request('auto');
  t.setClock(lastFullAt! + FULL_EVERY_MS - 1);
  await t.controller.request('auto');
  t.setClock(lastFullAt! + FULL_EVERY_MS);
  await t.controller.request('auto');
  expect(modes).toEqual(['full', 'quick', 'quick', 'full']);
});

it('takes "auto" as a full sync when the library does not know where the last one began', async () => {
  const modes: string[] = [];
  const t = setup({
    account: { userId: '4311', handle: 'owner' },
    run: async (mode) => {
      modes.push(mode);
      return { done: true, added: 0, markedGone: 0 };
    },
  });
  const db = openLibrary('4311');
  await startFullSync(db, t.clock());
  await finishFullSync(db, t.clock());
  await t.ready();
  await t.controller.request('auto');
  await db.sync.update('state', { head: ['1'] });
  await t.controller.request('auto');
  expect(modes).toEqual(['full', 'quick']);
});

it('takes "auto" as a full sync when one did not finish', async () => {
  const modes: string[] = [];
  const db = openLibrary('4302');
  await startFullSync(db, 1);
  await savePage(db, makeParsedPage([1], 'c1'), { mode: 'full', cursorAfter: 'c1', now: 2 });
  await db.sync.update('state', { lastFullAt: new Date(2026, 11, 25, 9, 0, 0).getTime() });
  const t = setup({
    account: { userId: '4302', handle: 'owner' },
    run: async (mode) => {
      modes.push(mode);
      return { done: true, added: 0, markedGone: 0 };
    },
  });
  await t.ready();
  await t.controller.request('auto');
  expect(modes).toEqual(['full']);
});

it('reports "logged-out" and sends nothing to X', async () => {
  const run = vi.fn();
  const t = setup({ account: null, run: run as unknown as typeof runSync });
  await t.ready();
  await t.controller.request('quick');
  expect((await syncStatusItem.getValue()).error).toEqual({ kind: 'logged-out', httpStatus: null });
  expect(run).not.toHaveBeenCalled();
  expect(t.asked.some((m) => m.type === 'x/fetch-page')).toBe(false);
});

it('writes the account before the sync runs', async () => {
  let seen: Account | null = null;
  const t = setup({
    run: async () => {
      seen = await accountItem.getValue();
      return { done: true, added: 0, markedGone: 0 };
    },
  });
  await t.ready();
  await t.controller.request('quick');
  expect(seen).toEqual({ userId: '42', handle: 'owner' });
});

it('opens a tab when none answers, and removes it after the sync, also after an error', async () => {
  const t = setup({
    answering: [99],
    run: async () => {
      throw new Error('boom');
    },
  });
  await t.ready();
  await t.controller.request('quick');
  expect(t.tabs.deps.create).toHaveBeenCalledTimes(1);
  expect(t.tabs.removed).toEqual([99]);
  expect(t.kept).toEqual({ started: 1, stopped: 1 });
  expect(await syncStatusItem.getValue()).toMatchObject({ status: 'error', error: { kind: 'failed', httpStatus: null } });
});

it('reports "no-tab" when X does not open', async () => {
  const t = setup({ answering: [] });
  await t.ready();
  await t.controller.request('quick');
  expect((await syncStatusItem.getValue()).error).toEqual({ kind: 'no-tab', httpStatus: null });
});

it('opens the bookmarks page of X when no endpoint is known, and gives up after 30 seconds', async () => {
  const run = vi.fn();
  const t = setup({ answering: [5, 99], run: run as unknown as typeof runSync });
  const startedAt = t.clock();
  await t.controller.request('quick');
  expect(t.clock() - startedAt).toBe(30_000);
  expect(t.tabs.deps.create).toHaveBeenCalledWith(BOOKMARKS_PAGE_URL);
  expect((await syncStatusItem.getValue()).error).toEqual({ kind: 'no-endpoint', httpStatus: null });
  expect(t.tabs.removed).toEqual([99]);
  expect(run).not.toHaveBeenCalled();
});

it('forgets the endpoint when X no longer knows it', async () => {
  const t = setup({ run: async () => ({ done: false, kind: 'no-endpoint', httpStatus: 404, added: 0 }) });
  await t.ready();
  await t.controller.request('quick');
  expect(await endpointItem.getValue()).toBeNull();
});

it('shows the result of a sync', async () => {
  const t = setup({
    run: async (_mode, deps) => {
      deps.onProgress({ status: 'running', mode: 'quick', pagesRead: 1, added: 3, retryAt: null });
      return { done: true, added: 3, markedGone: 0 };
    },
  });
  await t.ready();
  await t.controller.request('quick');
  expect(await syncStatusItem.getValue()).toMatchObject({ status: 'idle', added: 3, pagesRead: 1, error: null });
  expect((await syncStatusItem.getValue()).finishedAt).not.toBeNull();
});

it('clears a "running" status that a stopped service worker left', async () => {
  await syncStatusItem.setValue({ ...IDLE_STATUS, status: 'running', mode: 'full', added: 40, pagesRead: 2 });
  await setup().controller.onWorkerStart();
  expect(await syncStatusItem.getValue()).toMatchObject({ status: 'idle', added: 40, pagesRead: 2 });
});

it('keeps the status of its own running sync at worker start', async () => {
  let release!: () => void;
  const run: typeof runSync = (_mode, deps) =>
    new Promise((resolve) => {
      deps.onProgress({ status: 'running', mode: 'quick', pagesRead: 1, added: 2, retryAt: null });
      release = () => resolve({ done: true, added: 2, markedGone: 0 });
    });
  const t = setup({ run });
  await t.ready();
  const pending = t.controller.request('quick');
  await vi.waitFor(async () => expect((await syncStatusItem.getValue()).pagesRead).toBe(1));
  await t.controller.onWorkerStart();
  expect((await syncStatusItem.getValue()).status).toBe('running');
  release();
  await pending;
});

it('ends a wait when the user stops the sync', async () => {
  const run: typeof runSync = async (_mode, deps) => {
    await deps.sleep(600_000);
    return deps.shouldStop() ? { done: false, kind: 'stopped', httpStatus: null, added: 0 } : { done: true, added: 0, markedGone: 0 };
  };
  const t = setup({ run, sleep: () => new Promise(() => {}) });
  await t.ready();
  const pending = t.controller.request('quick');
  await vi.waitFor(async () => expect((await syncStatusItem.getValue()).status).toBe('running'));
  t.controller.stop();
  expect(await pending).toMatchObject({ done: false, kind: 'stopped' });
  expect((await syncStatusItem.getValue()).error).toEqual({ kind: 'stopped', httpStatus: null });
});

it('reports "no-endpoint" at once when the open tab shows none and a new tab does not open', async () => {
  const t = setup({ answering: [5] });
  let slept = 0;
  const controller = createSyncController({
    ...t.deps,
    sleep: async (ms) => {
      slept += ms;
    },
  });
  await controller.request('quick');
  expect((await syncStatusItem.getValue()).error).toEqual({ kind: 'no-endpoint', httpStatus: null });
  expect(t.tabs.removed).toEqual([99]);
  expect(slept).toBe(0);
});

it('keeps the time of the last finished sync when a later sync fails', async () => {
  const t = setup();
  await t.ready();
  await t.controller.request('quick');
  const finishedAt = (await syncStatusItem.getValue()).finishedAt;
  const failing = createSyncController({ ...t.deps, run: async () => ({ done: false, kind: 'network', httpStatus: null, added: 0 }) });
  await failing.request('quick');
  expect(await syncStatusItem.getValue()).toMatchObject({ status: 'error', error: { kind: 'network', httpStatus: null }, finishedAt });
  expect(finishedAt).not.toBeNull();
});

it('asks the tab for each page with the address and the token of X', async () => {
  const run: typeof runSync = async (_mode, deps) => {
    expect(await deps.fetchPage('c1')).toEqual({ ok: false, reason: 'no-answer' });
    return { done: true, added: 0, markedGone: 0 };
  };
  const t = setup({ run });
  await t.ready();
  await t.controller.request('quick');
  const asked = t.asked.find((message) => message.type === 'x/fetch-page');
  expect(asked).toMatchObject({ bearer: 'Bearer T' });
  const url = new URL((asked as { url: string }).url);
  expect(url.origin + url.pathname).toBe('https://x.com/i/api/graphql/Q1/Bookmarks');
  expect(JSON.parse(url.searchParams.get('variables')!)).toEqual({ count: 20, cursor: 'c1' });
});

it('removes the tab it opened before it shows the end of the sync', async () => {
  const t = setup({ answering: [99] });
  await t.ready();
  let statusAtRemoval = '';
  t.tabs.deps.remove = async () => {
    statusAtRemoval = (await syncStatusItem.getValue()).status;
  };
  await t.controller.request('quick');
  expect(statusAtRemoval).toBe('running');
  expect((await syncStatusItem.getValue()).status).toBe('idle');
});

const failedFull: typeof runSync = async (mode, deps) => {
  if (mode === 'full') {
    await startFullSync(deps.db, deps.now());
    await savePage(deps.db, makeParsedPage([1], 'c1'), { mode: 'full', cursorAfter: 'c1', now: deps.now() });
    return { done: false, kind: 'rate-limited', httpStatus: 429, added: 1 };
  }
  return { done: true, added: 0, markedGone: 0 };
};

it('after a full sync failed, "auto" is a quick sync for six hours, and the Sync button continues at once', async () => {
  const modes: string[] = [];
  const run: typeof runSync = (mode, deps) => {
    modes.push(mode);
    return failedFull(mode, deps);
  };
  const t = setup({ run, account: { userId: '4303', handle: 'owner' } });
  await t.ready();
  await t.controller.request('auto');
  expect((await loadSyncRow(openLibrary('4303'))).lastFullFailAt).toBe(t.clock());
  await t.controller.request('auto');
  await t.controller.request('resume');
  t.setClock(t.clock() + 6 * 3_600_000);
  await t.controller.request('auto');
  expect(modes).toEqual(['full', 'quick', 'full', 'full']);
});

it('takes the Sync button as a quick sync when no full sync is open or due', async () => {
  const modes: string[] = [];
  const run: typeof runSync = async (mode, deps) => {
    modes.push(mode);
    if (mode === 'full') {
      await startFullSync(deps.db, deps.now());
      await savePage(deps.db, makeParsedPage([1]), { mode: 'full', cursorAfter: null, now: deps.now() });
      await finishFullSync(deps.db, deps.now());
    }
    return { done: true, added: 0, markedGone: 0 };
  };
  const t = setup({ run, account: { userId: '4304', handle: 'owner' } });
  await t.ready();
  await t.controller.request('resume');
  await t.controller.request('resume');
  expect(modes).toEqual(['full', 'quick']);
});

it('keeps the handle it knows when the page does not show one yet, and reads it again before the sync ends', async () => {
  const answers = [
    { userId: '42', handle: '' },
    { userId: '42', handle: 'late_owner' },
  ];
  const t = setup();
  await t.ready();
  await accountItem.setValue({ userId: '42', handle: 'owner' });
  let during: Account | null = null;
  const controller = createSyncController({
    ...t.deps,
    ask: async <T>(_tab: number, message: ToXTab) => (message.type === 'x/account' ? (answers.shift() ?? null) : null) as T | null,
    run: async () => {
      during = await accountItem.getValue();
      return { done: true, added: 0, markedGone: 0 };
    },
  });
  await controller.request('quick');
  expect(during).toEqual({ userId: '42', handle: 'owner' });

  await accountItem.setValue({ userId: '7', handle: 'someone_else' });
  answers.push({ userId: '42', handle: '' }, { userId: '42', handle: 'late_owner' });
  await controller.request('quick');
  expect(await accountItem.getValue()).toEqual({ userId: '42', handle: 'late_owner' });
});

it('notes the tab it opened, and a new worker removes a tab that an old worker left', async () => {
  let noted: number | null = null;
  const t = setup({
    answering: [99],
    run: async () => {
      noted = await openedTabItem.getValue();
      return { done: true, added: 0, markedGone: 0 };
    },
  });
  await t.ready();
  await t.controller.request('quick');
  expect(noted).toBe(99);
  expect(await openedTabItem.getValue()).toBeNull();

  await openedTabItem.setValue(77);
  await t.controller.onWorkerStart();
  expect(t.tabs.removed).toEqual([99, 77]);
  expect(await openedTabItem.getValue()).toBeNull();
});

it('waits like between two pages before its first request in a tab it opened', async () => {
  for (const [answering, expected] of [
    [[99], 600],
    [[5], 0],
  ] as const) {
    fakeBrowser.reset();
    const t = setup({ answering: [...answering] });
    await t.ready();
    let slept = 0;
    let sleptBeforeRun = -1;
    const controller = createSyncController({
      ...t.deps,
      sleep: async (ms) => {
        slept += ms;
      },
      run: async () => {
        sleptBeforeRun = slept;
        return { done: true, added: 0, markedGone: 0 };
      },
    });
    await controller.request('quick');
    expect(sleptBeforeRun).toBe(expected);
  }
});

it('wakes the indexer after each page that the sync saved', async () => {
  const run: typeof runSync = async (mode, deps) => {
    deps.onProgress({ status: 'running', mode, pagesRead: 1, added: 20, retryAt: null });
    deps.onProgress({ status: 'waiting', mode, pagesRead: 1, added: 20, retryAt: 5 });
    deps.onProgress({ status: 'running', mode, pagesRead: 2, added: 40, retryAt: null });
    return { done: true, added: 40, markedGone: 0 };
  };
  const t = setup({ run });
  await t.ready();
  await t.controller.request('quick');
  expect(t.woken).toEqual(['42', '42']);
});

it('wakes the indexer once more when a full sync has finished', async () => {
  const run: typeof runSync = async (mode, deps) => {
    deps.onProgress({ status: 'running', mode, pagesRead: 1, added: 20, retryAt: null });
    return { done: true, added: 20, markedGone: 0 };
  };
  const t = setup({ run });
  await t.ready();
  await t.controller.request('full');
  expect(t.woken).toEqual(['42', '42']);
  // A full sync that stopped early is not finished.
  const stopped = setup({ run: async () => ({ done: false, kind: 'stopped', httpStatus: null, added: 0 }) });
  await stopped.ready();
  await stopped.controller.request('full');
  expect(stopped.woken).toEqual([]);
});

it('reads the endpoint from the open tab, and opens no other', async () => {
  const run = vi.fn<typeof runSync>().mockResolvedValue({ done: true, added: 0, markedGone: 0 });
  const t = setup({ shown: { 5: ENDPOINT }, run });
  await t.controller.request('quick');
  expect(run).toHaveBeenCalledTimes(1);
  expect(t.tabs.deps.create).not.toHaveBeenCalled();
  expect(await endpointItem.getValue()).toEqual(ENDPOINT);
});

it('reads the endpoint from the tab that it opened', async () => {
  const run = vi.fn<typeof runSync>().mockResolvedValue({ done: true, added: 0, markedGone: 0 });
  const t = setup({ answering: [99], shown: { 99: ENDPOINT }, run });
  await t.controller.request('quick');
  expect(run).toHaveBeenCalledTimes(1);
  expect(t.tabs.removed).toEqual([99]);
});

const NEWER: Endpoint = { ...ENDPOINT, queryId: 'Q2' };

it('remembers the endpoint of a sync that worked, and no other', async () => {
  const failing = setup({ shown: { 5: ENDPOINT }, run: async () => ({ done: false, kind: 'network', httpStatus: null, added: 0 }) });
  await failing.controller.request('quick');
  expect(await lastEndpointItem.getValue()).toBeNull();
  await setup({ shown: { 5: ENDPOINT } }).controller.request('quick');
  expect(await lastEndpointItem.getValue()).toEqual(ENDPOINT);
});

it('uses the remembered endpoint only when X shows none', async () => {
  const queryIds: string[] = [];
  const run: typeof runSync = async (_mode, deps) => {
    await deps.fetchPage(null);
    return { done: true, added: 0, markedGone: 0 };
  };
  const sync = async (shown?: Record<number, Endpoint>) => {
    const t = setup({ answering: [5, 99], shown, run });
    const startedAt = t.clock();
    await t.controller.request('quick');
    const page = t.asked.find((message) => message.type === 'x/fetch-page') as { url: string };
    queryIds.push(new URL(page.url).pathname.split('/')[4]!);
    return t.clock() - startedAt;
  };
  await lastEndpointItem.setValue(ENDPOINT);
  expect(await sync()).toBeGreaterThanOrEqual(30_000);
  // The next sync of this browser session does not search again.
  expect(await sync()).toBe(0);
  await endpointItem.removeValue();
  await sync({ 5: NEWER });
  expect(queryIds).toEqual(['Q1', 'Q1', 'Q2']);
  expect(await lastEndpointItem.getValue()).toEqual(NEWER);
});

it('forgets the remembered endpoint when X no longer knows it', async () => {
  await lastEndpointItem.setValue(ENDPOINT);
  await setup({ run: async () => ({ done: false, kind: 'no-endpoint', httpStatus: 404, added: 0 }) }).controller.request('quick');
  expect(await lastEndpointItem.getValue()).toBeNull();
  expect(await endpointItem.getValue()).toBeNull();
});

const OWNER: Account = { userId: '42', handle: 'owner' };

it('a check with no open X tab opens one only when it may', async () => {
  await accountItem.setValue(OWNER);
  for (const opensTab of [false, true]) {
    const run = vi.fn<typeof runSync>().mockResolvedValue({ done: true, added: 0, markedGone: 0 });
    const t = setup({ answering: [99], run });
    await t.ready();
    await t.controller.request('quick', undefined, { opensTab });
    expect(t.tabs.deps.create).toHaveBeenCalledTimes(opensTab ? 1 : 0);
    expect(run).toHaveBeenCalledTimes(opensTab ? 1 : 0);
  }
});

it('a check that may open no tab uses the remembered endpoint when the X tab shows none', async () => {
  await accountItem.setValue(OWNER);
  await lastEndpointItem.setValue(ENDPOINT);
  const run = vi.fn<typeof runSync>().mockResolvedValue({ done: true, added: 0, markedGone: 0 });
  const t = setup({ run });
  await t.controller.request('quick', 5, { opensTab: false });
  expect(run).toHaveBeenCalledTimes(1);
  expect(t.tabs.deps.create).not.toHaveBeenCalled();
});

it('a check that fails leaves the status as it was', async () => {
  await accountItem.setValue(OWNER);
  const synced = { ...IDLE_STATUS, added: 4, pagesRead: 1, finishedAt: 7 };
  const failed = { ...synced, status: 'error' as const, error: { kind: 'network' as const, httpStatus: null } };
  // The last one is left from a service worker that Chrome stopped.
  for (const [before, after] of [
    [synced, synced],
    [failed, failed],
    [{ ...synced, status: 'running' as const }, synced],
  ]) {
    await syncStatusItem.setValue(before!);
    const t = setup({
      run: async () => {
        throw new Error('boom');
      },
    });
    await t.ready();
    await t.controller.request('quick', 5, { opensTab: false });
    expect(await syncStatusItem.getValue()).toEqual(after);
  }
});

it('a check gives up when X asks to wait', async () => {
  await accountItem.setValue(OWNER);
  const run: typeof runSync = async (mode, deps) => {
    deps.onProgress({ status: 'waiting', mode, pagesRead: 0, added: 0, retryAt: 5 });
    await deps.sleep(90_000);
    return { done: false, kind: deps.shouldStop() ? 'stopped' : 'failed', httpStatus: null, added: 0 };
  };
  const t = setup({ run, sleep: () => new Promise(() => {}) });
  await t.ready();
  expect(await t.controller.request('quick', 5, { opensTab: false })).toMatchObject({ kind: 'stopped' });
  expect((await syncStatusItem.getValue()).status).toBe('idle');
});

it('a check does not go to the library of another X account', async () => {
  const other: Account = { userId: '7', handle: 'someone_else' };
  await accountItem.setValue(other);
  const run = vi.fn();
  const t = setup({ run: run as unknown as typeof runSync });
  await t.ready();
  await t.controller.request('quick', 5, { opensTab: false });
  expect(run).not.toHaveBeenCalled();
  expect(await accountItem.getValue()).toEqual(other);
});

it('knows when the last sync ended, also one that failed, and nothing before one has finished', async () => {
  const failing = setup({ run: async () => ({ done: false, kind: 'network', httpStatus: null, added: 0 }) });
  await failing.ready();
  await failing.controller.request('quick');
  expect(await lastSyncAt()).toBeNull();
  await setup().controller.request('quick');
  failing.setClock(failing.clock() + 5_000);
  await failing.controller.request('quick');
  expect(await lastSyncAt()).toBe(failing.clock());
});
