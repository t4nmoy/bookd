import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { proposalsPage, renameProposal, saveProposals } from '@/lib/db/proposals';
import { makeBookmark } from '@/lib/testing/make-post';
import type { Namer } from './name-model';
import { useProposalNames } from './use-proposal-names';

// Bookmarks 1 to 14, and the open proposals "rice" (1 to 12) and "soup" (13 and 14).
async function library(userId: string) {
  const db: LibraryDb = openLibrary(userId);
  const numbers = Array.from({ length: 14 }, (_, i) => i + 1);
  await db.bookmarks.bulkPut(numbers.map((n) => makeBookmark(n, { text: n === 3 ? '' : `Words of bookmark ${n}` })));
  const ids = (from: number, to: number) => numbers.filter((n) => n >= from && n <= to).map(String);
  await saveProposals(
    db,
    [
      { name: 'rice', bookmarkIds: ids(1, 12) },
      { name: 'soup', bookmarkIds: ids(13, 14) },
    ],
    15,
    1,
  );
  return db;
}
const open = async (db: LibraryDb) => (await proposalsPage(db)).proposals;
const names = async (db: LibraryDb) => (await open(db)).map((row) => `${row.name} (${row.nameFrom})`);

// A model that names each group when the test says so.
function fakeNamer() {
  const asked: string[][] = [];
  const answers: ((name: string | null) => void)[] = [];
  const namer: Namer = {
    name: (texts) =>
      new Promise((resolve) => {
        asked.push(texts);
        answers.push(resolve);
      }),
  };
  const make = vi.fn(async (): Promise<Namer | null> => namer);
  return { make, asked, answer: (name: string | null) => answers.shift()!(name) };
}

it('gives each proposal the name of the model, one after the other', async () => {
  const db = await library('850');
  const t = fakeNamer();
  const view = renderHook(({ proposals }) => useProposalNames(db, proposals, t.make), { initialProps: { proposals: await open(db) } });
  await vi.waitFor(() => expect(t.asked).toHaveLength(1));
  // The first ten bookmarks of the larger proposal that have a text: bookmark 3 has none.
  expect(t.asked[0]).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10].map((n) => `Words of bookmark ${n}`));
  t.answer('Rice dishes');
  await vi.waitFor(async () => expect(await names(db)).toEqual(['Rice dishes (model)', 'soup (words)']));
  // The page reads the proposals again and gives them to the hook.
  view.rerender({ proposals: await open(db) });
  await vi.waitFor(() => expect(t.asked).toHaveLength(2));
  expect(t.asked[1]).toEqual(['Words of bookmark 13', 'Words of bookmark 14']);
  t.answer('Soups');
  await vi.waitFor(async () => expect(await names(db)).toEqual(['Rice dishes (model)', 'Soups (model)']));
  view.rerender({ proposals: await open(db) });
  expect(t.make).toHaveBeenCalledTimes(1);
  expect(t.asked).toHaveLength(2);
});

it('asks once for a proposal, also when the model gave no name', async () => {
  const db = await library('851');
  const t = fakeNamer();
  const view = renderHook(({ proposals }) => useProposalNames(db, proposals, t.make), { initialProps: { proposals: await open(db) } });
  await vi.waitFor(() => expect(t.asked).toHaveLength(1));
  t.answer(null);
  await vi.waitFor(() => expect(t.asked).toHaveLength(2));
  t.answer(null);
  for (let i = 0; i < 3; i += 1) view.rerender({ proposals: await open(db) });
  expect(await names(db)).toEqual(['rice (words)', 'soup (words)']);
  expect(t.asked).toHaveLength(2);
});

it('leaves a name that the user wrote', async () => {
  const db = await library('852');
  const [rice, soup] = await open(db);
  await renameProposal(db, soup!.id, 'Broth');
  const t = fakeNamer();
  renderHook(() => useProposalNames(db, [rice!, { ...soup!, name: 'Broth', nameFrom: 'user' }], t.make));
  await vi.waitFor(() => expect(t.asked).toHaveLength(1));
  // The user names the first proposal while the model thinks about it.
  await renameProposal(db, rice!.id, 'Risotto');
  t.answer('Rice dishes');
  await vi.waitFor(() => expect(t.asked).toHaveLength(1));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(await names(db)).toEqual(['Risotto (user)', 'Broth (user)']);
  expect(t.asked).toHaveLength(1);
});

it('does nothing with no model, and looks for the model once', async () => {
  const db = await library('853');
  const make = vi.fn(async () => null);
  const view = renderHook(({ proposals }) => useProposalNames(db, proposals, make), { initialProps: { proposals: await open(db) } });
  await vi.waitFor(() => expect(make).toHaveBeenCalledTimes(1));
  // A later run of proposals: new proposals for the hook, after its first work has ended.
  await new Promise((resolve) => setTimeout(resolve, 20));
  await saveProposals(db, [{ name: 'stew', bookmarkIds: ['1', '2'] }], 15, 1);
  view.rerender({ proposals: await open(db) });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(make).toHaveBeenCalledTimes(1);
  expect(await names(db)).toEqual(['stew (words)']);
});

it('looks for no model while there is nothing to name', () => {
  const make = vi.fn(async () => null);
  renderHook(() => useProposalNames(null, undefined, make));
  renderHook(() => useProposalNames(openLibrary('854'), [], make));
  expect(make).not.toHaveBeenCalled();
});
