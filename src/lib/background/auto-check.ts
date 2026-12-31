import type { CheckFrom } from '@/lib/sync/messages';
import { pageWait } from '@/lib/sync/pace';

export const X_OPENED_AFTER_MS = 3 * 3_600_000;
export const BACK_AFTER_MS = 10 * 60_000;
// Without an X tab the check has to open one, so it comes less often.
export const BACK_WITHOUT_X_AFTER_MS = 3_600_000;

interface AutoCheckDeps {
  // null before the first sync that finished.
  lastSyncAt(): Promise<number | null>;
  hasXTab(): Promise<boolean>;
  sync(opensTab: boolean, tabId?: number): Promise<unknown>;
  sleep(ms: number): Promise<void>;
  now(): number;
  // 0 to 1.
  random(): number;
}

// Looks for bookmarks that the user made elsewhere, such as on a phone, when the last sync is old enough.
export function createAutoCheck(deps: AutoCheckDeps) {
  return async (from: CheckFrom, tabId?: number): Promise<void> => {
    // X's page has just sent its own requests, so this waits like between two pages.
    if (from === 'x') await deps.sleep(pageWait(deps.random()));
    const last = await deps.lastSyncAt();
    if (last === null) return;
    const since = deps.now() - last;
    if (from === 'x') {
      if (since >= X_OPENED_AFTER_MS) await deps.sync(false, tabId);
      return;
    }
    if (since < BACK_AFTER_MS) return;
    if (since < BACK_WITHOUT_X_AFTER_MS && !(await deps.hasXTab())) return;
    await deps.sync(true);
  };
}
