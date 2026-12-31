import { expect, it, vi } from 'vitest';
import type { Proposal } from '@/lib/model';
import { makeBookmark } from '@/lib/testing/make-post';
import { type LibraryDb, openLibrary } from './library';
import {
  type NamedGroup,
  acceptAllProposals,
  acceptProposal,
  dropProposal,
  dropProposalTag,
  groupsToSave,
  leaveProposal,
  nameProposal,
  proposalsPage,
  renameProposal,
  restoreProposal,
  saveProposals,
  takeOffProposalTag,
} from './proposals';
import { removeBookmarks } from './edits';
import { addTag, ensureTag, listTags, removeTag, tagsOf } from './tags';

// Bookmarks 1 to count.
async function library(userId: string, count: number): Promise<LibraryDb> {
  const db = openLibrary(userId);
  await db.bookmarks.bulkPut(Array.from({ length: count }, (_, i) => makeBookmark(i + 1)));
  return db;
}

const ids = (...ns: number[]) => ns.map(String);
const group = (name: string, ...ns: number[]) => ({ name, bookmarkIds: ids(...ns) });
const open = async (db: LibraryDb) => (await proposalsPage(db)).proposals;
const shape = (rows: Proposal[]) => rows.map((row) => `${row.name}: ${row.bookmarkIds.join(',')}`);
const save = (db: LibraryDb, ...groups: NamedGroup[]) => saveProposals(db, groups, 15, 2);

it('saves the groups as open proposals, the largest first', async () => {
  const db = await library('260', 6);
  expect(await save(db, group('Small', 1, 2), group('Large', 3, 4, 5))).toBe(2);
  const rows = await open(db);
  expect(shape(rows)).toEqual(['Large: 3,4,5', 'Small: 1,2']);
  expect(rows.every((row) => row.nameFrom === 'words' && row.state === 'open')).toBe(true);
  expect(new Set(rows.map((row) => row.id)).size).toBe(2);
});

it('a new run replaces an open proposal that the user did not change', async () => {
  const db = await library('261', 6);
  await save(db, group('First', 1, 2));
  await save(db, group('Second', 3, 4));
  expect(shape(await open(db))).toEqual(['Second: 3,4']);
  expect(await db.proposals.count()).toBe(1);
});

it('keeps the given number of proposals at most', async () => {
  const db = await library('262', 6);
  expect(await saveProposals(db, [group('A', 1, 2), group('B', 3, 4), group('C', 5, 6)], 2, 2)).toBe(2);
  expect(shape(await open(db))).toEqual(['A: 1,2', 'B: 3,4']);
});

it('leaves out a bookmark that is not in the library, and a group that is then too small', async () => {
  const db = await library('263', 3);
  expect(await save(db, group('Kept', 1, 2, 99), group('Too small', 3, 98, 97))).toBe(1);
  expect(shape(await open(db))).toEqual(['Kept: 1,2']);
});

it('does not propose a dropped group again', async () => {
  const db = await library('264', 8);
  await save(db, group('No', 1, 2, 3, 4));
  await dropProposal(db, (await open(db))[0]!.id);
  expect(await open(db)).toEqual([]);
  // Three of the four bookmarks of the first group were dropped; one of the four of the second.
  expect(await save(db, group('Again', 1, 2, 3, 5), group('Other', 1, 6, 7, 8))).toBe(1);
  expect(shape(await open(db))).toEqual(['Other: 1,6,7,8']);
  // The dropped row stays for the next run.
  expect((await db.proposals.toArray()).map((row) => row.state).sort()).toEqual(['dropped', 'open']);
});

it('accept makes the tag and puts it on the bookmarks as automatic', async () => {
  const db = await library('265', 3);
  await save(db, group('Bread', 1, 2));
  const tagId = await acceptProposal(db, (await open(db))[0]!.id);
  expect(await listTags(db)).toEqual([{ id: tagId, name: 'Bread', color: 0 }]);
  expect(await tagsOf(db, '1')).toEqual([{ bookmarkId: '1', tagId, auto: true }]);
  expect(await tagsOf(db, '2')).toEqual([{ bookmarkId: '2', tagId, auto: true }]);
  expect(await tagsOf(db, '3')).toEqual([]);
  expect(await db.proposals.count()).toBe(0);
});

it("accept into a tag of that name keeps the user's rows and what the user took off", async () => {
  const db = await library('266', 3);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  const pasta = (await ensureTag(db, 'Pasta'))!.id;
  await addTag(db, ['1', '2'], bread);
  await removeTag(db, ['2'], bread);
  await addTag(db, ['3'], pasta);
  await save(db, group('bread', 1, 2, 3));
  expect(await acceptProposal(db, (await open(db))[0]!.id)).toBe(bread);
  expect((await listTags(db)).map((tag) => tag.name)).toEqual(['Bread', 'Pasta']);
  expect(await tagsOf(db, '1')).toEqual([{ bookmarkId: '1', tagId: bread }]);
  expect(await tagsOf(db, '2')).toEqual([]);
  // A bookmark that got another tag by hand meanwhile still gets the tag of the proposal.
  const third = await tagsOf(db, '3');
  expect(third).toHaveLength(2);
  expect(third).toEqual(
    expect.arrayContaining([
      { bookmarkId: '3', tagId: bread, auto: true },
      { bookmarkId: '3', tagId: pasta },
    ]),
  );
});

it('accept of a proposal that is gone does nothing', async () => {
  const db = await library('267', 2);
  expect(await acceptProposal(db, 'gone')).toBeNull();
  await save(db, group('No', 1, 2));
  const { id } = (await open(db))[0]!;
  await dropProposal(db, id);
  expect(await acceptProposal(db, id)).toBeNull();
  expect(await listTags(db)).toEqual([]);
  expect(await db.bookmarkTags.count()).toBe(0);
});

it('accept all makes a tag of every open proposal', async () => {
  const db = await library('268', 6);
  await save(db, group('A', 1, 2, 3), group('B', 4, 5), group('a', 6, 1));
  await acceptAllProposals(db);
  // Two proposals with one name make one tag.
  expect((await listTags(db)).map((tag) => tag.name)).toEqual(['A', 'B']);
  expect(await db.bookmarkTags.count()).toBe(6);
  expect(await db.proposals.count()).toBe(0);
});

it('accept all saves all or nothing', async () => {
  const db = await library('269', 4);
  await save(db, group('A', 1, 2), group('B', 3, 4));
  // The last write for a proposal: it works for the first proposal and fails for the second.
  const real = db.proposals.delete.bind(db.proposals);
  vi.spyOn(db.proposals, 'delete')
    .mockImplementationOnce((key) => real(key))
    .mockRejectedValue(new Error('The disk is full.'));
  await expect(acceptAllProposals(db)).rejects.toThrow('The disk is full.');
  expect(await listTags(db)).toEqual([]);
  expect(await db.bookmarkTags.count()).toBe(0);
  expect(shape(await open(db))).toEqual(['A: 1,2', 'B: 3,4']);
});

it("a new name is the user's, and the model does not replace it", async () => {
  const db = await library('270', 2);
  await save(db, group('rows index table', 1, 2));
  const { id } = (await open(db))[0]!;
  expect(await renameProposal(db, id, '  ')).toBe('empty');
  expect(await renameProposal(db, 'gone', 'Databases')).toBe('gone');
  expect(await renameProposal(db, id, ' Databases ')).toBe('renamed');
  await nameProposal(db, id, 'SQL');
  expect(await open(db)).toMatchObject([{ name: 'Databases', nameFrom: 'user' }]);
});

it('the model names a proposal that has typical words', async () => {
  const db = await library('271', 2);
  await save(db, group('rows index table', 1, 2));
  const { id } = (await open(db))[0]!;
  await nameProposal(db, id, '   ');
  expect(await open(db)).toMatchObject([{ name: 'rows index table', nameFrom: 'words' }]);
  await nameProposal(db, id, 'Databases');
  expect(await open(db)).toMatchObject([{ name: 'Databases', nameFrom: 'model' }]);
  await nameProposal(db, id, 'SQL');
  expect(await open(db)).toMatchObject([{ name: 'Databases', nameFrom: 'model' }]);
});

it('counts the untagged bookmarks outside the proposals', async () => {
  const db = await library('272', 10);
  const bread = (await ensureTag(db, 'Bread'))!.id;
  await addTag(db, ['9', '10'], bread);
  await save(db, group('A', 1, 2, 3), group('B', 3, 4));
  expect((await proposalsPage(db)).outside).toBe(4);
  // A bookmark of a proposal that got a tag by hand is not untagged any more.
  await addTag(db, ['1'], bread);
  expect((await proposalsPage(db)).outside).toBe(4);
  await dropProposal(db, (await open(db))[0]!.id);
  expect((await proposalsPage(db)).outside).toBe(5);
});

it('a group with no name gets a number that no tag has', async () => {
  const db = await library('275', 8);
  await ensureTag(db, 'Group 1');
  await ensureTag(db, 'group 3');
  expect(await save(db, group('', 1, 2, 3), group('Bread', 4, 5), group('', 6, 7), group('', 8))).toBe(3);
  expect(shape(await open(db))).toEqual(['Group 2: 1,2,3', 'Bread: 4,5', 'Group 4: 6,7']);
});

it('a group with no name does not go into the tag of an older group with no name', async () => {
  const db = await library('276', 4);
  await save(db, group('', 1, 2));
  const first = (await open(db))[0]!;
  expect(first.name).toBe('Group 1');
  const older = await acceptProposal(db, first.id);
  await save(db, group('', 3, 4));
  const second = (await open(db))[0]!;
  expect(second.name).toBe('Group 2');
  const newer = await acceptProposal(db, second.id);
  expect(newer).not.toBe(older);
  expect((await tagsOf(db, '3')).map((row) => row.tagId)).toEqual([newer]);
});

// A group of bookmarks 1 to 6 with the main tag "linux" and the further tag "infosec" on 1, 2 and 3.
const LINUX = {
  name: 'linux',
  word: 'linux',
  bookmarkIds: ids(1, 2, 3, 4, 5, 6),
  extras: [{ word: 'infosec', bookmarkIds: ids(1, 2, 3) }],
};
const extrasOf = (row: Proposal) => (row.extras ?? []).map((extra) => `${extra.word}=${extra.name}: ${extra.bookmarkIds.join(',')}`);
const auto = async (db: LibraryDb) =>
  (await db.bookmarkTags.toArray()).map((row) => `${row.bookmarkId}:${row.tagId}:${row.auto === true ? 'auto' : 'user'}`).sort();
const refused = async (db: LibraryDb) => (await db.tagRejections.toArray()).map((row) => `${row.bookmarkId}:${row.tagId}`).sort();

it('says which groups a save would keep', async () => {
  const db = await library('280', 12);
  await save(db, group('No', 1, 2, 3, 4));
  await dropProposal(db, (await open(db))[0]!.id);
  const groups = [group('', 1, 2, 3, 5), group('', 6, 7, 99), group('', 8, 98), group('', 9, 10), group('', 11, 12)];
  // The first was dropped before, the third is too small without the bookmark that is gone, and the run keeps three at most.
  expect(await groupsToSave(db, groups, 3, 2)).toEqual([1, 3, 4]);
  expect(await groupsToSave(db, groups, 2, 2)).toEqual([1, 3]);
  expect(
    await saveProposals(
      db,
      groups.map((one, at) => ({ ...one, name: `G${at}` })),
      3,
      2,
    ),
  ).toBe(3);
  expect(shape(await open(db))).toEqual(['G1: 6,7', 'G3: 9,10', 'G4: 11,12']);
});

it('saves the further tags of a group, with the bookmarks that are in the library', async () => {
  const db = await library('281', 5);
  await save(db, { ...LINUX, extras: [...LINUX.extras, { word: 'cron', bookmarkIds: ids(6) }] });
  const [row] = await open(db);
  expect(row).toMatchObject({ name: 'linux', word: 'linux', nameFrom: 'words', bookmarkIds: ids(1, 2, 3, 4, 5) });
  // Bookmark 6 is not in the library: the further tag for it alone is gone.
  expect(extrasOf(row!)).toEqual(['infosec=infosec: 1,2,3']);
});

it('a group with one tag has no word and no further tag in its row', async () => {
  const db = await library('282', 2);
  await save(db, group('Bread', 1, 2));
  const [row] = await db.proposals.toArray();
  expect(Object.keys(row!).sort()).toEqual(['bookmarkIds', 'id', 'name', 'nameFrom', 'state']);
});

it('accept makes every tag of the proposal, a further tag only on its bookmarks', async () => {
  const db = await library('283', 7);
  await save(db, LINUX);
  const linux = await acceptProposal(db, (await open(db))[0]!.id);
  const tags = await listTags(db);
  expect(tags).toEqual([
    { id: expect.any(String), name: 'infosec', word: 'infosec', color: 1 },
    { id: linux, name: 'linux', word: 'linux', color: 0 },
  ]);
  const infosec = tags[0]!.id;
  // The IDs of the tags are random, so the order of two rows of one bookmark is too.
  expect(await auto(db)).toEqual(
    [...ids(1, 2, 3, 4, 5, 6).map((n) => `${n}:${linux}:auto`), ...ids(1, 2, 3).map((n) => `${n}:${infosec}:auto`)].sort(),
  );
  expect(await db.proposals.count()).toBe(0);
});

it('a main tag whose word few bookmarks say gets no word', async () => {
  const db = await library('284', 3);
  await save(db, { name: 'infosec', bookmarkIds: ids(1, 2, 3) });
  await acceptProposal(db, (await open(db))[0]!.id);
  expect(await db.tags.toArray()).toEqual([{ id: expect.any(String), name: 'infosec', color: 0 }]);
});

it('a further tag with the name of a tag that exists joins it and keeps what the user took off', async () => {
  const db = await library('285', 6);
  const security = (await ensureTag(db, 'Security'))!.id;
  await addTag(db, ['2'], security);
  await removeTag(db, ['2'], security);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  expect(await renameProposal(db, id, ' security ', 'infosec')).toBe('renamed');
  expect(extrasOf((await open(db))[0]!)).toEqual(['infosec=security: 1,2,3']);
  await acceptProposal(db, id);
  expect((await listTags(db)).map((tag) => `${tag.name}:${tag.word ?? '-'}`)).toEqual(['linux:linux', 'Security:-']);
  expect((await auto(db)).filter((row) => row.includes(security))).toEqual([`1:${security}:auto`, `3:${security}:auto`]);
  expect(await refused(db)).toEqual([`2:${security}`]);
});

it('a new name for a further tag leaves the main name as it was', async () => {
  const db = await library('286', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  expect(await renameProposal(db, id, '  ', 'infosec')).toBe('empty');
  expect(await renameProposal(db, id, 'Security', 'no-such-word')).toBe('gone');
  expect(await renameProposal(db, id, 'Security', 'infosec')).toBe('renamed');
  expect(await open(db)).toMatchObject([{ name: 'linux', nameFrom: 'words' }]);
  // The model can still name the main tag, and the further tag keeps its word.
  await nameProposal(db, id, 'Linux tips');
  expect(await open(db)).toMatchObject([{ name: 'Linux tips', nameFrom: 'model', word: 'linux' }]);
  expect(extrasOf((await open(db))[0]!)).toEqual(['infosec=Security: 1,2,3']);
});

it('a further tag with the name of the main tag makes one tag', async () => {
  const db = await library('287', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  await renameProposal(db, id, 'LINUX', 'infosec');
  const linux = await acceptProposal(db, id);
  expect((await listTags(db)).map((tag) => tag.name)).toEqual(['linux']);
  expect(await auto(db)).toEqual(ids(1, 2, 3, 4, 5, 6).map((n) => `${n}:${linux}:auto`));
});

it('leaves a further tag out of the proposal', async () => {
  const db = await library('288', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  await dropProposalTag(db, id, 'no-such-word');
  expect(extrasOf((await open(db))[0]!)).toEqual(['infosec=infosec: 1,2,3']);
  await dropProposalTag(db, id, 'infosec');
  expect(extrasOf((await open(db))[0]!)).toEqual([]);
  await acceptProposal(db, id);
  expect((await listTags(db)).map((tag) => tag.name)).toEqual(['linux']);
  expect(await refused(db)).toEqual([]);
});

it('a tag that the user takes off one bookmark of a proposal stays off', async () => {
  const db = await library('289', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  await takeOffProposalTag(db, id, 'infosec', '2');
  // A bookmark that never had the further tag, and a word that the proposal does not have.
  await takeOffProposalTag(db, id, 'infosec', '5');
  await takeOffProposalTag(db, id, 'no-such-word', '1');
  expect(extrasOf((await open(db))[0]!)).toEqual(['infosec=infosec: 1,3']);
  const linux = await acceptProposal(db, id);
  const infosec = (await listTags(db))[0]!.id;
  expect((await auto(db)).filter((row) => row.includes(infosec))).toEqual([`1:${infosec}:auto`, `3:${infosec}:auto`]);
  expect(await tagsOf(db, '2')).toEqual([{ bookmarkId: '2', tagId: linux, auto: true }]);
  expect(await refused(db)).toEqual([`2:${infosec}`]);
});

it('a further tag with no bookmark left goes away', async () => {
  const db = await library('290', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  for (const bookmarkId of ids(1, 2, 3)) await takeOffProposalTag(db, id, 'infosec', bookmarkId);
  expect((await open(db))[0]!.extras).toEqual([]);
  await acceptProposal(db, id);
  expect((await listTags(db)).map((tag) => tag.name)).toEqual(['linux']);
  expect(await refused(db)).toEqual([]);
});

it('a bookmark that the user takes out of a proposal gets none of its tags, also later', async () => {
  const db = await library('291', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  await leaveProposal(db, id, '2');
  await leaveProposal(db, id, '99');
  const [row] = await open(db);
  expect(shape([row!])).toEqual(['linux: 1,3,4,5,6']);
  expect(extrasOf(row!)).toEqual(['infosec=infosec: 1,3']);
  // The bookmark is untagged and in no proposal now.
  expect((await proposalsPage(db)).outside).toBe(1);
  const linux = await acceptProposal(db, id);
  const infosec = (await listTags(db))[0]!.id;
  expect(await tagsOf(db, '2')).toEqual([]);
  expect(await refused(db)).toEqual([`2:${infosec}`, `2:${linux}`].sort());
});

it('a tag that the user added by hand meanwhile is not marked as taken off', async () => {
  const db = await library('292', 6);
  const linux = (await ensureTag(db, 'linux'))!.id;
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  await leaveProposal(db, id, '2');
  await addTag(db, ['2'], linux);
  await acceptProposal(db, id);
  expect(await tagsOf(db, '2')).toEqual([{ bookmarkId: '2', tagId: linux }]);
  expect((await refused(db)).filter((row) => row.endsWith(linux))).toEqual([]);
});

it('the last bookmark out drops the proposal, and its group is not proposed again', async () => {
  const db = await library('293', 3);
  await save(db, { name: 'linux', word: 'linux', bookmarkIds: ids(1, 2), extras: [{ word: 'infosec', bookmarkIds: ids(1) }] });
  const { id } = (await open(db))[0]!;
  await leaveProposal(db, id, '1');
  await leaveProposal(db, id, '2');
  expect(await open(db)).toEqual([]);
  expect(await db.proposals.toArray()).toEqual([{ id, name: 'linux', nameFrom: 'words', bookmarkIds: ids(1, 2), state: 'dropped' }]);
  expect(await save(db, group('linux', 1, 2))).toBe(0);
  expect(await listTags(db)).toEqual([]);
});

it.each([
  ['a bookmark out', '2951', (db: LibraryDb, id: string) => leaveProposal(db, id, '2')],
  ['a further tag off a bookmark', '2952', (db: LibraryDb, id: string) => takeOffProposalTag(db, id, 'infosec', '2')],
  ['a further tag left out', '2953', (db: LibraryDb, id: string) => dropProposalTag(db, id, 'infosec')],
])('puts a proposal back as it was: %s', async (_what, userId, change) => {
  const db = await library(userId, 6);
  await save(db, LINUX);
  const [was] = await open(db);
  const before = await change(db, was!.id);
  expect(before).toEqual(was);
  expect(await open(db)).not.toEqual([was]);
  await restoreProposal(db, before!);
  expect(await open(db)).toEqual([was]);
  // The same change again has nothing to change.
  await change(db, was!.id);
  expect(await change(db, was!.id)).toBeNull();
});

it('puts back a proposal that lost its last bookmark, with its further tags', async () => {
  const db = await library('2954', 3);
  await save(db, { name: 'linux', word: 'linux', bookmarkIds: ids(1, 2), extras: [{ word: 'infosec', bookmarkIds: ids(2) }] });
  const { id } = (await open(db))[0]!;
  await leaveProposal(db, id, '1');
  const [was] = await open(db);
  await restoreProposal(db, (await leaveProposal(db, id, '2'))!);
  expect(await open(db)).toEqual([was]);
});

it('a proposal that comes back keeps the names that the user gave meanwhile', async () => {
  const db = await library('2955', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  const before = (await leaveProposal(db, id, '2'))!;
  await renameProposal(db, id, 'Hardening');
  await renameProposal(db, id, 'Security', 'infosec');
  await restoreProposal(db, before);
  const [row] = await open(db);
  expect(shape([row!])).toEqual(['Hardening: 1,2,3,4,5,6']);
  expect(row!.nameFrom).toBe('user');
  expect(extrasOf(row!)).toEqual(['infosec=Security: 1,2,3']);
});

it('a bookmark that left the library does not come back into a proposal', async () => {
  const db = await library('2956', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  const before = (await leaveProposal(db, id, '2'))!;
  await removeBookmarks(db, ids(2, 3));
  await restoreProposal(db, before);
  const [row] = await open(db);
  expect(shape([row!])).toEqual(['linux: 1,4,5,6']);
  expect(extrasOf(row!)).toEqual(['infosec=infosec: 1']);
});

it('a proposal that was accepted meanwhile does not come back', async () => {
  const db = await library('2957', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  const before = (await leaveProposal(db, id, '2'))!;
  await acceptProposal(db, id);
  await restoreProposal(db, before);
  expect(await db.proposals.toArray()).toEqual([]);
});

// What the user can change on the card of LINUX.
const CHANGES: [what: string, change: (db: LibraryDb, id: string) => Promise<unknown>][] = [
  ['a name from the user', (db, id) => renameProposal(db, id, 'Hardening')],
  ['a further tag that the user named', (db, id) => renameProposal(db, id, 'Security', 'infosec')],
  ['a further tag left out', (db, id) => dropProposalTag(db, id, 'infosec')],
  ['a further tag taken off a bookmark', (db, id) => takeOffProposalTag(db, id, 'infosec', '2')],
  ['a bookmark taken out', (db, id) => leaveProposal(db, id, '6')],
];
let changedLibrary = 340;

it.each(CHANGES)('a new run leaves a proposal with %s as it is', async (_what, change) => {
  const db = await library(String(changedLibrary++), 9);
  await save(db, LINUX, group('bread', 7, 8, 9));
  const [linux, bread] = await open(db);
  await change(db, linux!.id);
  const changed = await db.proposals.get(linux!.id);
  // The same groups again: only the one that the user did not change is made new.
  expect(await save(db, LINUX, group('bread', 7, 8, 9))).toBe(1);
  const rows = await open(db);
  expect(rows).toHaveLength(2);
  expect(rows.find((row) => row.id === linux!.id)).toEqual(changed);
  expect(rows.some((row) => row.id === bread!.id)).toBe(false);
});

it('a new run gives no bookmark of a proposal that stays to another proposal', async () => {
  const db = await library('346', 12);
  await save(db, LINUX);
  await leaveProposal(db, (await open(db))[0]!.id, '6');
  // Bookmark 5 is in the proposal that stays, and the user took 6 out of it.
  const cron = { name: 'cron', bookmarkIds: ids(5, 6, 7, 8, 9), extras: [{ word: 'jobs', bookmarkIds: ids(5, 6, 7) }] };
  expect(await save(db, cron, group('small', 4, 6, 10))).toBe(1);
  const rows = await open(db);
  expect(shape(rows)).toEqual(['linux: 1,2,3,4,5', 'cron: 7,8,9']);
  expect(extrasOf(rows[1]!)).toEqual(['jobs=jobs: 7']);
});

it('a proposal that stays counts for the number of proposals', async () => {
  const db = await library('347', 12);
  await save(db, LINUX);
  await renameProposal(db, (await open(db))[0]!.id, 'Hardening');
  const groups = [group('A', 7, 8), group('B', 9, 10), group('C', 11, 12)];
  expect(await groupsToSave(db, groups, 2, 2)).toEqual([0]);
  expect(await saveProposals(db, groups, 2, 2)).toBe(1);
  expect(shape(await open(db))).toEqual(['Hardening: 1,2,3,4,5,6', 'A: 7,8']);
});

it('a group with no name does not take the number of a proposal that stays', async () => {
  const db = await library('348', 6);
  await save(db, group('', 1, 2, 3));
  await leaveProposal(db, (await open(db))[0]!.id, '3');
  await save(db, group('', 4, 5));
  expect(shape(await open(db))).toEqual(['Group 1: 1,2', 'Group 2: 4,5']);
});

it('a dropped proposal counts the bookmarks that the user took out of it', async () => {
  const db = await library('349', 8);
  const all = group('linux', 1, 2, 3, 4, 5, 6, 7, 8);
  await save(db, all);
  const { id } = (await open(db))[0]!;
  for (const bookmarkId of ids(4, 5, 6, 7, 8)) await leaveProposal(db, id, bookmarkId);
  await dropProposal(db, id);
  expect(await save(db, all)).toBe(0);
  expect(await open(db)).toEqual([]);
});

it('accept of a proposal with further tags saves all or nothing', async () => {
  const db = await library('294', 6);
  await save(db, LINUX);
  const { id } = (await open(db))[0]!;
  await leaveProposal(db, id, '6');
  vi.spyOn(db.proposals, 'delete').mockRejectedValue(new Error('The disk is full.'));
  await expect(acceptProposal(db, id)).rejects.toThrow('The disk is full.');
  expect(await listTags(db)).toEqual([]);
  expect(await db.bookmarkTags.count()).toBe(0);
  expect(await refused(db)).toEqual([]);
  expect(await open(db)).toHaveLength(1);
});

it('a proposal of the version before has one tag', async () => {
  const db = await library('295', 2);
  await db.proposals.put({ id: 'old', name: 'index postgres query', nameFrom: 'words', bookmarkIds: ids(1, 2), state: 'open' });
  await leaveProposal(db, 'old', '2');
  expect(await db.proposals.get('old')).toMatchObject({ bookmarkIds: ['1'], out: ['2'] });
  const tagId = await acceptProposal(db, 'old');
  expect(await db.tags.toArray()).toEqual([{ id: tagId, name: 'index postgres query', color: 0 }]);
  expect(await auto(db)).toEqual([`1:${tagId}:auto`]);
});
