import { X } from 'lucide-react';
import type { Tag } from '@/lib/model';
import { Ribbon } from './Ribbon';
import { Tip } from './Tip';

interface TagChipProps {
  tag: Tag;
  // true for a tag that Bookd added by itself.
  auto: boolean;
  // With it, the tag has a button that takes it off.
  onRemove?(): void;
}

export function TagChip({ tag, auto, onRemove }: TagChipProps) {
  return (
    <Tip text={auto ? 'Bookd added this tag' : undefined}>
      <span className={auto ? 'tag tag--auto' : 'tag'}>
        <Ribbon tag={tag} />
        <span className="tag__name">{tag.name}</span>
        {/* A screen reader does not see the dashed outline. */}
        {auto && <span className="visually-hidden"> (added by Bookd)</span>}
        {onRemove && (
          <Tip text="Remove the tag">
            <button type="button" className="tag__remove" aria-label={`Remove the tag ${tag.name}`} onClick={onRemove}>
              <X />
            </button>
          </Tip>
        )}
      </span>
    </Tip>
  );
}
