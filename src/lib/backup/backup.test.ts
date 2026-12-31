import { expect, it } from 'vitest';
import { removeBookmarks, setNote } from '@/lib/db/edits';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { listIds } from '@/lib/db/list';
import { mainText } from '@/lib/db/main-text';
import { savePage } from '@/lib/db/save-page';
import { addTag, deleteTag, ensureTag, listTags, putAutoTag, removeTag, renameTag } from '@/lib/db/tags';
import type { Tag } from '@/lib/model';
import { makeEntry, makeMedia, makePost } from '@/lib/testing/make-post';
import { tagIdsOf } from '@/lib/testing/tag-ids';
import { exportLibrary, lastExportAt, saveLibraryFile } from './export-library';
import { importLibrary, planImport } from './import-library';
import { type LibraryFile, readLibraryFile } from './library-file';

const NOTHING = { bookmarks: 0, tags: 0, notes: 0, retagged: 0 };
const PICTURE = { url: 'https://pbs.twimg.com/media/made-up.jpg', type: 'image/webp', width: 4, height: 3 };
const BYTES = [0, 1, 2, 250, 251, 255];

const sync = (db: LibraryDb, ns: number[]) =>
  savePage(
    db,
    { entries: ns.map((n) => makeEntry(n, { media: [makeMedia()] })), unavailable: 0, unread: [], uncertain: false, bottomCursor: null },
    { mode: 'quick', cursorAfter: null, now: 5000 },
  );

const read = async (db: LibraryDb): Promise<LibraryFile> => {
  const file = readLibraryFile(await exportLibrary(db, { userId: '42', handle: 'sara' }, 9000));
  if (typeof file === 'string') throw new Error(file);
  return file;
};
const counts = async (db: LibraryDb, file: LibraryFile) => (await planImport(db, file)).counts;

// Bookmarks 1, 2 and 3. Bread is on 1 and, given by Bookd, on 2. Pasta is on 1. 2 has a note. 3 is no longer on X and has a small copy.
async function library(userId: string) {
  const db = openLibrary(userId);
  await sync(db, [1, 2, 3]);
  const bread = (await ensureTag(db, 'Bread', 'bread'))!;
  const pasta = (await ensureTag(db, 'Pasta'))!;
  await addTag(db, ['1'], bread.id);
  await addTag(db, ['1'], pasta.id);
  await putAutoTag(db, ['2'], bread.id);
  await setNote(db, '2', 'Good example');
  await db.bookmarks.update('3', { onX: 0 });
  await db.pictures.bulkPut(['2', '3'].map((bookmarkId) => ({ bookmarkId, n: 0, ...PICTURE, data: new Uint8Array(BYTES).buffer })));
  await db.texts.bulkPut(['2', '3'].map((bookmarkId) => ({ bookmarkId, source: 'ocr:0', text: 'Flour', rev: 2 })));
  return { db, bread, pasta };
}
const bare = ({ id, name, color, word }: Tag) => ({ id, name, color, word });

it('an empty library is the same as the exported one after an import', async () => {
  const { db, bread } = await library('7001');
  const file = await read(db);
  const empty = openLibrary('7002');
  expect(await counts(empty, file)).toEqual({ bookmarks: 3, tags: 2, notes: 1, retagged: 0 });
  expect(await empty.bookmarks.count()).toBe(0);
  expect(await importLibrary(empty, file)).toEqual({ bookmarks: 3, tags: 2, notes: 1, retagged: 0 });

  expect(await empty.bookmarks.toArray()).toEqual(await db.bookmarks.toArray());
  expect((await listTags(empty)).map(bare)).toEqual((await listTags(db)).map(bare));
  expect(await empty.bookmarkTags.toArray()).toEqual(await db.bookmarkTags.toArray());
  expect(await empty.bookmarkTags.get(['2', bread.id])).toEqual({ bookmarkId: '2', tagId: bread.id, auto: true });
  expect(await listIds(empty, 'gone')).toEqual(['3']);
});

it('the search finds imported bookmarks, and Bookd reads them as ones that are not new', async () => {
  const { db } = await library('7003');
  const empty = openLibrary('7004');
  await importLibrary(empty, await read(db));
  expect(await empty.texts.get(['1', 'main'])).toMatchObject({ text: mainText(makePost(1, { media: [makeMedia()] })), rev: 1 });
  expect(await empty.meta.get('textsRev')).toMatchObject({ value: 1 });
  expect(await empty.jobs.get('text:1')).toMatchObject({ state: 'pending', again: true });
  expect(await empty.jobs.get('image:1')).toMatchObject({ state: 'pending' });
});

it('carries what X cannot give again, only for the posts that are no longer on X', async () => {
  const { db } = await library('7005');
  const file = await read(db);
  expect(file.raw.map(({ id }) => id)).toEqual(['3']);
  expect(file.pictures.map(({ bookmarkId }) => bookmarkId)).toEqual(['3']);
  const empty = openLibrary('7006');
  await importLibrary(empty, file);
  expect(await empty.raw.get('3')).toEqual({ id: '3', raw: { madeUp: 3 } });
  const copy = (await empty.pictures.get(['3', 0]))!;
  expect({ ...copy, data: [...new Uint8Array(copy.data)] }).toEqual({ bookmarkId: '3', n: 0, ...PICTURE, data: BYTES });
  expect(await empty.texts.get(['3', 'ocr:0'])).toMatchObject({ text: 'Flour', rev: 1 });
});

it('a second import changes nothing', async () => {
  const { db } = await library('7007');
  const file = await read(db);
  expect(await counts(db, file)).toEqual(NOTHING);
  await setNote(db, '2', 'Read again');
  await importLibrary(db, file);
  expect((await db.bookmarks.get('2'))!.note).toBe('Read again\n\nGood example');
  expect(await counts(db, file)).toEqual(NOTHING);
  expect(await importLibrary(db, file)).toEqual(NOTHING);
  expect((await db.bookmarks.get('2'))!.note).toBe('Read again\n\nGood example');
});

it('a tag that the user took off after the export stays off', async () => {
  const { db, bread, pasta } = await library('7008');
  const file = await read(db);
  await removeTag(db, ['1'], pasta.id);
  await importLibrary(db, file);
  expect(await tagIdsOf(db, '1')).toEqual([bread.id]);
});

it('brings back what the user deleted: a bookmark with its tags, and a whole tag', async () => {
  const { db, bread, pasta } = await library('7009');
  const file = await read(db);
  await removeBookmarks(db, ['2']);
  await deleteTag(db, pasta.id);
  expect(await counts(db, file)).toEqual({ bookmarks: 1, tags: 1, notes: 1, retagged: 1 });
  await importLibrary(db, file);
  expect(await tagIdsOf(db, '2')).toEqual([bread.id]);
  expect((await tagIdsOf(db, '1')).sort()).toEqual([bread.id, pasta.id].sort());
});

it('knows a renamed tag, and a tag with the same name in another library', async () => {
  const { db, bread } = await library('7010');
  const file = await read(db);
  await renameTag(db, bread.id, 'Loaves');
  await importLibrary(db, file);
  expect((await listTags(db)).map(({ name }) => name)).toEqual(['Loaves', 'Pasta']);

  const other = openLibrary('7011');
  await sync(other, [1]);
  const own = (await ensureTag(other, 'BREAD'))!;
  expect(await counts(other, file)).toMatchObject({ bookmarks: 2, tags: 1, retagged: 1 });
  await importLibrary(other, file);
  expect((await listTags(other)).map(({ name }) => name)).toEqual(['BREAD', 'Pasta']);
  expect(await tagIdsOf(other, '1')).toContain(own.id);
});

it('a tag of the user wins over the same tag that Bookd gave', async () => {
  const { db, bread } = await library('7012');
  const file = await read(db);
  await addTag(db, ['2'], bread.id);
  await db.bookmarkTags.put({ bookmarkId: '1', tagId: bread.id, auto: true });
  await importLibrary(db, file);
  expect(await db.bookmarkTags.get(['1', bread.id])).toEqual({ bookmarkId: '1', tagId: bread.id });
  expect(await db.bookmarkTags.get(['2', bread.id])).toEqual({ bookmarkId: '2', tagId: bread.id });
});

it('remembers the tags that the user took off, and the suggestions that the user dropped', async () => {
  const { db, bread, pasta } = await library('7013');
  await removeTag(db, ['1'], pasta.id);
  const suggestion = { name: 'Rye', nameFrom: 'words' as const, bookmarkIds: ['1', '2'] };
  await db.proposals.bulkPut([
    { ...suggestion, id: 'dropped', state: 'dropped' },
    { ...suggestion, id: 'open', state: 'open' },
  ]);
  const other = openLibrary('7014');
  await importLibrary(other, await read(db));
  expect(await other.tagRejections.toArray()).toEqual([{ bookmarkId: '1', tagId: pasta.id }]);
  expect(await other.proposals.toCollection().primaryKeys()).toEqual(['dropped']);

  // The user put the tag there in the other library.
  await addTag(other, ['3'], bread.id);
  await db.tagRejections.put({ bookmarkId: '3', tagId: bread.id });
  await importLibrary(other, await read(db));
  expect(await tagIdsOf(other, '3')).toEqual([bread.id]);
  expect(await other.tagRejections.count()).toBe(1);
});

it('a bookmark that waits for its first read is not new when the file has it', async () => {
  const { db } = await library('7015');
  const file = await read(db);
  const other = openLibrary('7016');
  await sync(other, [1, 2, 8]);
  await other.jobs.update('text:2', { state: 'done' });
  await importLibrary(other, file);
  expect(await other.jobs.get('text:1')).toMatchObject({ state: 'pending', again: true });
  expect(await other.jobs.get('text:2')).not.toHaveProperty('again');
  expect(await other.jobs.get('text:8')).not.toHaveProperty('again');
});

it('says when the library was exported last', async () => {
  const { db } = await library('7017');
  expect(await lastExportAt(db)).toBeNull();
  await saveLibraryFile(db, { userId: '42', handle: 'sara' }, async () => 1, 9000);
  expect(await lastExportAt(db)).toBe(9000);
});
