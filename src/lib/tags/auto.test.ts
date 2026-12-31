import { expect, it } from 'vitest';
import { type TagCenter, tagCenter, tagsFor } from './auto.ts';
import { unit } from './vectors.ts';

const LIMITS = { floor: 0.4, ownShare: 0.25, minTagged: 3 };
const v = (...numbers: number[]) => unit(Float32Array.from(numbers));

it('a tag with fewer than three bookmarks has no center', () => {
  expect(tagCenter('t', [v(1, 0), v(1, 0.1)], LIMITS)).toBeNull();
  expect(tagCenter('t', [], LIMITS)).toBeNull();
});

it('the center is in the middle of the bookmarks of the tag', () => {
  const { tagId, center } = tagCenter('t', [v(1, 0, 0), v(0, 1, 0), v(1, 1, 0)], LIMITS)!;
  expect(tagId).toBe('t');
  expect([...center].map((x) => Math.round(x * 1000) / 1000)).toEqual([0.707, 0.707, 0]);
});

it('the limit is the floor for a wide tag', () => {
  // Each bookmark has nothing in common with the two others.
  expect(tagCenter('t', [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)], LIMITS)!.limit).toBe(0.4);
});

it('the limit is the closeness of its own bookmarks for a narrow tag', () => {
  // Three bookmarks that say nearly the same, and one that is half about something else.
  const members = [v(1, 0, 0, 0), v(1, 0.1, 0, 0), v(1, 0, 0.1, 0), v(1, 0, 0, 1)];
  // The lowest quarter is left out: the limit is that of the three.
  expect(tagCenter('t', members, LIMITS)!.limit).toBeCloseTo(0.962, 2);
  expect(tagCenter('t', members, { ...LIMITS, ownShare: 0 })!.limit).toBeCloseTo(0.706, 2);
});

const centers: TagCenter[] = [
  { tagId: 'b', center: v(0, 1, 0), limit: 0.5 },
  { tagId: 'a', center: v(1, 0, 0), limit: 0.5 },
  { tagId: 'strict', center: v(1, 0, 0), limit: 0.85 },
  { tagId: 'between', center: v(1, 1, 0), limit: 0.9 },
];

it('gives the tags that are close enough, the nearest first', () => {
  // 0.8 to "a" and "strict", 0.6 to "b", 0.99 to "between".
  expect(tagsFor(v(0.8, 0.6, 0), centers, 3)).toEqual(['between', 'a', 'b']);
});

it('gives the given number of tags at most', () => {
  expect(tagsFor(v(0.8, 0.6, 0), centers, 2)).toEqual(['between', 'a']);
});

it('gives no tag to a vector that is close to no center', () => {
  expect(tagsFor(v(0, 0, 1), centers, 3)).toEqual([]);
  expect(tagsFor(v(1, 0, 0), [], 3)).toEqual([]);
});
