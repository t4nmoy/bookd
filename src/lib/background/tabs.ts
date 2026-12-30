import { BOOKMARKS_PAGE_URL } from '@/lib/x/names';

export const TAB_ANSWER_MS = 15_000;
const PING_EVERY_MS = 500;

export interface TabDeps {
  // The open x.com tabs.
  query(): Promise<{ id: number; active: boolean }[]>;
  // true when the sync script of the tab answers.
  ping(tabId: number): Promise<boolean>;
  // Opens a background tab.
  create(url: string): Promise<number>;
  remove(tabId: number): Promise<void>;
  sleep(ms: number): Promise<void>;
}

export async function findXTab(deps: TabDeps, preferTabId?: number): Promise<number | null> {
  const rank = (tab: { id: number; active: boolean }) => (tab.id === preferTabId ? 0 : tab.active ? 1 : 2);
  const tabs = (await deps.query()).sort((a, b) => rank(a) - rank(b));
  for (const tab of tabs) {
    if (await deps.ping(tab.id)) return tab.id;
  }
  return null;
}

// null when the sync script did not answer in time. The tab is then removed.
export async function openXTab(deps: TabDeps): Promise<number | null> {
  const tabId = await deps.create(BOOKMARKS_PAGE_URL);
  for (let waited = 0; waited < TAB_ANSWER_MS; waited += PING_EVERY_MS) {
    await deps.sleep(PING_EVERY_MS);
    if (await deps.ping(tabId)) return tabId;
  }
  await deps.remove(tabId);
  return null;
}
