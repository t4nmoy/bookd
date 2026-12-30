import { expect, it } from 'vitest';
import { MEANING_LIMITS, PICTURE_LIMITS, countKept, lowestKept, worthAsking } from './floor';

const LOOSE = { floor: 0.2, crowd: 50, base: 0.3, rate: 0.55 };
// `count` scores at even steps from `from` up to `to`, which is not one of them.
const even = (count: number, from: number, to: number) => Array.from({ length: count }, (_, i) => from + ((to - from) * i) / count);

it('keeps the scores over the floor that are near the best one', () => {
  const scores = [0.9, 0.8, 0.7, 0.5];
  expect(countKept(scores, { floor: 0.6, band: 0.25, most: 10 })).toBe(3);
  expect(countKept(scores, { floor: 0.6, band: 0.15, most: 10 })).toBe(2);
  expect(countKept(scores, { floor: 0.95, band: 1, most: 10 })).toBe(0);
  expect(countKept([], { floor: 0, band: 1, most: 10 })).toBe(0);
});

it('keeps no more hits than the limit allows', () => {
  expect(countKept([0.9, 0.89, 0.88, 0.87], { floor: 0, band: 1, most: 2 })).toBe(2);
});

it('asks a hit to stand out from the crowd of its search', () => {
  // 100 scores from 0.400 to 0.499: the middle is 0.450 and one spread under it is 0.415.
  const lowest = 0.45 + (0.3 + 0.55 * Math.log(100)) * 0.035;
  expect(lowestKept(even(100, 0.4, 0.5), LOOSE)).toBeCloseTo(lowest, 6);
  expect(lowestKept(even(100, 0.4, 0.5).reverse(), LOOSE)).toBeCloseTo(lowest, 6);
});

it('asks more of a hit in a larger library', () => {
  const small = lowestKept(even(100, 0.4, 0.5), LOOSE);
  const large = lowestKept(even(10_000, 0.4, 0.5), LOOSE);
  expect(large).toBeCloseTo(0.45 + (0.3 + 0.55 * Math.log(10_000)) * 0.03413, 4);
  expect(large - small).toBeGreaterThan(0.08);
});

it('does not go under the floor', () => {
  expect(lowestKept(even(100, 0.4, 0.5), { ...LOOSE, floor: 0.61 })).toBe(0.61);
});

it('looks only at the floor in a library that is too small to have a crowd', () => {
  expect(lowestKept(even(49, 0.4, 0.5), LOOSE)).toBe(0.2);
  expect(lowestKept(even(50, 0.4, 0.5), LOOSE)).toBeGreaterThan(0.5);
  expect(lowestKept([], LOOSE)).toBe(0.2);
});

it('keeps a subject that a third of the library is about', () => {
  const lowest = lowestKept([...even(70, 0.4, 0.47), ...Array.from({ length: 30 }, () => 0.8)], LOOSE);
  expect(lowest).toBeGreaterThan(0.47);
  expect(lowest).toBeLessThan(0.8);
});

it('has limits that were measured', () => {
  expect(MEANING_LIMITS.floor).toBeGreaterThan(0.3);
  expect(MEANING_LIMITS.floor).toBeLessThan(0.9);
  expect(MEANING_LIMITS.crowd).toBeGreaterThanOrEqual(20);
  expect(MEANING_LIMITS.base + MEANING_LIMITS.rate * Math.log(MEANING_LIMITS.crowd)).toBeGreaterThan(1);
  expect(MEANING_LIMITS.rate).toBeGreaterThan(0);
  expect(MEANING_LIMITS.band).toBeGreaterThan(0);
  expect(MEANING_LIMITS.most).toBeGreaterThanOrEqual(10);
});

it('asks a query that has two letters or digits at least', () => {
  for (const query of ['AI', 'bread', '42', 'C3', 'a b']) expect(worthAsking(query)).toBe(true);
  for (const query of ['', '   ', 'a', '(', '!!!', '🙂 !', 'C#']) expect(worthAsking(query)).toBe(false);
});

it('asks the same of a picture in a library of any size', () => {
  const lowest = (count: number) => lowestKept(even(count, 0.2, 0.3), PICTURE_LIMITS);
  expect(lowest(100)).toBeCloseTo(0.25 + 2.5 * 0.035, 6);
  expect(lowest(10_000)).toBeCloseTo(lowest(100), 2);
  expect(lowestKept(even(100, 0.1, 0.2), PICTURE_LIMITS)).toBe(0.25);
});
