import { FolderInput, Tag as TagIcon } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { tagToLeave, useOrganise } from './organise';
import { RowMenuContext } from './row-menu';
import { TagCheckMenu, TagPickMenu } from './TagMenu';

interface TagControlsProps {
  bookmarkId: string;
  // The tags of the bookmark.
  own: ReadonlySet<string>;
}

// The two buttons of a row: "Move to", when it is clear which tag the bookmark leaves, and its tags.
export function TagControls({ bookmarkId, own }: TagControlsProps) {
  const { tags, openTagId, actions } = useOrganise();
  const rowMenu = useContext(RowMenuContext);
  const hold = rowMenu?.hold;
  const [menuOpen, setMenuOpen] = useState(false);
  // The clean-up also lets go when the row goes away with its menu open.
  useEffect(() => {
    if (!menuOpen || !hold) return undefined;
    hold(true);
    return () => hold(false);
  }, [menuOpen, hold]);
  const ids = [bookmarkId];
  const from = tagToLeave(own, openTagId);
  return (
    <>
      {/* On the left: the tag button and its open menu then keep their place when this one comes or goes. */}
      {from !== null && (
        <TagPickMenu
          label="Move to"
          icon={<FolderInput />}
          iconOnly
          tags={tags.filter((tag) => tag.id !== from)}
          onPick={(tagId) => actions.moveTo(ids, tagId, from)}
          onNew={(name) => actions.newTag(name, (tagId) => actions.moveTo(ids, tagId, from))}
        />
      )}
      <TagCheckMenu
        label="Tag this bookmark"
        icon={<TagIcon />}
        iconOnly
        tags={tags}
        checked={own}
        onToggle={(tagId, on) => (on ? actions.addTag(ids, tagId) : actions.removeTag(ids, tagId))}
        onNew={(name) => actions.newTag(name, (tagId) => actions.addTag(ids, tagId))}
        onOpenChange={setMenuOpen}
        finalFocus={rowMenu?.focusAfter(bookmarkId)}
      />
    </>
  );
}
