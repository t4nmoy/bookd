import type { Page } from '@playwright/test';
import { TEXT_MODEL, modelPath } from '../src/lib/embed/model';
import { TUNE_POSTS } from '../tools/meaning-posts';
import { LIBRARY_NAME, expect, test } from './fixtures';
import { synced } from './helpers';
import { E2E_POSTS, E2E_QUERIES } from './meaning-posts';

declare const chrome: any;

const modelPaths = TEXT_MODEL.files.map((file) => `/${modelPath(TEXT_MODEL, file)}`).sort();

test('every bookmark gets a vector after a sync', async ({ fakeX, openDashboard, vectorIds }) => {
  fakeX.setPosts(25);
  const page = await openDashboard();
  await synced(page, 25);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(25);
  expect([...new Set(fakeX.modelRequests.map((request) => request.path))].sort()).toEqual(modelPaths);
});

test('a new bookmark gets its vector with the dashboard closed', async ({ fakeX, openDashboard, openFakeX, vectorIds }) => {
  fakeX.setPosts(5);
  const dashboard = await openDashboard();
  await synced(dashboard, 5);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(5);
  const x = await openFakeX();
  await dashboard.close();
  fakeX.addPost();
  await x.getByRole('button', { name: 'Bookmark a post', exact: true }).click();
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(6);
});

const box = (page: Page) => page.getByRole('searchbox', { name: 'Search your bookmarks' });
const rows = (page: Page) => page.locator('.row');

// Waits until every made-up post is in the library and has its vector.
async function library(page: Page, vectorIds: () => Promise<string[]>) {
  await synced(page, E2E_POSTS.length);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(E2E_POSTS.length);
  await expect(page.getByText('Search by meaning', { exact: false })).toHaveCount(0);
}

test('search by meaning finds a post that has none of the words', async ({ fakeX, openDashboard, vectorIds }) => {
  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  await library(page, vectorIds);
  for (const { query, post } of E2E_QUERIES) {
    await box(page).fill(query);
    await expect(rows(page).first()).toContainText(E2E_POSTS[post]!);
    await expect(rows(page).first()).toContainText('Similar meaning');
  }
  await expect(page.locator('mark')).toHaveCount(0);
});

test('a post with the words comes before a post that is only close in meaning', async ({ fakeX, openDashboard, vectorIds }) => {
  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  await library(page, vectorIds);
  await box(page).fill('bread starter');
  await expect(rows(page).nth(0)).toContainText(E2E_POSTS[12]!);
  await expect(rows(page).nth(0).locator('mark').first()).toBeVisible();
  await expect(rows(page).nth(0)).not.toContainText('Similar meaning');
  await expect(rows(page).nth(1)).toContainText(E2E_POSTS[0]!);
  await expect(rows(page).nth(1)).toContainText('Similar meaning');
});

test('in a large library a post that is lost in the crowd of a search is not listed', async ({ fakeX, openDashboard, vectorIds }) => {
  test.setTimeout(120_000);
  fakeX.setTexts(TUNE_POSTS.map((post) => post.text));
  const page = await openDashboard();
  await synced(page, TUNE_POSTS.length, 60_000);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 60_000 }).toBe(TUNE_POSTS.length);
  await expect(page.getByText('Search by meaning', { exact: false })).toHaveCount(0);
  // Twelve posts are over the floor for this search, and the best of them is 0.02 under the score that stands out.
  await box(page).fill('my thoughts on this');
  await expect(page.getByText('No bookmark matches this search.')).toBeVisible();
  await box(page).fill('too many button variants in the component library');
  await expect(rows(page).first()).toContainText('Our design system has 14 kinds of button.');
  await expect(rows(page).first()).toContainText('Similar meaning');
});

test('a search that fits nothing gives no bookmark and no error', async ({ fakeX, openDashboard, vectorIds }) => {
  const errors: string[] = [];
  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  page.on('pageerror', (error) => errors.push(String(error)));
  await library(page, vectorIds);
  await box(page).fill('zxqv plomk');
  await expect(page.getByText('No bookmark matches this search.')).toBeVisible();
  // A query with no two letters or digits is not asked: only the words are searched.
  for (const query of ['(', '!!!', '🙂']) {
    await box(page).fill(query);
    await expect(page.getByText('No bookmark has these words.')).toBeVisible();
  }
  await box(page).fill(`${E2E_POSTS[5]} `.repeat(40));
  await expect(rows(page).first()).toContainText(E2E_POSTS[5]!);
  expect(errors).toEqual([]);
});

test('search by words works while the model cannot load, and search by meaning starts by itself', async ({ fakeX, openDashboard }) => {
  fakeX.modelHostDown = true;
  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  await synced(page, E2E_POSTS.length);
  await expect(page.getByText('Search by meaning is not ready', { exact: false })).toBeVisible({ timeout: 30_000 });
  await box(page).fill('espresso');
  await expect(page.locator('mark').first()).toHaveText('espresso');
  fakeX.modelHostDown = false;
  await page.reload();
  await box(page).fill(E2E_QUERIES[0]!.query);
  await expect(rows(page).first()).toContainText('Similar meaning', { timeout: 30_000 });
});

test('the model comes from Hugging Face with no cookie, and the browser asks for no other host', async ({
  fakeX,
  openDashboard,
  vectorIds,
  context,
}) => {
  // A cookie of the kind that goes with every request that takes cookies along.
  await context.addCookies([{ name: 'made_up_login', value: '1', domain: 'huggingface.co', path: '/', secure: true, sameSite: 'None' }]);
  const visit = await context.newPage();
  await visit.goto('https://huggingface.co/a-visit-by-the-user');
  await visit.close();
  const fromVisit = (request: { path: string }) => request.path === '/a-visit-by-the-user' || request.path === '/favicon.ico';
  // The stand-in sees the cookie when the browser sends it.
  expect(fakeX.modelRequests.find(fromVisit)!.told).toContain('cookie');

  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  await library(page, vectorIds);
  await box(page).fill(E2E_QUERIES[1]!.query);
  await expect(rows(page).first()).toContainText('Similar meaning');
  const fromBookd = fakeX.modelRequests.filter((request) => !fromVisit(request));
  expect(fromBookd.length).toBeGreaterThanOrEqual(4);
  expect([...new Set(fromBookd.map((request) => request.path))].sort()).toEqual(modelPaths);
  expect(fromBookd.every((request) => request.method === 'GET' && !request.told.includes('cookie'))).toBe(true);
  expect(fakeX.strangers).toEqual([]);
});

test('search by meaning works again after the offscreen document went away', async ({ fakeX, openDashboard, vectorIds, context }) => {
  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  await library(page, vectorIds);
  await context.serviceWorkers()[0]!.evaluate(() => chrome.offscreen.closeDocument());
  await box(page).fill(E2E_QUERIES[2]!.query);
  await expect(rows(page).first()).toContainText(E2E_POSTS[E2E_QUERIES[2]!.post]!, { timeout: 30_000 });
  await expect(rows(page).first()).toContainText('Similar meaning');
});

test('the page shows the download of the model, then the reading, then nothing', async ({ fakeX, openDashboard, vectorIds }) => {
  fakeX.slowModel = true;
  fakeX.setPosts(5);
  const page = await openDashboard();
  await expect(page.getByRole('progressbar', { name: 'Get search by meaning (110 MB, once)' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(5);
  await expect(page.getByText('Search by meaning', { exact: false })).toHaveCount(0);
});

test('the page does not say that it downloads when the model comes from the cache of the browser', async ({
  fakeX,
  openDashboard,
  vectorIds,
  context,
}) => {
  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  await library(page, vectorIds);
  const asked = fakeX.modelRequests.length;
  // Every text about the model from here on, also one that is gone before a look at the page.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { meaningLines: string[] }).meaningLines = seen;
    new MutationObserver(() => {
      for (const part of document.querySelectorAll('.syncline__meaning, .first, .notebar')) seen.push(part.textContent ?? '');
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  await context.serviceWorkers()[0]!.evaluate(() => chrome.offscreen.closeDocument());
  await box(page).fill(E2E_QUERIES[3]!.query);
  await expect(rows(page).first()).toContainText('Similar meaning', { timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { meaningLines: string[] }).meaningLines)).toEqual([]);
  expect(fakeX.modelRequests.length).toBe(asked);
});

// The model of the build before this one.
const OLDER = {
  id: 'text:bge-small-en-v1.5:q8:ea104da',
  dims: 384,
  path: '/Xenova/bge-small-en-v1.5/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3/',
};

test('a library with the vectors of an older model gets the vectors of the model in use', async ({
  fakeX,
  openDashboard,
  vectorIds,
  dump,
  context,
}) => {
  fakeX.setPosts(5);
  const page = await openDashboard();
  await synced(page, 5);
  await expect.poll(async () => (await vectorIds()).length, { timeout: 30_000 }).toBe(5);
  await page.evaluate(
    async ({ name, older }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const store = db.transaction('vectors', 'readwrite').objectStore('vectors');
      const rows = await new Promise<{ model: string; dims: number; data: Float32Array }[]>((resolve) => {
        const all = store.getAll();
        all.onsuccess = () => resolve(all.result);
      });
      store.clear();
      for (const row of rows) store.put({ ...row, model: older.id, dims: older.dims, data: new Float32Array(older.dims).fill(0.05) });
      await new Promise<void>((resolve) => {
        store.transaction.oncomplete = () => resolve();
      });
      db.close();
    },
    { name: LIBRARY_NAME, older: OLDER },
  );
  const models = async () => (JSON.parse((await dump(page)).library) as { vectors: { model: string }[] }).vectors.map((row) => row.model);
  expect(await models()).toEqual(Array(5).fill(OLDER.id));
  await context.serviceWorkers()[0]!.evaluate(() => chrome.offscreen.closeDocument());
  await page.reload();
  await expect.poll(models, { timeout: 30_000 }).toEqual(Array(5).fill(TEXT_MODEL.id));
});

test('the files of an older model leave the cache of the browser, and the files of the model in use stay', async ({
  fakeX,
  openDashboard,
  vectorIds,
  context,
}) => {
  fakeX.setTexts(E2E_POSTS);
  const page = await openDashboard();
  await library(page, vectorIds);
  const cached = () =>
    page.evaluate(async () =>
      (await (await caches.open('transformers-cache')).keys()).map((request) => new URL(request.url).pathname).sort(),
    );
  expect(await cached()).toEqual(modelPaths);
  await page.evaluate(async (file) => {
    await (await caches.open('transformers-cache')).put(`https://huggingface.co${file}`, new Response('older'));
  }, `${OLDER.path}onnx/model_quantized.onnx`);
  const asked = fakeX.modelRequests.length;
  await context.serviceWorkers()[0]!.evaluate(() => chrome.offscreen.closeDocument());
  await box(page).fill(E2E_QUERIES[4]!.query);
  await expect(rows(page).first()).toContainText('Similar meaning', { timeout: 30_000 });
  await expect.poll(cached, { timeout: 10_000 }).toEqual(modelPaths);
  expect(fakeX.modelRequests.length).toBe(asked);
});
