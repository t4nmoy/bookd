import { ADD_BOOKMARK_ADDRESS } from '@/lib/x/names';

export const NEW_BOOKMARK_WAIT_MS = 5000;

interface WatcherDeps {
  onBurst(tabId: number): void;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

// Several bookmarks added in a row make one burst, so they make one sync.
export function createNewBookmarkWatcher(deps: WatcherDeps) {
  let timer: unknown = null;
  return {
    onRequest(details: { url: string; method: string; tabId: number }): void {
      if (details.method !== 'POST' || !ADD_BOOKMARK_ADDRESS.test(details.url)) return;
      if (timer !== null) deps.clearTimer(timer);
      timer = deps.setTimer(() => {
        timer = null;
        deps.onBurst(details.tabId);
      }, NEW_BOOKMARK_WAIT_MS);
    },
  };
}
