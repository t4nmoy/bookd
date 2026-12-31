import { expect, it, vi } from 'vitest';
import { makeBookmark } from '@/lib/testing/make-post';
import { tagIdsOf } from '@/lib/testing/tag-ids';
import { type LibraryDb, openLibrary } from './library';
import {
  MOST_AUTO_TAGS,
  TAG_NAME_MAX,
  addAutoTags,
  addTag,
  cleanTagName,
  deleteTag,
  colorTags,
  ensureTag,
  listTags,
  mergeTags,
  moveToTag,
  removeTag,
  renameTag,
  splitTag,
  tagsOf,
} from './tags';

async function library(userId: string, bookmarks: number[] = []): Promise<LibraryDb> {
  const db = openLibrary(userId);
  await db.bookmarks.bulkPut(bookmarks.map((n) => makeBookmark(n)));
  return db;
}

const tag = async (db: LibraryDb, name: string) => (await ensureTag(db, name))!.id;
const pairs = (rows: { bookmarkId: string; tagId: string }[]) => rows.map(({ bookmarkId, tagId }) => `${bookmarkId}:${tagId}`).sort();
const tagged = async (db: LibraryDb) => pairs(await db.bookmarkTags.toArray());
const rejected = async (db: LibraryDb) => pairs(await db.tagRejections.toArray());

it('cleans a tag name', () => {
  expect(cleanTagName('  Design \n systems  ')).toBe('Design systems');
  const long = cleanTagName(`${'a'.repeat(39)} ${'b'.repeat(260)}`);
  expect(long).toBe('a'.repeat(39));
  expect(cleanTagName('x'.repeat(300))).toHaveLength(TAG_NAME_MAX);
  expect(cleanTagName('   ')).toBe('');
  expect(cleanTagName('🍞 Bread')).toBe('🍞 Bread');
  // A cut never leaves half of a surrogate pair.
  expect(cleanTagName('🍞'.repeat(60))).toBe('🍞'.repeat(TAG_NAME_MAX));
});

it('makes one tag for one name, whatever the case', async () => {
  const db = await library('200');
  const first = await ensureTag(db, 'Bread');
  const second = await ensureTag(db, ' bread ');
  expect(second!.id).toBe(first!.id);
  expect(await listTags(db)).toEqual([{ id: first!.id, name: 'Bread', color: 0 }]);
});

it('makes no tag for an empty name', async () => {
  const db = await library('201');
  expect(await ensureTag(db, ' \n ')).toBeNull();
  expect(await listTags(db)).toEqual([]);
});

it('lists the tags by name, without regard to case', async () => {
  const db = await library('202');
  for (const name of ['pasta', 'Bread', 'apples']) await ensureTag(db, name);
  expect((await listTags(db)).map((row) => row.name)).toEqual(['apples', 'Bread', 'pasta']);
});

it('renames a tag and refuses the name of another tag', async () => {
  const db = await library('203');
  const bread = await tag(db, 'Bread');
  await tag(db, 'Pasta');
  expect(await renameTag(db, bread, '  Sourdough ')).toBe('renamed');
  expect((await db.tags.get(bread))!.name).toBe('Sourdough');
  expect(await renameTag(db, bread, 'pasta')).toBe('taken');
  expect((await db.tags.get(bread))!.name).toBe('Sourdough');
  expect(await renameTag(db, bread, '  ')).toBe('empty');
  expect(await renameTag(db, 'no-such-tag', 'Rye')).toBe('gone');
  expect(await renameTag(db, bread, 'SOURDOUGH')).toBe('renamed');
  expect((await db.tags.get(bread))!.name).toBe('SOURDOUGH');
});

it('adds a tag to bookmarks once', async () => {
  const db = await library('204', [1, 2, 3]);
  const bread = await tag(db, 'Bread');
  await addTag(db, ['1', '2'], bread);
  await addTag(db, ['1', '2'], bread);
  expect(await tagged(db)).toEqual([`1:${bread}`, `2:${bread}`]);
  expect(await tagIdsOf(db, '1')).toEqual([bread]);
  expect(await tagIdsOf(db, '3')).toEqual([]);
});

it('adds no tag to a bookmark that is not in the library, and no tag that is gone', async () => {
  const db = await library('205', [1]);
  const bread = await tag(db, 'Bread');
  await addTag(db, ['1', '99'], bread);
  expect(await tagged(db)).toEqual([`1:${bread}`]);
  await addTag(db, ['1'], 'no-such-tag');
  expect(await tagged(db)).toEqual([`1:${bread}`]);
});

it('takes a tag off and remembers it', async () => {
  const db = await library('206', [1, 2]);
  const bread = await tag(db, 'Bread');
  await addTag(db, ['1'], bread);
  await removeTag(db, ['1', '2'], bread);
  expect(await tagged(db)).toEqual([]);
  expect(await rejected(db)).toEqual([`1:${bread}`]);
  await addTag(db, ['1'], bread);
  expect(await rejected(db)).toEqual([]);
});

it('moves bookmarks from one tag to another in one step', async () => {
  const db = await library('207', [1, 2]);
  const a = await tag(db, 'A');
  const b = await tag(db, 'B');
  await addTag(db, ['1', '2'], a);
  await addTag(db, ['2'], b);
  await moveToTag(db, ['1', '2'], a, b);
  expect(await tagged(db)).toEqual([`1:${b}`, `2:${b}`]);
  expect(await rejected(db)).toEqual([`1:${a}`, `2:${a}`]);
});

it('a move to the same tag or to a tag that is gone changes nothing', async () => {
  const db = await library('208', [1]);
  const a = await tag(db, 'A');
  await addTag(db, ['1'], a);
  await moveToTag(db, ['1'], a, a);
  await moveToTag(db, ['1'], a, 'no-such-tag');
  expect(await tagged(db)).toEqual([`1:${a}`]);
  expect(await rejected(db)).toEqual([]);
});

it('deletes a tag and leaves its bookmarks', async () => {
  const db = await library('209', [1, 2]);
  const a = await tag(db, 'A');
  const b = await tag(db, 'B');
  await addTag(db, ['1', '2'], a);
  await addTag(db, ['1', '2'], b);
  await removeTag(db, ['2'], a);
  await removeTag(db, ['2'], b);
  await deleteTag(db, a);
  expect((await listTags(db)).map((row) => row.name)).toEqual(['B']);
  expect(await tagged(db)).toEqual([`1:${b}`]);
  expect(await rejected(db)).toEqual([`2:${b}`]);
  expect(await db.bookmarks.count()).toBe(2);
});

it('merges a tag into another', async () => {
  const db = await library('210', [1, 2, 3, 4]);
  const a = await tag(db, 'A');
  const b = await tag(db, 'B');
  await addTag(db, ['1', '2', '4'], a);
  await addTag(db, ['1', '2', '3'], b);
  // Bookmark 1 lost B by the user's hand, and bookmark 4 lost A.
  await removeTag(db, ['1'], b);
  await removeTag(db, ['4'], a);
  await mergeTags(db, a, b);
  expect((await listTags(db)).map((row) => row.name)).toEqual(['B']);
  expect(await tagged(db)).toEqual([`1:${b}`, `2:${b}`, `3:${b}`]);
  // The tag that bookmark 4 lost is B now.
  expect(await rejected(db)).toEqual([`4:${b}`]);
});

it('a merge into itself or with a tag that is gone changes nothing', async () => {
  const db = await library('211', [1]);
  const a = await tag(db, 'A');
  await addTag(db, ['1'], a);
  await mergeTags(db, a, a);
  await mergeTags(db, a, 'no-such-tag');
  await mergeTags(db, 'no-such-tag', a);
  expect((await listTags(db)).map((row) => row.name)).toEqual(['A']);
  expect(await tagged(db)).toEqual([`1:${a}`]);
});

it('each action takes 5,000 bookmarks in one call', async () => {
  const numbers = Array.from({ length: 5000 }, (_, n) => n + 1);
  const ids = numbers.map(String);
  const db = await library('212', numbers);
  const bread = await tag(db, 'Bread');
  const pasta = await tag(db, 'Pasta');
  await addTag(db, ids, bread);
  expect(await db.bookmarkTags.count()).toBe(5000);
  await moveToTag(db, ids, bread, pasta);
  expect(await db.bookmarkTags.where('tagId').equals(pasta).count()).toBe(5000);
  expect(await db.bookmarkTags.count()).toBe(5000);
  expect(await db.tagRejections.count()).toBe(5000);
  await removeTag(db, ids, pasta);
  expect(await db.bookmarkTags.count()).toBe(0);
  expect(await db.tagRejections.count()).toBe(10000);
  // The test database is slow with this many rows.
}, 20_000);

// In the next two tests the last write of the action fails.
it('a move that fails leaves both tags as they were', async () => {
  const db = await library('213', [1, 2]);
  const a = await tag(db, 'A');
  const b = await tag(db, 'B');
  await addTag(db, ['1', '2'], a);
  vi.spyOn(db.tagRejections, 'bulkDelete').mockRejectedValue(new Error('The disk is full.'));
  await expect(moveToTag(db, ['1', '2'], a, b)).rejects.toThrow('The disk is full.');
  expect(await tagged(db)).toEqual([`1:${a}`, `2:${a}`]);
  expect(await rejected(db)).toEqual([]);
});

it('a merge that fails leaves both tags as they were', async () => {
  const db = await library('214', [1, 2]);
  const a = await tag(db, 'A');
  const b = await tag(db, 'B');
  await addTag(db, ['1', '2'], a);
  // Bookmark 1 lost B by the user's hand.
  await addTag(db, ['1'], b);
  await removeTag(db, ['1'], b);
  vi.spyOn(db.tags, 'delete').mockRejectedValue(new Error('The disk is full.'));
  await expect(mergeTags(db, a, b)).rejects.toThrow('The disk is full.');
  expect((await listTags(db)).map((row) => row.name)).toEqual(['A', 'B']);
  expect(await tagged(db)).toEqual([`1:${a}`, `2:${a}`]);
  expect(await rejected(db)).toEqual([`1:${b}`]);
});

const autoOf = async (db: LibraryDb) =>
  (await db.bookmarkTags.toArray()).map((row) => `${row.bookmarkId}:${row.tagId}:${row.auto === true ? 'auto' : 'user'}`).sort();

it('an automatic tag goes only to a bookmark with no tag', async () => {
  const db = await library('230', [1, 2]);
  const bread = await tag(db, 'Bread');
  const pasta = await tag(db, 'Pasta');
  await addTag(db, ['2'], pasta);
  const got = await addAutoTags(db, [
    { bookmarkId: '1', tagId: bread },
    { bookmarkId: '2', tagId: bread },
  ]);
  expect(got).toBe(1);
  expect(await autoOf(db)).toEqual([`1:${bread}:auto`, `2:${pasta}:user`]);
});

it('an automatic tag stays away from a bookmark that the user took it off', async () => {
  const db = await library('231', [1]);
  const bread = await tag(db, 'Bread');
  await addTag(db, ['1'], bread);
  await removeTag(db, ['1'], bread);
  expect(await addAutoTags(db, [{ bookmarkId: '1', tagId: bread }])).toBe(0);
  expect(await tagged(db)).toEqual([]);
});

it('an automatic tag needs its tag and its bookmark', async () => {
  const db = await library('232', [1]);
  const bread = await tag(db, 'Bread');
  const got = await addAutoTags(db, [
    { bookmarkId: '1', tagId: 'gone' },
    { bookmarkId: '9', tagId: bread },
  ]);
  expect(got).toBe(0);
  expect(await tagged(db)).toEqual([]);
});

it('a bookmark gets three automatic tags at most', async () => {
  const db = await library('233', [1]);
  const ids = [await tag(db, 'A'), await tag(db, 'B'), await tag(db, 'C'), await tag(db, 'D')];
  expect(
    await addAutoTags(
      db,
      ids.map((tagId) => ({ bookmarkId: '1', tagId })),
    ),
  ).toBe(1);
  expect(await tagged(db)).toEqual(pairs(ids.slice(0, MOST_AUTO_TAGS).map((tagId) => ({ bookmarkId: '1', tagId }))));
});

it("a tag that the user adds over an automatic one is the user's", async () => {
  const db = await library('234', [1]);
  const bread = await tag(db, 'Bread');
  await addAutoTags(db, [{ bookmarkId: '1', tagId: bread }]);
  expect(await tagsOf(db, '1')).toEqual([{ bookmarkId: '1', tagId: bread, auto: true }]);
  await addTag(db, ['1'], bread);
  expect(await tagsOf(db, '1')).toEqual([{ bookmarkId: '1', tagId: bread }]);
});

it("a merge keeps the automatic mark only when no row was the user's", async () => {
  const db = await library('235', [1, 2, 3, 4]);
  const bread = await tag(db, 'Bread');
  const loaf = await tag(db, 'Loaf');
  // 1: automatic in Bread only. 2: automatic in both. 3: automatic in Bread, the user's in Loaf. 4: the user's in Bread, automatic in Loaf.
  await db.bookmarkTags.bulkPut([
    { bookmarkId: '1', tagId: bread, auto: true },
    { bookmarkId: '2', tagId: bread, auto: true },
    { bookmarkId: '2', tagId: loaf, auto: true },
    { bookmarkId: '3', tagId: bread, auto: true },
    { bookmarkId: '3', tagId: loaf },
    { bookmarkId: '4', tagId: bread },
    { bookmarkId: '4', tagId: loaf, auto: true },
  ]);
  await mergeTags(db, bread, loaf);
  expect(await autoOf(db)).toEqual([`1:${loaf}:auto`, `2:${loaf}:auto`, `3:${loaf}:user`, `4:${loaf}:user`]);
});

it('a merge carries over what the user took off', async () => {
  const db = await library('236', [1]);
  const ml = await tag(db, 'ML');
  const learning = await tag(db, 'Machine learning');
  await addAutoTags(db, [{ bookmarkId: '1', tagId: ml }]);
  await removeTag(db, ['1'], ml);
  await mergeTags(db, ml, learning);
  expect(await rejected(db)).toEqual([`1:${learning}`]);
  expect(await addAutoTags(db, [{ bookmarkId: '1', tagId: learning }])).toBe(0);
  expect(await tagged(db)).toEqual([]);
});

it('a merge moves no automatic tag onto a bookmark that lost the other tag', async () => {
  const db = await library('237', [1, 2]);
  const ml = await tag(db, 'ML');
  const learning = await tag(db, 'Machine learning');
  await addTag(db, ['1', '2'], learning);
  await removeTag(db, ['1', '2'], learning);
  // 1: Bookd gave it ML. 2: the user gave it ML.
  await addAutoTags(db, [{ bookmarkId: '1', tagId: ml }]);
  await addTag(db, ['2'], ml);
  await mergeTags(db, ml, learning);
  expect(await autoOf(db)).toEqual([`2:${learning}:user`]);
  expect(await rejected(db)).toEqual([`1:${learning}`]);
});

it('a merge leaves the other tag on a bookmark that lost the merged one', async () => {
  const db = await library('238', [1]);
  const ml = await tag(db, 'ML');
  const learning = await tag(db, 'Machine learning');
  await addTag(db, ['1'], ml);
  await addTag(db, ['1'], learning);
  await removeTag(db, ['1'], ml);
  await mergeTags(db, ml, learning);
  expect(await tagged(db)).toEqual([`1:${learning}`]);
  expect(await rejected(db)).toEqual([]);
});

it('a new tag keeps the word that it was made from, and a tag that exists keeps what it had', async () => {
  const db = await library('240');
  const linux = await ensureTag(db, 'linux', 'linux');
  expect(await db.tags.get(linux!.id)).toEqual({ id: linux!.id, name: 'linux', color: 0, word: 'linux' });
  expect(await ensureTag(db, 'Linux')).toEqual(linux);
  expect(await ensureTag(db, 'LINUX', 'other')).toEqual(linux);
  const byHand = await ensureTag(db, 'Bread');
  expect(await ensureTag(db, 'bread', 'bread')).toEqual(byHand);
  expect(await db.tags.get(byHand!.id)).toEqual({ id: byHand!.id, name: 'Bread', color: 1 });
});

const wordsOf = async (db: LibraryDb) => (await listTags(db)).map((row) => `${row.name}:${row.word ?? '-'}`);

it('a split puts the short tags in the place of a tag', async () => {
  const db = await library('241', [1, 2, 3, 4, 5]);
  const long = await tag(db, 'linux infosec cron');
  // Bookd gave the tag to 1 to 4, and the user to 5.
  await db.bookmarkTags.bulkPut([1, 2, 3, 4].map((n) => ({ bookmarkId: String(n), tagId: long, auto: true as const })));
  await addTag(db, ['5'], long);
  // 9 is not in the library, and 5 says the word of the further tag too.
  const main = await splitTag(db, long, { name: 'linux', word: 'linux' }, [
    { name: 'infosec', word: 'infosec', bookmarkIds: ['1', '2', '5', '9'] },
  ]);
  expect(await wordsOf(db)).toEqual(['infosec:infosec', 'linux:linux']);
  const [infosec, linux] = (await listTags(db)).map((row) => row.id) as [string, string];
  expect(main).toBe(linux);
  // The IDs of the tags are random, so the expected rows are sorted as the rows of the library are.
  expect(await autoOf(db)).toEqual(
    [
      `1:${infosec}:auto`,
      `1:${linux}:auto`,
      `2:${infosec}:auto`,
      `2:${linux}:auto`,
      `3:${linux}:auto`,
      `4:${linux}:auto`,
      `5:${infosec}:auto`,
      `5:${linux}:user`,
    ].sort(),
  );
});

it('a split into tags that exist keeps what the user took off', async () => {
  const db = await library('242', [1, 2, 3, 4]);
  const long = await tag(db, 'linux infosec');
  const linux = await tag(db, 'Linux');
  const infosec = await tag(db, 'Infosec');
  await db.bookmarkTags.bulkPut([1, 2, 3].map((n) => ({ bookmarkId: String(n), tagId: long, auto: true as const })));
  // The user has Linux on 4, and took Linux off 2 and Infosec off 3.
  await addTag(db, ['2', '4'], linux);
  await removeTag(db, ['2'], linux);
  await addTag(db, ['3'], infosec);
  await removeTag(db, ['3'], infosec);
  expect(await splitTag(db, long, { name: 'linux', word: 'linux' }, [{ name: 'infosec', word: 'infosec', bookmarkIds: ['1', '3'] }])).toBe(
    linux,
  );
  // The tags that were there keep their names and get no word.
  expect(await wordsOf(db)).toEqual(['Infosec:-', 'Linux:-']);
  expect(await autoOf(db)).toEqual([`1:${infosec}:auto`, `1:${linux}:auto`, `3:${linux}:auto`, `4:${linux}:user`].sort());
  expect(await rejected(db)).toEqual([`2:${linux}`, `3:${infosec}`]);
});

it('a further tag of a split goes only on a bookmark that still has the tag', async () => {
  const db = await library('243', [1, 2, 3]);
  const long = await tag(db, 'linux infosec');
  await addTag(db, ['1', '2'], long);
  // The dialog showed bookmark 3 too. It lost the tag before the user said "Split".
  await splitTag(db, long, { name: 'linux' }, [{ name: 'infosec', word: 'infosec', bookmarkIds: ['1', '3'] }]);
  const [infosec, linux] = (await listTags(db)).map((row) => row.id) as [string, string];
  expect(await tagged(db)).toEqual([`1:${infosec}`, `1:${linux}`, `2:${linux}`].sort());
  expect(await wordsOf(db)).toEqual(['infosec:infosec', 'linux:-']);
});

it('a split with the name of the tag itself keeps the tag and adds the further tags', async () => {
  const db = await library('244', [1, 2]);
  const long = await tag(db, 'Linux');
  await addTag(db, ['1', '2'], long);
  expect(await splitTag(db, long, { name: 'linux', word: 'linux' }, [{ name: 'infosec', word: 'infosec', bookmarkIds: ['2'] }])).toBe(long);
  const infosec = (await listTags(db))[0]!.id;
  expect(await wordsOf(db)).toEqual(['infosec:infosec', 'Linux:-']);
  expect(await autoOf(db)).toEqual([`1:${long}:user`, `2:${infosec}:auto`, `2:${long}:user`].sort());
});

it('a split of a tag that is gone does nothing', async () => {
  const db = await library('245', [1]);
  expect(
    await splitTag(db, 'no-such-tag', { name: 'linux', word: 'linux' }, [{ name: 'infosec', word: 'infosec', bookmarkIds: ['1'] }]),
  ).toBeNull();
  expect(await listTags(db)).toEqual([]);
  expect(await tagged(db)).toEqual([]);
});

it('a split that fails leaves the tag as it was', async () => {
  const db = await library('246', [1, 2]);
  const long = await tag(db, 'linux infosec');
  await addTag(db, ['1', '2'], long);
  vi.spyOn(db.tags, 'delete').mockRejectedValue(new Error('The disk is full.'));
  await expect(
    splitTag(db, long, { name: 'linux', word: 'linux' }, [{ name: 'infosec', word: 'infosec', bookmarkIds: ['1'] }]),
  ).rejects.toThrow('The disk is full.');
  expect((await listTags(db)).map((row) => row.name)).toEqual(['linux infosec']);
  expect(await tagged(db)).toEqual([`1:${long}`, `2:${long}`]);
});

it('a tag that an older version made gets a color, and the others keep theirs', async () => {
  const db = openLibrary('8801');
  const kept = await ensureTag(db, 'Bread');
  await db.tags.bulkPut([
    { id: 'old-1', name: 'Pasta' },
    { id: 'old-2', name: 'Apples' },
  ]);
  await colorTags(db);
  expect(await listTags(db)).toEqual([
    { id: 'old-2', name: 'Apples', color: 1 },
    { ...kept, color: 0 },
    { id: 'old-1', name: 'Pasta', color: 2 },
  ]);
});
