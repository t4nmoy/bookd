import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Proposal } from '@/lib/model';
import { useOrganise } from './organise';
import { countText, saidByText } from './organise-text';
import { SuggestedName } from './SuggestedName';
import { Tip } from './Tip';

interface FurtherTagsProps {
  proposal: Proposal;
  // The tag that the user left out is gone from the page, and its button had the focus.
  onLeft(): void;
}

// The tags that go only on a part of the proposal.
export function FurtherTags({ proposal, onLeft }: FurtherTagsProps) {
  const { actions } = useOrganise();
  const [leaving, setLeaving] = useState<string | null>(null);
  const extras = proposal.extras ?? [];
  const waits = leaving === null || extras.some((extra) => extra.word === leaving);
  useEffect(() => {
    if (waits) return;
    setLeaving(null);
    onLeft();
  }, [waits, onLeft]);
  if (extras.length === 0) return null;
  return (
    <div className="proposal__further">
      <span className="proposal__label">On some of them:</span>
      <ul className="proposal__extras" aria-label="Further tags">
        {extras.map((extra) => (
          <li className="proposal__extra" key={extra.word}>
            <SuggestedName className="proposal__extraname" proposalId={proposal.id} name={extra.name} word={extra.word} />
            <Tip text={saidByText(extra.bookmarkIds.length, extra.word)}>
              <span className="proposal__some">
                {extra.bookmarkIds.length.toLocaleString('en')}
                <span className="visually-hidden">{` of ${countText(proposal.bookmarkIds.length, false)}`}</span>
              </span>
            </Tip>
            <button
              type="button"
              className="tag__remove"
              aria-label={`Leave out the suggested tag ${extra.name}`}
              onClick={() => {
                setLeaving(extra.word);
                actions.dropProposalTag(proposal.id, extra.word);
              }}
            >
              <X />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
