import { useEffect, useRef } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import { nameProposal } from '@/lib/db/proposals';
import type { Proposal } from '@/lib/model';
import { sampleText } from './format';
import { NAME_SAMPLES, type Namer, builtInNamer } from './name-model';

async function nameOne(db: LibraryDb, model: Namer, id: string): Promise<void> {
  const proposal = await db.proposals.get(id);
  if (proposal?.state !== 'open' || proposal.nameFrom !== 'words') return;
  // The first bookmarks of a proposal are the nearest to the center of its group.
  const bookmarks = await db.bookmarks.bulkGet(proposal.bookmarkIds.slice(0, NAME_SAMPLES));
  const texts = bookmarks.flatMap((bookmark) => (bookmark ? [sampleText(bookmark)] : [])).filter((text) => text !== '');
  if (texts.length === 0) return;
  const name = await model.name(texts);
  if (name !== null) await nameProposal(db, id, name);
}

// Gives each proposal that has typical words for a name a name from Chrome's built-in model, when that model is ready.
// One proposal after the other, and each one once: the model is slow.
export function useProposalNames(
  db: LibraryDb | null,
  proposals: Proposal[] | undefined,
  makeNamer: () => Promise<Namer | null> = builtInNamer,
): void {
  const asked = useRef(new Set<string>());
  const waiting = useRef<{ db: LibraryDb; id: string }[]>([]);
  const working = useRef(false);
  const namer = useRef<Promise<Namer | null> | null>(null);
  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  useEffect(() => {
    if (db === null) return;
    for (const { id, nameFrom } of proposals ?? []) {
      if (nameFrom !== 'words' || asked.current.has(id)) continue;
      asked.current.add(id);
      waiting.current.push({ db, id });
    }
    if (working.current || waiting.current.length === 0) return;
    working.current = true;
    void (async () => {
      try {
        namer.current ??= makeNamer();
        const model = await namer.current;
        for (let next = waiting.current.shift(); next !== undefined; next = waiting.current.shift()) {
          if (model !== null && onPage.current) await nameOne(next.db, model, next.id);
        }
      } catch (error) {
        console.warn('Bookd could not name its proposals.', error);
      } finally {
        working.current = false;
      }
    })();
  }, [db, proposals, makeNamer]);
}
