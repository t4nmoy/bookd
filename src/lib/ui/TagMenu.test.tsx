import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { TagCheckMenu, TagField, TagPickMenu } from './TagMenu';

const TAGS = [
  { id: 't1', name: 'Bread' },
  { id: 't2', name: 'Pasta' },
];
const items = () => screen.queryAllByRole('option').map((item) => item.textContent);
const open = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name }));
  return screen.findByRole<HTMLInputElement>('combobox');
};

it('lists the tags and gives the picked one', async () => {
  const onPick = vi.fn();
  render(<TagPickMenu label="Move to" tags={TAGS} onPick={onPick} />);
  expect(items()).toEqual([]);
  await open('Move to');
  expect(items()).toEqual(['Bread', 'Pasta']);
  await userEvent.click(screen.getByRole('option', { name: 'Pasta' }));
  expect(onPick.mock.calls).toEqual([['t2']]);
  await vi.waitFor(() => expect(items()).toEqual([]));
});

it('finds a tag by typing, and Enter picks it', async () => {
  const onPick = vi.fn();
  render(<TagPickMenu label="Move to" tags={TAGS} onPick={onPick} onNew={() => {}} />);
  const field = await open('Move to');
  await vi.waitFor(() => expect(document.activeElement).toBe(field));
  await userEvent.keyboard('pas');
  expect(items()).toEqual(['Pasta', 'Create "pas"']);
  await userEvent.keyboard('{Enter}');
  expect(onPick.mock.calls).toEqual([['t2']]);
});

it('makes a tag of the typed name', async () => {
  const onNew = vi.fn();
  render(<TagPickMenu label="Add tag" tags={TAGS} onPick={() => {}} onNew={onNew} />);
  await open('Add tag');
  await userEvent.keyboard('  Rice   dishes{Enter}');
  expect(onNew.mock.calls).toEqual([['Rice dishes']]);
});

it('makes no tag when the caller takes none, and is off with nothing to pick', async () => {
  const view = render(<TagPickMenu label="Remove tag" tags={TAGS} onPick={() => {}} />);
  await open('Remove tag');
  await userEvent.keyboard('rice');
  expect(items()).toEqual([]);
  expect(screen.getByText('No tag has this name.')).toBeTruthy();
  view.unmount();
  render(<TagPickMenu label="Remove tag" tags={[]} onPick={() => {}} />);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Remove tag' }).disabled).toBe(true);
});

it('picks nothing for keys on its closed button', async () => {
  const onPick = vi.fn();
  render(<TagPickMenu label="Move to" tags={TAGS} onPick={onPick} />);
  await open('Move to');
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(items()).toEqual([]));
  screen.getByRole('button', { name: 'Move to' }).focus();
  await userEvent.keyboard('pasta');
  expect(onPick).not.toHaveBeenCalled();
});

it('checks the tags of the bookmark, stays open, and is ready for the next word', async () => {
  const onToggle = vi.fn();
  render(<TagCheckMenu label="Tag this bookmark" tags={TAGS} checked={new Set(['t1'])} onToggle={onToggle} onNew={() => {}} />);
  const field = await open('Tag this bookmark');
  const chosen = () => screen.getAllByRole('option').map((item) => item.getAttribute('aria-selected'));
  expect(chosen()).toEqual(['true', 'false']);
  await userEvent.keyboard('pas{Enter}');
  expect(onToggle).toHaveBeenLastCalledWith('t2', true);
  expect(field.value).toBe('');
  expect(items()).toEqual(['Bread', 'Pasta']);
  await userEvent.click(screen.getByRole('option', { name: 'Bread' }));
  expect(onToggle.mock.calls).toEqual([
    ['t2', true],
    ['t1', false],
  ]);
  expect(items()).toEqual(['Bread', 'Pasta']);
});

it('checks tags and makes none when the caller takes none', async () => {
  render(<TagCheckMenu label="All tags" tags={TAGS} checked={new Set()} onToggle={() => {}} />);
  await open('All tags');
  await userEvent.keyboard('Rice');
  expect(items()).toEqual([]);
  expect(await screen.findByText('No tag has this name.')).toBeTruthy();
});

it('says how to make the first tag', async () => {
  const onNew = vi.fn();
  render(<TagCheckMenu label="Tag this bookmark" tags={[]} checked={new Set()} onToggle={() => {}} onNew={onNew} />);
  await open('Tag this bookmark');
  expect(await screen.findByText('No tags yet. Type a name to make one.')).toBeTruthy();
  await userEvent.keyboard('Rice');
  await userEvent.click(screen.getByRole('option', { name: 'Create "Rice"' }));
  expect(onNew.mock.calls).toEqual([['Rice']]);
});

it('shows the picked tag in a field, with a check mark in its menu', async () => {
  const onPick = vi.fn();
  render(<TagField label="Merge into" tags={TAGS} picked={TAGS[1]} onPick={onPick} />);
  const field = screen.getByRole('combobox', { name: 'Merge into' });
  expect(field.textContent).toBe('Pasta');
  await userEvent.click(field);
  await screen.findAllByRole('option');
  expect(screen.getAllByRole('option', { selected: true }).map((item) => item.textContent)).toEqual(['Pasta']);
  await userEvent.keyboard('br{Enter}');
  expect(onPick.mock.calls).toEqual([['t1']]);
  await vi.waitFor(() => expect(items()).toEqual([]));
});
