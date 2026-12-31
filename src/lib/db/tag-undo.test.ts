import { beforeEach, expect, it } from 'vitest';
import { makeBookmark } from '@/lib/testing/make-post';
import { type LibraryDb, openLibrary } from './library';
import { restoreTags, tagsBefore } from './tag-undo';
import { addAutoTags, addTag, deleteTag, ensureTag, moveToTag, removeTag, tagsOf } from './tags';

let db: LibraryDb;
let user = 9000;
let bread: string;
let pasta: string;

beforeEach(async () => {
  db = openLibrary(String(user++));
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2)]);
  bread = (await ensureTag(db, 'Bread'))!.id;
  pasta = (await ensureTag(db, 'Pasta'))!.id;
});

const all = async () => ({ tags: await db.bookmarkTags.toArray(), refused: await db.tagRejections.toArray() });

it('puts back what an add, a removal and a move changed', async () => {
  await addTag(db, ['1'], bread);
  const start = await all();
  for (const change of [
    () => addTag(db, ['1', '2'], pasta),
    () => removeTag(db, ['1', '2'], bread),
    () => moveToTag(db, ['1'], bread, pasta),
  ]) {
    const before = await tagsBefore(db, ['1', '2'], [bread, pasta]);
    await change();
    expect(await all()).not.toEqual(start);
    await restoreTags(db, before);
    expect(await all()).toEqual(start);
  }
});

it('an automatic tag comes back as an automatic tag', async () => {
  await addAutoTags(db, [{ bookmarkId: '1', tagId: bread }]);
  const before = await tagsBefore(db, ['1'], [bread]);
  await removeTag(db, ['1'], bread);
  await restoreTags(db, before);
  expect(await tagsOf(db, '1')).toEqual([{ bookmarkId: '1', tagId: bread, auto: true }]);
  expect(await db.tagRejections.count()).toBe(0);
});

it('a tag that the user had taken off counts as taken off again', async () => {
  await addTag(db, ['1'], bread);
  await removeTag(db, ['1'], bread);
  const before = await tagsBefore(db, ['1'], [bread]);
  await addTag(db, ['1'], bread);
  await restoreTags(db, before);
  expect(await db.tagRejections.toArray()).toEqual([{ bookmarkId: '1', tagId: bread }]);
});

it('leaves the other tags of the bookmark as they are now', async () => {
  const before = await tagsBefore(db, ['1'], [bread]);
  await addTag(db, ['1'], bread);
  await addTag(db, ['1'], pasta);
  await restoreTags(db, before);
  expect((await tagsOf(db, '1')).map((row) => row.tagId)).toEqual([pasta]);
});

it('brings back no row for a tag or a bookmark that is gone', async () => {
  await addTag(db, ['1', '2'], bread);
  await addTag(db, ['1', '2'], pasta);
  const before = await tagsBefore(db, ['1', '2'], [bread, pasta]);
  await removeTag(db, ['1', '2'], bread);
  await removeTag(db, ['1', '2'], pasta);
  await deleteTag(db, bread);
  await db.bookmarks.delete('2');
  await restoreTags(db, before);
  expect(await db.bookmarkTags.toArray()).toEqual([{ bookmarkId: '1', tagId: pasta }]);
  expect((await db.tagRejections.toArray()).filter((row) => row.tagId === bread)).toEqual([]);
});
