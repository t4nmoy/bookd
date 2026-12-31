import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MergeDialog } from './MergeDialog';
import { pickMergeTag } from './testing';

const BREAD = { id: 't1', name: 'Bread' };
const OTHERS = [
  { id: 't2', name: 'Pasta' },
  { id: 't3', name: 'Rice' },
];

it('gives the picked tag', async () => {
  const onMerge = vi.fn();
  render(<MergeDialog tag={BREAD} others={OTHERS} onMerge={onMerge} onClose={() => {}} />);
  const dialog = await screen.findByRole('dialog');
  expect(dialog.textContent).toContain('Merge "Bread" into another tag');
  expect(dialog.textContent).toContain('Every bookmark of "Bread" gets the tag that you pick. Then Bookd deletes "Bread".');
  const field = screen.getByRole('combobox', { name: 'Merge into' });
  await pickMergeTag('Rice');
  expect(field.textContent).toBe('Rice');
  await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
  expect(onMerge).toHaveBeenCalledWith('t3');
});

it('merges nothing before a tag is picked, and closes on Cancel', async () => {
  const onMerge = vi.fn();
  const onClose = vi.fn();
  render(<MergeDialog tag={BREAD} others={OTHERS} onMerge={onMerge} onClose={onClose} />);
  await screen.findByRole('dialog');
  expect(screen.getByRole('combobox', { name: 'Merge into' }).textContent).toBe('Choose a tag');
  const merge = screen.getByRole<HTMLButtonElement>('button', { name: 'Merge' });
  expect(merge.disabled).toBe(true);
  await userEvent.click(merge);
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onMerge).not.toHaveBeenCalled();
});

it('merges nothing when the picked tag is gone, until another one is picked', async () => {
  const onMerge = vi.fn();
  const dialog = (others: typeof OTHERS) => <MergeDialog tag={BREAD} others={others} onMerge={onMerge} onClose={() => {}} />;
  const view = render(dialog(OTHERS));
  await pickMergeTag('Pasta');
  view.rerender(dialog(OTHERS.slice(1)));
  const merge = await screen.findByRole<HTMLButtonElement>('button', { name: 'Merge' });
  expect(merge.disabled).toBe(true);
  await pickMergeTag('Rice');
  await userEvent.click(merge);
  expect(onMerge.mock.calls).toEqual([['t3']]);
});
