import { ChevronDown, Download, Tag as TagIcon, X } from 'lucide-react';
import type { Tag } from '@/lib/model';
import { Choice } from './Choice';
import { ListHead } from './ListHead';
import { Ribbon } from './Ribbon';
import { TagCheckMenu } from './TagMenu';
import { Tip } from './Tip';
import { type ListMedia, type MediaKind, isPicture } from './use-list-media';

interface MediaHeadProps {
  // null: not read yet.
  media: ListMedia | null;
  kind: MediaKind;
  onKind(kind: MediaKind): void;
  tags: Tag[];
  // The page shows what any of these tags has. Empty: the media of all bookmarks.
  chosen: Tag[];
  onTags(tagIds: string[]): void;
  // undefined: a download runs.
  onDownload?(): void;
}

// The title of the page "Media", with its filters.
export function MediaHead({ media, kind, onKind, tags, chosen, onTags, onDownload }: MediaHeadProps) {
  const all = media?.all.length;
  const pictures = media?.all.filter(isPicture).length;
  const [first, ...others] = chosen;
  const chosenIds = chosen.map(({ id }) => id);
  return (
    <ListHead
      title="Media"
      count={null}
      searching={false}
      tools={
        <>
          {tags.length > 0 && (
            <div className="tagfilter" role="group" aria-label="Tag">
              <TagCheckMenu
                label={first?.name ?? 'All tags'}
                hint={others.length > 0 ? chosen.map(({ name }) => name).join(', ') : undefined}
                icon={first ? <Ribbon tag={first} /> : <TagIcon />}
                after={
                  <>
                    {others.length > 0 && <span className="tagfilter__more">+{others.length}</span>}
                    <ChevronDown />
                  </>
                }
                tags={tags}
                checked={new Set(chosenIds)}
                onToggle={(tagId, on) => onTags(on ? [...chosenIds, tagId] : chosenIds.filter((id) => id !== tagId))}
              />
              {first && (
                <Tip text="Show all tags">
                  <button type="button" className="button--icon" aria-label="Show all tags" onClick={() => onTags([])}>
                    <X />
                  </button>
                </Tip>
              )}
            </div>
          )}
          <Choice
            label="Show"
            value={kind}
            onChange={onKind}
            options={[
              { value: 'all', name: 'All', count: all },
              { value: 'pictures', name: 'Pictures', count: pictures },
              { value: 'videos', name: 'Videos', count: all !== undefined && pictures !== undefined ? all - pictures : undefined },
            ]}
          />
        </>
      }
    >
      <Tip text="Download all into a folder">
        <button
          type="button"
          className="button--quiet"
          aria-label="Download all"
          disabled={!all || onDownload === undefined}
          onClick={onDownload}
        >
          <Download />
          <span>Download all</span>
        </button>
      </Tip>
    </ListHead>
  );
}
