import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { SelectionBar } from './SelectionBar';
import { fakeOrganize } from './testing';

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const pick = async (menu: string, item: string) => {
  await userEvent.click(button(menu));
  await userEvent.click(await screen.findByRole('option', { name: item }));
};

it('counts the selection, selects all and clears', async () => {
  const onAll = vi.fn();
  const onClear = vi.fn();
  const t = fakeOrganize();
  const view = render(t.wrap(<SelectionBar selected={['3', '1', '2']} total={5} onAll={onAll} onClear={onClear} />));
  expect(screen.getByText('3 selected')).toBeTruthy();
  await userEvent.click(button('Select all'));
  expect(onAll).toHaveBeenCalledOnce();
  await userEvent.click(button('Clear the selection'));
  expect(onClear).toHaveBeenCalledOnce();
  view.rerender(t.wrap(<SelectionBar selected={['1', '2', '3', '4', '5']} total={5} onAll={onAll} onClear={onClear} />));
  expect(button('Select all').disabled).toBe(true);
});

it('tags, untags, moves and removes the selected bookmarks', async () => {
  const t = fakeOrganize({ openTagId: 't1' });
  render(t.wrap(<SelectionBar selected={['3', '1']} total={5} onAll={() => {}} onClear={() => {}} />));
  await pick('Add tag', 'Pasta');
  expect(t.actions.addTag).toHaveBeenCalledWith(['3', '1'], 't2');
  await pick('Remove tag', 'Bread');
  expect(t.actions.removeTag).toHaveBeenCalledWith(['3', '1'], 't1');
  await pick('Move to', 'Pasta');
  expect(t.actions.moveTo).toHaveBeenCalledWith(['3', '1'], 't2');
  await userEvent.click(button('Remove from library'));
  expect(t.actions.ask).toHaveBeenCalledWith({ kind: 'remove', bookmarkIds: ['3', '1'] });
});

it('puts a new tag on the selected bookmarks', async () => {
  const t = fakeOrganize();
  render(t.wrap(<SelectionBar selected={['3', '1']} total={5} onAll={() => {}} onClear={() => {}} />));
  await userEvent.click(button('Add tag'));
  await screen.findByRole('combobox');
  await userEvent.keyboard('Rice{Enter}');
  const [name, onTag] = t.actions.newTag.mock.lastCall!;
  expect(name).toBe('Rice');
  onTag('t9');
  expect(t.actions.addTag).toHaveBeenCalledWith(['3', '1'], 't9');
});

it('has no "Move to" outside the list of a tag, and no new tag in "Remove tag"', async () => {
  const t = fakeOrganize();
  render(t.wrap(<SelectionBar selected={['1']} total={5} onAll={() => {}} onClear={() => {}} />));
  expect(screen.queryByRole('button', { name: 'Move to' })).toBeNull();
  await userEvent.click(button('Remove tag'));
  await screen.findByRole('option', { name: 'Bread' });
  expect(screen.getAllByRole('option').map((item) => item.textContent)).toEqual(['Bread', 'Pasta']);
  await userEvent.keyboard('Rice');
  expect(screen.queryByRole('option')).toBeNull();
});
