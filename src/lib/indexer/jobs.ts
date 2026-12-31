import Dexie from 'dexie';
import type { LibraryDb } from '@/lib/db/library';
import { meaningText } from '@/lib/db/main-text';
import { TEXT_MODEL } from '@/lib/embed/model';
import type { VectorRow } from '@/lib/model';

// The first try and three more.
export const JOB_ATTEMPTS = 4;
const ERROR_CHARS = 300;

export interface TextJob {
  id: string;
  bookmarkId: string;
  // What the model reads.
  text: string;
  // The rev of the text row of the bookmark at the time of the read.
  rev: number;
  // An older model read this text before.
  again: boolean;
}

// data null: this text gets no vector.
export interface Embedded {
  job: TextJob;
  data: Float32Array | null;
}

const textJobs = (db: LibraryDb, state: 'pending' | 'failed') =>
  db.jobs.where('[state+type+order]').between([state, 'text', Dexie.minKey], [state, 'text', Dexie.maxKey]);

// The pending text jobs, newest bookmark first, without the IDs in `skip`.
export function nextTextJobs(db: LibraryDb, limit: number, skip: ReadonlySet<string> = new Set()): Promise<TextJob[]> {
  return db.transaction('rw', [db.jobs, db.texts, db.bookmarks], async () => {
    const jobs = await textJobs(db, 'pending')
      .reverse()
      .filter((job) => !skip.has(job.id))
      .limit(limit)
      .toArray();
    const texts = await db.texts.bulkGet(jobs.map((job): [string, string] => [job.bookmarkId, 'main']));
    const bookmarks = await db.bookmarks.bulkGet(jobs.map((job) => job.bookmarkId));
    const ready: TextJob[] = [];
    const leftOver: string[] = [];
    jobs.forEach((job, i) => {
      const row = texts[i];
      const bookmark = bookmarks[i];
      if (row && bookmark)
        ready.push({ id: job.id, bookmarkId: job.bookmarkId, text: meaningText(bookmark), rev: row.rev, again: job.again === true });
      else leftOver.push(job.id);
    });
    // The bookmark of such a job is gone, so nothing is left to embed.
    if (leftOver.length > 0) await db.jobs.bulkDelete(leftOver);
    return ready;
  });
}

// Returns the IDs of the bookmarks whose jobs are now done.
export function finishTextJobs(db: LibraryDb, embedded: Embedded[]): Promise<string[]> {
  return db.transaction('rw', [db.texts, db.vectors, db.jobs], async () => {
    const texts = await db.texts.bulkGet(embedded.map(({ job }): [string, string] => [job.bookmarkId, 'main']));
    // A text that changed meanwhile has a new pending job. Its old vectors must not count as done.
    const current = embedded.filter(({ job }, i) => texts[i]?.rev === job.rev);
    const rows = current.flatMap(({ job, data }): VectorRow[] =>
      data === null
        ? []
        : [
            {
              bookmarkId: job.bookmarkId,
              source: 'main',
              model: TEXT_MODEL.id,
              index: 'text',
              textRev: job.rev,
              dims: TEXT_MODEL.dims,
              data,
            },
          ],
    );
    if (rows.length > 0) await db.vectors.bulkPut(rows);
    const without = current.filter(({ data }) => data === null);
    if (without.length > 0) {
      await db.vectors.bulkDelete(without.map(({ job }): [string, string, string] => [job.bookmarkId, 'main', TEXT_MODEL.id]));
    }
    await db.jobs
      .where('id')
      .anyOf(current.map(({ job }) => job.id))
      .modify((row) => {
        row.state = 'done';
        row.lastError = null;
        delete row.again;
      });
    return current.map(({ job }) => job.bookmarkId);
  });
}

export function failJob(db: LibraryDb, id: string, error: string): Promise<{ state: 'pending' | 'failed'; attempts: number }> {
  return db.transaction('rw', db.jobs, async () => {
    const job = await db.jobs.get(id);
    if (!job) return { state: 'failed' as const, attempts: JOB_ATTEMPTS };
    const attempts = job.attempts + 1;
    const state = attempts >= JOB_ATTEMPTS ? ('failed' as const) : ('pending' as const);
    await db.jobs.update(id, { attempts, state, lastError: error.slice(0, ERROR_CHARS) });
    return { state, attempts };
  });
}

export async function countTextJobs(db: LibraryDb): Promise<{ pending: number; failed: number }> {
  const [pending, failed] = await Promise.all([textJobs(db, 'pending').count(), textJobs(db, 'failed').count()]);
  return { pending, failed };
}

// After a change of the text model: removes the vectors of the older model and makes their jobs pending again.
// Returns how many rows of vectors it removed.
export function requeueOtherModels(db: LibraryDb): Promise<number> {
  return db.transaction('rw', [db.vectors, db.jobs], async () => {
    const keys = await db.vectors.toCollection().primaryKeys();
    const older = keys.filter(([, , model]) => model.startsWith('text:') && model !== TEXT_MODEL.id);
    if (older.length === 0) return 0;
    await db.vectors.bulkDelete(older);
    await db.jobs
      .where('id')
      .anyOf([...new Set(older.filter(([, source]) => source === 'main').map(([bookmarkId]) => `text:${bookmarkId}`))])
      .modify({ state: 'pending', attempts: 0, lastError: null, again: true });
    await db.jobs
      .where('id')
      .anyOf([...new Set(older.filter(([, source]) => source !== 'main').map(([bookmarkId]) => `image:${bookmarkId}`))])
      .modify({ state: 'pending', attempts: 0, lastError: null });
    return older.length;
  });
}
