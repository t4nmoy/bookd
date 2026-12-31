import { expect, test } from './fixtures';
import { synced } from './helpers';

declare const chrome: any;

test.use({ agreed: false });

test('the whole welcome page can be reached in a low window', async ({ openDashboard }) => {
  const page = await openDashboard();
  await page.setViewportSize({ width: 1280, height: 420 });
  for (const part of [
    page.getByRole('button', { name: 'Agree and load my bookmarks' }),
    page.getByRole('heading', { name: 'Welcome to Bookd' }),
  ]) {
    await part.scrollIntoViewIfNeeded();
    await expect(part).toBeInViewport({ ratio: 0.9 });
  }
});

test('Bookd asks for nothing and keeps nothing before the user agrees', async ({ fakeX, openDashboard, openFakeX, context }) => {
  fakeX.setPosts(5);
  const page = await openDashboard();
  const agree = page.getByRole('button', { name: 'Agree and load my bookmarks' });
  await expect(agree).toBeVisible();
  const x = await openFakeX();
  fakeX.addPost();
  await x.getByRole('button', { name: 'Bookmark a post', exact: true }).click();
  // A new bookmark starts a sync after 5 seconds.
  await page.waitForTimeout(7_000);
  expect(fakeX.ownBookmarks()).toEqual([]);
  expect(fakeX.modelRequests).toEqual([]);
  const kept = () =>
    context
      .serviceWorkers()[0]!
      .evaluate(async () => [
        await chrome.storage.local.get(null),
        await chrome.storage.session.get(null),
        (await indexedDB.databases()).length,
      ]);
  expect(await kept()).toEqual([{}, {}, 0]);
  await x.close();
  await agree.click();
  await synced(page, 6);
  await page.reload();
  await synced(page, 6);
  await expect(agree).toBeHidden();
});
