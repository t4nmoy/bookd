import { FolderInput, Tag as TagIcon, TagX, Trash2, X } from 'lucide-react';
import { useOrganize } from './organize';
import { TagPickMenu } from './TagMenu';
import { Tip } from './Tip';

interface SelectionBarProps {
  // The selected bookmarks of the shown list, in its order.
  selected: string[];
  // How many bookmarks the shown list has.
  total: number;
  onAll(): void;
  onClear(): void;
}

export function SelectionBar({ selected, total, onAll, onClear }: SelectionBarProps) {
  const { tags, openTagId, actions } = useOrganize();
  return (
    <div className="selbar" role="group" aria-label="The selected bookmarks">
      <Tip text="Clear the selection">
        <button type="button" className="button--icon" aria-label="Clear the selection" onClick={onClear}>
          <X />
        </button>
      </Tip>
      <span className="selbar__count">{`${selected.length.toLocaleString('en')} selected`}</span>
      <button type="button" className="button--quiet" disabled={selected.length === total} onClick={onAll}>
        Select all
      </button>
      <div className="selbar__actions">
        <TagPickMenu
          label="Add tag"
          hint="Add a tag"
          icon={<TagIcon />}
          tags={tags}
          onPick={(tagId) => actions.addTag(selected, tagId)}
          onNew={(name) => actions.newTag(name, (tagId) => actions.addTag(selected, tagId))}
        />
        <TagPickMenu
          label="Remove tag"
          hint="Remove a tag"
          icon={<TagX />}
          tags={tags}
          onPick={(tagId) => actions.removeTag(selected, tagId)}
        />
        {openTagId !== null && (
          <TagPickMenu
            label="Move to"
            hint="Move to another tag"
            icon={<FolderInput />}
            tags={tags.filter((tag) => tag.id !== openTagId)}
            onPick={(tagId) => actions.moveTo(selected, tagId)}
            onNew={(name) => actions.newTag(name, (tagId) => actions.moveTo(selected, tagId))}
          />
        )}
        <Tip text="Remove from library">
          <button
            type="button"
            className="button--icon button--remove"
            aria-label="Remove from library"
            onClick={() => actions.ask({ kind: 'remove', bookmarkIds: selected })}
          >
            <Trash2 />
          </button>
        </Tip>
      </div>
    </div>
  );
}
