import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { removeBookmarks, setNote } from '@/lib/db/edits';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { savePage } from '@/lib/db/save-page';
import { makeParsedPage } from '@/lib/testing/make-post';
import { useKeywordSearch } from './use-keyword-search';

function Probe({ db, query }: { db: LibraryDb; query: string }) {
  const { hits, ready } = useKeywordSearch(db, query);
  return (
    <p>
      {ready
        ? hits === null
          ? 'no search'
          : hits
              .map((h) => h.bookmarkId)
              .sort()
              .join(',')
        : 'loading'}
    </p>
  );
}

it('searches the texts of the library and follows new ones', async () => {
  const db = openLibrary('60');
  await savePage(db, makeParsedPage([1, 2]), { mode: 'quick', cursorAfter: null, now: 1 });
  const view = render(<Probe db={db} query="" />);
  expect(await screen.findByText('no search')).toBeTruthy();
  view.rerender(<Probe db={db} query="postgres" />);
  expect(await screen.findByText('1')).toBeTruthy();
  await savePage(db, makeParsedPage([5]), { mode: 'quick', cursorAfter: null, now: 2 });
  expect(await screen.findByText('1,5')).toBeTruthy();
});

it('finds a bookmark by its note, and not by the note of a bookmark that was removed', async () => {
  const db = openLibrary('61');
  const sync = (now: number) => savePage(db, makeParsedPage([1, 2]), { mode: 'quick', cursorAfter: null, now });
  await sync(1);
  await setNote(db, '2', 'for the pricing page');
  render(<Probe db={db} query="pricing" />);
  expect(await screen.findByText('2')).toBeTruthy();
  await setNote(db, '1', 'pricing too');
  expect(await screen.findByText('1,2')).toBeTruthy();
  await removeBookmarks(db, ['2']);
  await sync(2);
  expect(await screen.findByText('1')).toBeTruthy();
});

it('is not ready while only the notes are read', async () => {
  const db = openLibrary('62');
  await savePage(db, makeParsedPage([1]), { mode: 'quick', cursorAfter: null, now: 1 });
  await setNote(db, '1', 'mine');
  const readTexts = db.texts.where.bind(db.texts);
  let letTextsIn = () => {};
  const wait = new Promise<void>((resolve) => {
    letTextsIn = resolve;
  });
  vi.spyOn(db.texts, 'where').mockImplementation(((index: string) => ({
    above: (rev: number) => ({ toArray: () => wait.then(() => readTexts(index).above(rev).toArray()) }),
  })) as unknown as typeof db.texts.where);
  const seen: string[] = [];
  function Recorder() {
    const { hits, ready } = useKeywordSearch(db, 'postgres');
    seen.push(ready ? `${hits!.length} found` : 'loading');
    return <p>{seen.at(-1)}</p>;
  }
  render(<Recorder />);
  await new Promise((resolve) => setTimeout(resolve, 100));
  letTextsIn();
  await screen.findByText('1 found');
  expect(seen).not.toContain('0 found');
});
