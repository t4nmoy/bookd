import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ComponentProps, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import type { Proposal } from '@/lib/model';
import { makeBookmark } from '@/lib/testing/make-post';
import { ProposalsView } from './ProposalsView';
import { fakeOrganize, giveTheListRoom } from './testing';

const BREAD: Proposal = { id: 'a', name: 'sourdough starter', nameFrom: 'words', bookmarkIds: ['1', '2', '3'], state: 'open' };
const PASTA: Proposal = { id: 'b', name: 'Group 2', nameFrom: 'words', bookmarkIds: ['4', '5'], state: 'open' };
// A proposal with two further tags: "infosec" on bookmarks 1 and 3, and one that the user named "Cron jobs" on 2, 3 and 4.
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

// Keeps which proposal has its page open, as the app does.
function View(props: Pick<ComponentProps<typeof ProposalsView>, 'db' | 'proposals' | 'outside' | 'onOpen'>) {
  const [pageId, setPageId] = useState<string | null>(null);
  return <ProposalsView {...props} pageId={pageId} onPage={setPageId} openId={null} reveal={null} />;
}

async function show(userId: string, outside = 7, proposals = [BREAD, PASTA]) {
  giveTheListRoom(104);
  const db: LibraryDb = openLibrary(userId);
  await db.bookmarks.bulkPut([1, 2, 3, 4, 5].map((n) => makeBookmark(n, { text: `Words of bookmark ${n}` })));
  const t = fakeOrganize();
  const onOpen = vi.fn();
  const view = render(t.wrap(<View db={db} proposals={proposals} outside={outside} onOpen={onOpen} />));
  const card = (name: string) => within(screen.getByRole('region', { name: `Suggested tag ${name}` }));
  const samples = (name: string) =>
    within(card(name).getByRole('list', { name: 'Bookmarks' }))
      .queryAllByRole('button')
      .map((line) => line.textContent);
  const rerender = (next: Proposal[]) => view.rerender(t.wrap(<View db={db} proposals={next} outside={outside} onOpen={onOpen} />));
  return { ...t, db, onOpen, view, card, samples, rerender };
}

it('shows each proposal with its size, its most typical bookmark and its least typical one', async () => {
  const t = await show('340');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Suggested tags');
  // The page shows the bare number. A screen reader says what it counts.
  expect(document.querySelector('.listhead__count')?.textContent).toBe('2');
  expect(screen.getByText('2 suggestions')).toBeTruthy();
  expect(t.card('sourdough starter').getByText('3 bookmarks')).toBeTruthy();
  expect(t.card('Group 2').getByText('2 bookmarks')).toBeTruthy();
  // The first bookmark of a proposal is the nearest to the center of its group, and the last one is the farthest.
  await vi.waitFor(() =>
    expect(t.samples('sourdough starter')).toEqual([
      'Most typical @author1 Words of bookmark 1',
      'Least typical @author0 Words of bookmark 3',
    ]),
  );
  await vi.waitFor(() =>
    expect(t.samples('Group 2')).toEqual(['Most typical @author1 Words of bookmark 4', 'Least typical @author2 Words of bookmark 5']),
  );
});

it('the text about the groups does not scroll away with them', async () => {
  await show('361');
  const intro = screen.getByText('Bookd found these groups in your untagged bookmarks. Accept one to tag every bookmark in it.');
  expect(document.querySelector('.proposals')?.contains(intro)).toBe(false);
});

it('a proposal of one bookmark shows it with no word about how typical it is', async () => {
  const t = await show('349', 0, [{ ...BREAD, bookmarkIds: ['2'] }]);
  await vi.waitFor(() => expect(t.samples('sourdough starter')).toEqual(['@author2 Words of bookmark 2']));
});

const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent;

it('"Show all" opens the page of the proposal, and the way back ends at the same button', async () => {
  const t = await show('341', 7, [BREAD, LINUX]);
  await userEvent.click(t.card('linux').getByRole('button', { name: 'Show all 5' }));
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('linux');
  expect(screen.queryByRole('region', { name: 'Suggested tag sourdough starter' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Suggested tags' }));
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Suggested tags');
  expect(focused()).toBe('Show all 5');
});

it('a proposal whose bookmarks are all on its card opens too', async () => {
  const t = await show('359');
  await userEvent.click(t.card('Group 2').getByRole('button', { name: 'Open the group' }));
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Group 2');
});

it('a click on a sample opens the bookmark', async () => {
  const t = await show('342');
  await userEvent.click(await t.card('sourdough starter').findByRole('button', { name: /Words of bookmark 3/ }));
  expect(t.onOpen.mock.calls).toEqual([['3']]);
});

it('"Accept" and "Drop" act on their proposal', async () => {
  const t = await show('343');
  await userEvent.click(screen.getByRole('button', { name: 'Accept the suggested tag sourdough starter' }));
  await userEvent.click(screen.getByRole('button', { name: 'Drop the suggested tag Group 2' }));
  expect(t.actions.acceptProposal.mock.calls).toEqual([['a']]);
  expect(t.actions.dropProposal.mock.calls).toEqual([['b']]);
  expect(screen.getByRole('button', { name: 'Accept the suggested tag sourdough starter' }).textContent).toBe('Accept');
});

it('a click on the name makes it a field', async () => {
  const t = await show('344');
  await userEvent.click(screen.getByRole('button', { name: 'Rename the suggested tag Group 2' }));
  expect(t.card('Group 2').getByRole<HTMLInputElement>('textbox', { name: 'New name of the suggested tag Group 2' }).value).toBe('Group 2');
  await userEvent.keyboard('Pasta{Enter}');
  expect(t.actions.renameProposal.mock.calls).toEqual([['b', 'Pasta', undefined]]);
  expect(focused()).toBe('Rename the suggested tag Group 2');
});

it('"Accept all" asks first', async () => {
  const t = await show('345');
  await userEvent.click(screen.getByRole('button', { name: 'Accept all' }));
  expect(t.actions.ask.mock.calls).toEqual([[{ kind: 'accept-all', count: 2 }]]);
  expect(t.actions.acceptProposal).not.toHaveBeenCalled();
});

it('says how many untagged bookmarks are in no proposal', async () => {
  await show('346', 1240, [BREAD]);
  expect(screen.getByText('1,240 untagged bookmarks are in none of these groups.')).toBeTruthy();
  expect(screen.getByText('1 suggestion')).toBeTruthy();
});

it('leaves out a sample whose bookmark is gone', async () => {
  const t = await show('347', 0, [{ ...BREAD, bookmarkIds: ['99', '1', '2'] }]);
  await vi.waitFor(() => expect(t.samples('sourdough starter')).toEqual(['Least typical @author2 Words of bookmark 2']));
});

it('gives the focus to the proposal that takes the place of one that is accepted or dropped', async () => {
  const third: Proposal = { id: 'c', name: 'Group 3', nameFrom: 'words', bookmarkIds: ['5'], state: 'open' };
  const t = await show('348', 0, [BREAD, PASTA, third]);
  const view = (proposals: Proposal[]) => t.view.rerender(t.wrap(<View db={t.db} proposals={proposals} outside={0} onOpen={t.onOpen} />));
  await userEvent.click(screen.getByRole('button', { name: 'Drop the suggested tag Group 2' }));
  // The page has not read the change yet: the focus stays.
  view([BREAD, PASTA, third]);
  expect(focused()).toBe('Drop the suggested tag Group 2');
  view([BREAD, third]);
  expect(focused()).toBe('Rename the suggested tag Group 3');
  // The last one of the list: the one before it gets the focus.
  await userEvent.click(screen.getByRole('button', { name: 'Accept the suggested tag Group 3' }));
  view([BREAD]);
  expect(focused()).toBe('Rename the suggested tag sourdough starter');
  await userEvent.click(screen.getByRole('button', { name: 'Accept the suggested tag sourdough starter' }));
  view([]);
  expect(screen.queryByRole('region')).toBeNull();
});

it('shows the further tags of a proposal, each with the number of its bookmarks', async () => {
  const t = await show('350', 0, [LINUX, BREAD]);
  const extras = t.card('linux').getByRole('list', { name: 'Further tags' });
  expect(
    within(extras)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['infosec2 of 5 bookmarks', 'Cron jobs3 of 5 bookmarks']);
  await userEvent.hover(extras.querySelector('.proposal__some')!);
  expect(await screen.findByText('2 bookmarks of this group say "infosec"')).toBeTruthy();
  // The main tag is still the name of the card, with the size of the group.
  expect(t.card('linux').getByRole('button', { name: 'Rename the suggested tag linux' })).toBeTruthy();
  expect(t.card('linux').getByText('5 bookmarks')).toBeTruthy();
  // A proposal of one tag has no such line.
  expect(t.card('sourdough starter').queryByRole('list', { name: 'Further tags' })).toBeNull();
  expect(t.card('sourdough starter').queryByText('On some of them:')).toBeNull();
  expect(t.card('linux').getByText('On some of them:')).toBeTruthy();
});

it('a click on the name of a further tag makes it a field', async () => {
  const t = await show('351', 0, [LINUX]);
  await userEvent.click(t.card('linux').getByRole('button', { name: 'Rename the suggested tag Cron jobs' }));
  await userEvent.keyboard('Timers{Enter}');
  expect(t.actions.renameProposal.mock.calls).toEqual([['l', 'Timers', 'cron']]);
  expect(focused()).toBe('Rename the suggested tag Cron jobs');
});

it('the ✕ of a further tag leaves that tag out of the proposal', async () => {
  const t = await show('352', 0, [LINUX]);
  await userEvent.click(t.card('linux').getByRole('button', { name: 'Leave out the suggested tag infosec' }));
  expect(t.actions.dropProposalTag.mock.calls).toEqual([['l', 'infosec']]);
  expect(t.actions.dropProposal).not.toHaveBeenCalled();
});

it('the two samples of a proposal have no tags and no button of their own', async () => {
  const t = await show('353', 0, [LINUX]);
  await vi.waitFor(() => expect(t.samples('linux')).toHaveLength(2));
  expect(t.card('linux').queryByRole('button', { name: 'Take out of the group' })).toBeNull();
  expect(t.card('linux').queryByRole('button', { name: /^Take the tag/ })).toBeNull();
});

it('gives the focus to the name when a further tag is left out', async () => {
  const t = await show('357', 0, [LINUX]);
  await userEvent.click(t.card('linux').getByRole('button', { name: 'Leave out the suggested tag Cron jobs' }));
  // The page has not read the change yet: the focus stays.
  t.rerender([{ ...LINUX }]);
  expect(focused()).toBe('Leave out the suggested tag Cron jobs');
  t.rerender([{ ...LINUX, extras: [LINUX.extras![0]!] }]);
  expect(focused()).toBe('Rename the suggested tag linux');
});

it('gives the focus to the next proposal when the one with the open page is gone', async () => {
  const t = await show('358', 0, [LINUX, BREAD, PASTA]);
  await userEvent.click(t.card('sourdough starter').getByRole('button', { name: 'Show all 3' }));
  await userEvent.click(screen.getByRole('button', { name: 'Accept the suggested tag sourdough starter' }));
  expect(t.actions.acceptProposal.mock.calls).toEqual([['a']]);
  t.rerender([LINUX, PASTA]);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Suggested tags');
  expect(focused()).toBe('Rename the suggested tag Group 2');
});
