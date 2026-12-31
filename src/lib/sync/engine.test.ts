import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { loadSyncRow, savePage, startFullSync } from '@/lib/db/save-page';
import type { ParsedPage } from '@/lib/model';
import { makeBookmark, makeParsedPage } from '@/lib/testing/make-post';
import { UnknownShapeError, XAnswerError } from '@/lib/x/parse';
import { type EngineDeps, type FetchResult, type RateInfo, type SyncProgress, runSync } from './engine';

let seq = 100;
const noRate: RateInfo = { remaining: null, resetAt: null };
const ok = (page: ParsedPage, rate = noRate): FetchResult => ({ ok: true, status: 200, json: page, userId: '42', rate });
const http = (status: number, rate = noRate): FetchResult => ({ ok: true, status, json: null, userId: '42', rate });

function setup(script: FetchResult[], over: Partial<EngineDeps> = {}) {
  const db = openLibrary(String(++seq));
  const waits: number[] = [];
  const cursors: (string | null)[] = [];
  const progress: SyncProgress[] = [];
  let clock = 1_000_000;
  const deps: EngineDeps = {
    userId: '42',
    db,
    fetchPage: async (cursor) => {
      cursors.push(cursor);
      return script.shift() ?? ok(makeParsedPage([]));
    },
    parse: (json) => {
      if (json === 'garbage') throw new UnknownShapeError('test');
      if (json === 'fault') throw new XAnswerError('test');
      return json as ParsedPage;
    },
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
    now: () => clock,
    random: () => 0,
    onProgress: (p) => progress.push(p),
    shouldStop: () => false,
    ...over,
  };
  return { db, deps, waits, cursors, progress };
}

it('quick sync before any finished one stops at a page of known bookmarks', async () => {
  const t = setup([ok(makeParsedPage([1, 2], 'c1')), ok(makeParsedPage([3, 4], 'c2')), ok(makeParsedPage([5, 6], 'c3'))]);
  await t.db.bookmarks.bulkPut([makeBookmark(3), makeBookmark(4)]);
  expect(await runSync('quick', t.deps)).toEqual({ done: true, added: 2, markedGone: 0 });
  expect(t.cursors).toEqual([null, 'c1']);
  const row = await loadSyncRow(t.db);
  expect(row.lastQuickAt).not.toBeNull();
  expect(row.head).toEqual([]);
});

// A library whose last finished sync began at the bookmarks 10, 11 and 12.
async function withHead(script: FetchResult[]) {
  const t = setup([ok(makeParsedPage([10, 11, 12], 'old')), ok(makeParsedPage([])), ok(makeParsedPage([])), ...script]);
  await runSync('full', t.deps);
  t.cursors.length = 0;
  return { ...t, head: async () => (await loadSyncRow(t.db)).head };
}

it('quick sync after a stopped one reads on to where the last finished sync began', async () => {
  const top = ok(makeParsedPage([1, 2, 3], 'c1'));
  const t = await withHead([top, http(403), top, ok(makeParsedPage([4, 5, 6], 'c2')), ok(makeParsedPage([7, 10, 11], 'c3')), top]);
  expect(await runSync('quick', t.deps)).toMatchObject({ done: false, added: 3 });
  expect(await t.head()).toEqual(['10', '11', '12']);
  t.cursors.length = 0;
  expect(await runSync('quick', t.deps)).toEqual({ done: true, added: 4, markedGone: 0 });
  expect(t.cursors).toEqual([null, 'c1', 'c2']);
  expect(await t.head()).toEqual(['1', '2', '3']);
  t.cursors.length = 0;
  await runSync('quick', t.deps);
  expect(t.cursors).toEqual([null]);
});

it('quick sync does not stop at one old post that was bookmarked again', async () => {
  const t = await withHead([ok(makeParsedPage([11, 1, 2], 'c1')), ok(makeParsedPage([3, 10, 12], 'c2'))]);
  expect(await runSync('quick', t.deps)).toMatchObject({ done: true, added: 3 });
  expect(t.cursors).toEqual([null, 'c1']);
});

it('quick sync reads to the end when the bookmarks of the last sync are gone from X', async () => {
  const t = await withHead([ok(makeParsedPage([1, 20], 'c1')), ok(makeParsedPage([]))]);
  expect(await runSync('quick', t.deps)).toMatchObject({ done: true, added: 2 });
  expect(t.cursors).toEqual([null, 'c1', 'c1']);
  expect(await t.head()).toEqual(['1', '20']);
});

it('quick sync that may have missed posts leaves the place of the last sync as it was', async () => {
  const t = await withHead([ok({ ...makeParsedPage([1, 10, 11], 'c1'), uncertain: true })]);
  expect(await runSync('quick', t.deps)).toMatchObject({ done: true, added: 1 });
  expect(await t.head()).toEqual(['10', '11', '12']);
});

it('full sync reads to the end and marks what it did not see', async () => {
  const t = setup([ok(makeParsedPage([1, 2], 'c1')), ok(makeParsedPage([3], 'c2')), ok(makeParsedPage([], 'c2'))]);
  await t.db.bookmarks.put(makeBookmark(9, { lastSeenAt: 1 }));
  expect(await runSync('full', t.deps)).toEqual({ done: true, added: 3, markedGone: 1 });
  expect((await t.db.bookmarks.get('9'))!.onX).toBe(0);
  expect(t.cursors).toEqual([null, 'c1', 'c2', 'c2']);
});

it('waits 600 to 2,000 ms between pages', async () => {
  const slow = setup([ok(makeParsedPage([1], 'c1')), ok(makeParsedPage([2], 'c2'))], { random: () => 1 });
  await runSync('full', slow.deps);
  expect(slow.waits).toEqual([2000, 2000, 2000]);
  const fast = setup([ok(makeParsedPage([1], 'c1'))], { random: () => 0 });
  await runSync('full', fast.deps);
  expect(fast.waits).toEqual([600, 600]);
});

it('on HTTP 429 waits 90, 180 and 270 seconds, then stops and keeps what was loaded', async () => {
  const t = setup([ok(makeParsedPage([1, 2], 'c1')), http(429), http(429), http(429), http(429)]);
  expect(await runSync('full', t.deps)).toEqual({ done: false, kind: 'rate-limited', httpStatus: 429, added: 2 });
  expect(t.waits).toEqual([600, 90_000, 180_000, 270_000]);
  expect(t.cursors).toEqual([null, 'c1', 'c1', 'c1', 'c1']);
  expect(await t.db.bookmarks.count()).toBe(2);
  expect((await loadSyncRow(t.db)).fullCursor).toBe('c1');
});

it("waits for X's reset time when it is later than 90 seconds", async () => {
  const t = setup([http(429, { remaining: 0, resetAt: 1_000_000 + 300_000 }), ok(makeParsedPage([1], null))]);
  expect((await runSync('quick', t.deps)).done).toBe(true);
  expect(t.waits[0]).toBe(301_000);
  expect(t.progress.some((p) => p.status === 'waiting' && p.retryAt === 1_301_000)).toBe(true);
});

it("leaves the last 20 calls of a window to X's own page", async () => {
  const rate = (remaining: number): RateInfo => ({ remaining, resetAt: 1_000_000 + 60_000 });
  const t = setup([ok(makeParsedPage([1], 'c1'), rate(21)), ok(makeParsedPage([2], 'c2'), rate(20))]);
  expect((await runSync('full', t.deps)).done).toBe(true);
  expect(t.waits).toEqual([600, 60_400, 600]);
  expect(t.progress.some((p) => p.status === 'waiting' && p.retryAt === 1_061_000)).toBe(true);
});

it('stops at once when the reset time of X is more than 20 minutes away', async () => {
  const far: RateInfo = { remaining: 0, resetAt: 1_000_000 + 21 * 60_000 };
  const refused = setup([ok(makeParsedPage([1], 'c1')), http(429, far)]);
  expect(await runSync('full', refused.deps)).toEqual({ done: false, kind: 'rate-limited', httpStatus: 429, added: 1 });
  expect(refused.waits).toEqual([600]);
  const spent = setup([ok(makeParsedPage([1], 'c1'), far)]);
  expect(await runSync('full', spent.deps)).toEqual({ done: false, kind: 'rate-limited', httpStatus: null, added: 1 });
  expect(spent.waits).toEqual([]);
  expect((await loadSyncRow(spent.db)).fullCursor).toBe('c1');
});

it('marks nothing when a full sync cannot confirm the end of the list', async () => {
  const t = setup([ok(makeParsedPage([1], null))]);
  await t.db.bookmarks.put(makeBookmark(9, { lastSeenAt: 1 }));
  expect(await runSync('full', t.deps)).toEqual({ done: false, kind: 'unknown-shape', httpStatus: null, added: 1 });
  expect((await t.db.bookmarks.get('9'))!.onX).toBe(1);
  expect(await t.db.bookmarks.count()).toBe(2);
});

it('stops and saves nothing from a page with an unknown shape', async () => {
  const t = setup([ok(makeParsedPage([1], 'c1')), { ok: true, status: 200, json: 'garbage', userId: '42', rate: noRate }]);
  expect(await runSync('full', t.deps)).toMatchObject({ done: false, kind: 'unknown-shape', added: 1 });
  expect(await t.db.bookmarks.count()).toBe(1);
  expect(await t.db.bookmarks.where('[onX+sortIndex]').between([0, Dexie.minKey], [0, Dexie.maxKey]).count()).toBe(0);
});

it('continues a stopped full sync from its saved cursor', async () => {
  const t = setup([ok(makeParsedPage([1], 'c1')), http(403)]);
  expect(await runSync('full', t.deps)).toMatchObject({ done: false, kind: 'http', httpStatus: 403 });
  t.cursors.length = 0;
  const again = {
    ...t.deps,
    fetchPage: async (cursor: string | null) => {
      t.cursors.push(cursor);
      return cursor === 'c1' ? ok(makeParsedPage([2], 'c2')) : ok(makeParsedPage([]));
    },
  };
  expect(await runSync('full', again)).toMatchObject({ done: true, added: 1 });
  expect(t.cursors).toEqual(['c1', 'c2', 'c2']);
  expect((await loadSyncRow(t.db)).head).toEqual(['1']);
});

it('starts again from the top when the saved cursor returns nothing', async () => {
  const t = setup([]);
  await t.db.bookmarks.bulkPut([makeBookmark(1, { lastSeenAt: 1 }), makeBookmark(2, { lastSeenAt: 1 })]);
  await startFullSync(t.db, 500);
  await savePage(t.db, makeParsedPage([1], 'old'), { mode: 'full', cursorAfter: 'old', now: 600 });
  const answers: Record<string, ParsedPage> = { old: makeParsedPage([]), top: makeParsedPage([1, 2], 'end'), end: makeParsedPage([]) };
  const deps = {
    ...t.deps,
    fetchPage: async (cursor: string | null) => {
      t.cursors.push(cursor);
      return ok(answers[cursor ?? 'top']!);
    },
  };
  expect(await runSync('full', deps)).toEqual({ done: true, added: 0, markedGone: 0 });
  expect(t.cursors).toEqual(['old', null, 'end', 'end']);
});

it('does not take a page of unavailable posts for the end of the list', async () => {
  const t = setup([ok(makeParsedPage([1], 'c1')), ok({ ...makeParsedPage([], 'c2'), unavailable: 3 }), ok(makeParsedPage([2], 'c3'))]);
  await t.db.bookmarks.put(makeBookmark(2, { lastSeenAt: 1 }));
  expect(await runSync('full', t.deps)).toEqual({ done: true, added: 1, markedGone: 0 });
  expect(t.cursors).toEqual([null, 'c1', 'c2', 'c3', 'c3']);
});

it('retries a network error after 5, 15 and 45 seconds, then stops', async () => {
  const fail: FetchResult = { ok: false, reason: 'network' };
  const t = setup([fail, fail, fail, fail]);
  expect(await runSync('quick', t.deps)).toMatchObject({ done: false, kind: 'network' });
  expect(t.waits).toEqual([5_000, 15_000, 45_000]);
});

it('stops when the account changed and writes nothing', async () => {
  const t = setup([{ ok: true, status: 200, json: makeParsedPage([1], 'c1'), userId: '77', rate: noRate }]);
  expect(await runSync('full', t.deps)).toMatchObject({ done: false, kind: 'account-changed' });
  expect(await t.db.bookmarks.count()).toBe(0);
});

it('stops between pages when asked', async () => {
  let asked = 0;
  const t = setup([ok(makeParsedPage([1], 'c1')), ok(makeParsedPage([2], 'c2'))], { shouldStop: () => asked++ > 0 });
  expect(await runSync('full', t.deps)).toMatchObject({ done: false, kind: 'stopped', added: 1 });
  expect(t.cursors).toEqual([null]);
});

it('maps the answers of X to stop kinds', async () => {
  expect(await runSync('quick', setup([http(401)]).deps)).toMatchObject({ kind: 'logged-out' });
  expect(await runSync('quick', setup([http(404)]).deps)).toMatchObject({ kind: 'no-endpoint' });
  expect(await runSync('quick', setup([{ ok: false, reason: 'logged-out' }]).deps)).toMatchObject({ kind: 'logged-out' });
  expect(await runSync('quick', setup([{ ok: false, reason: 'no-answer' }]).deps)).toMatchObject({ kind: 'no-tab' });
  expect(await runSync('quick', setup([{ ok: false, reason: 'refused' }]).deps)).toMatchObject({ kind: 'no-endpoint' });
});

it('reports the pages read and the new bookmarks', async () => {
  const t = setup([ok(makeParsedPage([1, 2], 'c1')), ok(makeParsedPage([3], 'c2'))]);
  await runSync('full', t.deps);
  expect(t.progress.at(-1)).toEqual({ status: 'running', mode: 'full', pagesRead: 2, added: 3, retryAt: null });
});

const fault: FetchResult = { ok: true, status: 200, json: 'fault', userId: '42', rate: noRate };

it('asks again before it takes an empty page for the end of the list', async () => {
  const t = setup([ok(makeParsedPage([1], 'c1')), ok(makeParsedPage([])), ok(makeParsedPage([2], 'c2'))]);
  await t.db.bookmarks.put(makeBookmark(2, { lastSeenAt: 1 }));
  expect(await runSync('full', t.deps)).toEqual({ done: true, added: 1, markedGone: 0 });
  expect(t.cursors).toEqual([null, 'c1', 'c1', 'c2', 'c2']);
});

it('marks nothing after a page that came with errors', async () => {
  const t = setup([ok({ ...makeParsedPage([1], 'c1'), uncertain: true })]);
  await t.db.bookmarks.put(makeBookmark(9, { lastSeenAt: 1 }));
  expect(await runSync('full', t.deps)).toEqual({ done: true, added: 1, markedGone: 0 });
  expect((await t.db.bookmarks.get('9'))!.onX).toBe(1);
});

it('tries again when X answers with an error and no post, then stops and keeps the cursor', async () => {
  const t = setup([ok(makeParsedPage([1], 'c1')), fault, fault, fault, fault]);
  expect(await runSync('full', t.deps)).toEqual({ done: false, kind: 'x-error', httpStatus: null, added: 1 });
  expect(t.waits).toEqual([600, 5_000, 15_000, 45_000]);
  expect((await loadSyncRow(t.db)).fullCursor).toBe('c1');
});

it('goes on after a fault of X that passes', async () => {
  const t = setup([ok(makeParsedPage([1], 'c1')), fault, ok(makeParsedPage([2], 'c2'))]);
  expect(await runSync('full', t.deps)).toEqual({ done: true, added: 2, markedGone: 0 });
});

it('starts again from the top once when X refuses the saved cursor', async () => {
  for (const refusal of [http(400), { ...fault, json: 'garbage' }]) {
    const t = setup([]);
    await startFullSync(t.db, 500);
    await savePage(t.db, makeParsedPage([1], 'old'), { mode: 'full', cursorAfter: 'old', now: 600 });
    const answers: Record<string, FetchResult> = { old: refusal, top: ok(makeParsedPage([1, 2], 'end')), end: ok(makeParsedPage([])) };
    const deps = {
      ...t.deps,
      fetchPage: async (cursor: string | null) => {
        t.cursors.push(cursor);
        return answers[cursor ?? 'top']!;
      },
    };
    expect(await runSync('full', deps)).toEqual({ done: true, added: 1, markedGone: 0 });
    expect(t.cursors).toEqual(['old', null, 'end', 'end']);
  }
});

it('stops when X refuses the request from the top too', async () => {
  const t = setup([]);
  await startFullSync(t.db, 500);
  await savePage(t.db, makeParsedPage([1], 'old'), { mode: 'full', cursorAfter: 'old', now: 600 });
  const deps = {
    ...t.deps,
    fetchPage: async (cursor: string | null) => {
      t.cursors.push(cursor);
      return http(400);
    },
  };
  expect(await runSync('full', deps)).toMatchObject({ done: false, kind: 'http', httpStatus: 400 });
  expect(t.cursors).toEqual(['old', null]);
});
