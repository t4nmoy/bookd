import type { SyncOutcome } from '@/lib/sync/engine';
import { ADD_BOOKMARK_ADDRESS } from '@/lib/x/names';

export const NEW_BOOKMARK_WAIT_MS = 1200;
export const SECOND_TRY_WAIT_MS = 60_000;

interface WatcherDeps {
  // A quick sync. null at once when another sync is running.
  sync(tabId: number): Promise<SyncOutcome | null>;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  // Starts the keep-alive and returns its stop function.
  keepAlive(): () => void;
}

function needsSecondTry(outcome: SyncOutcome): boolean {
  if (outcome.added > 0) return false;
  return outcome.done || (outcome.kind !== 'stopped' && outcome.kind !== 'rate-limited');
}

// Several bookmarks added in a row make one sync.
export function createNewBookmarkWatcher(deps: WatcherDeps) {
  let cancelPlan: (() => void) | null = null;

  function plan(tabId: number, ms: number, isSecondTry: boolean): void {
    cancelPlan?.();
    const stopKeepAlive = deps.keepAlive();
    const timer = deps.setTimer(() => {
      cancelPlan?.();
      void look(tabId, isSecondTry);
    }, ms);
    cancelPlan = () => {
      deps.clearTimer(timer);
      stopKeepAlive();
      cancelPlan = null;
    };
  }

  async function look(tabId: number, isSecondTry: boolean): Promise<void> {
    const outcome = await deps.sync(tabId);
    // A bookmark that was added during the sync has a plan of its own.
    if (cancelPlan !== null) return;
    if (outcome === null) plan(tabId, NEW_BOOKMARK_WAIT_MS, isSecondTry);
    else if (!isSecondTry && needsSecondTry(outcome)) plan(tabId, SECOND_TRY_WAIT_MS, true);
  }

  return {
    onAnswer({ url, method, statusCode, tabId }: { url: string; method: string; statusCode: number; tabId: number }): void {
      if (method === 'POST' && statusCode === 200 && ADD_BOOKMARK_ADDRESS.test(url)) plan(tabId, NEW_BOOKMARK_WAIT_MS, false);
    },
  };
}
