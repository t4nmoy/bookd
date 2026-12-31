import type { BrowserContext, Page } from '@playwright/test';
import { LIBRARY_NAME, expect } from './fixtures';

export const line = (page: Page) => page.getByRole('status');

export async function synced(page: Page, count: number, timeout = 30_000) {
  await expect(line(page)).toHaveText('Synced just now', { timeout });
  await expect(page.getByRole('button', { name: `All bookmarks ${count}`, exact: true })).toBeVisible({ timeout });
}

// The card of the first load stands above the list, and the rows move up when it goes.
export const rowsInPlace = (page: Page) => expect(page.locator('.first')).toHaveCount(0, { timeout: 30_000 });

export async function syncEverything(page: Page) {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sync everything' }).click();
}

export async function newTag(page: Page, name: string) {
  await page.getByRole('button', { name: 'New tag', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name of the new tag' }).fill(name);
  await page.keyboard.press('Enter');
  // Bookd cuts a name at 40 characters.
  await expect(page.locator('.sidebar__label').getByText(name.slice(0, 40).trim(), { exact: true })).toBeVisible();
}

export const rowOf = (page: Page, n: number) => page.locator('.row').filter({ hasText: `Made-up post ${n} about` });

export async function tag(page: Page, n: number, name: string) {
  await rowOf(page, n).getByRole('button', { name: 'Tag this bookmark' }).click();
  await page.getByRole('option', { name, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(rowOf(page, n).locator('.tag').getByText(name, { exact: true })).toBeVisible();
}

// Every picture of the library has its text and its small copy.
export const picturesRead = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(
          (name) =>
            new Promise<string[]>((resolve, reject) => {
              const open = indexedDB.open(name);
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const all = open.result.transaction('jobs').objectStore('jobs').getAll();
                all.onsuccess = () => {
                  open.result.close();
                  resolve([...new Set<string>(all.result.filter((job) => job.type === 'image').map((job) => job.state))]);
                };
              };
            }),
          LIBRARY_NAME,
        ),
      { timeout: 60_000 },
    )
    .toEqual(['done']);

// The open post. Without one, its place has the name "No open bookmark".
export const panel = (page: Page) => page.getByRole('complementary', { name: 'Bookmark', exact: true });

// A library as an older version of Bookd made it, with one bookmark that has a note.
// 2: the version before the tags. 3: the version before the proposals; the bookmark has the tag "Old tag", put by the user.
export function makeOldLibrary(context: BrowserContext, version: 2 | 3): Promise<void> {
  return context.serviceWorkers()[0]!.evaluate(
    ({ name, version }) =>
      new Promise<void>((resolve, reject) => {
        // Version n of the library is version 10 × n in the browser's database.
        const open = indexedDB.open(name, version * 10);
        open.onerror = () => reject(open.error);
        open.onupgradeneeded = () => {
          const db = open.result;
          const bookmarks = db.createObjectStore('bookmarks', { keyPath: 'id' });
          bookmarks.createIndex('sortIndex', 'sortIndex');
          bookmarks.createIndex('lastSeenAt', 'lastSeenAt');
          bookmarks.createIndex('[onX+sortIndex]', ['onX', 'sortIndex']);
          db.createObjectStore('raw', { keyPath: 'id' });
          const texts = db.createObjectStore('texts', { keyPath: ['bookmarkId', 'source'] });
          texts.createIndex('bookmarkId', 'bookmarkId');
          texts.createIndex('rev', 'rev');
          const jobs = db.createObjectStore('jobs', { keyPath: 'id' });
          jobs.createIndex('bookmarkId', 'bookmarkId');
          jobs.createIndex('[state+type+order]', ['state', 'type', 'order']);
          db.createObjectStore('sync', { keyPath: 'id' });
          const meta = db.createObjectStore('meta', { keyPath: 'key' });
          db.createObjectStore('vectors', { keyPath: ['bookmarkId', 'source', 'model'] });
          const sortIndex = '00000000000000000001';
          const text = 'A made-up post that an older version saved';
          bookmarks.put({
            id: '777',
            author: { id: 'u9', name: 'Old Author', handle: 'old_author', avatarUrl: '' },
            text,
            createdAt: 1_500_000_000_000,
            lang: 'en',
            quoted: null,
            links: [],
            media: [],
            article: null,
            communityNote: '',
            sortIndex,
            firstSeenAt: 1,
            lastSeenAt: 1,
            onX: 1,
            note: 'A note from before.',
            foldedUnder: null,
          });
          texts.put({ bookmarkId: '777', source: 'main', text, rev: 1 });
          jobs.put({ id: 'text:777', bookmarkId: '777', type: 'text', state: 'pending', attempts: 0, lastError: null, order: sortIndex });
          meta.put({ key: 'textsRev', value: 1 });
          if (version < 3) return;
          db.createObjectStore('tags', { keyPath: 'id' }).put({ id: 'old-tag', name: 'Old tag' });
          for (const store of ['bookmarkTags', 'tagRejections']) {
            const pairs = db.createObjectStore(store, { keyPath: ['bookmarkId', 'tagId'] });
            pairs.createIndex('bookmarkId', 'bookmarkId');
            pairs.createIndex('tagId', 'tagId');
            if (store === 'bookmarkTags') pairs.put({ bookmarkId: '777', tagId: 'old-tag' });
          }
        };
        open.onsuccess = () => {
          open.result.close();
          resolve();
        };
      }),
    { name: LIBRARY_NAME, version },
  );
}

// The page reads it after a reload.
export async function suggest(page: Page, name: string, count: number) {
  await page.evaluate(
    ({ library, name, count }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(library);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const write = open.result.transaction(['bookmarks', 'proposals'], 'readwrite');
          write.oncomplete = () => {
            open.result.close();
            resolve();
          };
          write.onerror = () => reject(write.error);
          write.objectStore('bookmarks').getAllKeys(null, count).onsuccess = (event) => {
            const bookmarkIds = (event.target as IDBRequest<IDBValidKey[]>).result;
            write.objectStore('proposals').put({ id: name, name, nameFrom: 'user', edited: true, state: 'open', extras: [], bookmarkIds });
          };
        };
      }),
    { library: LIBRARY_NAME, name, count },
  );
  await page.reload();
}
