import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { synced } from './helpers';

// Long enough for 30 scrolls: at an end of the list a scroll moves nothing.
const POSTS = 90;

interface Seen {
  // The bookmarks whose row came onto the page more than once.
  twice: string[];
  // How many times a row on the screen moved by more or by less than the scroll.
  jumps: number;
}

// Scrolls the list 30 times by `step` px. Each scroll is between two frames, as a scroll of the user is.
function scroll(page: Page, step: number): Promise<Seen> {
  return page.locator('.list').evaluate(async (list, step) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const task = () => new Promise((resolve) => setTimeout(resolve));
    const added = new Map<string, number>();
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          const id = (node as HTMLElement).dataset?.bookmark;
          if (id) added.set(id, (added.get(id) ?? 0) + 1);
        }
      }
    });
    observer.observe(list.querySelector('.list__space')!, { childList: true });
    const box = list.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    const topOf = (row: Element) => row.getBoundingClientRect().top;
    const nearest = () =>
      [...list.querySelectorAll('.list__item:has(.row)')].sort((a, b) => Math.abs(topOf(a) - middle) - Math.abs(topOf(b) - middle))[0];
    let jumps = 0;
    let row = nearest();
    let top = row ? topOf(row) : 0;
    // The list is at rest when a row keeps its place for three frames.
    for (let still = 0; still < 3;) {
      await frame();
      const now = row?.isConnected ? topOf(row) : NaN;
      still = now === top ? still + 1 : 0;
      if (!row?.isConnected) row = nearest();
      top = row ? topOf(row) : 0;
    }
    for (let i = 0; i < 30; i++) {
      await task();
      list.scrollBy(0, step);
      // Two frames: the list puts its rows in their new places one frame after it measures them.
      await frame();
      await frame();
      await task();
      if (row?.isConnected && Math.abs(topOf(row) - top + step) > 1) jumps++;
      if (!row?.isConnected || Math.abs(topOf(row) - middle) > box.height / 4) row = nearest();
      top = row ? topOf(row) : 0;
    }
    observer.disconnect();
    return { twice: [...added].filter(([, times]) => times > 1).map(([id]) => id), jumps };
  }, step);
}

const loaded = (page: Page) => expect(page.locator('.list__item:not(:has(.row))')).toHaveCount(0);

test('a row that comes back onto the page is put there once', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(POSTS);
  const page = await openDashboard();
  await synced(page, POSTS);
  await scroll(page, 120);
  await loaded(page);
  expect((await scroll(page, -120)).twice).toEqual([]);
});

test('a scroll up keeps the rows on the screen in their places', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(POSTS);
  const page = await openDashboard();
  await synced(page, POSTS);
  // Far down in one step: the rows above were not on the page yet, so the list has no height for them.
  await page.locator('.list').evaluate((list) => list.scrollTo(0, 6000));
  await loaded(page);
  expect((await scroll(page, -120)).jumps).toBe(0);
});
