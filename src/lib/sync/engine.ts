import type { LibraryDb } from '@/lib/db/library';
import { finishFullSync, finishQuickSync, loadSyncRow, restartFullSync, savePage, startFullSync } from '@/lib/db/save-page';
import type { ParsedPage } from '@/lib/model';
import { UnknownShapeError, XAnswerError } from '@/lib/x/parse';
import {
  ERROR_WAITS_MS,
  MAX_PAGES_PER_RUN,
  MAX_RATE_WAIT_MS,
  RATE_LIMIT_RETRIES,
  RATE_RESERVE,
  pageWait,
  rateLimitWait,
} from './pace';

export type SyncMode = 'quick' | 'full';

export interface RateInfo {
  remaining: number | null;
  // In milliseconds.
  resetAt: number | null;
}

export type FetchResult =
  | { ok: true; status: number; json: unknown; userId: string; rate: RateInfo }
  | { ok: false; reason: 'logged-out' | 'no-answer' | 'network' | 'refused' };

// 'failed' is for an error nobody expected; only the sync controller sets it.
export type StopKind =
  | 'logged-out'
  | 'no-endpoint'
  | 'no-tab'
  | 'rate-limited'
  | 'unknown-shape'
  | 'x-error'
  | 'network'
  | 'http'
  | 'account-changed'
  | 'too-many-pages'
  | 'stopped'
  | 'failed';

export interface SyncProgress {
  status: 'running' | 'waiting';
  mode: SyncMode;
  pagesRead: number;
  added: number;
  retryAt: number | null;
}

export type SyncOutcome =
  | { done: true; added: number; markedGone: number }
  | { done: false; kind: StopKind; httpStatus: number | null; added: number };

export interface EngineDeps {
  userId: string;
  db: LibraryDb;
  fetchPage(cursor: string | null): Promise<FetchResult>;
  // Throws UnknownShapeError or XAnswerError.
  parse(json: unknown): ParsedPage;
  sleep(ms: number): Promise<void>;
  now(): number;
  // 0 to 1.
  random(): number;
  onProgress(progress: SyncProgress): void;
  shouldStop(): boolean;
}

// Two in a row: a single one can be an old post that was bookmarked again, with unread ones below it.
const reaches = (head: string[], ids: string[]) => ids.some((id, i) => i > 0 && head.includes(id) && head.includes(ids[i - 1]!));

export async function runSync(mode: SyncMode, deps: EngineDeps): Promise<SyncOutcome> {
  const { db } = deps;
  let added = 0;
  let pagesRead = 0;
  const stop = (kind: StopKind, httpStatus: number | null = null): SyncOutcome => ({
    done: false,
    kind,
    httpStatus,
    added,
  });
  const report = (status: SyncProgress['status'], retryAt: number | null = null) =>
    deps.onProgress({ status, mode, pagesRead, added, retryAt });
  const waitForX = async (ms: number) => {
    report('waiting', deps.now() + ms);
    await deps.sleep(ms);
    report('running');
  };

  let cursor: string | null = null;
  // true until the first answer of a full sync that continues from a saved cursor.
  let mayRestart = false;
  if (mode === 'full') {
    const start = await startFullSync(db, deps.now());
    cursor = start.cursor;
    mayRestart = start.resumed;
  }

  let errorRetries = 0;
  let rateRetries = 0;
  let endSeenOnce = false;

  const { head } = await loadSyncRow(db);
  let newHead: string[] = [];
  let uncertain = false;
  // true when a quick sync knows that the library has everything below its last page.
  let caughtUp = false;

  // X does not accept the saved cursor: the full sync starts again from the top, once. Otherwise the run stops.
  const refused = async (kind: StopKind, httpStatus: number | null = null): Promise<SyncOutcome | null> => {
    if (!mayRestart) return stop(kind, httpStatus);
    mayRestart = false;
    errorRetries = 0;
    await restartFullSync(db, deps.now());
    cursor = null;
    await deps.sleep(pageWait(deps.random()));
    return null;
  };
  // A fault that can pass: the same request goes out again after a wait, three times at most.
  const retried = async (kind: StopKind, httpStatus: number | null = null): Promise<SyncOutcome | null> => {
    if (errorRetries === ERROR_WAITS_MS.length) return refused(kind, httpStatus);
    await deps.sleep(ERROR_WAITS_MS[errorRetries++]!);
    return null;
  };

  for (;;) {
    if (deps.shouldStop()) return stop('stopped');

    const result = await deps.fetchPage(cursor);
    if (!result.ok) {
      if (result.reason === 'logged-out') return stop('logged-out');
      if (result.reason === 'no-answer') return stop('no-tab');
      if (result.reason === 'refused') return stop('no-endpoint');
      if (errorRetries === ERROR_WAITS_MS.length) return stop('network');
      await deps.sleep(ERROR_WAITS_MS[errorRetries++]!);
      continue;
    }
    if (result.userId !== deps.userId) return stop('account-changed');

    const { status, rate } = result;
    if (status === 429) {
      const wait = rateLimitWait(rateRetries + 1, rate.resetAt, deps.now());
      if (rateRetries === RATE_LIMIT_RETRIES || wait > MAX_RATE_WAIT_MS) return stop('rate-limited', status);
      rateRetries += 1;
      await waitForX(wait);
      continue;
    }
    if (status === 401) return stop('logged-out', status);
    if (status === 404) return stop('no-endpoint', status);
    if (status !== 200) {
      const outcome = status >= 500 && status <= 599 ? await retried('http', status) : await refused('http', status);
      if (outcome) return outcome;
      continue;
    }

    let page: ParsedPage;
    try {
      page = deps.parse(result.json);
    } catch (error) {
      if (!(error instanceof XAnswerError) && !(error instanceof UnknownShapeError)) throw error;
      const outcome = error instanceof XAnswerError ? await retried('x-error') : await refused('unknown-shape');
      if (outcome) return outcome;
      continue;
    }
    errorRetries = 0;
    rateRetries = 0;

    if (page.entries.length === 0 && page.unavailable === 0) {
      if (mayRestart) {
        const outcome = await refused('unknown-shape');
        if (outcome) return outcome;
        continue;
      }
      // Much depends on the end of the list, so the sync asks once more before it takes this for the end.
      if (endSeenOnce) {
        caughtUp = true;
        break;
      }
      endSeenOnce = true;
      await deps.sleep(pageWait(deps.random()));
      continue;
    }
    mayRestart = false;
    endSeenOnce = false;

    const saved = await savePage(db, page, { mode, cursorAfter: page.bottomCursor, now: deps.now() });
    added += saved.added;
    pagesRead += 1;
    report('running');

    const ids = page.entries.map((entry) => entry.post.id);
    if (newHead.length === 0) newHead = ids;
    uncertain ||= page.uncertain;
    const noNextPage = page.bottomCursor === null || page.bottomCursor === cursor;
    if (mode === 'quick') {
      caughtUp = reaches(head, ids);
      const nothingNew = head.length === 0 && saved.added === 0;
      if (caughtUp || nothingNew || noNextPage) break;
    }
    // Posts and no way to go on: the run cannot know that it saw every bookmark, so it must not mark any.
    if (noNextPage) return stop('unknown-shape');
    if (pagesRead >= MAX_PAGES_PER_RUN) return stop('too-many-pages');
    cursor = page.bottomCursor;

    const now = deps.now();
    const budgetSpent = rate.remaining !== null && rate.remaining <= RATE_RESERVE;
    if (budgetSpent && rate.resetAt !== null && rate.resetAt > now) {
      const wait = rate.resetAt + 1000 - now;
      if (wait > MAX_RATE_WAIT_MS) return stop('rate-limited');
      await waitForX(wait);
    } else {
      await deps.sleep(pageWait(deps.random()));
    }
  }

  if (mode === 'full') {
    const { markedGone } = await finishFullSync(db, deps.now());
    return { done: true, added, markedGone };
  }
  await finishQuickSync(db, deps.now(), caughtUp && !uncertain ? newHead : null);
  return { done: true, added, markedGone: 0 };
}
