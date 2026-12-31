import { expect, it } from 'vitest';
import { type GroupLimits, groupVectors } from './groups.ts';
import { unit } from './vectors.ts';

const LIMITS: GroupLimits = { start: 0.8, merge: 0.9, join: 0.7, rounds: 3, minGroup: 3 };
const noPause = async () => {};
const byIndex = (groups: number[][]) => groups.map((group) => [...group].sort((a, b) => a - b));

// A vector of length 1 in 6 dimensions: mostly along `axis`, a little along `side`.
function near(axis: number, side = axis, lean = 0): Float32Array {
  const vector = new Float32Array(6);
  vector[axis] = 1;
  vector[side]! += lean;
  return unit(vector);
}

it('groups the vectors that are close and leaves the others out', async () => {
  const vectors = [near(0), near(1), near(0, 3, 0.1), near(2), near(0, 4, 0.1), near(0, 5, 0.1)];
  expect(await groupVectors(vectors, LIMITS, noPause)).toEqual([[0, 2, 4, 5]]);
});

it('makes no group of fewer than the smallest size', async () => {
  const vectors = [near(0), near(0, 1, 0.1), near(2), near(3)];
  expect(await groupVectors(vectors, LIMITS, noPause)).toEqual([]);
});

it('two groups about the same thing become one', async () => {
  // Two seeds along axis 0 that lean to two sides: they are under `start` to each other, and their centers are over `merge`.
  const left = [near(0, 1, 0.35), near(0, 1, 0.36), near(0, 1, 0.37)];
  const right = [near(0, 2, 0.35), near(0, 2, 0.36), near(0, 2, 0.37)];
  const strict = { ...LIMITS, start: 0.95, merge: 0.85, join: 0.9 };
  expect(byIndex(await groupVectors([...left, ...right], strict, noPause))).toEqual([[0, 1, 2, 3, 4, 5]]);
  // With a higher limit for "the same thing" they stay two.
  expect(byIndex(await groupVectors([...left, ...right], { ...strict, merge: 0.99 }, noPause))).toEqual([
    [0, 1, 2],
    [3, 4, 5],
  ]);
});

it('a vector goes to the group of the nearest center', async () => {
  // The first seed takes vector 7, which is close to it. Vector 7 is closer to the center of the second group.
  const first = [near(0), near(0, 2, 1), near(0, 2, 1), near(0, 2, 1)];
  const second = [near(1), near(1, 3, 0.05), near(1, 4, 0.05)];
  const between = unit(Float32Array.from([0.62, 0.78, 0, 0, 0, 0]));
  const limits = { ...LIMITS, start: 0.6, merge: 0.99, join: 0.6 };
  const vectors = [...first, ...second, between];
  expect(byIndex(await groupVectors(vectors, { ...limits, rounds: 0 }, noPause))).toEqual([
    [0, 1, 2, 3, 7],
    [4, 5, 6],
  ]);
  expect(byIndex(await groupVectors(vectors, limits, noPause))).toEqual([
    [0, 1, 2, 3],
    [4, 5, 6, 7],
  ]);
});

it('the largest group is first, and in a group the nearest to the center', async () => {
  const small = [near(1), near(1, 2, 0.1), near(1, 3, 0.1)];
  const large = [near(0, 2, 0.3), near(0), near(0, 3, 0.2), near(0, 4, 0.1)];
  const groups = await groupVectors([...small, ...large], LIMITS, noPause);
  expect(groups.map((group) => group.length)).toEqual([4, 3]);
  // Vector 4 is along the axis of its group; vector 3 leans away the most.
  expect(groups[0]![0]).toBe(4);
  expect(groups[0]!.at(-1)).toBe(3);
});

it('pauses during the work', async () => {
  let pauses = 0;
  const vectors = Array.from({ length: 400 }, (_, i) => near(i % 6));
  await groupVectors(vectors, LIMITS, async () => {
    pauses += 1;
  });
  expect(pauses).toBeGreaterThan(1);
});

it('gives no group for no vector', async () => {
  expect(await groupVectors([], LIMITS, noPause)).toEqual([]);
});

it('the center of a merged group decides the next merge', async () => {
  // p and q are 50° apart: over `merge`. r is 50° off their plane: under `merge` from p and from q, over it from the middle of the two.
  const turn = (degrees: number) => (degrees * Math.PI) / 180;
  const p = Float32Array.from([Math.cos(turn(25)), Math.sin(turn(25)), 0, 0, 0, 0]);
  const q = Float32Array.from([Math.cos(turn(25)), -Math.sin(turn(25)), 0, 0, 0, 0]);
  const r = Float32Array.from([Math.cos(turn(50)), 0, Math.sin(turn(50)), 0, 0, 0]);
  const limits: GroupLimits = { start: 0.9, merge: 0.6, join: 0.5, rounds: 1, minGroup: 2 };
  // The pair that merges first is before the third group, and then after it.
  expect(byIndex(await groupVectors([p, p, q, q, r, r], limits, noPause))).toEqual([[0, 1, 2, 3, 4, 5]]);
  expect(byIndex(await groupVectors([r, r, p, p, q, q], limits, noPause))).toEqual([[0, 1, 2, 3, 4, 5]]);
  // Without the merge of p and q, r stays alone.
  expect(byIndex(await groupVectors([p, p, r, r], limits, noPause))).toEqual([
    [0, 1],
    [2, 3],
  ]);
});
