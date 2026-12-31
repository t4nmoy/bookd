import { ArrowLeft, Minus, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import type { Proposal } from '@/lib/model';
import { BookmarkList } from './BookmarkList';
import type { RowParts } from './BookmarkRow';
import { FurtherTags } from './FurtherTags';
import { ListHead } from './ListHead';
import { useOrganize } from './organize';
import { SuggestedName } from './SuggestedName';
import { Tip } from './Tip';
import type { Reveal } from './use-reveal';

interface ProposalPageProps {
  db: LibraryDb;
  proposal: Proposal;
  openId: string | null;
  onOpen(id: string): void;
  onBack(): void;
  reveal: Reveal | null;
}

// What the user just took away: a bookmark out of the proposal, or the further tag of `word` off a bookmark. `at`: the place of its row.
interface Gone {
  bookmarkId: string;
  at: number;
  word?: string;
}

// Every bookmark of one proposal, in the place of the cards.
export function ProposalPage({ db, proposal, openId, onOpen, onBack, reveal }: ProposalPageProps) {
  const { actions } = useOrganize();
  const page = useRef<HTMLElement>(null);
  const [gone, setGone] = useState<Gone | null>(null);
  const { id: proposalId, name, bookmarkIds } = proposal;
  const extras = proposal.extras ?? [];

  const focus = useCallback((selector: string) => page.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }), []);
  useEffect(() => focus('.proposalpage__back'), [focus]);
  const focusName = useCallback(() => focus('.proposalpage__rename'), [focus]);
  // The button that took it away is gone too.
  useEffect(() => {
    if (gone === null) return;
    const ids = gone.word === undefined ? bookmarkIds : proposal.extras?.find((extra) => extra.word === gone.word)?.bookmarkIds;
    if (ids?.includes(gone.bookmarkId)) return;
    const next = gone.word === undefined ? bookmarkIds[Math.min(gone.at, bookmarkIds.length - 1)] : gone.bookmarkId;
    focus(`[data-bookmark="${next}"] .row__open`);
    setGone(null);
  }, [gone, proposal, bookmarkIds, focus]);

  const parts = (bookmarkId: string): RowParts => ({
    chips: extras
      .filter((extra) => extra.bookmarkIds.includes(bookmarkId))
      .map((extra) => (
        <span className="tag tag--auto" key={extra.word}>
          <span className="tag__name">{extra.name}</span>
          <button
            type="button"
            className="tag__remove"
            aria-label={`Take the tag ${extra.name} off this bookmark`}
            onClick={() => {
              setGone({ bookmarkId, at: bookmarkIds.indexOf(bookmarkId), word: extra.word });
              actions.takeOffProposalTag(proposalId, extra.word, bookmarkId);
            }}
          >
            <X />
          </button>
        </span>
      )),
    quick: (
      <Tip text="Take out of the group">
        <button
          type="button"
          className="button--quiet proposalpage__out"
          aria-label="Take out of the group"
          onClick={() => {
            setGone({ bookmarkId, at: bookmarkIds.indexOf(bookmarkId) });
            actions.leaveProposal(proposalId, bookmarkId);
          }}
        >
          <Minus />
          Take out
        </button>
      </Tip>
    ),
  });

  return (
    <section className="proposalpage" aria-label={`Suggested tag ${name}`} ref={page}>
      <button type="button" className="button--quiet proposalpage__back" onClick={onBack}>
        <ArrowLeft />
        Suggested tags
      </button>
      <ListHead
        title={<SuggestedName className="proposalpage__rename" proposalId={proposalId} name={name} />}
        count={bookmarkIds.length}
        searching={false}
      >
        <button
          type="button"
          className="button--main"
          aria-label={`Accept the suggested tag ${name}`}
          onClick={() => actions.acceptProposal(proposalId)}
        >
          Accept
        </button>
        <button type="button" aria-label={`Drop the suggested tag ${name}`} onClick={() => actions.dropProposal(proposalId)}>
          Drop
        </button>
      </ListHead>
      <FurtherTags proposal={proposal} onLeft={focusName} />
      <BookmarkList db={db} ids={bookmarkIds} hits={null} empty={null} openId={openId} onOpen={onOpen} reveal={reveal} parts={parts} />
    </section>
  );
}
