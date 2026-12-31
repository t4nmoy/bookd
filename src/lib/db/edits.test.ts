import { expect, it, vi } from 'vitest';
import { TEXT_MODEL } from '@/lib/embed/model';
import { finishTextJobs, nextTextJobs } from '@/lib/indexer/jobs';
import { makeBookmark, makeParsedPage } from '@/lib/testing/make-post';
import { tagIdsOf } from '@/lib/testing/tag-ids';
import { NOTE_MAX, removalFacts, removeBookmarks, setNote } from './edits';
import { type LibraryDb, openLibrary } from './library';
import { finishFullSync, savePage, startFullSync } from './save-page';
import { addTag, ensureTag, removeTag } from './tags';

const quick = (now: number) => ({ mode: 'quick', cursorAfter: null, now }) as const;
const vector = () => new Float32Array(TEXT_MODEL.dims).fill(0.05);

async function readByTheModel(db: LibraryDb): Promise<void> {
  const jobs = await nextTextJobs(db, 10);
  await finishTextJobs(
    db,
    jobs.map((job) => ({ job, data: vector() })),
  );
}

// Bookmarks 1 and 2. Each has its vector, a tag, a tag that the user took off, a note, and a small copy of a picture.
async function filled(userId: string) {
  const db = openLibrary(userId);
  await savePage(db, makeParsedPage([1, 2]), quick(1000));
  await readByTheModel(db);
  const kept = (await ensureTag(db, 'Kept'))!.id;
  const taken = (await ensureTag(db, 'Taken'))!.id;
  await addTag(db, ['1', '2'], kept);
  await addTag(db, ['1', '2'], taken);
  await removeTag(db, ['1', '2'], taken);
  await setNote(db, '1', 'note of 1');
  await setNote(db, '2', 'note of 2');
  const picture = { n: 0, url: '', type: 'image/webp', data: new ArrayBuffer(1), width: 1, height: 1 };
  await db.pictures.bulkPut(['1', '2'].map((bookmarkId) => ({ bookmarkId, ...picture })));
  return { db, kept, taken };
}

async function rowsOf(db: LibraryDb, id: string) {
  const of = (rows: { bookmarkId: string }[]) => rows.filter((row) => row.bookmarkId === id).length;
  return {
    bookmarks: await db.bookmarks.where('id').equals(id).count(),
    raw: await db.raw.where('id').equals(id).count(),
    texts: of(await db.texts.toArray()),
    jobs: of(await db.jobs.toArray()),
    vectors: of(await db.vectors.toArray()),
    bookmarkTags: of(await db.bookmarkTags.toArray()),
    tagRejections: of(await db.tagRejections.toArray()),
    pictures: of(await db.pictures.toArray()),
  };
}
const ONE_EACH = { bookmarks: 1, raw: 1, texts: 1, jobs: 1, vectors: 1, bookmarkTags: 1, tagRejections: 1, pictures: 1 };
const NONE = { bookmarks: 0, raw: 0, texts: 0, jobs: 0, vectors: 0, bookmarkTags: 0, tagRejections: 0, pictures: 0 };

it('removes a bookmark with everything that Bookd keeps of it', async () => {
  const { db } = await filled('220');
  expect(await rowsOf(db, '1')).toEqual(ONE_EACH);
  await removeBookmarks(db, ['1', '99']);
  expect(await rowsOf(db, '1')).toEqual(NONE);
  expect(await rowsOf(db, '2')).toEqual(ONE_EACH);
  expect(await db.tags.count()).toBe(2);
});

it('a removed bookmark that a sync brings back is new', async () => {
  const { db } = await filled('221');
  const oldRev = (await db.texts.get(['1', 'main']))!.rev;
  await removeBookmarks(db, ['1']);
  await savePage(db, makeParsedPage([1]), quick(5000));
  expect(await db.bookmarks.get('1')).toMatchObject({ note: '', firstSeenAt: 5000, onX: 1 });
  expect(await tagIdsOf(db, '1')).toEqual([]);
  expect(await rowsOf(db, '1')).toEqual({ ...ONE_EACH, vectors: 0, bookmarkTags: 0, tagRejections: 0, pictures: 0 });
  expect(await db.jobs.get('text:1')).toMatchObject({ state: 'pending', attempts: 0 });
  // A higher rev makes the keyword index of an open dashboard take the text again.
  expect((await db.texts.get(['1', 'main']))!.rev).toBeGreaterThan(oldRev);
});

it('a sync keeps the tags and the note, also of a bookmark that it no longer finds on X', async () => {
  const { db, kept, taken } = await filled('222');
  await savePage(db, makeParsedPage([1, 2]), quick(2000));
  await startFullSync(db, 3000);
  await savePage(db, makeParsedPage([2]), { mode: 'full', cursorAfter: null, now: 4000 });
  expect(await finishFullSync(db, 5000)).toEqual({ markedGone: 1 });
  for (const id of ['1', '2']) {
    expect((await db.bookmarks.get(id))!.note).toBe(`note of ${id}`);
    expect(await tagIdsOf(db, id)).toEqual([kept]);
    expect(await db.tagRejections.get([id, taken])).toBeDefined();
  }
  expect((await db.bookmarks.get('1'))!.onX).toBe(0);
});

it('the reader saves no vector for a bookmark that was removed meanwhile', async () => {
  const db = openLibrary('223');
  await savePage(db, makeParsedPage([1, 2]), quick(1000));
  const jobs = await nextTextJobs(db, 10);
  await removeBookmarks(db, ['1']);
  expect(
    await finishTextJobs(
      db,
      jobs.map((job) => ({ job, data: vector() })),
    ),
  ).toEqual(['2']);
  expect(await rowsOf(db, '1')).toEqual(NONE);
  expect(await rowsOf(db, '2')).toMatchObject({ vectors: 1 });
});

it('says how many of the bookmarks are no longer on X', async () => {
  const db = openLibrary('224');
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2, { onX: 0 }), makeBookmark(3, { onX: 0 })]);
  expect(await removalFacts(db, ['1', '2', '99'])).toEqual({ total: 2, gone: 1 });
  expect(await removalFacts(db, ['99'])).toEqual({ total: 0, gone: 0 });
});

it('saves a note, and makes no bookmark for a note', async () => {
  const db = openLibrary('225');
  await db.bookmarks.put(makeBookmark(1));
  await setNote(db, '1', 'Use this for the redesign.');
  expect((await db.bookmarks.get('1'))!.note).toBe('Use this for the redesign.');
  await setNote(db, '1', 'x'.repeat(NOTE_MAX + 50));
  expect((await db.bookmarks.get('1'))!.note).toHaveLength(NOTE_MAX);
  await setNote(db, '1', ' \n ');
  expect((await db.bookmarks.get('1'))!.note).toBe('');
  await setNote(db, '99', 'for nobody');
  expect(await db.bookmarks.get('99')).toBeUndefined();
});

it('a removal that fails removes nothing', async () => {
  const { db } = await filled('227');
  // The last write of the removal.
  vi.spyOn(db.jobs, 'bulkDelete').mockRejectedValue(new Error('The disk is full.'));
  await expect(removeBookmarks(db, ['1'])).rejects.toThrow('The disk is full.');
  expect(await rowsOf(db, '1')).toEqual(ONE_EACH);
});

it('removes 5,000 bookmarks in one call', async () => {
  const numbers = Array.from({ length: 5000 }, (_, n) => n + 1);
  const ids = numbers.map(String);
  const db = openLibrary('226');
  await savePage(db, makeParsedPage(numbers), quick(1000));
  // Small vectors, written here: the reader takes 16 texts at a time.
  await db.vectors.bulkPut(
    ids.map((bookmarkId) => ({
      bookmarkId,
      source: 'main',
      model: TEXT_MODEL.id,
      index: 'text' as const,
      textRev: 1,
      dims: 1,
      data: new Float32Array(1),
    })),
  );
  const bread = (await ensureTag(db, 'Bread'))!.id;
  await addTag(db, ids, bread);
  await removeTag(db, ids.slice(0, 100), bread);
  expect(await rowsOf(db, '5000')).toEqual({ ...ONE_EACH, tagRejections: 0, pictures: 0 });
  await removeBookmarks(db, ids);
  for (const table of [db.bookmarks, db.raw, db.texts, db.jobs, db.vectors, db.bookmarkTags, db.tagRejections]) {
    expect(await table.count()).toBe(0);
  }
  // The test database is slow with this many rows.
}, 20_000);

it('a removal takes the bookmark out of the proposals', async () => {
  const { db } = await filled('228');
  await db.proposals.bulkPut([
    { id: 'a', name: 'Both', nameFrom: 'words', bookmarkIds: ['1', '2'], state: 'open' },
    { id: 'b', name: 'Only the first', nameFrom: 'words', bookmarkIds: ['1'], state: 'open' },
    { id: 'c', name: 'No', nameFrom: 'words', bookmarkIds: ['2', '1'], state: 'dropped' },
    { id: 'd', name: 'Only the second', nameFrom: 'user', bookmarkIds: ['2'], state: 'open' },
  ]);
  await removeBookmarks(db, ['1']);
  // A proposal with no bookmark left goes away.
  expect((await db.proposals.toArray()).map((row) => `${row.id}: ${row.bookmarkIds.join(',')}`).sort()).toEqual(['a: 2', 'c: 2', 'd: 2']);
  expect(await db.proposals.get('d')).toMatchObject({ name: 'Only the second', nameFrom: 'user', state: 'open' });
});

it('a removal takes the bookmark out of the further tags of a proposal and out of what the user took off', async () => {
  const { db } = await filled('229');
  await db.proposals.bulkPut([
    {
      id: 'a',
      name: 'linux',
      nameFrom: 'words',
      bookmarkIds: ['2'],
      out: ['1', '7'],
      extras: [
        { word: 'infosec', name: 'infosec', bookmarkIds: ['2'], off: ['1'] },
        { word: 'cron', name: 'cron', bookmarkIds: ['1'] },
      ],
      state: 'open',
    },
    { id: 'b', name: 'Bread', nameFrom: 'words', bookmarkIds: ['2'], state: 'open' },
  ]);
  await removeBookmarks(db, ['1']);
  // A further tag with no bookmark left goes away.
  expect(await db.proposals.get('a')).toEqual({
    id: 'a',
    name: 'linux',
    nameFrom: 'words',
    bookmarkIds: ['2'],
    out: ['7'],
    extras: [{ word: 'infosec', name: 'infosec', bookmarkIds: ['2'], off: [] }],
    state: 'open',
  });
  // A proposal of one tag keeps the shape of its row.
  expect(await db.proposals.get('b')).toEqual({ id: 'b', name: 'Bread', nameFrom: 'words', bookmarkIds: ['2'], state: 'open' });
});
