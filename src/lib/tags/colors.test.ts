import { expect, it } from 'vitest';
import { TAG_COLORS, freeColor } from './colors';

it('gives each new tag the colour that the fewest tags have', () => {
  const tags: { color?: number }[] = [];
  for (let i = 0; i < TAG_COLORS; i++) tags.push({ color: freeColor(tags) });
  expect(new Set(tags.map((tag) => tag.color)).size).toBe(TAG_COLORS);
  expect(freeColor(tags)).toBe(0);
  tags.splice(3, 1);
  expect(freeColor(tags)).toBe(3);
});

it('ignores tags with no colour or a colour that is not in the set', () => {
  expect(freeColor([{}, { color: 99 }, { color: 0 }])).toBe(1);
});
