// Node also loads this file outside Vite (tools/), so it imports nothing.

export interface Limits {
  // A hit by meaning with a lower score is dropped.
  floor: number;
  // A library with fewer bookmarks has no crowd to compare a hit with: there only the floor counts.
  crowd: number;
  // A hit must be base + rate × ln(bookmarks) spreads over the middle score of its search.
  base: number;
  rate: number;
  // A hit that is further than this under the best hit of the search is dropped.
  band: number;
  // The largest number of hits by meaning for one search.
  most: number;
}
// The part that looks at the whole library, and the part that looks at the hits of one list.
export type LibraryLimits = Pick<Limits, 'floor' | 'crowd' | 'base' | 'rate'>;
export type ListLimits = Pick<Limits, 'floor' | 'band' | 'most'>;

// For the model of TEXT_MODEL: another model has another scale of scores, and needs new numbers.
// floor: measured on made-up posts with tools/meaning-floor.ts. base: measured on the owner's 2,001 bookmarks, with rows that were judged by hand.
// rate: measured on public posts that were judged by hand. band and most are not measured.
export const MEANING_LIMITS: Limits = { floor: 0.55, crowd: 50, base: -0.08, rate: 0.55, band: 0.1, most: 30 };

// For the small copies and PICTURE_MODEL. Measured on 10 searches in 300 pictures that the owner judged: 21 of the 32 results over it are right, and 24 right ones are under it.
// A distance to the best hit took away no wrong result, so there is no band. rate and most are not measured.
export const PICTURE_LIMITS: Limits = { floor: 0.25, crowd: 50, base: 2.5, rate: 0, band: Number.POSITIVE_INFINITY, most: 30 };

// The share of a bell curve that is more than one spread under its middle.
const ONE_SPREAD_UNDER = 0.1587;

// scores: one score for each bookmark of the library, in any order. Returns the lowest score that stays.
export function lowestKept(scores: ArrayLike<number>, limits: LibraryLimits): number {
  const count = scores.length;
  if (count < limits.crowd) return limits.floor;
  const sorted = Float64Array.from(scores).sort();
  const middle = sorted[Math.floor(count / 2)]!;
  // The spread comes from the lower half: the posts about the subject of the search are in the upper half.
  const spread = middle - sorted[Math.floor(count * ONE_SPREAD_UNDER)]!;
  return Math.max(limits.floor, middle + (limits.base + limits.rate * Math.log(count)) * spread);
}

// scores are sorted, best first. Returns how many of them stay.
export function countKept(scores: number[], limits: ListLimits): number {
  const lowest = Math.max(limits.floor, (scores[0] ?? 0) - limits.band);
  const end = scores.findIndex((score) => score < lowest);
  return Math.min(limits.most, end === -1 ? scores.length : end);
}

// The model makes a vector for every text, also for "(" or for one letter. Such a vector means nothing.
export function worthAsking(query: string): boolean {
  return (query.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2;
}
