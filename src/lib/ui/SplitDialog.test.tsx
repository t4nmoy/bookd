import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { SplitAnswer } from '@/lib/indexer/messages';
import { SplitDialog } from './SplitDialog';

const LONG = { id: 't9', name: 'cybersecurity linux infosec' };
const ANSWER: SplitAnswer = {
  main: { name: 'infosec' },
  count: 20,
  extras: [{ name: 'linux', word: 'linux', bookmarkIds: ['1', '2', '3', '4'] }],
};

// The dialog with an answer that the test gives when it wants.
function show(existing: string[] = []) {
  let give: (answer: SplitAnswer | null) => void = () => {};
  const preview = vi.fn(() => new Promise<SplitAnswer | null>((resolve) => (give = resolve)));
  const handlers = { onSplit: vi.fn(), onClose: vi.fn() };
  render(<SplitDialog tag={LONG} existing={existing} preview={preview} {...handlers} />);
  return { ...handlers, preview, give: (answer: SplitAnswer | null) => give(answer) };
}
const lines = () => [...screen.getByRole('alertdialog').querySelectorAll('p')].map((line) => line.textContent);
const buttons = () => screen.getAllByRole('button').map((button) => button.textContent);

it('asks which short tags the tag would give, and waits for the answer', async () => {
  const t = show();
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Split the tag "cybersecurity linux infosec" into short tags');
  expect(t.preview.mock.calls).toEqual([['t9']]);
  expect(lines()).toEqual(['Bookd looks at the bookmarks of this tag…']);
  expect(buttons()).toEqual(['Cancel']);
});

it('shows the short tags and splits only after "Split"', async () => {
  const t = show(['Linux']);
  await screen.findByRole('alertdialog');
  t.give(ANSWER);
  await vi.waitFor(() => expect(buttons()).toEqual(['Cancel', 'Split']));
  expect(lines()).toEqual([
    '"infosec" goes on all 20 bookmarks of this tag.',
    '"linux" goes only on the 4 bookmarks that say it.',
    'You have the tag "Linux" already: the bookmarks join it.',
    'Then Bookd deletes "cybersecurity linux infosec".',
  ]);
  expect(t.onSplit).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Split' }));
  expect(t.onSplit.mock.calls).toEqual([[ANSWER]]);
});

it('has no "Split" when Bookd has no answer or no short tag', async () => {
  const none = show();
  await screen.findByRole('alertdialog');
  none.give(null);
  await vi.waitFor(() => expect(lines()).toEqual(['Bookd could not do this now. Try again in a moment.']));
  expect(buttons()).toEqual(['Close']);
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(none.onClose).toHaveBeenCalled();
});

it('says when the bookmarks of the tag share no word', async () => {
  const t = show();
  await screen.findByRole('alertdialog');
  t.give({ main: null, count: 7, extras: [] });
  await vi.waitFor(() => expect(lines()).toEqual(['Bookd found no word that the bookmarks of this tag share.']));
  expect(buttons()).toEqual(['Close']);
});

it('an answer that comes late for another tag is not shown', async () => {
  const gives: ((answer: SplitAnswer | null) => void)[] = [];
  const preview = vi.fn(() => new Promise<SplitAnswer | null>((resolve) => gives.push(resolve)));
  const dialog = (tag: { id: string; name: string }) => (
    <SplitDialog tag={tag} existing={[]} preview={preview} onSplit={() => {}} onClose={() => {}} />
  );
  const view = render(dialog(LONG));
  await screen.findByRole('alertdialog');
  view.rerender(dialog({ id: 't10', name: 'index postgres query' }));
  await vi.waitFor(() => expect(preview.mock.calls).toEqual([['t9'], ['t10']]));
  // The answer for the first tag.
  gives[0]!(ANSWER);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(lines()).toEqual(['Bookd looks at the bookmarks of this tag…']);
  gives[1]!({ main: { name: 'postgres' }, count: 8, extras: [] });
  await vi.waitFor(() =>
    expect(lines()).toEqual(['"postgres" goes on all 8 bookmarks of this tag.', 'Then Bookd deletes "index postgres query".']),
  );
});
