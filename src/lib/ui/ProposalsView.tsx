import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import type { Proposal } from '@/lib/model';
import { FurtherTags } from './FurtherTags';
import { sampleText } from './format';
import { useOrganize } from './organize';
import { countText, outsideText, proposalsText } from './organize-text';
import { ProposalPage } from './ProposalPage';
import { SuggestedName } from './SuggestedName';
import type { Reveal } from './use-reveal';

interface ProposalCardProps {
  db: LibraryDb;
  proposal: Proposal;
  openId: string | null;
  onOpen(id: string): void;
  // The user wants to see every bookmark of this proposal.
  onAll(): void;
  // The user accepted or dropped this proposal: it leaves the page.
  onLeave(): void;
}

function ProposalCard({ db, proposal, openId, onOpen, onAll, onLeave }: ProposalCardProps) {
  const { actions } = useOrganize();
  const card = useRef<HTMLElement>(null);
  const { name, bookmarkIds } = proposal;
  // The nearest to the center of the group and the farthest: the user sees how wide the group is before "Accept".
  const first = bookmarkIds[0];
  const last = bookmarkIds.length > 1 ? bookmarkIds.at(-1) : undefined;
  const shown = [first, last].flatMap((id) => id ?? []).join();
  const which = (id: string) => (last === undefined ? null : id === first ? 'Most typical' : 'Least typical');
  const samples = useLiveQuery(
    async () => (await db.bookmarks.bulkGet(shown === '' ? [] : shown.split(','))).flatMap((bookmark) => bookmark ?? []),
    [db, shown],
  );
  // The samples that were read can be those of a moment before.
  const rows = (samples ?? []).filter(({ id }) => id === first || id === last);
  const focusName = useCallback(() => card.current?.querySelector<HTMLElement>('.proposal__name')?.focus(), []);

  return (
    <section className="proposal" aria-label={`Suggested tag ${name}`} data-proposal={proposal.id} ref={card}>
      <div className="proposal__head">
        <SuggestedName className="proposal__name" proposalId={proposal.id} name={name} />
        <span className="proposal__count">{countText(bookmarkIds.length, false)}</span>
      </div>
      <FurtherTags proposal={proposal} onLeft={focusName} />
      <ul className="proposal__samples" aria-label="Bookmarks">
        {rows.map((bookmark) => (
          <li key={bookmark.id}>
            <button
              type="button"
              className="proposal__sample"
              aria-current={bookmark.id === openId || undefined}
              onClick={() => onOpen(bookmark.id)}
            >
              {which(bookmark.id) && <span className="proposal__which">{which(bookmark.id)} </span>}
              <span className="proposal__handle">{`@${bookmark.author.handle}`}</span> {sampleText(bookmark)}
            </button>
          </li>
        ))}
      </ul>
      <div className="proposal__actions">
        <button type="button" className="button--quiet proposal__more" onClick={onAll}>
          {bookmarkIds.length > 2 ? `Show all ${bookmarkIds.length.toLocaleString('en')}` : 'Open the group'}
        </button>
        <div className="proposal__choice">
          <button
            type="button"
            className="button--main"
            aria-label={`Accept the suggested tag ${name}`}
            onClick={() => {
              onLeave();
              actions.acceptProposal(proposal.id);
            }}
          >
            Accept
          </button>
          <button
            type="button"
            aria-label={`Drop the suggested tag ${name}`}
            onClick={() => {
              onLeave();
              actions.dropProposal(proposal.id);
            }}
          >
            Drop
          </button>
        </div>
      </div>
    </section>
  );
}

interface ProposalsViewProps {
  db: LibraryDb;
  // The open proposals, the largest first.
  proposals: Proposal[];
  // The untagged bookmarks that are in none of them.
  outside: number;
  // The user wants to see this bookmark.
  onOpen(id: string): void;
  // The proposal that has its own page open, in the place of the cards. null: the cards.
  pageId: string | null;
  onPage(id: string | null): void;
  openId: string | null;
  reveal: Reveal | null;
}

export function ProposalsView({ db, proposals, outside, onOpen, pageId, onPage, openId, reveal }: ProposalsViewProps) {
  const { actions } = useOrganize();
  const list = useRef<HTMLDivElement>(null);
  // The proposal whose button the user pressed, with its place in the list. Its button, which has the focus, goes away with it.
  const [leaving, setLeaving] = useState<{ id: string; at: number } | null>(null);
  useEffect(() => {
    if (leaving === null || proposals.some((proposal) => proposal.id === leaving.id)) return;
    setLeaving(null);
    // The proposal that takes its place gets the focus, or the one before it.
    const next = proposals[Math.min(leaving.at, proposals.length - 1)];
    if (next) list.current?.querySelector<HTMLElement>(`[data-proposal="${next.id}"] .proposal__name`)?.focus();
  }, [leaving, proposals]);

  const pageAt = proposals.findIndex((proposal) => proposal.id === pageId);
  const page = proposals[pageAt];
  // The way back ends at the button that opened the page.
  const pageBefore = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    const before = pageBefore.current;
    pageBefore.current = page ? { id: page.id, at: pageAt } : null;
    if (before === null || page) return;
    const more = list.current?.querySelector<HTMLElement>(`[data-proposal="${before.id}"] .proposal__more`);
    if (more) more.focus();
    else setLeaving(before);
  }, [page, pageAt]);

  if (page) {
    return (
      <ProposalPage key={page.id} db={db} proposal={page} openId={openId} onOpen={onOpen} onBack={() => onPage(null)} reveal={reveal} />
    );
  }
  return (
    <>
      <div className="listhead">
        <div className="listhead__name">
          <h1 className="listhead__title">Suggested tags</h1>
          <span className="listhead__count" aria-hidden="true">
            {proposals.length.toLocaleString('en')}
          </span>
          <span className="visually-hidden">{proposalsText(proposals.length)}</span>
        </div>
        <div className="listhead__actions">
          <button type="button" onClick={() => actions.ask({ kind: 'accept-all', count: proposals.length })}>
            Accept all
          </button>
        </div>
      </div>
      <p className="proposals__intro">Bookd found these groups in your untagged bookmarks. Accept one to tag every bookmark in it.</p>
      <div className="proposals" ref={list}>
        {proposals.map((proposal, at) => (
          <ProposalCard
            key={proposal.id}
            db={db}
            proposal={proposal}
            openId={openId}
            onOpen={onOpen}
            onAll={() => onPage(proposal.id)}
            onLeave={() => setLeaving({ id: proposal.id, at })}
          />
        ))}
        <p className="proposals__hint">{outsideText(outside)}</p>
      </div>
    </>
  );
}
