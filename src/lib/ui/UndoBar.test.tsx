import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UNDO_MS, UndoBar } from './UndoBar';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const undo = (text: string) => ({ text, restore: async () => {} });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it('goes away after 8 seconds', async () => {
  const onGone = vi.fn();
  render(<UndoBar undo={undo('"Bread" added')} onUndo={() => {}} onGone={onGone} />);
  expect(screen.getByText('"Bread" added')).toBeTruthy();
  expect(UNDO_MS).toBe(8000);
  await wait(UNDO_MS - 1);
  expect(onGone).not.toHaveBeenCalled();
  await wait(1);
  expect(onGone).toHaveBeenCalledTimes(1);
});

it('stays while the pointer or the keyboard is on it', async () => {
  const onGone = vi.fn();
  const view = render(<UndoBar undo={undo('one')} onUndo={() => {}} onGone={onGone} />);
  const bar = view.container.querySelector('.undo')!;
  fireEvent.pointerMove(bar);
  await wait(UNDO_MS * 2);
  expect(onGone).not.toHaveBeenCalled();
  fireEvent.pointerLeave(bar);
  screen.getByRole('button', { name: 'Undo' }).focus();
  await wait(UNDO_MS * 2);
  expect(onGone).not.toHaveBeenCalled();
  act(() => screen.getByRole('button', { name: 'Undo' }).blur());
  await wait(UNDO_MS);
  expect(onGone).toHaveBeenCalledTimes(1);
});

it('gives a new change its own 8 seconds, also when the last line went away under the pointer', async () => {
  const onGone = vi.fn();
  const view = render(<UndoBar undo={undo('one')} onUndo={() => {}} onGone={onGone} />);
  fireEvent.pointerMove(view.container.querySelector('.undo')!);
  view.rerender(<UndoBar undo={null} onUndo={() => {}} onGone={onGone} />);
  expect(view.container.querySelector('.undo')!.textContent).toBe('');
  view.rerender(<UndoBar undo={undo('two')} onUndo={() => {}} onGone={onGone} />);
  await wait(UNDO_MS);
  expect(onGone).toHaveBeenCalledTimes(1);
});
