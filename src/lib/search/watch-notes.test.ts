import { expect, it } from 'vitest';
import { removeBookmarks, setNote } from '@/lib/db/edits';
import { openLibrary } from '@/lib/db/library';
import { savePage } from '@/lib/db/save-page';
import { makeParsedPage } from '@/lib/testing/make-post';
import { watchNotes } from './watch-notes';

const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

it('gives the notes that exist, then only what changed', async () => {
  const db = openLibrary('42');
  const sync = (now: number) => savePage(db, makeParsedPage([1, 2, 3]), { mode: 'quick', cursorAfter: null, now });
  await sync(1);
  await setNote(db, '1', 'first');
  await setNote(db, '2', 'second');
  const got: string[][] = [];
  const stop = watchNotes(db, (rows) => got.push(rows.map((row) => `${row.bookmarkId} ${row.source} ${row.text}`)));
  await settle();
  await sync(2);
  await settle();
  await setNote(db, '1', 'changed');
  await settle();
  await setNote(db, '1', '');
  await settle();
  await removeBookmarks(db, ['2']);
  await settle();
  stop();
  await setNote(db, '3', 'nobody listens');
  await settle();
  expect(got).toEqual([['1 note first', '2 note second'], ['1 note changed'], ['1 note '], ['2 note ']]);
});
