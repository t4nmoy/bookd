import { expect, it } from 'vitest';
import { makeBookmark, makeEntry, makeParsedPage, makePost } from '@/lib/testing/make-post';
import { type LibraryDb, openLibrary } from './library';
import { mainText } from './main-text';
import { type SaveInfo, finishFullSync, loadSyncRow, noteFullSyncFailed, savePage, startFullSync } from './save-page';

const save = (db: LibraryDb, ns: number[], over: Partial<SaveInfo> = {}) =>
  savePage(db, makeParsedPage(ns, 'next'), { mode: 'quick', cursorAfter: 'next', now: 5000, ...over });

it('adds a new bookmark with its main text and a pending text job', async () => {
  const db = openLibrary('20');
  expect(await save(db, [1])).toEqual({ added: 1, known: 0 });
  expect(await db.bookmarks.get('1')).toMatchObject({ onX: 1, note: '', foldedUnder: null, firstSeenAt: 5000, lastSeenAt: 5000 });
  expect(await db.raw.get('1')).toEqual({ id: '1', raw: { madeUp: 1 } });
  expect(await db.texts.get(['1', 'main'])).toMatchObject({ text: mainText(makePost(1)), rev: 1 });
  expect(await db.jobs.get('text:1')).toMatchObject({ type: 'text', state: 'pending', attempts: 0, bookmarkId: '1' });
});

it('keeps the note and the first-seen time of a known bookmark', async () => {
  const db = openLibrary('21');
  await save(db, [1]);
  await db.bookmarks.update('1', { note: 'mine' });
  expect(await save(db, [1], { now: 9000 })).toEqual({ added: 0, known: 1 });
  expect(await db.bookmarks.get('1')).toMatchObject({ note: 'mine', firstSeenAt: 5000, lastSeenAt: 9000 });
});

it('puts a bookmark that X returns again back on X', async () => {
  const db = openLibrary('22');
  await db.bookmarks.put(makeBookmark(1, { onX: 0 }));
  await save(db, [1]);
  expect((await db.bookmarks.get('1'))!.onX).toBe(1);
});

it('queues the text job again only when the main text changed', async () => {
  const db = openLibrary('23');
  await save(db, [1]);
  await db.jobs.update('text:1', { state: 'done', attempts: 2 });
  await save(db, [1]);
  expect(await db.jobs.get('text:1')).toMatchObject({ state: 'done', attempts: 2 });
  expect((await db.meta.get('textsRev'))!.value).toBe(1);
  await savePage(
    db,
    { ...makeParsedPage([]), entries: [makeEntry(1, { text: 'Changed words' })] },
    { mode: 'quick', cursorAfter: null, now: 6000 },
  );
  expect(await db.jobs.get('text:1')).toMatchObject({ state: 'pending', attempts: 0 });
  expect(await db.texts.get(['1', 'main'])).toMatchObject({ rev: 2 });
});

it('saves the cursor only in a full sync', async () => {
  const db = openLibrary('24');
  await save(db, [1, 2]);
  expect((await loadSyncRow(db)).fullCursor).toBeNull();
  await save(db, [3, 4], { mode: 'full' });
  expect(await loadSyncRow(db)).toMatchObject({ fullCursor: 'next', fullSeen: 2 });
});

it('continues a full sync that did not finish', async () => {
  const db = openLibrary('25');
  expect(await startFullSync(db, 100)).toEqual({ cursor: null, resumed: false });
  await save(db, [1], { mode: 'full' });
  expect(await startFullSync(db, 900)).toEqual({ cursor: 'next', resumed: true });
  expect((await loadSyncRow(db)).fullStartedAt).toBe(100);
});

it('marks only the bookmarks that the full sync did not see', async () => {
  const db = openLibrary('26');
  await db.bookmarks.bulkPut([makeBookmark(1, { lastSeenAt: 1000 }), makeBookmark(2, { lastSeenAt: 1000 })]);
  await startFullSync(db, 4000);
  await save(db, [2], { mode: 'full', now: 5000 });
  expect(await finishFullSync(db, 6000)).toEqual({ markedGone: 1 });
  expect((await db.bookmarks.get('1'))!.onX).toBe(0);
  expect((await db.bookmarks.get('2'))!.onX).toBe(1);
  expect(await loadSyncRow(db)).toMatchObject({ lastFullAt: 6000, fullCursor: null, fullStartedAt: null, fullSeen: 0 });
});

it('marks nothing when the full sync saw no bookmark', async () => {
  const db = openLibrary('27');
  await db.bookmarks.put(makeBookmark(1, { lastSeenAt: 1000 }));
  await startFullSync(db, 4000);
  expect(await finishFullSync(db, 6000)).toEqual({ markedGone: 0 });
  expect((await db.bookmarks.get('1'))!.onX).toBe(1);
});

it('does not mark a bookmark that a quick sync saw during the full sync', async () => {
  const db = openLibrary('28');
  await db.bookmarks.put(makeBookmark(1, { lastSeenAt: 1000 }));
  await startFullSync(db, 4000);
  await save(db, [1], { mode: 'quick', now: 4500 });
  await save(db, [2], { mode: 'full', now: 5000 });
  expect(await finishFullSync(db, 6000)).toEqual({ markedGone: 0 });
});

it('does not mark a saved bookmark that X lists and the reader could not read', async () => {
  const db = openLibrary('29');
  await db.bookmarks.bulkPut([makeBookmark(1, { lastSeenAt: 1000 }), makeBookmark(2, { lastSeenAt: 1000 })]);
  await startFullSync(db, 4000);
  await savePage(
    db,
    { ...makeParsedPage([2], 'next'), unavailable: 1, unread: ['1', '77'] },
    { mode: 'full', cursorAfter: 'next', now: 5000 },
  );
  expect(await finishFullSync(db, 6000)).toEqual({ markedGone: 0 });
  expect(await db.bookmarks.get('1')).toMatchObject({ onX: 1, lastSeenAt: 5000 });
  expect(await db.bookmarks.get('77')).toBeUndefined();
});

it('marks nothing when a page of the full sync came with errors, and marks again in the next full sync', async () => {
  const db = openLibrary('30');
  await db.bookmarks.bulkPut([makeBookmark(1, { lastSeenAt: 1000 }), makeBookmark(2, { lastSeenAt: 1000 })]);
  await startFullSync(db, 4000);
  await savePage(db, { ...makeParsedPage([2], 'next'), uncertain: true }, { mode: 'full', cursorAfter: 'next', now: 5000 });
  expect(await finishFullSync(db, 6000)).toEqual({ markedGone: 0 });
  expect(await loadSyncRow(db)).toMatchObject({ lastFullAt: 6000, fullUncertain: false });

  await startFullSync(db, 7000);
  await save(db, [2], { mode: 'full', now: 8000 });
  expect(await finishFullSync(db, 9000)).toEqual({ markedGone: 1 });
});

it('notes a full sync that failed, and a finished one clears the note', async () => {
  const db = openLibrary('31');
  expect((await loadSyncRow(db)).lastFullFailAt).toBeNull();
  await noteFullSyncFailed(db, 3000);
  expect((await loadSyncRow(db)).lastFullFailAt).toBe(3000);
  await startFullSync(db, 4000);
  await save(db, [1], { mode: 'full' });
  await finishFullSync(db, 6000);
  expect((await loadSyncRow(db)).lastFullFailAt).toBeNull();
});
