import type { MeaningHit } from '@/lib/indexer/messages';
import type { KeywordHit, MatchReason } from './keyword-index';

export interface SearchHit {
  bookmarkId: string;
  reason: MatchReason;
  // The words of the bookmark that the search marks. A hit by meaning alone has none.
  terms: string[];
  // The picture that matches, by its text or by what it shows. undefined: the match is not in a picture.
  picture?: number;
}

export const RANK_CONSTANT = 60;

// Merges the two lists by rank: a bookmark gets the sum of 1 ÷ (60 + rank) over the lists that hold it.
// The scores of the lists are never compared: they come from two methods. null: this way of search took no part.
// pictures: the hits by what a picture shows. They are wrong more often, so those that nothing else finds come last.
export function mergeHits(keyword: KeywordHit[], meaning: MeaningHit[] | null, pictures: MeaningHit[] | null): SearchHit[] {
  const merged = new Map<string, { hit: SearchHit; sum: number; byWords: number; byMeaning: number }>();
  keyword.forEach(({ bookmarkId, reason, terms, picture }, rank) => {
    merged.set(bookmarkId, {
      hit: { bookmarkId, reason, terms, ...(picture !== undefined && { picture }) },
      sum: 1 / (RANK_CONSTANT + rank + 1),
      byWords: rank,
      byMeaning: Number.POSITIVE_INFINITY,
    });
  });
  (meaning ?? []).forEach(({ bookmarkId, picture }, rank) => {
    const share = 1 / (RANK_CONSTANT + rank + 1);
    const known = merged.get(bookmarkId);
    if (known) {
      known.sum += share;
      known.byMeaning = rank;
    } else {
      merged.set(bookmarkId, {
        hit: { bookmarkId, reason: 'similar meaning', terms: [], ...(picture !== undefined && { picture }) },
        sum: share,
        byWords: Number.POSITIVE_INFINITY,
        byMeaning: rank,
      });
    }
  });
  const place = (a: number, b: number) => (a === b ? 0 : a - b);
  const found = [...merged.values()]
    .sort((a, b) => b.sum - a.sum || place(a.byWords, b.byWords) || place(a.byMeaning, b.byMeaning))
    .map((entry) => entry.hit);
  const further = (pictures ?? []).filter(({ bookmarkId }) => !merged.has(bookmarkId));
  return [
    ...found,
    ...further.map(({ bookmarkId, picture }): SearchHit => ({ bookmarkId, reason: 'similar picture', terms: [], picture })),
  ];
}
