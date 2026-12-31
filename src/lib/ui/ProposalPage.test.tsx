import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import type { Proposal } from '@/lib/model';
import { makeBookmark } from '@/lib/testing/make-post';
import { ProposalPage } from './ProposalPage';
import { fakeOrganize, giveTheListRoom } from './testing';

// "infosec" is on bookmarks 1 and 3, and "Cron jobs" on 2, 3 and 4.
const LINUX: Proposal = {
  id: 'l',
  name: 'linux',
  nameFrom: 'words',
  word: 'linux',
  bookmarkIds: ['1', '2', '3', '4', '5'],
  extras: [
    { word: 'infosec', name: 'infosec', bookmarkIds: ['1', '3'] },
    { word: 'cron', name: 'Cron jobs', bookmarkIds: ['2', '3', '4'] },
  ],
  state: 'open',
};

async function show(userId: string, openId: string | null = null) {
  giveTheListRoom(104);
  const db = openLibrary(userId);
  await db.bookmarks.bulkPut([1, 2, 3, 4, 5].map((n) => makeBookmark(n, { text: `Words of bookmark ${n}` })));
  const t = fakeOrganize();
  const onOpen = vi.fn();
  const onBack = vi.fn();
  const page = (proposal: Proposal) =>
    t.wrap(<ProposalPage db={db} proposal={proposal} openId={openId} onOpen={onOpen} onBack={onBack} reveal={null} />);
  const view = render(page(LINUX));
  await screen.findByText('Words of bookmark 5');
  const row = (n: number) => screen.getByText(`Words of bookmark ${n}`).closest<HTMLElement>('.row')!;
  return { ...t, onOpen, onBack, row, rerender: (proposal: Proposal) => view.rerender(page(proposal)) };
}

const TAKE_OUT = 'Take out of the group';

it('has the name, the size and the further tags of the proposal, and each bookmark as a row of a list', async () => {
  const t = await show('380', '3');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('linux');
  expect(screen.getByText('5 bookmarks')).toBeTruthy();
  expect(within(screen.getByRole('list', { name: 'Further tags' })).getAllByRole('listitem')).toHaveLength(2);
  expect([...document.querySelectorAll('.row__text')].map((text) => text.textContent)).toEqual(
    [1, 2, 3, 4, 5].map((n) => `Words of bookmark ${n}`),
  );
  expect([1, 2, 3, 4, 5].map((n) => [...t.row(n).querySelectorAll('.tag')].map((tag) => tag.textContent))).toEqual([
    ['infosec'],
    ['Cron jobs'],
    ['infosec', 'Cron jobs'],
    ['Cron jobs'],
    [],
  ]);
  // The open bookmark is marked.
  expect(document.querySelectorAll('.row--open')).toHaveLength(1);
  expect(t.row(3).classList.contains('row--open')).toBe(true);
  await userEvent.click(t.row(2));
  expect(t.onOpen.mock.calls).toEqual([['2']]);
});

it('renames, accepts and drops the proposal, and goes back', async () => {
  const t = await show('381');
  // The button that opened the page is gone, so the focus needs a place.
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Suggested tags' }));
  await userEvent.click(screen.getByRole('button', { name: 'Rename the suggested tag linux' }));
  expect(within(screen.getByRole('heading', { level: 1 })).getByRole<HTMLInputElement>('textbox').value).toBe('linux');
  await userEvent.keyboard('Linux servers{Enter}');
  expect(t.actions.renameProposal.mock.calls).toEqual([['l', 'Linux servers', undefined]]);
  await userEvent.click(screen.getByRole('button', { name: 'Accept the suggested tag linux' }));
  expect(t.actions.acceptProposal.mock.calls).toEqual([['l']]);
  await userEvent.click(screen.getByRole('button', { name: 'Drop the suggested tag linux' }));
  expect(t.actions.dropProposal.mock.calls).toEqual([['l']]);
  await userEvent.click(screen.getByRole('button', { name: 'Suggested tags' }));
  expect(t.onBack).toHaveBeenCalledTimes(1);
});

it('takes a bookmark out, and the focus goes to the one in its place', async () => {
  const t = await show('382');
  await userEvent.click(within(t.row(2)).getByRole('button', { name: TAKE_OUT }));
  expect(t.actions.leaveProposal.mock.calls).toEqual([['l', '2']]);
  expect(t.onOpen).not.toHaveBeenCalled();
  // The page has not read the change yet: the focus stays.
  t.rerender({ ...LINUX });
  expect(document.activeElement?.getAttribute('aria-label')).toBe(TAKE_OUT);
  t.rerender({ ...LINUX, bookmarkIds: ['1', '3', '4', '5'] });
  expect(t.row(3).contains(document.activeElement)).toBe(true);
  // The last one of the list: the one before it gets the focus.
  await userEvent.click(within(t.row(5)).getByRole('button', { name: TAKE_OUT }));
  t.rerender({ ...LINUX, bookmarkIds: ['1', '3', '4'] });
  expect(t.row(4).contains(document.activeElement)).toBe(true);
});

it('takes a further tag off one bookmark, and the focus stays at that bookmark', async () => {
  const t = await show('383');
  await userEvent.click(within(t.row(3)).getByRole('button', { name: 'Take the tag Cron jobs off this bookmark' }));
  expect(t.actions.takeOffProposalTag.mock.calls).toEqual([['l', 'cron', '3']]);
  t.rerender({ ...LINUX, extras: [LINUX.extras![0]!, { ...LINUX.extras![1]!, bookmarkIds: ['2', '4'] }] });
  expect(t.row(3).contains(document.activeElement)).toBe(true);
});

it('leaves a further tag out, and the focus goes to the name', async () => {
  const t = await show('384');
  await userEvent.click(screen.getByRole('button', { name: 'Leave out the suggested tag infosec' }));
  expect(t.actions.dropProposalTag.mock.calls).toEqual([['l', 'infosec']]);
  t.rerender({ ...LINUX, extras: [LINUX.extras![1]!] });
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Rename the suggested tag linux');
});
