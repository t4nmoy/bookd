import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MergeDialog } from './MergeDialog';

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
  const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Merge into' });
  expect([...select.options].map((option) => option.text)).toEqual(['Pasta', 'Rice']);
  await userEvent.selectOptions(select, 'Rice');
  await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
  expect(onMerge).toHaveBeenCalledWith('t3');
});

it('has the first other tag picked at the start, and closes on Cancel', async () => {
  const onMerge = vi.fn();
  const onClose = vi.fn();
  render(<MergeDialog tag={BREAD} others={OTHERS} onMerge={onMerge} onClose={onClose} />);
  await screen.findByRole('dialog');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onMerge).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
  expect(onMerge).toHaveBeenCalledWith('t2');
});
