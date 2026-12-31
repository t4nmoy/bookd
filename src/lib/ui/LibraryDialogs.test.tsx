import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { countLists } from '@/lib/db/list';
import type { SplitAnswer } from '@/lib/indexer/messages';
import { proposalsPage, saveProposals } from '@/lib/db/proposals';
import { addTag, ensureTag, listTags } from '@/lib/db/tags';
import { makeBookmark } from '@/lib/testing/make-post';
import { tagIdsOf } from '@/lib/testing/tag-ids';
import type { DialogAsk } from './actions';
import { LibraryDialogs } from './LibraryDialogs';
import { pickMergeTag } from './testing';
import { SAVE_PROBLEM } from './organize-text';

// Bookmarks 1 and 2 are on X, bookmark 3 is not. Bread is on 1 and 2, Pasta on 3.
async function library(userId: string) {
  const db = openLibrary(userId);
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2), makeBookmark(3, { onX: 0 })]);
  const bread = (await ensureTag(db, 'Bread'))!;
  const pasta = (await ensureTag(db, 'Pasta'))!;
  await addTag(db, ['1', '2'], bread.id);
  await addTag(db, ['3'], pasta.id);
  return { db, bread, pasta };
}

async function show(db: LibraryDb, ask: DialogAsk, split: SplitAnswer | null = null) {
  const handlers = { onClose: vi.fn(), onProblem: vi.fn(), onRemoved: vi.fn(), onMerged: vi.fn(), preview: vi.fn(async () => split), onDownload: vi.fn() };
  render(<LibraryDialogs db={db} ask={ask} tags={await listTags(db)} counts={await countLists(db)} {...handlers} />);
  return handlers;
}
const names = async (db: LibraryDb) => (await listTags(db)).map((tag) => tag.name);

it('shows nothing when nothing is asked', async () => {
  const { db } = await library('310');
  const view = render(
    <LibraryDialogs db={db} ask={null} tags={[]} counts={await countLists(db)} onClose={() => {}} onProblem={() => {}} onRemoved={() => {}} onMerged={() => {}} preview={async () => null} onDownload={() => {}} />,
  );
  expect(view.baseElement.textContent).toBe('');
});

it('merges a tag into the picked one', async () => {
  const { db, bread, pasta } = await library('315');
  const t = await show(db, { kind: 'merge', tag: bread });
  await pickMergeTag('Pasta');
  await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
  await vi.waitFor(() => expect(t.onMerged).toHaveBeenCalledWith(bread.id, pasta.id));
  expect(t.onClose).toHaveBeenCalled();
  expect(await names(db)).toEqual(['Pasta']);
  expect(await tagIdsOf(db, '1')).toEqual([pasta.id]);
});

it('deletes a tag after the question, and says how many bookmarks have it', async () => {
  const { db, bread } = await library('316');
  const t = await show(db, { kind: 'delete-tag', tag: bread });
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Delete the tag "Bread"?');
  expect(dialog.textContent).toContain('2 bookmarks have this tag. They stay in your library.');
  expect(await names(db)).toEqual(['Bread', 'Pasta']);
  await userEvent.click(screen.getByRole('button', { name: 'Delete tag' }));
  await vi.waitFor(() => expect(t.onClose).toHaveBeenCalled());
  expect(await names(db)).toEqual(['Pasta']);
  expect(await db.bookmarks.count()).toBe(3);
});

it('removes bookmarks after the question', async () => {
  const { db } = await library('317');
  const t = await show(db, { kind: 'remove', bookmarkIds: ['3'] });
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Remove this bookmark from your library?');
  expect(dialog.textContent).toContain('This post is no longer on X. Bookd cannot load it again.');
  expect(await db.bookmarks.count()).toBe(3);
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
  await vi.waitFor(() => expect(t.onRemoved).toHaveBeenCalledWith(['3']));
  expect(t.onClose).toHaveBeenCalled();
  expect(await db.bookmarks.toCollection().primaryKeys()).toEqual(['1', '2']);
});

it('counts the bookmarks of a removal that are in the library', async () => {
  const { db } = await library('318');
  await show(db, { kind: 'remove', bookmarkIds: ['1', '3', '99'] });
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Remove 2 bookmarks from your library?');
  expect(dialog.textContent).toContain('1 of them is no longer on X.');
});

it('asks nothing for bookmarks that are not there any more', async () => {
  const { db } = await library('319');
  const t = await show(db, { kind: 'remove', bookmarkIds: ['98', '99'] });
  await vi.waitFor(() => expect(t.onClose).toHaveBeenCalled());
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('says when a write failed', async () => {
  const { db, bread } = await library('320');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(db.tags, 'delete').mockRejectedValue(new Error('The disk is full.'));
  const t = await show(db, { kind: 'delete-tag', tag: bread });
  await userEvent.click(await screen.findByRole('button', { name: 'Delete tag' }));
  await vi.waitFor(() => expect(t.onProblem).toHaveBeenLastCalledWith(SAVE_PROBLEM));
  expect(t.onClose).toHaveBeenCalled();
  expect(await names(db)).toEqual(['Bread', 'Pasta']);
});

it('accepts all proposals only after the question', async () => {
  const { db } = await library('331');
  await saveProposals(db, [{ name: 'Rice', bookmarkIds: ['1', '2'] }, { name: 'Soup', bookmarkIds: ['3'] }], 15, 1);
  const t = await show(db, { kind: 'accept-all', count: 2 });
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Accept all 2 suggestions?');
  expect(await names(db)).toEqual(['Bread', 'Pasta']);
  await userEvent.click(screen.getByRole('button', { name: 'Accept all' }));
  await vi.waitFor(() => expect(t.onClose).toHaveBeenCalled());
  expect(await names(db)).toEqual(['Bread', 'Pasta', 'Rice', 'Soup']);
  expect((await proposalsPage(db)).proposals).toEqual([]);
});

it('splits a tag into short tags after the question', async () => {
  const { db, bread, pasta } = await library('333');
  await db.tags.update(bread.id, { name: 'bread loaf crust' });
  const long = { id: bread.id, name: 'bread loaf crust' };
  const answer: SplitAnswer = { main: { name: 'bread', word: 'bread' }, count: 2, extras: [{ name: 'pasta', word: 'pasta', bookmarkIds: ['2'] }] };
  const t = await show(db, { kind: 'split', tag: long }, answer);
  const dialog = await screen.findByRole('alertdialog');
  await vi.waitFor(() => expect(dialog.textContent).toContain('"bread" goes on all 2 bookmarks of this tag.'));
  expect(t.preview).toHaveBeenCalledWith(bread.id);
  // The user has a tag "Pasta": the dialog says that the bookmarks join it.
  expect(dialog.textContent).toContain('You have the tag "Pasta" already');
  expect(await names(db)).toEqual(['bread loaf crust', 'Pasta']);
  await userEvent.click(screen.getByRole('button', { name: 'Split' }));
  await vi.waitFor(() => expect(t.onClose).toHaveBeenCalled());
  expect(await names(db)).toEqual(['bread', 'Pasta']);
  const made = (await listTags(db))[0]!;
  expect(made).toEqual({ id: made.id, name: 'bread', word: 'bread', color: 2 });
  expect(t.onMerged).toHaveBeenCalledWith(bread.id, made.id);
  expect((await tagIdsOf(db, '1')).sort()).toEqual([made.id]);
  expect((await tagIdsOf(db, '2')).sort()).toEqual([made.id, pasta.id].sort());
});
