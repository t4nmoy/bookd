import { expect, it } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { dropProposal, leaveProposal, proposalsPage, renameProposal, takeOffProposalTag } from '@/lib/db/proposals';
import { addTag, ensureTag, removeTag, tagsOf } from '@/lib/db/tags';
import { TEXT_MODEL } from '@/lib/embed/model';
import type { Bookmark } from '@/lib/model';
import { TAG_LIMITS } from '@/lib/tags/limits';
import { unit } from '@/lib/tags/vectors';
import type { WordVectors } from '@/lib/tags/words';
import { makeBookmark } from '@/lib/testing/make-post';
import { proposeTags, splitPreview, tagNew, tagUntagged } from './tagging';
import { axis } from './testing';
import { VectorIndex } from './vector-index';

// The axis of a word in these tests. 700 is the axis of the subject of most groups. Every other word is on one shared axis.
const WORD_AXES: Record<string, number> = { linux: 700, sourdough: 700, infosec: 710, cron: 711 };

// A stand-in for the model, with a list of the words that it was asked for.
function fakeWords() {
  const asked: string[] = [];
  const words: WordVectors = async (list) => {
    asked.push(...list);
    return new Map(list.map((word) => [word, axis(WORD_AXES[word] ?? 760)]));
  };
  return { asked, words };
}

const deps = { pause: async () => {}, words: fakeWords().words };
const ids = (...ns: number[]) => ns.map(String);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// A vector along `subject` that leans to an axis of its own: bookmarks with one subject are close, and no two are the same.
function about(subject: number, n: number, lean: number): Float32Array {
  const vector = axis(subject);
  vector[n] = lean;
  return unit(vector);
}

interface Subject {
  axis: number;
  of: number[];
  // These bookmarks say more of their own than the others of the subject.
  loose?: number[];
  // These say much more of their own than of the subject.
  wide?: number[];
}

// What every text of one model shares. With `common`, each vector of a library has this much of it.
const COMMON_AXIS = 767;

// Bookmarks 1 to count; a smaller number is a newer bookmark. Each has a vector that is far from the others, or the vector of its subject.
// `noVector`: these bookmarks are not read yet.
async function library(
  userId: string,
  count: number,
  subjects: Subject[] = [],
  over: Record<number, Partial<Bookmark>> = {},
  noVector: number[] = [],
  common = 0,
): Promise<{ db: LibraryDb; index: VectorIndex }> {
  const db = openLibrary(userId);
  await db.bookmarks.bulkPut(range(1, count).map((n) => makeBookmark(n, over[n])));
  const index = new VectorIndex(TEXT_MODEL.dims);
  const leanOf = (subject: Subject, n: number) => (subject.wide?.includes(n) ? 1.5 : subject.loose?.includes(n) ? 0.3 : 0.1);
  const vectors = new Map(subjects.flatMap((subject) => subject.of.map((n) => [n, about(subject.axis, n, leanOf(subject, n))] as const)));
  for (const n of range(1, count)) {
    if (noVector.includes(n)) continue;
    const vector = vectors.get(n) ?? axis(n);
    vector[COMMON_AXIS] = common;
    index.set(String(n), 'main', unit(vector));
  }
  return { db, index };
}

// Bookmarks 1 to 8 have one subject. 1, 2 and 3 are for a tag made by hand: the others are closer to the subject than those three are.
const BREAD: Subject = { axis: 700, of: range(1, 8), loose: [1, 2, 3] };

const members = async (db: LibraryDb) =>
  (await proposalsPage(db)).proposals.map((row) => [...row.bookmarkIds].sort((a, b) => Number(a) - Number(b)));
const autoTagged = async (db: LibraryDb, tagId: string) =>
  (await db.bookmarkTags.where('tagId').equals(tagId).toArray())
    .filter((row) => row.auto === true)
    .map((row) => row.bookmarkId)
    .sort((a, b) => Number(a) - Number(b));
const bread = async (db: LibraryDb, ns: number[]) => {
  const tag = (await ensureTag(db, 'Bread'))!;
  await addTag(db, ids(...ns), tag.id);
  return tag.id;
};

it('proposes a group of untagged bookmarks that are close', async () => {
  const { db, index } = await library('950', 61, [{ axis: 700, of: range(1, 7) }], {}, [7]);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 1, few: false });
  // Bookmark 7 is not read yet.
  expect(await members(db)).toEqual([ids(...range(1, 6))]);
});

it('takes the average of the library away before it groups', async () => {
  // Every vector has a large part in common, as the vectors of one model have. Without that part taken away, all 60 are "close".
  const { db, index } = await library('964', 60, [{ axis: 700, of: range(1, 6) }], {}, [], 2);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 1, few: false });
  expect(await members(db)).toEqual([ids(...range(1, 6))]);
});

it('takes the average of the library away before it tags', async () => {
  // With the large common part in every vector, the bookmarks of the subject are close to the tag only after it is taken away.
  const { db, index } = await library('966', 60, [BREAD], {}, [], 2);
  const tagId = await bread(db, [1, 2, 3]);
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 5, few: false });
  expect(await autoTagged(db, tagId)).toEqual(ids(4, 5, 6, 7, 8));
});

it('gives no tag to a bookmark that says only what all bookmarks say', async () => {
  const { db, index } = await library('965', 60, [{ axis: 700, of: [1, 2, 3], wide: [1, 2, 3] }], {}, [], 1);
  await bread(db, [1, 2, 3]);
  // Bookmark 30 has little of its own. Before the average is taken away, it is closer to the tag than the tag's own bookmarks are.
  const vague = axis(COMMON_AXIS);
  vague[30] = 0.1;
  index.set('30', 'main', unit(vague));
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 0, few: false });
  expect(await tagsOf(db, '30')).toEqual([]);
});

it('says that a library under 50 bookmarks is too small', async () => {
  const { db, index } = await library('951', 49, [BREAD]);
  const tagId = await bread(db, [1, 2, 3]);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 0, few: 'library' });
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 0, few: 'library' });
  expect(await tagNew(db, index, ['4'], deps)).toBe(0);
  expect(await db.proposals.count()).toBe(0);
  expect(await autoTagged(db, tagId)).toEqual([]);
});

it('leaves bookmarks with a tag out of the proposals', async () => {
  const { db, index } = await library('952', 60, [BREAD]);
  await bread(db, [2, 5]);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 1, few: false });
  expect(await members(db)).toEqual([ids(1, 3, 4, 6, 7, 8)]);
});

it('looks only at the newest bookmarks up to the limit', async () => {
  const { db, index } = await library('953', 60, [
    { axis: 700, of: range(1, 6) },
    { axis: 701, of: range(50, 56) },
  ]);
  expect(await proposeTags(db, index, { ...deps, limits: { ...TAG_LIMITS, mostGrouped: 30 } })).toEqual({ count: 1, few: false });
  expect(await members(db)).toEqual([ids(...range(1, 6))]);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 2, few: false });
  expect(await members(db)).toEqual([ids(...range(50, 56)), ids(...range(1, 6))]);
});

it('leaves out a bookmark in another language or with too few words', async () => {
  const { db, index } = await library('954', 60, [{ axis: 700, of: range(1, 7) }], { 2: { lang: 'no' }, 4: { text: 'lol' } });
  expect(await proposeTags(db, index, deps)).toEqual({ count: 1, few: false });
  expect(await members(db)).toEqual([ids(1, 3, 5, 6, 7)]);
});

const texts = (ns: number[], text: (n: number) => string) => Object.fromEntries(ns.map((n) => [n, { text: text(n) }]));
const sorted = (bookmarkIds: string[]) => [...bookmarkIds].sort((a, b) => Number(a) - Number(b));

it('names a proposal by the word that is nearest to its group', async () => {
  const { db, index } = await library(
    '955',
    60,
    [{ axis: 700, of: range(1, 5) }],
    texts(range(1, 5), (n) => `Sourdough starter feeding, ${n}`),
  );
  await proposeTags(db, index, deps);
  // "sourdough" is the least typical of the three words: other bookmarks of the library have it too.
  const [proposal] = (await proposalsPage(db)).proposals;
  expect(proposal).toMatchObject({ name: 'sourdough', word: 'sourdough', nameFrom: 'words', state: 'open' });
  expect(proposal!.extras).toBeUndefined();
});

it('gives a proposal a further tag for the bookmarks that say a hashtag word', async () => {
  const text = (n: number) => `Linux hardening checklist ${n}${n <= 3 ? ' #infosec' : ''}`;
  const { db, index } = await library('1001', 60, [{ axis: 700, of: range(1, 6) }], texts(range(1, 6), text));
  expect(await proposeTags(db, index, deps)).toEqual({ count: 1, few: false });
  const [proposal] = (await proposalsPage(db)).proposals;
  expect(proposal).toMatchObject({ name: 'linux', word: 'linux' });
  expect(sorted(proposal!.bookmarkIds)).toEqual(ids(...range(1, 6)));
  expect(proposal!.extras).toHaveLength(1);
  expect(proposal!.extras![0]).toMatchObject({ word: 'infosec', name: 'infosec' });
  expect(sorted(proposal!.extras![0]!.bookmarkIds)).toEqual(ids(1, 2, 3));
  // The further tag is in the order of the proposal.
  expect(proposal!.extras![0]!.bookmarkIds).toEqual(proposal!.bookmarkIds.filter((id) => Number(id) <= 3));
});

it('the main tag has no word when few bookmarks of the group say it', async () => {
  const text = (n: number) => (n <= 3 ? `Linux hardening checklist ${n}` : `Hardening checklist for servers ${n}`);
  const { db, index } = await library('1002', 60, [{ axis: 700, of: range(1, 6) }], texts(range(1, 6), text));
  await proposeTags(db, index, deps);
  const [proposal] = (await proposalsPage(db)).proposals;
  expect(proposal!.name).toBe('linux');
  expect(proposal!.word).toBeUndefined();
});

it('reads the hashtags of the whole library, also of bookmarks with a tag', async () => {
  const text = (n: number) => `Linux hardening checklist ${n}${n <= 3 ? ', with infosec notes' : ''}`;
  const group = texts(range(1, 6), text);
  const without = await library('1003', 60, [{ axis: 700, of: range(1, 6) }], group);
  await proposeTags(without.db, without.index, deps);
  expect((await proposalsPage(without.db)).proposals[0]!.extras).toBeUndefined();

  const { db, index } = await library('1004', 60, [{ axis: 700, of: range(1, 6) }], {
    ...group,
    40: { text: 'Read this #infosec thread today' },
  });
  await bread(db, [40]);
  await proposeTags(db, index, deps);
  expect(sorted((await proposalsPage(db)).proposals[0]!.extras![0]!.bookmarkIds)).toEqual(ids(1, 2, 3));
});

it('asks the model only for the words of the groups that it saves', async () => {
  const { db, index } = await library(
    '1005',
    60,
    [
      { axis: 700, of: range(1, 7) },
      { axis: 701, of: range(20, 25) },
    ],
    { ...texts(range(1, 7), (n) => `Linux hardening checklist ${n}`), ...texts(range(20, 25), (n) => `Marathon training plan ${n}`) },
  );
  const model = fakeWords();
  expect(await proposeTags(db, index, { pause: deps.pause, words: model.words, limits: { ...TAG_LIMITS, mostProposals: 1 } })).toEqual({
    count: 1,
    few: false,
  });
  expect(model.asked).toContain('linux');
  expect(model.asked).not.toContain('marathon');
});

it('saves no proposal when the model gives no word vector', async () => {
  const { db, index } = await library(
    '1006',
    60,
    [{ axis: 700, of: range(1, 6) }],
    texts(range(1, 6), (n) => `Linux hardening checklist ${n}`),
  );
  const words: WordVectors = () => Promise.reject(new Error('The model is not loaded.'));
  await expect(proposeTags(db, index, { pause: deps.pause, words })).rejects.toThrow('The model is not loaded.');
  expect(await db.proposals.count()).toBe(0);
});

it('a new run leaves a proposal that the user changed as it is', async () => {
  const text = (n: number) => `Linux hardening checklist ${n}${n <= 3 ? ' #infosec' : ''}`;
  const { db, index } = await library('1030', 60, [{ axis: 700, of: range(1, 8) }], texts(range(1, 8), text));
  await proposeTags(db, index, deps);
  const { id } = (await proposalsPage(db)).proposals[0]!;
  await leaveProposal(db, id, '7');
  await leaveProposal(db, id, '8');
  await takeOffProposalTag(db, id, 'infosec', '2');
  await renameProposal(db, id, 'Hardening');
  const changed = await db.proposals.get(id);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 0, few: false });
  expect(await db.proposals.toArray()).toEqual([changed]);
});

it('chooses the tags of a new group without the bookmarks of a proposal that stays', async () => {
  // 9 to 13 are read after the first run. Four of the five say "Linux": with the eight of the first group it would be 12 of 13.
  const text = (n: number) => (n === 13 ? 'Hardening checklist for servers 13' : `Linux hardening checklist ${n}`);
  const { db, index } = await library('1031', 60, [{ axis: 700, of: range(1, 13) }], texts(range(1, 13), text), range(9, 13));
  await proposeTags(db, index, deps);
  const first = (await proposalsPage(db)).proposals[0]!;
  expect(first).toMatchObject({ name: 'linux', word: 'linux' });
  await leaveProposal(db, first.id, '8');
  for (const n of range(9, 13)) index.set(String(n), 'main', about(700, n, 0.1));
  expect(await proposeTags(db, index, deps)).toEqual({ count: 1, few: false });
  const later = (await proposalsPage(db)).proposals.find((row) => row.id !== first.id)!;
  expect(sorted(later.bookmarkIds)).toEqual(ids(...range(9, 13)));
  expect(later.name).toBe('linux');
  expect(later.word).toBeUndefined();
});

it('does not propose a group again that the user dropped after taking bookmarks out of it', async () => {
  const { db, index } = await library('1032', 60, [{ axis: 700, of: range(1, 8) }]);
  await proposeTags(db, index, deps);
  const { id } = (await proposalsPage(db)).proposals[0]!;
  for (const n of range(4, 8)) await leaveProposal(db, id, String(n));
  await dropProposal(db, id);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 0, few: false });
  expect(await members(db)).toEqual([]);
});

it('pauses while it reads the bookmarks and groups them', async () => {
  const { db, index } = await library('956', 60, [{ axis: 700, of: range(1, 6) }]);
  let pauses = 0;
  await proposeTags(db, index, {
    ...deps,
    pause: async () => {
      pauses += 1;
    },
  });
  expect(pauses).toBeGreaterThan(0);
});

it('tags the untagged bookmarks that are close to a tag, as automatic', async () => {
  const { db, index } = await library('957', 60, [BREAD]);
  const tagId = await bread(db, [1, 2, 3]);
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 5, few: false });
  expect(await autoTagged(db, tagId)).toEqual(ids(4, 5, 6, 7, 8));
  expect(await tagsOf(db, '1')).toEqual([{ bookmarkId: '1', tagId }]);
  expect(await tagsOf(db, '20')).toEqual([]);
});

it('a tag with two bookmarks adds nothing', async () => {
  const { db, index } = await library('958', 60, [BREAD]);
  await bread(db, [1, 2]);
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 0, few: false });
  expect(await db.bookmarkTags.count()).toBe(2);
});

it('a tag whose bookmarks are not read yet adds nothing', async () => {
  const { db, index } = await library('959', 63, [BREAD], {}, [61, 62, 63]);
  await bread(db, [61, 62, 63]);
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 0, few: false });
});

it('does not give back a tag that the user took off', async () => {
  const { db, index } = await library('960', 60, [BREAD]);
  const tagId = await bread(db, [1, 2, 3, 4]);
  await removeTag(db, ['4'], tagId);
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 4, few: false });
  expect(await autoTagged(db, tagId)).toEqual(ids(5, 6, 7, 8));
  expect(await tagsOf(db, '4')).toEqual([]);
});

it('a bookmark with a tag gets no automatic tag', async () => {
  const { db, index } = await library('961', 60, [BREAD]);
  const tagId = await bread(db, [1, 2, 3]);
  const pasta = (await ensureTag(db, 'Pasta'))!.id;
  await addTag(db, ['5'], pasta);
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 4, few: false });
  expect(await autoTagged(db, tagId)).toEqual(ids(4, 6, 7, 8));
});

it('looks only at the given bookmarks after a read', async () => {
  const { db, index } = await library('962', 60, [BREAD]);
  const tagId = await bread(db, [1, 2, 3]);
  // 5 is close to the tag, 20 is not, 99 is not in the library.
  expect(await tagNew(db, index, ['5', '20', '99'], deps)).toBe(1);
  expect(await autoTagged(db, tagId)).toEqual(['5']);
});

it('gives a bookmark every tag that it is close to, three at most', async () => {
  // Four tags by hand for one subject, three bookmarks each. Bookmarks 13 and 14 have the subject and no tag.
  const { db, index } = await library('963', 60, [{ axis: 700, of: range(1, 14), loose: range(1, 12) }]);
  const tagIds: string[] = [];
  for (const [at, name] of ['A', 'B', 'C', 'D'].entries()) {
    const tag = (await ensureTag(db, name))!;
    await addTag(db, ids(...range(at * 3 + 1, at * 3 + 3)), tag.id);
    tagIds.push(tag.id);
  }
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 2, few: false });
  for (const id of ['13', '14']) {
    const rows = await tagsOf(db, id);
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.auto === true && tagIds.includes(row.tagId))).toBe(true);
  }
});

it('says that too few bookmarks are read, when the library is large enough', async () => {
  // 60 bookmarks, and the model has read 11 of them.
  const { db, index } = await library('967', 60, [BREAD], {}, range(12, 60));
  const tagId = await bread(db, [1, 2, 3]);
  expect(await proposeTags(db, index, deps)).toEqual({ count: 0, few: 'unread' });
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 0, few: 'unread' });
  expect(await db.proposals.count()).toBe(0);
  expect(await autoTagged(db, tagId)).toEqual([]);
});

it('gives no automatic tag to a bookmark in another language or with too few words', async () => {
  const { db, index } = await library('968', 60, [BREAD], { 5: { lang: 'no' }, 6: { text: 'lol' } });
  const tagId = await bread(db, [1, 2, 3]);
  // The same for a bookmark that was just read.
  expect(await tagNew(db, index, ['5', '6'], deps)).toBe(0);
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 3, few: false });
  expect(await autoTagged(db, tagId)).toEqual(ids(4, 7, 8));
});

it('a tag with a word goes by itself only to a bookmark that says the word', async () => {
  const text = (n: number) =>
    n === 4
      ? `One agent with strong reliable tools, ${n}`
      : n === 5
        ? `Agents that fail in boring ways, ${n}`
        : `A loop, a model and some tools, ${n}`;
  const { db, index } = await library('1007', 60, [BREAD], texts(range(1, 8), text));
  const tag = (await ensureTag(db, 'agents', 'agents'))!;
  await addTag(db, ids(1, 2, 3), tag.id);
  // 4 to 8 are close to the tag. Only 4 and 5 say its word, one of them in the singular.
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 2, few: false });
  expect(await autoTagged(db, tag.id)).toEqual(ids(4, 5));
  // The same tag with no word goes to all five.
  await db.tags.put({ id: tag.id, name: 'agents' });
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 3, few: false });
  expect(await autoTagged(db, tag.id)).toEqual(ids(4, 5, 6, 7, 8));
});

it('a tag that fails its word leaves its place to the next tag that is close', async () => {
  const { db, index } = await library('1008', 60);
  // Four tags of one subject, three bookmarks each. Bookmark 13 is nearest to the bookmarks of A, then to those of B, C and D.
  const lean = [0.1, 0.2, 0.3, 0.4];
  for (const n of range(1, 12)) index.set(String(n), 'main', about(700, n, lean[Math.floor((n - 1) / 3)]!));
  index.set('13', 'main', about(700, 13, 0.05));
  const names = new Map<string, string>();
  for (const [at, name] of ['A', 'B', 'C', 'D'].entries()) {
    const tag = (await ensureTag(db, name, name === 'A' ? 'zebra' : undefined))!;
    await addTag(db, ids(...range(at * 3 + 1, at * 3 + 3)), tag.id);
    names.set(tag.id, name);
  }
  expect(await tagUntagged(db, index, deps)).toEqual({ count: 1, few: false });
  expect((await tagsOf(db, '13')).map((row) => names.get(row.tagId)).sort()).toEqual(['B', 'C', 'D']);
});

const LINUX_TEXT = (n: number) => `Linux hardening checklist ${n}${n <= 3 ? ' #infosec' : ''}`;

it('shows the short tags that a split of a tag would make', async () => {
  const { db, index } = await library('1009', 60, [{ axis: 700, of: range(1, 6) }], texts(range(1, 6), LINUX_TEXT));
  const tag = (await ensureTag(db, 'linux infosec cron'))!;
  await addTag(db, ids(...range(1, 6)), tag.id);
  expect(await splitPreview(db, index, tag.id, deps)).toEqual({
    main: { name: 'linux', word: 'linux' },
    count: 6,
    extras: [{ name: 'infosec', word: 'infosec', bookmarkIds: ids(1, 2, 3) }],
  });
  // The preview writes nothing.
  expect((await db.tags.toArray()).map((row) => row.name)).toEqual(['linux infosec cron']);
  expect(await db.bookmarkTags.count()).toBe(6);
});

it('a split looks at bookmarks of the tag that are older than the newest ones too', async () => {
  const { db, index } = await library(
    '1010',
    60,
    [{ axis: 700, of: range(50, 55) }],
    texts(range(50, 55), (n) => LINUX_TEXT(n - 49)),
  );
  const tag = (await ensureTag(db, 'linux infosec cron'))!;
  await addTag(db, ids(...range(50, 55)), tag.id);
  const answer = await splitPreview(db, index, tag.id, { ...deps, limits: { ...TAG_LIMITS, mostGrouped: 10 } });
  expect(answer).toMatchObject({ main: { name: 'linux', word: 'linux' }, count: 6 });
  expect(answer!.extras.map((extra) => extra.bookmarkIds)).toEqual([ids(50, 51, 52)]);
});

it('a split reads the hashtags of the other bookmarks of the library too', async () => {
  const text = (n: number) => `Linux hardening checklist ${n}${n <= 3 ? ', with infosec notes' : ''}`;
  const { db, index } = await library('1033', 60, [{ axis: 700, of: range(1, 6) }], {
    ...texts(range(1, 6), text),
    40: { text: 'Read this #infosec thread today' },
  });
  const tag = (await ensureTag(db, 'linux infosec cron'))!;
  await addTag(db, ids(...range(1, 6)), tag.id);
  // No bookmark of the tag writes the word as a hashtag: bookmark 40 does.
  expect((await splitPreview(db, index, tag.id, deps))!.extras.map((extra) => extra.word)).toEqual(['infosec']);
});

it('a split has no tag for bookmarks that share no word, or that are not read', async () => {
  // The texts of 1 to 3 share no word that carries meaning.
  const own = {
    1: { text: 'Tomato plants on the balcony' },
    2: { text: 'A fox in the garden shed' },
    3: { text: 'Ferry canceled by the storm' },
  };
  const { db, index } = await library('1011', 63, [], own, [61, 62, 63]);
  const mixed = (await ensureTag(db, 'things to read'))!;
  await addTag(db, ids(1, 2, 3), mixed.id);
  expect(await splitPreview(db, index, mixed.id, deps)).toEqual({ main: null, count: 3, extras: [] });
  const unread = (await ensureTag(db, 'not read yet'))!;
  await addTag(db, ids(61, 62, 63), unread.id);
  expect(await splitPreview(db, index, unread.id, deps)).toEqual({ main: null, count: 3, extras: [] });
  expect(await splitPreview(db, index, 'no-such-tag', deps)).toBeNull();
});
