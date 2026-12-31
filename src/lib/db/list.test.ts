import { expect, it } from 'vitest';
import { makeBookmark } from '@/lib/testing/make-post';
import { openLibrary } from './library';
import { countLists, knownIds, listIds, tagOfView, tagView, tagsOfView, viewAfterMerge } from './list';
import { addTag, ensureTag } from './tags';

it('lists the newest bookmark first', async () => {
  const db = openLibrary('10');
  await db.bookmarks.bulkPut([makeBookmark(2), makeBookmark(1), makeBookmark(3)]);
  expect(await listIds(db, 'all')).toEqual(['1', '2', '3']);
});

it('lists only the bookmarks that are no longer on X', async () => {
  const db = openLibrary('11');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2, { onX: 0 }), makeBookmark(3, { onX: 0 })]);
  expect(await listIds(db, 'gone')).toEqual(['2', '3']);
});

it('counts all bookmarks and those that are no longer on X', async () => {
  const db = openLibrary('12');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2, { onX: 0 }), makeBookmark(3)]);
  expect(await countLists(db)).toMatchObject({ all: 3, gone: 1 });
});

it('tells which IDs are bookmarks of the library', async () => {
  const db = openLibrary('13');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2), makeBookmark(3)]);
  expect(await knownIds(db, ['3', '99', '1'])).toEqual(['1', '3']);
  expect(await knownIds(db, [])).toEqual([]);
});

it('lists the bookmarks of a tag, newest bookmark first', async () => {
  const db = openLibrary('14');
  await db.bookmarks.bulkPut([makeBookmark(2), makeBookmark(1), makeBookmark(3)]);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  await addTag(db, ['3', '1'], bread);
  expect(await listIds(db, tagView(bread))).toEqual(['1', '3']);
});

it('lists the bookmarks of any of several tags, each once', async () => {
  const db = openLibrary('18');
  await db.bookmarks.bulkPut([makeBookmark(2), makeBookmark(1), makeBookmark(3), makeBookmark(4)]);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  const pasta = (await ensureTag(db, 'Pasta'))!.id;
  await addTag(db, ['3', '1'], bread);
  await addTag(db, ['4', '3'], pasta);
  expect(await listIds(db, tagView(pasta, bread))).toEqual(['1', '3', '4']);
});

it('lists the bookmarks that have no tag', async () => {
  const db = openLibrary('15');
  await db.bookmarks.bulkPut([makeBookmark(2), makeBookmark(1), makeBookmark(3), makeBookmark(4)]);
  await addTag(db, ['3', '1'], (await ensureTag(db, 'Bread'))!.id);
  expect(await listIds(db, 'untagged')).toEqual(['2', '4']);
});

it('lists and counts the bookmarks that have a note, newest bookmark first', async () => {
  const db = openLibrary('19');
  await db.bookmarks.bulkPut([makeBookmark(3, { note: 'a' }), makeBookmark(2), makeBookmark(1, { note: 'z' })]);
  expect(await listIds(db, 'notes')).toEqual(['1', '3']);
  expect(await countLists(db)).toMatchObject({ all: 3, notes: 2 });
});

it('lists nothing for a tag that is gone', async () => {
  const db = openLibrary('16');
  await db.bookmarks.put(makeBookmark(1));
  expect(await listIds(db, tagView('no-such-tag'))).toEqual([]);
});

it('counts the lists', async () => {
  const db = openLibrary('17');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2), makeBookmark(3, { onX: 0 }), makeBookmark(4)]);
  const a = (await ensureTag(db, 'A'))!.id;
  const b = (await ensureTag(db, 'B'))!.id;
  const empty = (await ensureTag(db, 'Empty'))!.id;
  await addTag(db, ['1', '2'], a);
  await addTag(db, ['2'], b);
  const counts = await countLists(db);
  expect(counts).toMatchObject({ all: 4, gone: 1, untagged: 2 });
  expect([...counts.byTag]).toEqual([
    [a, 2],
    [b, 1],
  ]);
  expect(counts.byTag.get(empty)).toBeUndefined();
});

it('names the list of a tag', () => {
  expect(tagOfView(tagView('x'))).toBe('x');
  expect(tagOfView('all')).toBeNull();
  expect(tagOfView('untagged')).toBeNull();
});

it('names the list of several tags, which is the list of no single one', () => {
  const tags = [
    { id: 'x', name: 'Bread' },
    { id: 'y', name: 'Pasta' },
  ];
  expect(tagsOfView(tagView('y', 'gone', 'x'), tags).map(({ name }) => name)).toEqual(['Pasta', 'Bread']);
  expect(tagOfView(tagView('y', 'x'))).toBeNull();
  expect(tagView()).toBe('all');
  expect(tagsOfView('untagged', tags)).toEqual([]);
});

it('gives the list of a merged tag to the other tag', () => {
  expect(viewAfterMerge(tagView('x'), 'x', 'y')).toBe(tagView('y'));
  expect(viewAfterMerge(tagView('x', 'z', 'y'), 'x', 'y')).toBe(tagView('y', 'z'));
  expect(viewAfterMerge('untagged', 'x', 'y')).toBe('untagged');
});
