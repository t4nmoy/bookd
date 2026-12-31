import { Image as ImageIcon, Link2, type LucideIcon, Newspaper, Quote, Sparkles, StickyNote } from 'lucide-react';
import { type MouseEvent, type ReactNode, useMemo, useRef, useState } from 'react';
import { picturesOf } from '@/lib/images/pictures-of';
import type { Bookmark } from '@/lib/model';
import { highlightParts } from '@/lib/search/highlight';
import { type MatchPlace, excerpt, matchPlace } from '@/lib/search/match-place';
import type { SearchHit } from '@/lib/search/merge';
import { Avatar } from './Avatar';
import { carry, showCarried } from './drag';
import { hostOf, shortDate } from './format';
import { useOrganize } from './organize';
import { thumbOf } from './pictures';
import { TagChip } from './TagChip';
import { TagControls } from './TagControls';
import { Thumb } from './Thumb';

function Marked({ text, terms }: { text: string; terms: string[] }) {
  return highlightParts(text, terms).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : part.text));
}

const NO_TERMS: string[] = [];

const PLACES: Record<MatchPlace['place'], { Icon: LucideIcon; name: string }> = {
  link: { Icon: Link2, name: 'In the link' },
  article: { Icon: Newspaper, name: 'In the article' },
  quote: { Icon: Quote, name: 'In the quoted post' },
  picture: { Icon: ImageIcon, name: 'In the picture description' },
};

interface ReasonProps {
  Icon: LucideIcon;
  name: string;
  // The text that has the match.
  found?: string;
  terms?: string[];
}

function Reason({ Icon, name, found, terms = NO_TERMS }: ReasonProps) {
  return (
    <div className="row__why">
      <p className="row__reason">
        <Icon />
        {name}
      </p>
      {found !== undefined && (
        <p className="row__found">
          <Marked text={excerpt(found, terms)} terms={terms} />
        </p>
      )}
    </div>
  );
}

// Where the search found the bookmark, when the row does not show it anyway. The row itself shows a hit in the note.
function Why({ bookmark, hit, pictureText = '' }: { bookmark: Bookmark; hit: SearchHit; pictureText?: string }) {
  const { reason, terms, picture } = hit;
  if (reason === 'similar picture') return <Reason Icon={ImageIcon} name="Similar picture" />;
  if (picture !== undefined) {
    if (terms.length === 0) return <Reason Icon={ImageIcon} name="Similar meaning, in the text of a picture" />;
    return <Reason Icon={ImageIcon} name="Text in the picture" found={pictureText} terms={terms} />;
  }
  const place = matchPlace(bookmark, terms);
  if (place) return <Reason {...PLACES[place.place]} found={place.text} terms={terms} />;
  if (reason === 'words match') return null;
  return <Reason Icon={Sparkles} name={reason === 'similar meaning' ? 'Similar meaning' : `Found ${reason}`} />;
}

// false on a button or on the checkbox of the row, which have their own job, and in a menu of the row: what happens in the menu also arrives at the row.
function isOnTheRow(event: MouseEvent<HTMLElement>): boolean {
  const { target, currentTarget } = event;
  return target instanceof Element && currentTarget.contains(target) && target.closest('button, input') === null;
}

export interface RowPick {
  checked: boolean;
  // Some row of the list is selected.
  any: boolean;
  // range: the user held Shift, to select every row from the last selected one to this one.
  onCheck(id: string, range: boolean): void;
}

// What the list of a proposal has in its rows.
export interface RowParts {
  // Before the tags of the bookmark.
  chips: ReactNode[];
  // In the place of the tag button.
  quick: ReactNode;
}

interface BookmarkRowProps {
  bookmark: Bookmark;
  tagIds: string[];
  // Those of the tags that Bookd added by itself.
  autoTagIds?: string[];
  hit: SearchHit | null;
  // The text of the picture that the hit names.
  pictureText?: string;
  // true for the bookmark that is open beside the list.
  selected: boolean;
  onOpen(id: string): void;
  // With it, the row has a checkbox in the place of the profile picture.
  pick?: RowPick;
  // What a drag of this row carries. Without it: this bookmark.
  dragIds?(id: string): string[];
  parts?: RowParts;
  // true: the row shows the note also when the search did not find it there.
  showNote?: boolean;
}

const NO_TAGS: string[] = [];

export function BookmarkRow({
  bookmark,
  tagIds,
  autoTagIds = NO_TAGS,
  hit,
  pictureText,
  selected,
  onOpen,
  pick,
  dragIds,
  parts,
  showNote = false,
}: BookmarkRowProps) {
  const { tags, actions } = useOrganize();
  const [dragging, setDragging] = useState(false);
  // The drag event comes from the row, wherever the press was. So the press tells a button or the checkbox from the rest.
  const pressedAControl = useRef(false);
  const own = useMemo(() => new Set(tagIds), [tagIds]);
  const automatic = useMemo(() => new Set(autoTagIds), [autoTagIds]);
  const { author, article, text, links } = bookmark;
  const terms = hit?.terms ?? NO_TERMS;
  const foundInNote = hit?.reason === 'in your note';
  const thumb = thumbOf(bookmark, hit?.picture === undefined ? undefined : picturesOf(bookmark)[hit.picture]);
  const host = links.map((link) => hostOf(link.expandedUrl)).find((name) => name !== null);
  const shownTags = tags.filter((tag) => own.has(tag.id));
  return (
    <div
      className={`row${selected ? ' row--open' : ''}${pick?.checked ? ' row--picked' : ''}`}
      draggable
      data-dragging={dragging || undefined}
      data-picking={pick?.any || undefined}
      onPointerDown={(event) => {
        pressedAControl.current = !isOnTheRow(event);
      }}
      onDragStart={(event) => {
        // Such a press is a click, also when the pointer moves before it lets go: a menu takes a release on one of its tags.
        if (pressedAControl.current) {
          event.preventDefault();
          return;
        }
        const carriedIds = dragIds?.(bookmark.id) ?? [bookmark.id];
        carry(event.dataTransfer, carriedIds);
        showCarried(event.dataTransfer, carriedIds.length);
        setDragging(true);
      }}
      onDragEnd={() => setDragging(false)}
      onClick={(event) => {
        if (!isOnTheRow(event)) return;
        if (pick && (event.shiftKey || event.metaKey || event.ctrlKey)) pick.onCheck(bookmark.id, event.shiftKey);
        else onOpen(bookmark.id);
      }}
    >
      <div className="row__face">
        <Avatar author={author} />
        {pick && (
          <input
            className="row__check"
            type="checkbox"
            aria-label={`Select the bookmark of @${author.handle}`}
            checked={pick.checked}
            onChange={(event) => pick.onCheck(bookmark.id, (event.nativeEvent as Partial<globalThis.MouseEvent>).shiftKey === true)}
          />
        )}
      </div>
      <div className="row__main">
        <div
          className="row__open"
          role="button"
          tabIndex={0}
          aria-current={selected ? 'true' : undefined}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            onOpen(bookmark.id);
          }}
        >
          <div className="row__head">
            <span className="row__name">
              <Marked text={author.name} terms={terms} />
            </span>
            <span className="row__handle">
              <Marked text={`@${author.handle}`} terms={terms} />
            </span>
            <time className="row__date" dateTime={new Date(bookmark.createdAt).toISOString()}>
              {shortDate(bookmark.createdAt, Date.now())}
            </time>
          </div>
          {article && (
            <p className="row__article">
              <Marked text={article.title} terms={terms} />
            </p>
          )}
          {text !== '' && (
            <p className="row__text">
              <Marked text={excerpt(text, terms)} terms={terms} />
            </p>
          )}
          {(foundInNote || (showNote && bookmark.note !== '')) && (
            <Reason Icon={StickyNote} name="Your note" found={bookmark.note} terms={terms} />
          )}
          {hit && !foundInNote && <Why bookmark={bookmark} hit={hit} pictureText={pictureText} />}
        </div>
        {(parts?.chips.length || shownTags.length > 0 || host !== undefined || bookmark.onX === 0) && (
          <div className="row__foot">
            {parts?.chips}
            {shownTags.map((tag) => {
              const auto = automatic.has(tag.id);
              // On a row, only a tag that Bookd added can be taken off.
              const onRemove = auto ? () => actions.removeTag([bookmark.id], tag.id) : undefined;
              return <TagChip key={tag.id} tag={tag} auto={auto} onRemove={onRemove} />;
            })}
            {bookmark.onX === 0 && <span className="label">No longer on X</span>}
            {host !== undefined && <span className="row__host">{host}</span>}
          </div>
        )}
      </div>
      {thumb && <Thumb thumb={thumb} />}
      <div className="row__quick">{parts ? parts.quick : <TagControls bookmarkId={bookmark.id} own={own} />}</div>
    </div>
  );
}
