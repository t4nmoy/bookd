import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Divider } from './Divider';

afterEach(() => vi.restoreAllMocks());

// A page of 1,240 px. The part before the border starts at 240 px and follows --share, from 300 to 600 px.
function setup() {
  const onSave = vi.fn();
  render(
    <div data-testid="app">
      <main data-testid="part" />
      <Divider name="--share" unit="share" label="Width of the list" onSave={onSave} />
    </div>,
  );
  const app = screen.getByTestId('app');
  const share = () => app.style.getPropertyValue('--share');
  const width = () => Math.min(600, Math.max(300, 1000 * Number(share() || '0.4')));
  const box = (left: number, size: () => number) => () => ({ left, width: size(), right: left + size() }) as DOMRect;
  app.getBoundingClientRect = box(0, () => 1240);
  screen.getByTestId('part').getBoundingClientRect = box(240, width);
  const border = screen.getByRole('separator', { name: 'Width of the list' });
  border.setPointerCapture = vi.fn();
  return { border, share, onSave };
}

it('a drag moves the border, and its end saves the share of the room', () => {
  const t = setup();
  fireEvent.pointerDown(t.border, { button: 0, clientX: 642, pointerId: 1 });
  fireEvent.pointerMove(t.border, { clientX: 742, pointerId: 1 });
  expect(t.share()).toBe('0.5');
  expect(t.onSave).not.toHaveBeenCalled();
  fireEvent.pointerUp(t.border, { clientX: 742, pointerId: 1 });
  expect(t.onSave).toHaveBeenCalledExactlyOnceWith(0.5);
  fireEvent.pointerMove(t.border, { clientX: 500, pointerId: 1 });
  expect(t.share()).toBe('0.5');
});

it('a drag past the limit saves the width that the page allows', () => {
  const t = setup();
  fireEvent.pointerDown(t.border, { button: 0, clientX: 640, pointerId: 1 });
  fireEvent.pointerMove(t.border, { clientX: 1200, pointerId: 1 });
  fireEvent.pointerUp(t.border, { clientX: 1200, pointerId: 1 });
  expect(t.onSave).toHaveBeenCalledExactlyOnceWith(0.6);
  expect(t.share()).toBe('0.6');
});

it('a click alone changes nothing', () => {
  const t = setup();
  fireEvent.pointerDown(t.border, { button: 0, clientX: 642, pointerId: 1 });
  fireEvent.pointerUp(t.border, { clientX: 642, pointerId: 1 });
  expect(t.onSave).not.toHaveBeenCalled();
  expect(t.share()).toBe('');
});

it('a double click goes back to the normal width', () => {
  const t = setup();
  fireEvent.keyDown(t.border, { key: 'ArrowRight' });
  fireEvent.doubleClick(t.border);
  expect(t.onSave).toHaveBeenLastCalledWith(null);
  expect(t.share()).toBe('');
});

it('the keys move the border, to its limits too, and say where it is', () => {
  const t = setup();
  const press = (key: string) => {
    fireEvent.keyDown(t.border, { key });
    return [t.onSave.mock.lastCall![0], t.border.getAttribute('aria-valuenow')];
  };
  fireEvent.focus(t.border);
  expect(t.border.getAttribute('aria-valuenow')).toBe('40');
  expect(press('ArrowRight')).toEqual([0.42, '42']);
  expect(press('ArrowLeft')).toEqual([0.4, '40']);
  expect(press('Home')).toEqual([0.3, '30']);
  expect(press('End')).toEqual([0.6, '60']);
  expect(press('Enter')).toEqual([null, '40']);
});
