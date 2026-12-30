import { expect, it, vi } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { savePage } from '@/lib/db/save-page';
import { TEXT_MODEL } from '@/lib/embed/model';
import type { ParsedEntry, ParsedPage } from '@/lib/model';
import { makeEntry, makeParsedPage } from '@/lib/testing/make-post';
import { countTextJobs } from './jobs';
import { type DrainDeps, drainTextJobs } from './runner';
import { axis } from './testing';

const quick = { mode: 'quick', cursorAfter: null, now: 1 } as const;
const pageOf = (entries: ParsedEntry[]): ParsedPage => ({ entries, unavailable: 0, unread: [], uncertain: false, bottomCursor: null });
const numbers = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

function setup(over: Partial<DrainDeps> = {}) {
  const embedded: string[] = [];
  const saved: string[] = [];
  const slept: number[] = [];
  let clock = 0;
  const deps: DrainDeps = {
    embedPassage: async (text) => {
      embedded.push(text);
      return axis(0);
    },
    onSaved: (rows) => {
      saved.push(...rows.map((row) => `${row.bookmarkId}:${row.data ? 'vector' : 'none'}`));
    },
    shouldStop: () => false,
    now: () => clock,
    sleep: async (ms) => {
      slept.push(ms);
      clock += ms;
    },
    ...over,
  };
  return { deps, embedded, saved, slept };
}

it('embeds every pending text, newest bookmark first', async () => {
  const db = openLibrary('930');
  await savePage(db, makeParsedPage(numbers(20)), quick);
  const t = setup();
  expect(await drainTextJobs(db, t.deps)).toBe('done');
  expect(t.embedded).toHaveLength(20);
  expect(t.embedded[0]).toContain('Post 1 about');
  expect(await db.vectors.count()).toBe(20);
  expect(await countTextJobs(db)).toEqual({ pending: 0, failed: 0 });
  expect(t.saved).toHaveLength(20);
});

it('gives no vector to a text that the model has no chunk for, and reads a post in another language', async () => {
  const db = openLibrary('931');
  await savePage(db, pageOf([makeEntry(1), makeEntry(2, { lang: 'ja' }), makeEntry(3)]), quick);
  const t = setup({ embedPassage: async (text) => (text.includes('Post 3 about') ? new Float32Array(0) : axis(0)) });
  expect(await drainTextJobs(db, t.deps)).toBe('done');
  expect(t.saved).toEqual(['1:vector', '2:vector', '3:none']);
  expect(await countTextJobs(db)).toEqual({ pending: 0, failed: 0 });
});

it('tries a text that fails three more times, each after a longer wait', async () => {
  const db = openLibrary('932');
  await savePage(db, makeParsedPage([1, 2, 3]), quick);
  const t = setup({
    embedPassage: async (text) => {
      if (text.includes('Post 2 about')) throw new Error('odd text');
      return axis(0);
    },
  });
  expect(await drainTextJobs(db, t.deps)).toBe('done');
  expect(t.slept).toEqual([5_000, 30_000, 120_000]);
  expect(await db.jobs.get('text:2')).toMatchObject({ state: 'failed', attempts: 4 });
  expect(await db.vectors.count()).toBe(2);
});

it('stops when the model fails for a plain text too, and counts no try', async () => {
  const db = openLibrary('933');
  await savePage(db, makeParsedPage([1, 2, 3]), quick);
  const t = setup({
    embedPassage: async () => {
      throw new Error('the worker is gone');
    },
  });
  expect(await drainTextJobs(db, t.deps)).toBe('broken');
  expect((await db.jobs.toArray()).map((job) => [job.state, job.attempts])).toEqual([
    ['pending', 0],
    ['pending', 0],
    ['pending', 0],
  ]);
});

it('saves its work and stops when it is told to', async () => {
  const db = openLibrary('934');
  await savePage(db, makeParsedPage(numbers(20)), quick);
  const t = setup();
  t.deps.shouldStop = () => t.embedded.length >= 3;
  expect(await drainTextJobs(db, t.deps)).toBe('stopped');
  expect(await db.vectors.count()).toBe(3);
  expect(await countTextJobs(db)).toEqual({ pending: 17, failed: 0 });
});

it('stops when the disk is full', async () => {
  const db = openLibrary('935');
  await savePage(db, makeParsedPage([1, 2]), quick);
  vi.spyOn(db.vectors, 'bulkPut').mockRejectedValue(new DOMException('The disk is full', 'QuotaExceededError'));
  expect(await drainTextJobs(db, setup().deps)).toBe('storage');
  expect(await countTextJobs(db)).toEqual({ pending: 2, failed: 0 });
});

it('embeds the new text when a text changes while it is embedded', async () => {
  const db = openLibrary('936');
  await savePage(db, makeParsedPage([1]), quick);
  let changed = false;
  const t = setup();
  t.deps.embedPassage = async (text) => {
    t.embedded.push(text);
    if (!changed) {
      changed = true;
      await savePage(db, pageOf([makeEntry(1, { text: 'Changed words' })]), { ...quick, now: 2 });
    }
    return axis(0);
  };
  expect(await drainTextJobs(db, t.deps)).toBe('done');
  expect(t.embedded.map((text) => text.includes('Changed words'))).toEqual([false, true]);
  expect((await db.vectors.get(['1', 'main', TEXT_MODEL.id]))?.textRev).toBe((await db.texts.get(['1', 'main']))?.rev);
});

it('reads the jobs that arrive while it works', async () => {
  const db = openLibrary('937');
  await savePage(db, makeParsedPage([2]), quick);
  let added = false;
  const t = setup();
  t.deps.embedPassage = async (text) => {
    t.embedded.push(text);
    if (!added) {
      added = true;
      await savePage(db, makeParsedPage([1]), { ...quick, now: 2 });
    }
    return axis(0);
  };
  expect(await drainTextJobs(db, t.deps)).toBe('done');
  expect(await db.vectors.count()).toBe(2);
});

it('waits for what is done after a batch before it reads the next one', async () => {
  const db = openLibrary('938');
  await savePage(db, makeParsedPage(numbers(20)), quick);
  const order: string[] = [];
  const t = setup({
    embedPassage: async () => {
      order.push('text');
      return axis(0);
    },
    onSaved: async (rows) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push(`after ${rows.length}`);
    },
  });
  expect(await drainTextJobs(db, t.deps)).toBe('done');
  expect(order).toEqual([...Array(16).fill('text'), 'after 16', ...Array(4).fill('text'), 'after 4']);
});
