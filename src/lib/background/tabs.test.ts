import { expect, it } from 'vitest';
import { BOOKMARKS_PAGE_URL } from '@/lib/x/names';
import { TAB_ANSWER_MS, findXTab, openXTab } from './tabs';
import { tabDeps } from './testing';

it('uses the preferred tab, then the active tab, when the sync script answers', async () => {
  const open = [
    { id: 1, active: false },
    { id: 2, active: true },
    { id: 3, active: false },
  ];
  expect(await findXTab(tabDeps([1, 2, 3], open).deps, 3)).toBe(3);
  expect(await findXTab(tabDeps([1, 2], open).deps)).toBe(2);
  expect(await findXTab(tabDeps([1], open).deps)).toBe(1);
  expect(await findXTab(tabDeps([], open).deps)).toBeNull();
});

it('opens the bookmarks page of X in a background tab', async () => {
  const t = tabDeps([99]);
  expect(await openXTab(t.deps)).toBe(99);
  expect(t.deps.create).toHaveBeenCalledWith(BOOKMARKS_PAGE_URL);
});

it('removes the tab it opened when the sync script does not answer in 15 seconds', async () => {
  const t = tabDeps([]);
  expect(await openXTab(t.deps)).toBeNull();
  expect(t.removed).toEqual([99]);
  expect(t.slept()).toBe(TAB_ANSWER_MS);
});
