import { expect, it } from 'vitest';
import type { SearchHit } from '@/lib/search/merge';
import { bestInList, meaningInList, shownIds } from './shown-ids';

const hit = (bookmarkId: string): SearchHit => ({ bookmarkId, reason: 'words match', terms: [] });

it('shows the whole list when there is no search', () => {
  expect(shownIds(['3', '1', '2'], null)).toEqual(['3', '1', '2']);
});

it('shows the hits in hit order, limited to the list', () => {
  expect(shownIds(['3', '1', '2'], [hit('2'), hit('9'), hit('3')])).toEqual(['2', '3']);
  expect(shownIds(['3', '1', '2'], [])).toEqual([]);
});

const ALL = { pictureText: true };
const LIMITS = { floor: 0.6, band: 0.1, most: 30 };

it('applies the band and the largest number to the hits of the open list', () => {
  const onX = Array.from({ length: 40 }, (_, i) => ({ bookmarkId: `x${i}`, score: 0.8 - i * 0.001 }));
  const hits = [...onX, { bookmarkId: 'g1', score: 0.75 }, { bookmarkId: 'g2', score: 0.66 }, { bookmarkId: 'g3', score: 0.64 }];
  expect(bestInList(['g3', 'g2', 'g1'], hits, LIMITS)).toEqual([
    { bookmarkId: 'g1', score: 0.75 },
    { bookmarkId: 'g2', score: 0.66 },
  ]);
  const all = hits.map((hit) => hit.bookmarkId);
  expect(bestInList(all, hits, LIMITS)!.map((hit) => hit.bookmarkId)).toEqual(onX.slice(0, 30).map((hit) => hit.bookmarkId));
});

it('has no hits by meaning when search by meaning took no part', () => {
  expect(meaningInList(['1'], null, ALL)).toBeNull();
  expect(bestInList(['1'], null, LIMITS)).toBeNull();
});

it('takes the better one of the two hits of a bookmark, and no picture when their text is off', () => {
  const hits = [
    { bookmarkId: '1', score: 0.9, picture: 0 },
    { bookmarkId: '2', score: 0.88 },
    { bookmarkId: '1', score: 0.85 },
  ];
  expect(meaningInList(['1', '2'], hits, ALL)).toEqual([hits[0], hits[1]]);
  expect(meaningInList(['1', '2'], hits, { pictureText: false })).toEqual([hits[1], hits[2]]);
});
