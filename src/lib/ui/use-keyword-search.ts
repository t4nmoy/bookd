import { useEffect, useMemo, useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import { type KeywordHit, KeywordIndex, type SearchText, upsertInChunks } from '@/lib/search/keyword-index';
import { watchNotes } from '@/lib/search/watch-notes';
import { watchTexts } from '@/lib/search/watch-texts';
import { type SearchIn, searchInItem } from './settings';

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// hits is null when the query is empty or only spaces. ready is false until the texts that exist are indexed.
export function useKeywordSearch(
  db: LibraryDb | null,
  query: string,
  { postWords, pictureText }: Pick<SearchIn, 'postWords' | 'pictureText'> = searchInItem.fallback,
): { hits: KeywordHit[] | null; ready: boolean } {
  const [indexed, setIndexed] = useState<{ index: KeywordIndex; batches: number } | null>(null);

  useEffect(() => {
    setIndexed(null);
    if (!db) return;
    const index = new KeywordIndex();
    let batches = 0;
    let stopped = false;
    let textsIn = false;
    let indexing: Promise<void> = Promise.resolve();
    const add = (rows: SearchText[], areTexts: boolean) => {
      indexing = indexing.then(async () => {
        if (stopped) return;
        await upsertInChunks(index, rows, pause);
        textsIn ||= areTexts;
        batches += 1;
        if (!stopped && textsIn) setIndexed({ index, batches });
      });
    };
    const stopTexts = watchTexts(db, (rows) => add(rows, true));
    const stopNotes = watchNotes(db, (rows) => add(rows, false));
    return () => {
      stopped = true;
      stopTexts();
      stopNotes();
    };
  }, [db]);

  const hits = useMemo(() => {
    if (query.trim() === '') return null;
    return indexed ? indexed.index.search(query, { postWords, pictureText }) : [];
  }, [indexed, query, postWords, pictureText]);
  return { hits, ready: indexed !== null };
}
