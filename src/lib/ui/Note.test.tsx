import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NOTE_SAVE_MS, Note } from './Note';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your note' });
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

it('saves a moment after the last key', () => {
  const onSave = vi.fn();
  render(<Note saved="" onSave={onSave} />);
  type('Read');
  wait(NOTE_SAVE_MS - 1);
  type('Read this again.');
  wait(NOTE_SAVE_MS - 1);
  expect(onSave).not.toHaveBeenCalled();
  wait(1);
  expect(onSave.mock.calls).toEqual([['Read this again.']]);
  wait(5 * NOTE_SAVE_MS);
  expect(onSave).toHaveBeenCalledTimes(1);
});

it('saves at once when the field loses the focus', () => {
  const onSave = vi.fn();
  render(<Note saved="old" onSave={onSave} />);
  expect(field().value).toBe('old');
  type('new');
  fireEvent.blur(field());
  expect(onSave.mock.calls).toEqual([['new']]);
  wait(5 * NOTE_SAVE_MS);
  expect(onSave).toHaveBeenCalledTimes(1);
});

it('saves at once when the field leaves the page', () => {
  const onSave = vi.fn();
  const view = render(<Note saved="old" onSave={onSave} />);
  type('new');
  view.unmount();
  expect(onSave.mock.calls).toEqual([['new']]);
});

it('saves nothing when the text is the saved note', () => {
  const onSave = vi.fn();
  const view = render(<Note saved="old" onSave={onSave} />);
  fireEvent.blur(field());
  type('older');
  type('old');
  wait(NOTE_SAVE_MS);
  view.unmount();
  expect(onSave).not.toHaveBeenCalled();
});

it('keeps what the user types when the saved note changes', () => {
  const onSave = vi.fn();
  const view = render(<Note saved="" onSave={onSave} />);
  type('a');
  wait(NOTE_SAVE_MS);
  type('ab');
  // The answer of the library to the first save arrives after the second key.
  view.rerender(<Note saved="a" onSave={onSave} />);
  expect(field().value).toBe('ab');
  view.rerender(<Note saved="from another tab" onSave={onSave} />);
  expect(field().value).toBe('ab');
  wait(NOTE_SAVE_MS);
  expect(onSave.mock.calls).toEqual([['a'], ['ab']]);
});

it('follows the saved note while the user has not typed', () => {
  const view = render(<Note saved="one" onSave={() => {}} />);
  view.rerender(<Note saved="two" onSave={() => {}} />);
  expect(field().value).toBe('two');
});
