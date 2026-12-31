import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { LIBRARY_NAME, expect, test } from './fixtures';
import { newTag, panel, picturesRead, rowOf, rowsInPlace, syncEverything, synced, tag } from './helpers';

const dialog = (page: Page) => page.getByRole('alertdialog');
const goneList = (page: Page) => page.getByRole('navigation').getByText('No longer on X');

async function choose(page: Page, name: 'Export library' | 'Import library') {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name }).click();
  await expect(page.getByRole('alertdialog', { name })).toBeVisible();
}

async function chooseFile(page: Page, content: string) {
  const window = page.waitForEvent('filechooser');
  await dialog(page)
    .getByRole('button', { name: /^Choose/ })
    .click();
  await (await window).setFiles({ name: 'bookd.json', mimeType: 'application/json', buffer: Buffer.from(content) });
}

// The library as on a new computer.
async function emptyLibrary(page: Page) {
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const change = db.transaction(db.objectStoreNames, 'readwrite');
          for (const store of db.objectStoreNames) change.objectStore(store).clear();
          change.oncomplete = () => {
            db.close();
            resolve();
          };
          change.onerror = () => reject(change.error);
        };
      }),
    LIBRARY_NAME,
  );
  await page.reload();
}

test('a file takes the tags, the notes and the posts that are gone from X to another computer', async ({ fakeX, openDashboard, dump }) => {
  fakeX.setPosts(4, ['photo', 'photo']);
  const page = await openDashboard();
  await synced(page, 4);
  await rowsInPlace(page);
  await newTag(page, 'Bread');
  await tag(page, 1, 'Bread');
  await rowOf(page, 2).locator('.row__open').click();
  await panel(page).getByRole('textbox', { name: 'Your note' }).fill('Read this again.');
  await picturesRead(page);
  fakeX.removePost(1);
  fakeX.pictures.set('MadeUp1x0', 'gone');
  await syncEverything(page);
  await expect(goneList(page)).toBeVisible({ timeout: 30_000 });

  await choose(page, 'Export library');
  await expect(dialog(page)).toContainText('4 bookmarks, 1 tag, and 1 note.');
  await expect(dialog(page)).toContainText('Last export: never.');
  const saved = page.waitForEvent('download');
  await dialog(page).getByRole('button', { name: 'Save file' }).click();
  const content = await readFile(await (await saved).path(), 'utf8');
  await expect(dialog(page)).toHaveCount(0);
  for (const secret of Object.values(fakeX.secrets)) expect(content).not.toContain(secret);

  await emptyLibrary(page);
  await synced(page, 3);
  await expect(goneList(page)).toHaveCount(0);
  await choose(page, 'Import library');
  await chooseFile(page, '{"likes": []}');
  await expect(dialog(page)).toContainText('This file is not from Bookd');
  await chooseFile(page, content);
  await expect(dialog(page)).toContainText('New here: 1 bookmark, 1 tag, and 1 note.');
  await dialog(page).getByRole('button', { name: 'Import' }).click();
  await expect(dialog(page)).toContainText('Added 1 bookmark, 1 tag, and 1 note.');
  await dialog(page).getByRole('button', { name: 'Close' }).click();

  await synced(page, 4);
  await rowOf(page, 2).locator('.row__open').click();
  await expect(panel(page).getByRole('textbox', { name: 'Your note' })).toHaveValue('Read this again.');
  await page.getByRole('searchbox', { name: 'Search your bookmarks' }).fill('Made-up post 1');
  await expect(rowOf(page, 1).locator('.tag')).toHaveText('Bread');
  await page.getByRole('searchbox', { name: 'Search your bookmarks' }).fill('');
  await goneList(page).click();
  // X no longer has the picture: this is the small copy from the file.
  await expect(rowOf(page, 1).locator('.thumb img')).toHaveAttribute('src', /^blob:/);
  await picturesRead(page);

  const before = (await dump(page)).library;
  await choose(page, 'Import library');
  await chooseFile(page, content);
  await expect(dialog(page)).toContainText('Your library has everything that is in this file.');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  expect((await dump(page)).library).toBe(before);
  expect(fakeX.strangers).toEqual([]);
});

test.describe('with a screen reader', () => {
  test.use({ screenReader: true });

  test('the dialogs of the menu "More" hide the page behind them', async ({ fakeX, openDashboard }) => {
    fakeX.setPosts(3);
    const page = await openDashboard();
    const shownAgain: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('Blocked aria-hidden')) shownAgain.push(message.text());
    });
    await synced(page, 3);
    await rowsInPlace(page);
    for (const name of ['Export library', 'Import library'] as const) {
      await choose(page, name);
      await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'More', exact: true })).toBeFocused();
    }
    expect(shownAgain).toEqual([]);
  });
});
