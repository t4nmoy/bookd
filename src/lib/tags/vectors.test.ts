import { expect, it } from 'vitest';
import { averageOf, centerOf, centered, dot, unit } from './vectors.ts';

const v = (...numbers: number[]) => Float32Array.from(numbers);
const rounded = (vector: Float32Array) => [...vector].map((x) => Math.round(x * 1000) / 1000);

it('gives a vector the length 1 and leaves a zero vector', () => {
  expect(rounded(unit(v(3, 4)))).toEqual([0.6, 0.8]);
  expect(rounded(unit(v(0, 0)))).toEqual([0, 0]);
});

it('multiplies two vectors', () => {
  expect(dot(v(1, 2, 3), v(4, 5, 6))).toBe(32);
});

it('the center is the direction of the sum', () => {
  expect(rounded(centerOf([v(1, 0), v(0, 1)]))).toEqual([0.707, 0.707]);
  expect(rounded(centerOf([v(2, 0), v(1, 0)]))).toEqual([1, 0]);
});

it('takes the average away', () => {
  const vectors = [v(1, 0), v(0, 1), v(1, 1)];
  const average = averageOf(vectors);
  expect(rounded(average)).toEqual([0.667, 0.667]);
  // What is left of (1, 0) points away from the others.
  expect(rounded(centered(v(1, 0), average))).toEqual([0.447, -0.894]);
  expect(rounded(centered(average, average))).toEqual([0, 0]);
});
