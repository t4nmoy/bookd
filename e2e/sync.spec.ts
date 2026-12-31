import type { BrowserContext, Page } from '@playwright/test';
import { BOOKMARKS_PATTERN } from '../src/lib/x/names';
import { expect, test } from './fixtures';
import { line, panel, syncEverything, synced } from './helpers';

declare const chrome: any;

// Counts the saved bookmarks from the service worker, so no dashboard has to be open.
function savedBookmarks(context: BrowserContext): Promise<number> {
  return context.serviceWorkers()[0]!.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('bookd-4242424242');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('bookmarks').objectStore('bookmarks').count();
          count.onerror = () => reject(count.error);
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
  );
}

test('first run loads every bookmark through a background tab', async ({ fakeX, openDashboard, context }) => {
  fakeX.setPosts(45);
  const page = await openDashboard();
  await synced(page, 45);
  await expect(page.getByRole('navigation')).toContainText('All bookmarks');
  await expect(page.getByRole('navigation')).toContainText('45');
  await expect(page.getByText('Made-up post 0 about sourdough bread')).toBeVisible();
  const own = fakeX.ownBookmarks();
  // Three pages with posts, the empty page after them, and the same request once more to be sure of the end.
  expect(own.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
  expect(own.slice(1).every((r, i) => r.at - own[i]!.at >= 600)).toBe(true);
  expect(context.pages()).toHaveLength(1);
});

test('keyword search narrows the list and marks the words', async ({ fakeX, openDashboard, vectorIds }) => {
  fakeX.setPosts(45);
  const page = await openDashboard();
  await synced(page, 45);
  // Search by meaning takes part when every bookmark is read. This test runs with it, so that its texts are certain.
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(45);
  const box = page.getByRole('searchbox', { name: 'Search your bookmarks' });
  await box.fill('sourdough');
  await expect(page.locator('mark').first()).toHaveText('sourdough');
  await expect(page.getByText('about postgres indexes')).toHaveCount(0);
  await box.fill('');
  await expect(page.getByText('Made-up post 1 about postgres indexes')).toBeVisible();
  await box.fill('zzzz');
  await expect(page.getByText('No bookmark matches this search.')).toBeVisible();
});

test('a bookmark opens in the panel with a link to X', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(5);
  const page = await openDashboard();
  await synced(page, 5);
  await page.getByText('Made-up post 0 about sourdough bread').click();
  await expect(page.getByRole('link', { name: 'Open on X' })).toHaveAttribute('href', /^https:\/\/x\.com\/[^/]+\/status\/\d+$/);
  await expect(panel(page).getByText('Made-up post 0 about sourdough bread')).toBeVisible();
  await expect(panel(page).locator('.panel__avatar img')).toBeVisible();
});

for (const [button, where] of [
  ['Bookmark a post', 'the older X'],
  ['Bookmark a post on the newer X', 'the newer X'],
] as const) {
  test(`a new bookmark on ${where} reaches the library with the dashboard closed`, async ({ fakeX, openDashboard, openFakeX, context }) => {
    fakeX.setPosts(5);
    const dashboard = await openDashboard();
    await synced(dashboard, 5);
    const x = await openFakeX();
    await dashboard.close();
    const before = fakeX.ownBookmarks().length;
    fakeX.addPost();
    await x.getByRole('button', { name: button, exact: true }).click();
    await expect.poll(() => fakeX.ownBookmarks().length, { timeout: 15_000 }).toBeGreaterThan(before);
    // The library holds the new post before the dashboard opens again and starts its own sync.
    await expect.poll(() => savedBookmarks(context), { timeout: 15_000 }).toBe(6);
    expect(fakeX.strangers).not.toContain('api.x.com');
    await synced(await openDashboard(), 6);
  });
}

// As if the last sync ended so many minutes ago.
const syncedBefore = (context: BrowserContext, minutes: number) =>
  context.serviceWorkers()[0]!.evaluate(
    async (finishedAt) => {
      const { syncStatus } = await chrome.storage.local.get('syncStatus');
      await chrome.storage.local.set({ syncStatus: { ...syncStatus, finishedAt } });
      await chrome.storage.session.remove('lastSyncEnd');
    },
    Date.now() - minutes * 60_000,
  );

// Playwright shows every page as visible, so a change of the tab gives no event.
const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));

test('a bookmark from a phone reaches the library when the user opens X', async ({ fakeX, openDashboard, openFakeX, context }) => {
  fakeX.setPosts(5);
  const dashboard = await openDashboard();
  await synced(dashboard, 5);
  await dashboard.close();
  await syncedBefore(context, 181);
  fakeX.addPost();
  await openFakeX();
  await expect.poll(() => savedBookmarks(context), { timeout: 15_000 }).toBe(6);
  expect(context.pages()).toHaveLength(1);
});

test('a bookmark from a phone reaches the open dashboard when the user comes back to it', async ({
  fakeX,
  openDashboard,
  openFakeX,
  context,
}) => {
  fakeX.setPosts(5);
  const page = await openDashboard();
  await synced(page, 5);
  const opened: Page[] = [];
  context.on('page', (tab) => opened.push(tab));

  await syncedBefore(context, 30);
  fakeX.addPost();
  await comeBack(page);
  const x = await openFakeX();
  await comeBack(page);
  await synced(page, 6);
  expect(opened).toEqual([x]);

  // With no X tab, Bookd opens one after an hour, and closes it.
  await x.close();
  await syncedBefore(context, 61);
  fakeX.addPost();
  await comeBack(page);
  await synced(page, 7);
  expect(opened).toHaveLength(2);
  expect(context.pages()).toEqual([page]);
});

test('a quick sync after a stopped one finds the bookmarks that it missed', async ({ fakeX, openDashboard, context }) => {
  fakeX.setPosts(25);
  const page = await openDashboard();
  await synced(page, 25);
  for (let i = 0; i < 65; i++) fakeX.addPost();
  const before = fakeX.ownBookmarks().length;
  // A stopped sync shows a second "Sync" button above the list.
  const sync = page.locator('.syncline').getByRole('button', { name: 'Sync', exact: true });
  await sync.click();
  await expect.poll(() => savedBookmarks(context), { intervals: [50], timeout: 15_000 }).toBeGreaterThan(25);
  await page.getByRole('button', { name: 'Stop the sync' }).click();
  await expect(line(page)).toHaveText('Sync stopped');
  expect(await savedBookmarks(context)).toBeLessThan(90);

  await sync.click();
  await synced(page, 90);
  // Four pages have the new posts and the newest old ones. The fifth page is not read.
  expect(fakeX.ownBookmarks().length - before).toBeLessThanOrEqual(3 + 4);
});

test('"Sync everything" marks a bookmark that is gone from X', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(5);
  const page = await openDashboard();
  await synced(page, 5);
  fakeX.removePost(2);
  await syncEverything(page);
  await expect(page.getByRole('navigation')).toContainText('No longer on X', { timeout: 30_000 });
  await page.getByRole('navigation').getByText('No longer on X').click();
  await expect(page.getByText('Made-up post 2 about fjord walks')).toBeVisible();
  await expect(page.getByText('Made-up post 0 about sourdough bread')).toHaveCount(0);
});

test('a logged-out user gets a clear message and X gets no request', async ({ fakeX, openDashboard }) => {
  fakeX.loggedIn = false;
  const page = await openDashboard();
  await expect(line(page)).toHaveText('You are not logged in to X.', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Open X' })).toBeVisible();
  expect(fakeX.ownBookmarks()).toHaveLength(0);
});

test('the session token stays out of everything the extension keeps', async ({ fakeX, openDashboard, dump }) => {
  fakeX.setPosts(25);
  const page = await openDashboard();
  await synced(page, 25);
  const kept = await dump(page);
  for (const secret of [fakeX.secrets.ct0, fakeX.secrets.authToken]) {
    expect(kept.local + kept.session + kept.library).not.toContain(secret);
  }
  expect(kept.library).not.toContain(fakeX.secrets.bearer);
  // The token of X's web client is kept. These lines also prove that the check can find a value.
  expect(kept.session).toContain(fakeX.secrets.bearer);
  expect(kept.local).toContain(fakeX.secrets.bearer);
});

test('the extension sends only GET Bookmarks to X', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(25);
  const page = await openDashboard();
  await synced(page, 25);
  await syncEverything(page);
  await expect.poll(() => fakeX.ownBookmarks().length, { timeout: 30_000 }).toBeGreaterThanOrEqual(6);
  const own = fakeX.log.filter((r) => r.own);
  expect(own.every((r) => r.method === 'GET' && r.operation === 'Bookmarks')).toBe(true);
});

test("the pattern of the listener lets only X's Bookmarks request through", async ({ context, openFakeX }) => {
  const worker = context.serviceWorkers()[0]!;
  await worker.evaluate((pattern) => {
    const seen: Record<string, string[]> = { byPattern: [], all: [] };
    Object.assign(globalThis, { seen });
    const listen = (name: string, address: string) =>
      chrome.webRequest.onSendHeaders.addListener(
        ({ url }: { url: string }) => void seen[name]!.push(new URL(url).pathname.split('/').at(-1)!),
        { urls: [address] },
      );
    listen('byPattern', pattern);
    listen('all', 'https://x.com/i/api/graphql/*');
  }, BOOKMARKS_PATTERN);
  const seenBy = (name: string) => worker.evaluate((key) => [...new Set((globalThis as any).seen[key])].sort(), name);
  const x = await openFakeX();
  await x.getByRole('button', { name: 'Bookmark a post', exact: true }).click();
  await x.getByRole('button', { name: 'Remove the bookmark' }).click();
  await expect.poll(() => seenBy('all')).toEqual(['Bookmarks', 'CreateBookmark', 'DeleteBookmark']);
  expect(await seenBy('byPattern')).toEqual(['Bookmarks']);
});

test('the toolbar button can find the open dashboard tab', async ({ fakeX, openDashboard, context }) => {
  fakeX.setPosts(2);
  await synced(await openDashboard(), 2);
  // The extension has no "tabs" permission. Chrome must still show it the address of its own page.
  const [worker] = context.serviceWorkers();
  const found = await worker!.evaluate(async () => (await chrome.tabs.query({ url: chrome.runtime.getURL('/dashboard.html') })).length);
  expect(found).toBe(1);
});

test('an X Article, a link card and pictures can be found and read', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(5, ['article', 'link', 'two-photos', 'quote-article', 'long-link']);
  const page = await openDashboard();
  await synced(page, 5);
  await expect(page.getByRole('img', { name: '2 pictures' })).toBeVisible();
  await expect(page.getByText('example.com', { exact: true })).toHaveCount(2);

  const box = page.getByRole('searchbox', { name: 'Search your bookmarks' });
  await box.fill('article');
  await expect(page.getByRole('button', { name: /Made Up Author/ })).toHaveCount(2);
  await expect(page.locator('mark').first()).toHaveText('article');
  await page.getByText('Made-up article 0').click();
  await expect(page.getByText('The first lines of made-up article 0 about sourdough bread.')).toBeVisible();

  await box.fill('card title');
  await page.getByText('Made-up post 1 about postgres indexes').click();
  await expect(page.getByRole('link', { name: 'example.com/made-up-1' })).toHaveAttribute('href', 'https://example.com/made-up-1');
  await expect(panel(page).getByText('Made-up card title 1')).toBeVisible();
  // The text of the post does not have the words, so the row shows the card that has them.
  await expect(page.locator('.row__found')).toContainText('Made-up card title 1');
  expect(await page.locator('body').innerText()).not.toContain('https://t.co/');
});

test('the list scrolls to the last bookmark, and a post that X does not show is left out', async ({ fakeX, openDashboard }) => {
  const kinds: ('tombstone' | 'empty' | undefined)[] = [];
  kinds[3] = 'tombstone';
  kinds[7] = 'empty';
  fakeX.setPosts(45, kinds as never);
  const page = await openDashboard();
  await synced(page, 43);
  await expect(page.getByText('Made-up post 44 about sourdough bread')).toHaveCount(0);
  await page.locator('.list').evaluate((list) => list.scrollTo(0, list.scrollHeight));
  await expect(page.getByText('Made-up post 44 about sourdough bread')).toBeVisible();
});

test('the panel shows the pictures, the video, the GIF and the link cards of a post', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(6, ['two-photos', 'video', 'link', 'article', 'link-small', 'gif']);
  const page = await openDashboard();
  await synced(page, 6);
  const post = panel(page);
  const loaded = (selector: string) =>
    post.locator(selector).evaluateAll((images) => images.filter((image) => (image as HTMLImageElement).naturalWidth > 0).length);
  const videoRequests = () => fakeX.mediaRequests.filter((request) => request.address.startsWith('video.twimg.com/')).length;

  await page.getByText('Made-up post 0 about sourdough bread').click();
  // The two pictures of the gallery, and the two small ones of its strip.
  await expect.poll(() => loaded('.gallery img')).toBe(4);
  await expect.poll(() => loaded('.panel__avatar img')).toBe(1);

  await page.getByText('Made-up post 1 about postgres indexes').click();
  await expect(post.locator('video')).toHaveAttribute('poster', /^https:\/\/pbs\.twimg\.com\//);

  await page.getByText('Made-up post 2 about fjord walks').first().click();
  await expect(post.getByText('Made-up card title 2')).toBeVisible();
  await expect.poll(() => loaded('.card img')).toBe(1);

  await page.getByText('Made-up article 3').click();
  await expect.poll(() => loaded('img.panel__cover')).toBe(1);

  await page.getByText('Made-up post 4 about sourdough bread').first().click();
  await expect.poll(() => loaded('.card--side img')).toBe(1);
  // A video loads only when the user starts it.
  expect(videoRequests()).toBe(0);

  await page.getByText('Made-up post 5 about postgres indexes').click();
  await expect.poll(videoRequests).toBeGreaterThan(0);

  // The hosts of X's pictures and videos do not learn who asks.
  expect(fakeX.mediaRequests.flatMap((request) => request.told)).toEqual([]);
});

test('the pictures of a post open in a large view with a zoom, and the keys work there', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(2, ['two-photos']);
  const page = await openDashboard();
  await synced(page, 2);
  const post = panel(page);
  const inPanel = (place: number) => post.getByRole('group', { name: `Picture ${place} of 2` }).locator('img');
  // The way of the keyboard to the large view. On the screen, the picture is that way.
  const open = post.getByRole('button', { name: 'Open the large view' });
  const large = page.getByRole('dialog', { name: 'Pictures' });
  // While a larger file loads, the library keeps it in a second picture that is not visible.
  const picture = large.getByRole('group', { name: 'Picture 2 of 2' }).locator('img:visible');
  const width = async () => (await picture.boundingBox())!.width;
  // The reader of the text in pictures asks for the size "medium" of the same picture.
  const askedLarge = () =>
    fakeX.mediaRequests.some((request) => request.address === 'pbs.twimg.com/media/MadeUp0x1' && request.size === 'large');

  await page.getByText('Made-up post 0 about sourdough bread').click();
  await post.getByRole('button', { name: 'Next picture' }).click();
  await expect(post.getByText('2 of 2')).toBeVisible();
  // No icon lies over the picture: the button takes one pixel and shows nothing.
  const { width: wide, height: high } = (await open.boundingBox())!;
  expect(wide * high).toBeLessThanOrEqual(1);
  await expect(open).toHaveCSS('opacity', '0');
  await expect(inPanel(2)).toHaveCSS('cursor', 'pointer');
  await inPanel(2).click();
  await expect(large).toBeVisible();
  await expect(large.getByText('2 of 2')).toBeVisible();
  // The page behind the large view is out of reach of the mouse and of the keys.
  expect(await page.locator('#root').evaluate((root: HTMLElement) => root.inert)).toBe(true);

  // X's larger file of a picture comes when the zoom needs it, not before.
  const fitted = await width();
  expect(askedLarge()).toBe(false);
  await large.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(width).toBeGreaterThan(fitted * 1.5);
  await expect.poll(askedLarge).toBe(true);
  await large.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(width).toBeLessThan(fitted * 1.1);

  await page.keyboard.press('ArrowLeft');
  await expect(large.getByText('1 of 2')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toBeHidden();
  await expect(post).toBeVisible();

  // The Tab key goes to the gallery, which then has a ring around it, and the Enter key opens the large view.
  const gallery = post.locator('.gallery__panel');
  await expect(gallery).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  await expect(gallery).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(large).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toBeHidden();
  await expect(open).toBeFocused();

  await page.keyboard.press('Enter');
  await large.getByRole('button', { name: 'Close' }).click();
  await expect(large).toBeHidden();

  await inPanel(1).click();
  // A place in the large view that is beside the picture and its controls.
  await large.click({ position: { x: 20, y: 200 } });
  await expect(large).toBeHidden();
  expect(fakeX.mediaRequests.flatMap((request) => request.told)).toEqual([]);
});

test('the pages of the browser talk to X and to the extension only', async ({ fakeX, openDashboard, context, extensionId }) => {
  const elsewhere: string[] = [];
  context.on('request', (request) => {
    const url = request.url();
    const known = [
      `chrome-extension://${extensionId}/`,
      'https://x.com/',
      'https://pbs.twimg.com/',
      'https://video.twimg.com/',
      'https://huggingface.co/',
    ];
    if (!known.some((start) => url.startsWith(start))) elsewhere.push(url);
  });
  fakeX.setPosts(25, ['article', 'link', 'two-photos', 'video']);
  const page = await openDashboard();
  await synced(page, 25);
  await page.getByText('Made-up post 2 about fjord walks').click();
  await page.getByRole('searchbox', { name: 'Search your bookmarks' }).fill('made');
  await expect(page.locator('mark').first()).toBeVisible();
  expect(elsewhere).toEqual([]);
});
