import { Pencil } from 'lucide-react';
import { NameField, useInPlace } from './NameField';
import { useOrganize } from './organize';

interface SuggestedNameProps {
  proposalId: string;
  name: string;
  // The further tag that has this name. With no word: the main tag.
  word?: string;
  // The look of the button.
  className: string;
}

// The name of a suggested tag. A click makes it a field.
export function SuggestedName({ proposalId, name, word, className }: SuggestedNameProps) {
  const { actions } = useOrganize();
  const { turn, opener, start, stop } = useInPlace();
  if (turn > 0) {
    return (
      <NameField
        label={`New name of the suggested tag ${name}`}
        initial={name}
        onSave={(next) => actions.renameProposal(proposalId, next, word)}
        onClose={stop}
      />
    );
  }
  return (
    <button type="button" className={className} aria-label={`Rename the suggested tag ${name}`} ref={opener} onClick={start}>
      <span>{name}</span>
      <Pencil />
    </button>
  );
}
