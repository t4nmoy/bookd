import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { pickRange, useSelection } from './use-selection';

const SHOWN = ['1', '2', '3', '4', '5', '6', '7'];
const start = (openId: string | null = null) =>
  renderHook((props) => useSelection(props.shown, props.scope, props.openId), { initialProps: { shown: SHOWN, scope: 'all|', openId } });
const ids = (view: ReturnType<typeof start>) => view.result.current.selected;

it('picks the rows between two clicks', () => {
  expect(pickRange(SHOWN, '2', '5')).toEqual(['2', '3', '4', '5']);
  expect(pickRange(SHOWN, '5', '2')).toEqual(['2', '3', '4', '5']);
  expect(pickRange(SHOWN, '3', '3')).toEqual(['3']);
  expect(pickRange(SHOWN, null, '3')).toEqual(['3']);
  expect(pickRange(SHOWN, 'not-shown', '3')).toEqual(['3']);
});

it('selects, deselects and selects a run', () => {
  const view = start();
  act(() => view.result.current.toggle('2', false));
  act(() => view.result.current.toggle('4', true));
  expect(ids(view)).toEqual(['2', '3', '4']);
  act(() => view.result.current.toggle('3', false));
  expect(ids(view)).toEqual(['2', '4']);
});

it('starts each run at the last row that was selected alone', () => {
  const view = start();
  act(() => view.result.current.toggle('3', false));
  act(() => view.result.current.toggle('5', true));
  act(() => view.result.current.toggle('1', true));
  expect(ids(view)).toEqual(['1', '2', '3', '4', '5']);
  act(() => view.result.current.toggle('6', false));
  act(() => view.result.current.toggle('7', true));
  expect(ids(view)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
});

it('starts the first run at the open bookmark', () => {
  const view = start('3');
  act(() => view.result.current.toggle('5', true));
  expect(ids(view)).toEqual(['3', '4', '5']);
  // Another bookmark opens: the next run still starts where this one did.
  view.rerender({ shown: SHOWN, scope: 'all|', openId: '7' });
  act(() => view.result.current.toggle('2', true));
  expect(ids(view)).toEqual(['2', '3', '4', '5']);
});

it('starts a run at the open bookmark again when nothing is selected any more', () => {
  const view = start('5');
  act(() => view.result.current.toggle('1', false));
  act(() => view.result.current.toggle('1', false));
  act(() => view.result.current.toggle('6', true));
  expect(ids(view)).toEqual(['5', '6']);
});

it('selects one row with Shift when no row was selected or open before', () => {
  const view = start();
  act(() => view.result.current.toggle('3', true));
  expect(ids(view)).toEqual(['3']);
  act(() => view.result.current.toggle('5', true));
  expect(ids(view)).toEqual(['3', '4', '5']);
});

it('selects a run in the list that shows now', () => {
  const view = start();
  act(() => view.result.current.toggle('2', false));
  view.rerender({ shown: ['2', '4', '6'], scope: 'all|', openId: null });
  act(() => view.result.current.toggle('6', true));
  expect(ids(view)).toEqual(['2', '4', '6']);
});

it('selects every shown bookmark', () => {
  const view = start();
  act(() => view.result.current.all());
  expect(ids(view)).toEqual(SHOWN);
});

it('a selected row that left the list is selected again after an undo, and not after a new selection', () => {
  const view = start();
  const rest = SHOWN.filter((id) => id !== '2');
  act(() => view.result.current.toggle('2', false));
  view.rerender({ shown: rest, scope: 'all|', openId: null });
  expect(ids(view)).toEqual([]);
  view.rerender({ shown: SHOWN, scope: 'all|', openId: null });
  expect(ids(view)).toEqual(['2']);
  view.rerender({ shown: rest, scope: 'all|', openId: null });
  act(() => view.result.current.toggle('5', false));
  view.rerender({ shown: SHOWN, scope: 'all|', openId: null });
  expect(ids(view)).toEqual(['5']);
});

it('clears by itself on another list or search', () => {
  const view = start();
  act(() => view.result.current.toggle('2', false));
  view.rerender({ shown: SHOWN, scope: 'untagged|', openId: null });
  expect(ids(view)).toEqual([]);
  // The run of a click with Shift does not start at a row of the list before.
  act(() => view.result.current.toggle('5', true));
  expect(ids(view)).toEqual(['5']);
  act(() => view.result.current.clear());
  expect(ids(view)).toEqual([]);
});

it('forgets bookmarks that are not in the library any more', () => {
  const view = start();
  act(() => view.result.current.toggle('2', false));
  act(() => view.result.current.toggle('4', false));
  act(() => view.result.current.forget(['4', '9']));
  expect(ids(view)).toEqual(['2']);
  // The run of a click with Shift does not start at a forgotten row.
  act(() => view.result.current.toggle('6', true));
  expect(ids(view)).toEqual(['2', '6']);
});
