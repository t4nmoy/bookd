import { expect, it } from 'vitest';
import { GAP, columnsIn, heightIn } from './media-columns';

it('fills the room with columns of about 230 px', () => {
  for (let room = 460; room <= 2300; room += 10) {
    const { count, width } = columnsIn(room);
    expect(count * width + GAP * (count - 1)).toBeCloseTo(room);
    expect(width).toBeGreaterThan(180);
    expect(width).toBeLessThan(285);
  }
  expect(columnsIn(1160).count).toBe(5);
});

it('has two columns at least', () => {
  expect(columnsIn(300)).toEqual({ count: 2, width: 147 });
});

it('shows a picture whole, cuts a very wide and a very tall one, and takes 4:3 for an unknown size', () => {
  const heights = [
    { width: 1600, height: 900 },
    { width: 1170, height: 2100 },
    { width: 5000, height: 100 },
    { width: 100, height: 5000 },
    { width: 0, height: 0 },
  ].map((picture) => heightIn(240, picture));
  expect(heights).toEqual([135, 431, 100, 436, 180]);
});
