import type { MeaningHit } from '@/lib/indexer/messages';
import { type ListLimits, MEANING_LIMITS, countKept } from '@/lib/search/floor';
import type { SearchHit } from '@/lib/search/merge';

export function shownIds(listIds: string[], hits: SearchHit[] | null): string[] {
  if (hits === null) return listIds;
  const inList = new Set(listIds);
  return hits.map((hit) => hit.bookmarkId).filter((id) => inList.has(id));
}

// The hits of the open list, one for each bookmark. The band and the largest number count inside the list: a list is searched by itself.
export function bestInList(listIds: string[], hits: MeaningHit[] | null, limits: ListLimits): MeaningHit[] | null {
  if (hits === null) return null;
  const left = new Set(listIds);
  // The hits come best first, so the first one of a bookmark is its better one.
  const listed = hits.filter(({ bookmarkId }) => left.delete(bookmarkId));
  return listed.slice(
    0,
    countKept(
      listed.map((hit) => hit.score),
      limits,
    ),
  );
}

export function meaningInList(
  listIds: string[],
  hits: MeaningHit[] | null,
  { pictureText }: { pictureText: boolean },
): MeaningHit[] | null {
  const wanted = pictureText ? hits : (hits?.filter(({ picture }) => picture === undefined) ?? null);
  return bestInList(listIds, wanted, MEANING_LIMITS);
}
