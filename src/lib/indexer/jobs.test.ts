import { expect, it } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { savePage } from '@/lib/db/save-page';
import { TEXT_MODEL } from '@/lib/embed/model';
import type { ParsedEntry, ParsedPage } from '@/lib/model';
import { makeEntry, makeParsedPage } from '@/lib/testing/make-post';
import { countTextJobs, failJob, finishTextJobs, nextTextJobs, requeueOtherModels } from './jobs';

const quick = { mode: 'quick', cursorAfter: null, now: 1 } as const;
const pageOf = (entries: ParsedEntry[]): ParsedPage => ({ entries, unavailable: 0, unread: [], uncertain: false, bottomCursor: null });
const vector = (chunks = 1) => new Float32Array(TEXT_MODEL.dims * chunks).fill(0.05);

it('lists the pending text jobs, newest bookmark first, with the text for the model', async () => {
  const db = openLibrary('910');
  await savePage(db, makeParsedPage([3, 1, 2]), quick);
  const jobs = await nextTextJobs(db, 2);
  expect(jobs.map((job) => job.id)).toEqual(['text:1', 'text:2']);
  expect(jobs[0]).toMatchObject({ bookmarkId: '1', text: 'Post 1 about postgres indexes\nAuthor 1 @author1' });
  expect((await nextTextJobs(db, 2, new Set(['text:1']))).map((job) => job.id)).toEqual(['text:2', 'text:3']);
});

it('saves the vectors and marks the jobs done', async () => {
  const db = openLibrary('911');
  await savePage(db, makeParsedPage([1, 2]), quick);
  const [first, second] = await nextTextJobs(db, 2);
  expect(
    await finishTextJobs(db, [
      { job: first!, data: vector(2) },
      { job: second!, data: null },
    ]),
  ).toEqual(['1', '2']);
  expect(await countTextJobs(db)).toEqual({ pending: 0, failed: 0 });
  const rows = await db.vectors.toArray();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ bookmarkId: '1', source: 'main', model: TEXT_MODEL.id, index: 'text', dims: 768, textRev: first!.rev });
  expect(rows[0]!.data).toHaveLength(2 * 768);
});

it('leaves a job pending when its text changed while it was embedded', async () => {
  const db = openLibrary('912');
  await savePage(db, makeParsedPage([1]), quick);
  const [job] = await nextTextJobs(db, 1);
  await savePage(db, pageOf([makeEntry(1, { text: 'Changed words' })]), { ...quick, now: 2 });
  expect(await finishTextJobs(db, [{ job: job!, data: vector() }])).toEqual([]);
  expect(await db.vectors.count()).toBe(0);
  expect(await countTextJobs(db)).toEqual({ pending: 1, failed: 0 });
});

it('gives up on a job after four failed tries', async () => {
  const db = openLibrary('913');
  await savePage(db, makeParsedPage([1]), quick);
  for (const attempts of [1, 2, 3]) expect(await failJob(db, 'text:1', 'broken')).toEqual({ state: 'pending', attempts });
  expect(await failJob(db, 'text:1', 'broken')).toEqual({ state: 'failed', attempts: 4 });
  expect(await nextTextJobs(db, 5)).toEqual([]);
  expect(await countTextJobs(db)).toEqual({ pending: 0, failed: 1 });
  expect((await db.jobs.get('text:1'))?.lastError).toBe('broken');
});

it('makes the vectors of an older text model again', async () => {
  const db = openLibrary('914');
  await savePage(db, makeParsedPage([1, 2]), quick);
  await finishTextJobs(
    db,
    (await nextTextJobs(db, 2)).map((job) => ({ job, data: vector() })),
  );
  const row = (await db.vectors.get(['1', 'main', TEXT_MODEL.id]))!;
  await db.vectors.delete(['1', 'main', TEXT_MODEL.id]);
  await db.vectors.bulkPut([
    { ...row, model: 'text:older' },
    { ...row, source: 'image:0', model: 'image:clip', index: 'image' },
  ]);
  expect(await requeueOtherModels(db)).toBe(1);
  expect((await db.vectors.toCollection().primaryKeys()).map((key) => key[2]).sort()).toEqual(['image:clip', TEXT_MODEL.id]);
  expect((await nextTextJobs(db, 5)).map((job) => job.id)).toEqual(['text:1']);
});

it('drops a job whose text is gone', async () => {
  const db = openLibrary('915');
  await savePage(db, makeParsedPage([1, 2]), quick);
  await db.texts.delete(['1', 'main']);
  expect((await nextTextJobs(db, 5)).map((job) => job.id)).toEqual(['text:2']);
  expect(await db.jobs.get('text:1')).toBeUndefined();
});
