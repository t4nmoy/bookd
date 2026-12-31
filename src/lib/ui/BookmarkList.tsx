import { type VirtualItem, useVirtualizer } from '@tanstack/react-virtual';
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import { tagsOf } from '@/lib/db/tags';
import { pictureSource } from '@/lib/images/picture-text';
import type { SearchHit } from '@/lib/search/merge';
import { BookmarkRow, type RowParts, type RowPick } from './BookmarkRow';
import { type RowMenu, RowMenuContext } from './row-menu';
import { SavedPictures } from './SavedPictures';
import { type Reveal, useReveal } from './use-reveal';
import type { Selection } from './use-selection';

export const ROW_HEIGHT_ESTIMATE = 104;
// The room over the first row.
const LIST_TOP = 8;

// false: the item has no row yet.
function focusRow(item: HTMLElement | null | undefined): boolean {
  const button = item?.querySelector<HTMLElement>('.row__open');
  button?.focus({ preventScroll: true });
  return !!button;
}

interface LiveRowProps {
  db: LibraryDb;
  id: string;
  // Where the list puts the row, and the height that the list has for it.
  item: VirtualItem;
  measure(element: HTMLDivElement | null): void;
  hit: SearchHit | null;
  selected: boolean;
  onOpen(id: string): void;
  pick?: RowPick;
  dragIds?(id: string): string[];
  parts?: RowParts;
  showNote?: boolean;
  // The bookmark that waits for its row, to give it the focus.
  wanted: RefObject<string | null>;
}

function LiveRow({ db, id, item, measure, hit, selected, onOpen, pick, dragIds, parts, showNote, wanted }: LiveRowProps) {
  const place = useRef<HTMLDivElement | null>(null);
  const picture = hit?.picture;
  const row = useLiveQuery(async () => {
    const [bookmark, tags, words] = await Promise.all([
      db.bookmarks.get(id),
      tagsOf(db, id),
      picture === undefined ? undefined : db.texts.get([id, pictureSource(picture)]),
    ]);
    if (!bookmark) return null;
    return {
      bookmark,
      pictureText: words?.text,
      tagIds: tags.map((row) => row.tagId),
      autoTagIds: tags.flatMap((row) => (row.auto ? [row.tagId] : [])),
    };
  }, [db, id, picture]);
  const ready = !!row;
  useEffect(() => {
    if (!ready || wanted.current !== id) return;
    wanted.current = null;
    focusRow(place.current);
  }, [ready, wanted, id]);
  const measured = useCallback(
    (element: HTMLDivElement | null) => {
      place.current = element;
      // Measured only with its bookmark in it: the height of an empty row would move the rows after it, and move them back.
      if (ready || element === null) measure(element);
    },
    [ready, measure],
  );
  return (
    <div
      className="list__item"
      data-index={item.index}
      data-bookmark={id}
      ref={measured}
      style={{ transform: `translateY(${item.start}px)`, height: row ? undefined : item.size }}
    >
      {row && (
        <SavedPictures db={db} bookmarkId={id}>
          <BookmarkRow
            bookmark={row.bookmark}
            tagIds={row.tagIds}
            autoTagIds={row.autoTagIds}
            hit={hit}
            pictureText={row.pictureText}
            selected={selected}
            onOpen={onOpen}
            pick={pick}
            dragIds={dragIds}
            parts={parts}
            showNote={showNote}
          />
        </SavedPictures>
      )}
    </div>
  );
}

interface BookmarkListProps {
  db: LibraryDb;
  ids: string[];
  hits: Map<string, SearchHit> | null;
  empty: ReactNode;
  openId: string | null;
  onOpen(id: string): void;
  // Without it, the rows have no checkbox.
  selection?: Selection;
  // What a drag of a row carries. Without it: the bookmark of the row.
  dragIds?(id: string): string[];
  parts?(id: string): RowParts;
  // true: each row shows its note.
  showNotes?: boolean;
  reveal: Reveal | null;
}

// The row after `id` in `held` that is also in the list now, or else the row before it.
function neighbor(held: string[], now: ReadonlySet<string>, id: string): string | undefined {
  const at = held.indexOf(id);
  for (let i = at + 1; i < held.length; i++) if (now.has(held[i]!)) return held[i];
  for (let i = at - 1; i >= 0; i--) if (now.has(held[i]!)) return held[i];
  return undefined;
}

export function BookmarkList({ db, ids, hits, empty, openId, onOpen, selection, dragIds, parts, showNotes, reveal }: BookmarkListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  // The list as it was when the tag menu of a row opened. It shows until the menu closes.
  const [held, setHeld] = useState<string[] | null>(null);
  const onPage = useRef(ids);
  useLayoutEffect(() => {
    onPage.current = ids;
  });
  const hold = useCallback((on: boolean) => setHeld(on ? onPage.current : null), []);
  const shown = held ?? ids;
  const virtualizer = useVirtualizer({
    count: shown.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT_ESTIMATE,
    overscan: 8,
    paddingStart: LIST_TOP,
    scrollPaddingStart: LIST_TOP,
    getItemKey: (index) => shown[index]!,
  });

  const wanted = useReveal(reveal, {
    indexOf: (id) => ids.indexOf(id),
    scrollTo: (index) => virtualizer.scrollToIndex(index, { align: 'auto' }),
    focus: (id) => focusRow(scroller.current?.querySelector<HTMLElement>(`.list__item[data-bookmark="${id}"]`)),
  });

  if (shown.length === 0) {
    return <div className="list__empty">{empty}</div>;
  }
  const now = held === null ? null : new Set(ids);
  const rowMenu: RowMenu = {
    hold,
    focusAfter: (bookmarkId) => {
      if (held === null || now === null || now.has(bookmarkId)) return undefined;
      const next = neighbor(held, now, bookmarkId);
      return () => {
        const items = [...(scroller.current?.querySelectorAll<HTMLElement>('.list__item') ?? [])];
        return items.find((item) => item.dataset.bookmark === next)?.querySelector<HTMLElement>('.row__open') ?? false;
      };
    },
  };
  return (
    <RowMenuContext.Provider value={rowMenu}>
      <div className="list" ref={scroller}>
        <div className="list__space" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const id = shown[item.index]!;
            return (
              <LiveRow
                key={item.key}
                db={db}
                id={id}
                item={item}
                measure={virtualizer.measureElement}
                hit={hits?.get(id) ?? null}
                selected={id === openId}
                onOpen={onOpen}
                pick={selection && { checked: selection.ids.has(id), any: selection.selected.length > 0, onCheck: selection.toggle }}
                dragIds={dragIds}
                parts={parts?.(id)}
                showNote={showNotes}
                wanted={wanted}
              />
            );
          })}
        </div>
      </div>
    </RowMenuContext.Provider>
  );
}
