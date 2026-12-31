import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PICTURE_MODEL } from '@/lib/embed/model';
import { keepFiles } from '@/lib/embed/testing/keep-files';
import { SearchInMenu } from './SearchInMenu';
import { type SearchIn, searchInItem } from './settings';

const AT_START = searchInItem.fallback;
const NONE: SearchIn = { postWords: false, pictureText: false, meaning: false, pictureMeaning: false };

const item = (name: string, description?: string | RegExp) => screen.findByRole('menuitemcheckbox', { name, description });
const state = async (name: string, attribute: string) => (await item(name)).getAttribute(attribute);

it('has a checkbox for each way of search', async () => {
  const onChange = vi.fn();
  render(<SearchInMenu value={{ ...AT_START, meaning: false }} onChange={onChange} />);
  await userEvent.click(screen.getByRole('button', { name: 'Search in (some are off)' }));
  expect(await state('Words in the post', 'aria-checked')).toBe('true');
  expect(await state('Text in pictures', 'aria-checked')).toBe('true');
  expect(await state('Similar meaning', 'aria-checked')).toBe('false');
  await userEvent.click(await item('Words in the post'));
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...AT_START, postWords: false, meaning: false });
  // The menu stays open for a second change.
  await userEvent.click(await item('Similar meaning'));
  expect(onChange).toHaveBeenLastCalledWith(AT_START);
});

it('keeps the last way on, and says why', async () => {
  const onChange = vi.fn();
  render(<SearchInMenu value={{ ...NONE, meaning: true }} onChange={onChange} />);
  await userEvent.click(screen.getByRole('button', { name: 'Search in (some are off)' }));
  expect((await item('Similar meaning', 'At least one has to stay on')).getAttribute('aria-disabled')).toBe('true');
  await item('Words in the post', 'Also its author, links and your note');
  await userEvent.click(await item('Similar meaning'));
  expect(onChange).not.toHaveBeenCalled();
  await userEvent.click(await item('Words in the post'));
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...NONE, meaning: true, postWords: true });
});

it('marks its button only while a way that is on at the start is off', () => {
  const { rerender } = render(<SearchInMenu value={AT_START} onChange={() => {}} />);
  const marked = () => screen.getByRole('button', { name: /Search in/ }).hasAttribute('data-off');
  expect(marked()).toBe(false);
  rerender(<SearchInMenu value={{ ...AT_START, pictureMeaning: true }} onChange={() => {}} />);
  expect(marked()).toBe(false);
  rerender(<SearchInMenu value={{ ...AT_START, pictureMeaning: true, pictureText: false }} onChange={() => {}} />);
  expect(marked()).toBe(true);
});

it('says what "What pictures show" does, and what turning it on downloads', async () => {
  const { rerender } = render(<SearchInMenu value={AT_START} onChange={() => {}} />);
  await userEvent.click(screen.getByRole('button', { name: 'Search in' }));
  expect((await item('What pictures show', /finds photos of red cars.*Downloads 154 MB, once/)).getAttribute('aria-checked')).toBe('false');
  rerender(<SearchInMenu value={{ ...AT_START, pictureMeaning: true }} onChange={() => {}} />);
  expect((await item('What pictures show', /finds photos of red cars$/)).getAttribute('aria-checked')).toBe('true');
  // Off again before the end of the download, and after it.
  rerender(<SearchInMenu value={AT_START} onChange={() => {}} />);
  await item('What pictures show', /Downloads 154 MB, once/);
  rerender(<SearchInMenu value={{ ...AT_START, pictureMeaning: true }} onChange={() => {}} />);
  await keepFiles(PICTURE_MODEL);
  rerender(<SearchInMenu value={AT_START} onChange={() => {}} />);
  await new Promise((done) => setTimeout(done, 20));
  await item('What pictures show', /finds photos of red cars$/);
});
