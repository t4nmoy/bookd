import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { exportLibrary } from '@/lib/backup/export-library';
import { setNote } from '@/lib/db/edits';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { addTag, ensureTag, listTags } from '@/lib/db/tags';
import type { ToBackground } from '@/lib/sync/messages';
import { makeBookmark } from '@/lib/testing/make-post';
import { FILE_PROBLEMS, IMPORT_PROBLEM } from './backup-text';
import { SARA, showLibraryDialog } from './testing';

beforeEach(() => fakeBrowser.reset());

// The file of a library with bookmarks 1 and 2, the tag "Bread" on 1 and a note on 2.
async function savedFile(userId: string, account = SARA) {
  const db = openLibrary(userId);
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2)]);
  await addTag(db, ['1'], (await ensureTag(db, 'Bread'))!.id);
  await setNote(db, '2', 'mine');
  return exportLibrary(db, account, Date.now());
}

const open = (db: LibraryDb) => showLibraryDialog(db, { kind: 'import' });
const dialog = () => screen.findByRole('alertdialog', { name: 'Import library' });
const choose = async (content: string) => {
  await dialog();
  await userEvent.upload(
    document.querySelector<HTMLInputElement>('input[type=file]')!,
    new File([content], 'bookd.json', { type: 'application/json' }),
  );
};

it('shows what is new before it changes anything, and then says what it added', async () => {
  const messages: ToBackground[] = [];
  fakeBrowser.runtime.onMessage.addListener((message: ToBackground) => void messages.push(message));
  const db = openLibrary('7111');
  await db.bookmarks.put(makeBookmark(2));
  const t = await open(db);
  await choose(await savedFile('7112'));
  const button = await screen.findByRole('button', { name: 'Import' });
  expect((await dialog()).textContent).toContain('New here: 1 bookmark, 1 tag, and 1 note.');
  expect(await db.bookmarks.count()).toBe(1);

  await userEvent.click(button);
  expect(screen.getByRole('button', { name: 'Importing' })).toHaveProperty('disabled', true);
  await vi.waitFor(async () => expect((await dialog()).textContent).toContain('Added 1 bookmark, 1 tag, and 1 note.'));
  expect(await db.bookmarks.count()).toBe(2);
  expect((await listTags(db)).map(({ name }) => name)).toEqual(['Bread']);
  // The reader of the new texts starts.
  expect(messages).toEqual([{ type: 'index/ensure', userId: SARA.userId }]);
  expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(t.onClose).toHaveBeenCalledOnce();
});

it('says why it cannot read a file, and takes another one', async () => {
  const db = openLibrary('7113');
  await open(db);
  await choose('{"likes": []}');
  await vi.waitFor(async () => expect((await dialog()).textContent).toContain(FILE_PROBLEMS.unreadable));
  await choose('{"app": "bookd", "version": 99}');
  await vi.waitFor(async () => expect((await dialog()).textContent).toContain(FILE_PROBLEMS.newer));
  expect(screen.getByRole('button', { name: 'Choose another file' })).toBeTruthy();
  await choose(await savedFile('7114'));
  expect(await screen.findByRole('button', { name: 'Import' })).toBeTruthy();
});

it('has nothing to import when the library has everything', async () => {
  const content = await savedFile('7115');
  await open(openLibrary('7115'));
  await choose(content);
  await vi.waitFor(async () => expect((await dialog()).textContent).toContain('Your library has everything that is in this file.'));
  expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
});

it('names both accounts for the file of another one', async () => {
  await open(openLibrary('7116'));
  await choose(await savedFile('7117', { userId: '43', handle: 'lee' }));
  await screen.findByRole('button', { name: 'Import' });
  expect((await dialog()).textContent).toMatch(/From @lee.*This library is for @sara/);
});

it('says when the import failed, and leaves the library as it was', async () => {
  const db = openLibrary('7118');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const t = await open(db);
  await choose(await savedFile('7119'));
  const button = await screen.findByRole('button', { name: 'Import' });
  vi.spyOn(db.proposals, 'bulkAdd').mockRejectedValue(new Error('The disk is full.'));
  await userEvent.click(button);
  await vi.waitFor(() => expect(t.onProblem).toHaveBeenLastCalledWith(IMPORT_PROBLEM));
  expect(t.onClose).toHaveBeenCalled();
  expect(await db.bookmarks.count()).toBe(0);
  expect(await db.tags.count()).toBe(0);
});
