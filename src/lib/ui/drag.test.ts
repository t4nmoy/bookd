import { expect, it } from 'vitest';
import { DRAG_TYPE, carried, carries, carry } from './drag';
import { fakeTransfer } from './testing';

it('carries the bookmarks of a drag', () => {
  const transfer = fakeTransfer();
  carry(transfer, ['3', '1']);
  expect(carries(transfer)).toBe(true);
  expect(carried(transfer)).toEqual(['3', '1']);
  expect(transfer.effectAllowed).toBe('copyMove');
});

it('reads nothing from another drag', () => {
  const text = fakeTransfer({ 'text/plain': '["1"]' });
  expect(carries(text)).toBe(false);
  expect(carried(text)).toEqual([]);
  expect(carried(fakeTransfer({ [DRAG_TYPE]: 'not JSON' }))).toEqual([]);
  expect(carried(fakeTransfer({ [DRAG_TYPE]: '{"id":"1"}' }))).toEqual([]);
  expect(carried(fakeTransfer({ [DRAG_TYPE]: '["1", 2, null, "3"]' }))).toEqual(['1', '3']);
});
