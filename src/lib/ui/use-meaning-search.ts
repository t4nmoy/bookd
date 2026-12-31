import { useCallback, useEffect, useRef, useState } from 'react';
import type { IndexState, MeaningHit, OrganizeAnswer, SplitAnswer } from '@/lib/indexer/messages';
import { worthAsking } from '@/lib/search/floor';
import { type IndexClient, type MeaningAnswer, connectIndex } from './index-client';

export const MEANING_DEBOUNCE_MS = 150;
// While the bookmarks are read, the vectors change all the time. The same query is asked again once in this time at most.
export const REFRESH_EVERY_MS = 1_000;

export interface MeaningSearch {
  // null: no answer of search by meaning for this query.
  hits: MeaningHit[] | null;
  // The same for what the pictures show.
  pictureHits: MeaningHit[] | null;
  // true from the change of the query until its answer is here.
  pending: boolean;
  state: IndexState | null;
  // The user removed these bookmarks from the library.
  forget(bookmarkIds: string[]): void;
  // The two requests for tags to the offscreen document. null: no answer.
  propose(): Promise<OrganizeAnswer | null>;
  tagUntagged(): Promise<OrganizeAnswer | null>;
  // The short tags that the bookmarks of a tag would get. null: no answer.
  split(tagId: string): Promise<SplitAnswer | null>;
}

export function useMeaningSearch(
  userId: string | null,
  query: string,
  // The user searches in what pictures show.
  inPictures: boolean,
  connect: (userId: string) => IndexClient = connectIndex,
): MeaningSearch {
  const [client, setClient] = useState<IndexClient | null>(null);
  const [state, setState] = useState<IndexState | null>(null);
  const [answer, setAnswer] = useState<{ query: string; found: MeaningAnswer | null } | null>(null);
  const questions = useRef(0);
  // The last question, with the revision of the vectors at that time.
  const lastAsked = useRef<{ query: string; revision: number } | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revision = state?.revision ?? 0;
  const revisionNow = useRef(revision);
  revisionNow.current = revision;

  useEffect(() => {
    if (userId === null) return undefined;
    const opened = connect(userId);
    setClient(opened);
    const stopWatching = opened.watch(setState);
    return () => {
      stopWatching();
      opened.close();
      setClient(null);
      setState(null);
      setAnswer(null);
    };
  }, [userId, connect]);

  useEffect(() => client?.see(inPictures), [client, inPictures]);

  const asked = query.trim();
  const askable = client !== null && (state?.model === 'ready' || state?.sight?.model === 'ready') && worthAsking(asked);

  const ask = useCallback(
    (question: string) => {
      if (client === null) return;
      questions.current += 1;
      const mine = questions.current;
      lastAsked.current = { query: question, revision: revisionNow.current };
      void client.search(question).then((found) => {
        // An answer to an older question must not replace a newer one.
        if (questions.current === mine) setAnswer({ query: question, found });
      });
    },
    [client],
  );

  useEffect(() => {
    if (!askable) return undefined;
    const timer = setTimeout(() => ask(asked), MEANING_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      if (refreshTimer.current !== null) clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    };
  }, [askable, asked, ask]);

  useEffect(() => {
    if (!askable || refreshTimer.current !== null) return;
    const last = lastAsked.current;
    if (last === null || last.query !== asked || revision <= last.revision) return;
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      ask(asked);
    }, REFRESH_EVERY_MS);
  }, [askable, asked, revision, ask]);

  const forget = useCallback((bookmarkIds: string[]) => client?.forget(bookmarkIds), [client]);
  const propose = useCallback(() => client?.propose() ?? Promise.resolve(null), [client]);
  const tagUntagged = useCallback(() => client?.tagUntagged() ?? Promise.resolve(null), [client]);
  const split = useCallback((tagId: string) => client?.split(tagId) ?? Promise.resolve(null), [client]);

  const answered = askable && answer !== null && answer.query === asked;
  const found = answered ? answer.found : null;
  return {
    hits: found?.hits ?? null,
    pictureHits: found?.pictures ?? null,
    pending: askable && !answered,
    state,
    forget,
    propose,
    tagUntagged,
    split,
  };
}
