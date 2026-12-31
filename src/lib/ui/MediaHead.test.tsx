import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { mediaOf } from '@/lib/media/media-of';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { MediaHead } from './MediaHead';

const all = mediaOf(makeBookmark(1, { media: [makeMedia(), makeMedia(), makeMedia('video')] }));
const TAGS = [
  { id: 't1', name: 'Bread' },
  { id: 't2', name: 'Pasta' },
];

function head(over: Partial<Parameters<typeof MediaHead>[0]> = {}) {
  const handlers = { onKind: vi.fn(), onTags: vi.fn(), onDownload: vi.fn() };
  const show = (more = {}) => (
    <MediaHead media={{ all, shown: all }} kind="all" tags={TAGS} chosen={[]} {...handlers} {...over} {...more} />
  );
  return { ...handlers, show };
}

it('counts the kinds, and gives the one that is chosen', async () => {
  const t = head();
  render(t.show());
  expect(screen.getByRole('group', { name: 'Show' }).textContent).toBe('All3Pictures2Videos1');
  await userEvent.click(screen.getByRole('button', { name: /Pictures/ }));
  expect(t.onKind).toHaveBeenCalledWith('pictures');
});

it('adds a tag to the chosen ones and takes one away, with the menu open', async () => {
  const t = head();
  const view = render(t.show());
  expect(screen.queryByRole('button', { name: 'Show all tags' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'All tags' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Pasta' }));
  expect(t.onTags).toHaveBeenLastCalledWith(['t2']);
  view.rerender(t.show({ chosen: [TAGS[1]] }));
  await userEvent.click(screen.getByRole('option', { name: 'Bread' }));
  expect(t.onTags).toHaveBeenLastCalledWith(['t2', 't1']);
  view.rerender(t.show({ chosen: [TAGS[1], TAGS[0]] }));
  await userEvent.click(screen.getByRole('option', { name: 'Pasta' }));
  expect(t.onTags).toHaveBeenLastCalledWith(['t1']);
});

it('names the first chosen tag, counts the others, and lets go of all', async () => {
  const t = head({ chosen: [TAGS[1]!, TAGS[0]!] });
  render(t.show());
  expect(within(screen.getByRole('group', { name: 'Tag' })).getAllByRole('button')[0]!.textContent).toBe('Pasta+1');
  await userEvent.click(screen.getByRole('button', { name: 'Show all tags' }));
  expect(t.onTags.mock.calls).toEqual([[[]]]);
});

it('has no menu of tags in a library without tags', () => {
  render(head({ tags: [] }).show());
  expect(screen.queryByRole('button', { name: 'All tags' })).toBeNull();
});

it('starts no second download while one runs', () => {
  render(head({ onDownload: undefined }).show());
  expect(screen.getByRole('button', { name: 'Download all' })).toHaveProperty('disabled', true);
});
