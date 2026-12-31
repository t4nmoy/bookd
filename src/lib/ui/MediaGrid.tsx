import { useVirtualizer } from '@tanstack/react-virtual';
import { Play } from 'lucide-react';
import { type CSSProperties, type RefObject, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import type { PostMedia } from '@/lib/media/media-of';
import { postDate } from './format';
import { GAP, columnsIn, heightIn } from './media-columns';
import { MEDIA_NAMES } from './pictures';
import { SavedPictures } from './SavedPictures';
import { SmallPicture } from './SmallPicture';
import { isPicture, mediaKey } from './use-list-media';
import { type Reveal, useReveal } from './use-reveal';

const GRID_TOP = 12;

interface TileProps {
  db: LibraryDb;
  media: PostMedia;
  style: CSSProperties;
  open: boolean;
  onOpen(media: PostMedia): void;
  // The tile that waits for the focus until it is on the page.
  wanted: RefObject<string | null>;
}

function Tile({ db, media, style, open, onOpen, wanted }: TileProps) {
  const { bookmarkId, post, item } = media;
  const key = mediaKey(media);
  const name = MEDIA_NAMES[item.type];
  const who = `${post.author.name} · ${postDate(post.createdAt)}`;
  const placed = useCallback(
    (button: HTMLButtonElement | null) => {
      if (button === null || wanted.current !== key) return;
      wanted.current = null;
      button.focus({ preventScroll: true });
    },
    [wanted, key],
  );
  return (
    <button
      ref={placed}
      type="button"
      className="tile"
      style={style}
      data-media={key}
      aria-current={open || undefined}
      aria-label={[name, who, item.alt].filter((part) => part !== '').join(', ')}
      onClick={() => onOpen(media)}
    >
      <SavedPictures db={db} bookmarkId={bookmarkId}>
        <SmallPicture url={item.url} />
      </SavedPictures>
      {!isPicture(media) && (
        <span className="thumb__badge tile__kind">
          {item.type === 'video' && <Play />}
          {name}
        </span>
      )}
      <span className="tile__who">{who}</span>
    </button>
  );
}

interface MediaGridProps {
  db: LibraryDb;
  media: PostMedia[];
  // The key of the picture whose post is open.
  openKey: string | null;
  onOpen(media: PostMedia): void;
  reveal: Reveal | null;
}

export function MediaGrid({ db, media, openKey, onOpen, reveal }: MediaGridProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const element = space.current!;
    // In a small window the open post takes the place of the grid, which then has no width.
    const measure = () => element.clientWidth > 0 && setRoom(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { count: lanes, width } = columnsIn(room);
  const virtualizer = useVirtualizer({
    count: room > 0 ? media.length : 0,
    lanes,
    // No picture is measured, so none keeps its column when a new one comes before it.
    laneAssignmentMode: 'measured',
    getScrollElement: () => scroller.current,
    estimateSize: (index) => heightIn(width, media[index]!.item),
    overscan: 3,
    gap: GAP,
    paddingStart: GRID_TOP,
    scrollPaddingStart: GRID_TOP,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new function tells the list library that the pictures have other heights.
    getItemKey: useCallback((index: number) => mediaKey(media[index]!), [media, width]),
  });

  // Another width gives other columns. The pictures that the user looks at stay on the page.
  const place = useRef({ room, first: 0 });
  useLayoutEffect(() => {
    const { room: before, first } = place.current;
    if (before === room) {
      place.current.first = virtualizer.getVirtualItemForOffset((virtualizer.scrollOffset ?? 0) + GRID_TOP)?.index ?? 0;
      return;
    }
    place.current.room = room;
    if (first > 0) virtualizer.scrollToIndex(first, { align: 'start' });
  });

  const wanted = useReveal(reveal, {
    indexOf: (key) => media.findIndex((one) => mediaKey(one) === key),
    scrollTo: (index) => virtualizer.scrollToIndex(index, { align: 'auto' }),
    focus: (key) => {
      const tile = scroller.current?.querySelector<HTMLElement>(`[data-media="${key}"]`);
      tile?.focus({ preventScroll: true });
      return !!tile;
    },
  });

  return (
    <div className="list grid" ref={scroller}>
      <div className="list__space" ref={space} style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map(({ key, index, lane, start, size }) => {
          const one = media[index]!;
          const style = { width, height: size, transform: `translate(${lane * (width + GAP)}px, ${start}px)` };
          return <Tile key={key} db={db} media={one} style={style} open={key === openKey} onOpen={onOpen} wanted={wanted} />;
        })}
      </div>
    </div>
  );
}
