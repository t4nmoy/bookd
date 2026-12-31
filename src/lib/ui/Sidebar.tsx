import { Menu } from '@base-ui/react/menu';
import { TextAlignStart, Bookmark, CircleSlash, Ellipsis, Images, PanelLeft, Plus, Sparkles, StickyNote, Tag as TagIcon } from 'lucide-react';
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import logo from '@/assets/logo.svg';
import { type ListCounts, type ListView, tagOfView, tagView } from '@/lib/db/list';
import { sameName } from '@/lib/db/tags';
import type { Tag } from '@/lib/model';
import type { DialogAsk } from './actions';
import { carried, carries } from './drag';
import { NameField, useInPlace } from './NameField';
import { NAME_TAKEN, TAG_EXISTS } from './organize-text';
import { Ribbon } from './Ribbon';
import { Tip } from './Tip';

interface ManageMenuProps {
  tag: Tag;
  // false when there is no other tag to merge into.
  canMerge: boolean;
  trigger: Ref<HTMLButtonElement>;
  onRename(): void;
  onAsk(dialog: DialogAsk): void;
}

function ManageMenu({ tag, canMerge, trigger, onRename, onAsk }: ManageMenuProps) {
  // The name field comes when the menu is gone: the menu would take the focus from it.
  const renames = useRef(false);
  return (
    <Menu.Root
      onOpenChange={(open) => {
        if (open) renames.current = false;
      }}
      onOpenChangeComplete={(open) => {
        if (!open && renames.current) onRename();
      }}
    >
      <Tip text="Manage the tag">
        <Menu.Trigger className="sidebar__more" aria-label={`Manage the tag ${tag.name}`} ref={trigger}>
          <Ellipsis />
        </Menu.Trigger>
      </Tip>
      <Menu.Portal>
        <Menu.Positioner className="menu__place" align="start" sideOffset={4}>
          <Menu.Popup className="menu" finalFocus={() => !renames.current}>
            <Menu.Item
              className="menu__item"
              onClick={() => {
                renames.current = true;
              }}
            >
              Rename
            </Menu.Item>
            {canMerge && (
              <Menu.Item className="menu__item" onClick={() => onAsk({ kind: 'merge', tag })}>
                Merge into another tag
              </Menu.Item>
            )}
            {/* A name of one word has nothing to split. */}
            {tag.name.trim().split(/\s+/).length > 1 && (
              <Menu.Item className="menu__item" onClick={() => onAsk({ kind: 'split', tag })}>
                Split into short tags
              </Menu.Item>
            )}
            <Menu.Item className="menu__item" onClick={() => onAsk({ kind: 'delete-tag', tag })}>
              Delete
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

interface TagLineProps {
  tag: Tag;
  // The button that opens the list of the tag.
  children: ReactNode;
  canMerge: boolean;
  // What a drop does with the bookmarks.
  effect: 'copy' | 'move';
  problemOf(name: string): string | null;
  onRename(name: string): void;
  onAsk(dialog: DialogAsk): void;
  onDrop(bookmarkIds: string[]): void;
}

function TagLine({ tag, children, canMerge, effect, problemOf, onRename, onAsk, onDrop }: TagLineProps) {
  const naming = useInPlace();
  // true while a drag of bookmarks is over this line.
  const [under, setUnder] = useState(false);
  return (
    <div
      className="sidebar__tag"
      data-tag={tag.id}
      data-drop={under || undefined}
      onDragEnter={(event) => {
        if (!carries(event.dataTransfer)) return;
        event.preventDefault();
        setUnder(true);
      }}
      onDragOver={(event) => {
        if (!carries(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = effect;
      }}
      onDragLeave={(event) => {
        // The drag also "leaves" when it goes from the line to a part of the line.
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        setUnder(false);
      }}
      onDrop={(event) => {
        if (!carries(event.dataTransfer)) return;
        event.preventDefault();
        setUnder(false);
        const bookmarkIds = carried(event.dataTransfer);
        if (bookmarkIds.length > 0) onDrop(bookmarkIds);
      }}
    >
      {naming.turn > 0 ? (
        <div className="sidebar__naming">
          <Ribbon tag={tag} />
          <NameField label={`New name of the tag ${tag.name}`} initial={tag.name} problemOf={problemOf} onSave={onRename} onClose={naming.stop} />
        </div>
      ) : (
        <>
          {children}
          <ManageMenu tag={tag} canMerge={canMerge} trigger={naming.opener} onRename={naming.start} onAsk={onAsk} />
        </>
      )}
    </div>
  );
}

// What the page shows: a list, or one of the pages that are not a list.
export type Showing = 'list' | 'media' | 'proposals';

interface SidebarProps {
  counts: ListCounts;
  // By name.
  tags: Tag[];
  // The open list, while showing is 'list'.
  view: ListView;
  onView(view: ListView): void;
  showing: Showing;
  onShow(page: Exclude<Showing, 'list'>): void;
  // How many pictures and videos the library has. undefined: not counted yet.
  media: number | undefined;
  onAsk(dialog: DialogAsk): void;
  onNewTag(name: string): void;
  onRename(tagId: string, name: string): void;
  // The user dropped these bookmarks on a tag.
  onDrop(tagId: string, bookmarkIds: string[]): void;
  // How many proposals are open. The line "Suggested tags" shows only when there are some.
  proposals: number;
  handle?: string;
  // full: the names of the lists and the tags. strip: icons alone. over: full, on top of the list.
  shape?: 'full' | 'strip' | 'over';
  onToggle?(): void;
  children?: ReactNode;
}

export function Sidebar({
  counts,
  tags,
  view,
  onView,
  showing,
  onShow,
  media,
  onAsk,
  onNewTag,
  onRename,
  onDrop,
  proposals,
  handle = '',
  shape = 'full',
  onToggle,
  children,
}: SidebarProps) {
  const strip = shape === 'strip';
  const naming = useInPlace();
  const isTaken = (name: string, ownId?: string) => tags.some((tag) => tag.id !== ownId && sameName(tag.name, name));
  const lines = useRef<HTMLDivElement>(null);
  // The name that the user just gave: its line can be far from the field.
  const placed = useRef<string | null>(null);
  useEffect(() => {
    const tag = tags.find(({ name }) => name === placed.current);
    if (!tag) return;
    placed.current = null;
    lines.current?.querySelector(`[data-tag="${tag.id}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [tags]);
  // In the list of a tag, a drop moves the bookmarks out of that tag. In another list it adds the tag.
  const effect = tagOfView(view) === null ? 'copy' : 'move';
  const line = (icon: ReactNode, label: string, count: ReactNode, open: boolean, onClick: () => void) => (
    <Tip text={strip ? label : undefined} side="right">
      <button type="button" className="sidebar__item" aria-current={open ? 'page' : undefined} onClick={onClick}>
        {icon}
        <span className="sidebar__label">{label}</span>
        {count}
      </button>
    </Tip>
  );
  const number = (count: number, more = '') => <span className={`sidebar__count${more}`}>{count.toLocaleString('en')}</span>;
  const item = (target: ListView, icon: ReactNode, label: string, count: number) =>
    line(icon, label, number(count), showing === 'list' && view === target, () => onView(target));
  return (
    <aside className="side" data-shape={shape}>
      <header className="side__head">
        <img className="side__logo" src={logo} alt="" />
        <div className="side__name">
          <strong>Bookd</strong>
          {handle !== '' && <span className="side__account">{`@${handle}`}</span>}
        </div>
        <Tip text={`${strip ? 'Open' : 'Collapse'} the sidebar  [`} side={strip ? 'right' : undefined}>
          <button
            type="button"
            className="button--icon"
            aria-label={strip ? 'Open the sidebar' : 'Collapse the sidebar'}
            aria-expanded={!strip}
            onClick={onToggle}
          >
            <PanelLeft />
          </button>
        </Tip>
      </header>
      <nav className="sidebar" aria-label="Lists">
        {item('all', <Bookmark />, 'All bookmarks', counts.all)}
        {item('untagged', <TextAlignStart />, 'Untagged', counts.untagged)}
        {item('notes', <StickyNote />, 'With notes', counts.notes)}
        {line(<Images />, 'Media', media !== undefined && number(media), showing === 'media', () => onShow('media'))}
        {proposals > 0 && line(<Sparkles />, 'Suggested tags', number(proposals, ' sidebar__count--new'), showing === 'proposals', () => onShow('proposals'))}
        {counts.gone > 0 && item('gone', <CircleSlash />, 'No longer on X', counts.gone)}
        {strip ? (
          line(<TagIcon />, 'Tags', null, tagOfView(view) !== null && showing === 'list', () => onToggle?.())
        ) : (
          <>
            <div className="sidebar__heading">
              <h2>Tags</h2>
              <Tip text="New tag">
                <button type="button" className="button--icon" aria-label="New tag" ref={naming.opener} onClick={naming.start}>
                  <Plus />
                </button>
              </Tip>
            </div>
            {naming.turn > 0 && (
              <div className="sidebar__naming">
                <TagIcon />
                <NameField
                  key={naming.turn}
                  label="Name of the new tag"
                  placeholder="Name of the new tag"
                  problemOf={(name) => (isTaken(name) ? TAG_EXISTS : null)}
                  onSave={(name) => {
                    placed.current = name;
                    onNewTag(name);
                  }}
                  onClose={naming.stop}
                />
              </div>
            )}
            {tags.length === 0 && naming.turn === 0 && (
              <p className="sidebar__hint">
                No tags yet. Make one with +, or {proposals > 0 ? 'look at the suggested tags' : 'wait for the suggestions of Bookd'}.
              </p>
            )}
            {tags.length > 0 && (
              <div className="sidebar__tags" ref={lines}>
                {tags.map((tag) => (
                  <TagLine
                    key={tag.id}
                    tag={tag}
                    canMerge={tags.length > 1}
                    effect={effect}
                    problemOf={(name) => (isTaken(name, tag.id) ? NAME_TAKEN : null)}
                    onRename={(name) => {
                      placed.current = name;
                      onRename(tag.id, name);
                    }}
                    onAsk={onAsk}
                    onDrop={(bookmarkIds) => onDrop(tag.id, bookmarkIds)}
                  >
                    {item(tagView(tag.id), <Ribbon tag={tag} />, tag.name, counts.byTag.get(tag.id) ?? 0)}
                  </TagLine>
                ))}
              </div>
            )}
          </>
        )}
      </nav>
      {children}
    </aside>
  );
}
