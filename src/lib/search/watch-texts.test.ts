import { expect, it } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { savePage } from '@/lib/db/save-page';
import { makeParsedPage } from '@/lib/testing/make-post';
import { watchTexts } from './watch-texts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

it('gives the rows that exist, then each new batch once', async () => {
  const db = openLibrary('40');
  await savePage(db, makeParsedPage([1]), { mode: 'quick', cursorAfter: null, now: 1 });
  const got: string[][] = [];
  const stop = watchTexts(db, (rows) => got.push(rows.map((r) => r.bookmarkId)));
  await settle();
  await savePage(db, makeParsedPage([2, 3]), { mode: 'quick', cursorAfter: null, now: 2 });
  await settle();
  stop();
  await savePage(db, makeParsedPage([4]), { mode: 'quick', cursorAfter: null, now: 3 });
  await settle();
  expect(got).toEqual([['1'], ['2', '3']]);
});

it('calls once at the start, also for an empty library', async () => {
  const got: number[] = [];
  const stop = watchTexts(openLibrary('41'), (rows) => got.push(rows.length));
  await settle();
  stop();
  expect(got).toEqual([0]);
});
