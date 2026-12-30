import { expect, it } from 'vitest';
import { canBeGrouped } from './propose.ts';

it('a bookmark in another language is not grouped', () => {
  expect(canBeGrouped('en', 'Sourdough starter doubled overnight', 3)).toBe(true);
  expect(canBeGrouped('no', 'Bakte surdeigsbrød i dag, og skorpen ble helt perfekt', 3)).toBe(false);
});

it('a bookmark with no language is grouped by its words', () => {
  expect(canBeGrouped('und', 'Sourdough starter doubled overnight', 3)).toBe(true);
  expect(canBeGrouped('zxx', 'How rivers move sand downstream', 3)).toBe(true);
  expect(canBeGrouped('qme', '', 3)).toBe(false);
  expect(canBeGrouped('', 'Sourdough starter doubled overnight', 3)).toBe(true);
});

it('a bookmark with fewer than three words that carry meaning is not grouped', () => {
  expect(canBeGrouped('en', 'this is insane 🤯', 3)).toBe(false);
  expect(canBeGrouped('en', 'Mondays, am I right?', 3)).toBe(false);
  expect(canBeGrouped('en', 'New paper on diffusion models', 3)).toBe(true);
});
