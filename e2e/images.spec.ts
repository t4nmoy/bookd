import type { Page } from '@playwright/test';
import { MODELS, PICTURE_MODEL, modelPath } from '../src/lib/embed/model';
import { expect, test } from './fixtures';
import { panel, picturesRead, synced } from './helpers';

declare const chrome: any;

// The post with a photo is bookmark 1. Its picture says "Raise your prices" and more.
const PICTURE = 'MadeUp1x0';
const box = (page: Page) => page.getByRole('searchbox');
const rows = (page: Page) => page.locator('.row');
const way = (page: Page, name: string) => page.getByRole('menuitemcheckbox', { name });

test('finds a post by the words in its picture, and by their meaning, while the user wants it', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3, ['plain', 'photo']);
  fakeX.pictures.set(PICTURE, 'words');
  const page = await openDashboard();
  await synced(page, 3);
  await picturesRead(page);

  await box(page).fill('founders charge');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator('.row__reason')).toHaveText('Text in the picture');
  await expect(rows(page).locator('.row__found mark')).toHaveText(['founders', 'charge']);
  await box(page).fill('asking clients for a higher fee');
  await expect(rows(page).locator('.row__why')).toHaveText('Similar meaning, in the text of a picture');

  await box(page).fill('founders charge');
  await page.getByRole('button', { name: 'Search in', exact: true }).click();
  await way(page, 'Text in pictures').click();
  await expect(rows(page)).toHaveCount(0);
  await page.reload();
  await box(page).fill('founders charge');
  await expect(page.getByText('No bookmark matches this search.')).toBeVisible();
  await page.getByRole('button', { name: 'Search in (some are off)' }).click();
  await way(page, 'Text in pictures').click();
  await expect(rows(page)).toHaveCount(1);
});

test('searches only the text in pictures when the user turns the other ways off', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(3, ['plain', 'photo']);
  fakeX.pictures.set(PICTURE, 'words');
  const page = await openDashboard();
  await synced(page, 3);
  await picturesRead(page);

  await box(page).fill('postgres');
  await expect(rows(page).first()).toContainText('postgres');
  await page.getByRole('button', { name: 'Search in', exact: true }).click();
  await way(page, 'Words in the post').click();
  await way(page, 'Similar meaning').click();
  await expect(way(page, 'Text in pictures')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByText('No picture has these words.')).toBeVisible();
  await page.reload();
  await box(page).fill('founders charge');
  await expect(rows(page)).toHaveCount(1);
  await box(page).fill('postgres');
  await expect(page.getByText('No picture has these words.')).toBeVisible();
});

test('asks X once for each picture that it reads, and says nothing about who asks', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(2, ['plain', 'two-photos']);
  const page = await openDashboard();
  await synced(page, 2);
  await picturesRead(page);
  const read = fakeX.mediaRequests.filter((request) => request.size === 'medium');
  expect(read.map((request) => request.address).sort()).toEqual(['pbs.twimg.com/media/MadeUp1x0', 'pbs.twimg.com/media/MadeUp1x1']);
  expect(fakeX.mediaRequests.flatMap((request) => request.told)).toEqual([]);
  expect(fakeX.strangers).toEqual([]);
});

test('keeps a small copy of a picture for the day when X no longer has it', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(2, ['plain', 'photo']);
  fakeX.pictures.set(PICTURE, 'words');
  const page = await openDashboard();
  await synced(page, 2);
  await picturesRead(page);
  fakeX.pictures.set(PICTURE, 'gone');
  await page.reload();
  const inRow = rows(page).nth(1).locator('.thumb img');
  await expect(inRow).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => inRow.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([400, 225]);
  await rows(page).nth(1).click();
  await expect(panel(page).locator('.gallery img').first()).toHaveAttribute('src', /^blob:/);
});

test('finds a post by what its picture shows, after the user turns that on', async ({ fakeX, openDashboard, context }) => {
  fakeX.setPosts(4, ['plain', 'photo', 'photo']);
  fakeX.pictures.set(PICTURE, 'chart');
  fakeX.pictures.set('MadeUp2x0', 'words');
  const page = await openDashboard();
  await synced(page, 4);
  await picturesRead(page);
  const filesOf = (model: (typeof MODELS)[number]) => model.files.map((file) => `/${modelPath(model, file)}`);
  const asked = () => [...new Set(fakeX.modelRequests.map((request) => request.path))].sort();

  await box(page).fill('a bar chart');
  await expect(page.getByText('No bookmark matches this search.')).toBeVisible();
  expect(asked().filter((path) => filesOf(PICTURE_MODEL).includes(path))).toEqual([]);
  await page.getByRole('button', { name: 'Search in', exact: true }).click();
  await expect(way(page, 'What pictures show')).toHaveAccessibleDescription(/Downloads 154 MB, once/);
  await way(page, 'What pictures show').click();
  await expect(rows(page)).toHaveCount(1, { timeout: 30_000 });
  await expect(rows(page).locator('.row__why')).toHaveText('Similar picture');
  await expect(rows(page).locator('.thumb')).toHaveCount(1);
  expect(asked()).toEqual(MODELS.flatMap(filesOf).sort());
  expect(fakeX.strangers).toEqual([]);

  // The files stay in the cache of the browser, beside those of the other model.
  const before = fakeX.modelRequests.length;
  await context.serviceWorkers()[0]!.evaluate(() => chrome.offscreen.closeDocument());
  await page.reload();
  await box(page).fill('a bar chart');
  await expect(rows(page).locator('.row__why')).toHaveText('Similar picture', { timeout: 30_000 });
  expect(fakeX.modelRequests.length).toBe(before);
  await page.getByRole('button', { name: 'Search in', exact: true }).click();
  await way(page, 'What pictures show').click();
  await expect(rows(page)).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Search in', exact: true }).click();
  await expect(way(page, 'What pictures show')).not.toBeChecked();
  await expect(way(page, 'What pictures show')).toHaveAccessibleDescription('"a red car" finds photos of red cars');
});

test('says how far the download of the model that sees pictures is', async ({ fakeX, openDashboard }) => {
  fakeX.setPosts(2, ['photo']);
  const page = await openDashboard();
  await synced(page, 2);
  await picturesRead(page);
  fakeX.slowModel = true;
  await page.getByRole('button', { name: 'Search in', exact: true }).click();
  await way(page, 'What pictures show').click();
  await expect(page.getByText(/^What pictures show: downloading the model \(154 MB\), \d+%\.$/)).toBeVisible();
  await expect(page.getByText(/^What pictures show:/)).toHaveCount(0, { timeout: 30_000 });
});
