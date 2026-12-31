import { expect, it } from 'vitest';
import { removeBookmarks } from '@/lib/db/edits';
import { openLibrary } from '@/lib/db/library';
import { savePage } from '@/lib/db/save-page';
import { PICTURE_MODEL, TEXT_MODEL } from '@/lib/embed/model';
import type { ParsedEntry, Post } from '@/lib/model';
import { makeEntry, makeMedia } from '@/lib/testing/make-post';
import { type ReadPicture, countImageJobs, finishImageJob, nextImageJob } from './image-jobs';
import { failJob, requeueOtherModels } from './jobs';

const quick = { mode: 'quick', cursorAfter: null, now: 1 } as const;
const pageOf = (entries: ParsedEntry[]) => ({ entries, unavailable: 0, unread: [], uncertain: false, bottomCursor: null });
const address = (name: string) => `https://pbs.twimg.com/media/${name}.jpg`;
const withPictures = (...names: string[]): Partial<Post> => ({ media: names.map((name) => ({ ...makeMedia(), url: address(name) })) });
const vector = () => new Float32Array(TEXT_MODEL.dims).fill(0.05);
const copy = () => ({ type: 'image/webp', data: new Uint8Array([1, 2]).buffer, width: 400, height: 300 });
const read = (n: number, name: string, over: Partial<ReadPicture> = {}): ReadPicture => ({
  n,
  url: address(name),
  text: `Words of ${name}`,
  vector: null,
  copy: copy(),
  ...over,
});

it('gives the newest bookmark with pictures first', async () => {
  const db = openLibrary('9600');
  await savePage(db, pageOf([makeEntry(3, withPictures('C')), makeEntry(1), makeEntry(2, withPictures('A', 'B'))]), quick);
  expect(await countImageJobs(db)).toBe(2);
  const job = await nextImageJob(db);
  expect(job).toMatchObject({ id: 'image:2', bookmarkId: '2', urls: [address('A'), address('B')] });
  expect((await nextImageJob(db, new Set(['image:2'])))!.id).toBe('image:3');
});

it('saves the words, the vector and the small copy of each picture', async () => {
  const db = openLibrary('9601');
  await savePage(db, pageOf([makeEntry(1, withPictures('A', 'B', 'C'))]), quick);
  const before = (await db.meta.get('textsRev'))!.value;
  const job = (await nextImageJob(db))!;
  expect(await finishImageJob(db, job, [read(0, 'A', { vector: vector() }), read(1, 'B', { text: '' })])).toBe(true);
  expect(await countImageJobs(db)).toBe(0);
  const texts = (await db.texts.toArray()).filter((row) => row.source !== 'main');
  // The third picture is gone from X: nothing is kept of it.
  expect(texts).toEqual([{ bookmarkId: '1', source: 'ocr:0', text: 'Words of A', rev: before + 1 }]);
  expect((await db.meta.get('textsRev'))!.value).toBe(before + 1);
  expect((await db.vectors.toArray()).map(({ source, model, index }) => ({ source, model, index }))).toEqual([
    { source: 'ocr:0', model: TEXT_MODEL.id, index: 'text' },
  ]);
  expect((await db.pictures.toArray()).map(({ n, url, width }) => ({ n, url, width }))).toEqual([
    { n: 0, url: address('A'), width: 400 },
    { n: 1, url: address('B'), width: 400 },
  ]);
});

it('does not read a saved picture again, and takes away what is left of an older one', async () => {
  const db = openLibrary('9602');
  await savePage(db, pageOf([makeEntry(1, withPictures('A', 'B'))]), quick);
  await finishImageJob(db, (await nextImageJob(db))!, [read(0, 'A'), read(1, 'B', { vector: vector() })]);
  await savePage(db, pageOf([makeEntry(1, withPictures('A'))]), quick);
  const job = (await nextImageJob(db))!;
  expect(job.kept).toEqual(new Map([[0, 'Words of A']]));
  await finishImageJob(db, job, [read(0, 'A', { copy: null })]);
  expect(await db.pictures.count()).toBe(1);
  expect(await db.vectors.count()).toBe(0);
  // An empty text and not a missing row: the search index hears only about rows.
  expect((await db.texts.get(['1', 'ocr:1']))!.text).toBe('');
});

it('makes no job for a bookmark whose pictures did not change', async () => {
  const db = openLibrary('9603');
  await savePage(db, pageOf([makeEntry(1, withPictures('A'))]), quick);
  await finishImageJob(db, (await nextImageJob(db))!, [read(0, 'A')]);
  await savePage(db, pageOf([makeEntry(1, { ...withPictures('A'), text: 'Other words' })]), quick);
  expect(await countImageJobs(db)).toBe(0);
});

it('saves nothing for a bookmark that was removed or got other pictures meanwhile', async () => {
  const db = openLibrary('9604');
  await savePage(db, pageOf([makeEntry(1, withPictures('A')), makeEntry(2, withPictures('B'))]), quick);
  const first = (await nextImageJob(db))!;
  await savePage(db, pageOf([makeEntry(1, withPictures('New'))]), quick);
  expect(await finishImageJob(db, first, [read(0, 'A')])).toBe(false);
  expect((await nextImageJob(db))!.urls).toEqual([address('New')]);
  const second = (await nextImageJob(db, new Set(['image:1'])))!;
  await removeBookmarks(db, ['2']);
  expect(await finishImageJob(db, second, [read(0, 'B')])).toBe(false);
  expect(await db.pictures.count()).toBe(0);
  expect(await db.jobs.get('image:2')).toBeUndefined();
});

it('gives up on a job after four tries', async () => {
  const db = openLibrary('9605');
  await savePage(db, pageOf([makeEntry(1, withPictures('A'))]), quick);
  for (let tries = 1; tries <= 3; tries += 1) await failJob(db, 'image:1', 'broken');
  expect(await countImageJobs(db)).toBe(1);
  await failJob(db, 'image:1', 'broken');
  expect(await countImageJobs(db)).toBe(0);
  expect((await db.jobs.get('image:1'))!.state).toBe('failed');
});

it('makes the vectors of picture texts again after a change of the text model', async () => {
  const db = openLibrary('9606');
  await savePage(db, pageOf([makeEntry(1, withPictures('A'))]), quick);
  await finishImageJob(db, (await nextImageJob(db))!, [read(0, 'A', { vector: vector() })]);
  const row = (await db.vectors.get(['1', 'ocr:0', TEXT_MODEL.id]))!;
  await db.vectors.clear();
  await db.vectors.put({ ...row, model: 'text:older' });
  await db.jobs.update('text:1', { state: 'done' });
  expect(await requeueOtherModels(db)).toBe(1);
  expect((await nextImageJob(db))!.kept).toEqual(new Map([[0, 'Words of A']]));
  expect((await db.jobs.get('text:1'))!.state).toBe('done');
});

it('takes away what the model saw in a picture that changed or is gone', async () => {
  const db = openLibrary('9606');
  await savePage(db, pageOf([makeEntry(1, withPictures('A', 'B', 'C'))]), quick);
  await finishImageJob(db, (await nextImageJob(db))!, [read(0, 'A'), read(1, 'B'), read(2, 'C')]);
  const seen = {
    model: PICTURE_MODEL.id,
    index: 'image' as const,
    textRev: 0,
    dims: PICTURE_MODEL.dims,
    data: new Float32Array(PICTURE_MODEL.dims),
  };
  await db.vectors.bulkPut([0, 1, 2].map((n) => ({ bookmarkId: '1', source: `ocr:${n}`, ...seen })));
  await savePage(db, pageOf([makeEntry(1, withPictures('A', 'New'))]), quick);
  await finishImageJob(db, (await nextImageJob(db))!, [read(0, 'A', { copy: null }), read(1, 'New')]);
  expect((await db.vectors.toArray()).map((row) => row.source)).toEqual(['ocr:0']);
});
