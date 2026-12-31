import { useMemo } from 'react';
import { isXMediaAddress } from '@/lib/images/pictures-of';
import { mediaOfPost } from '@/lib/media/media-of';
import type { Media, QuotedPost } from '@/lib/model';
import { Gallery } from './Gallery';
import { MediaTools } from './MediaTools';
import { MEDIA_NAMES } from './pictures';
import { usePicture } from './use-picture';
import { XImage } from './XImage';

function mediaName(item: Media): string {
  if (item.type !== 'photo') return MEDIA_NAMES[item.type];
  return item.alt === '' ? 'Image (no description)' : `Image: ${item.alt}`;
}

interface MediaItemProps {
  item: Media;
  // A sharper file, for a large view. The usual file plays when it does not load.
  bestVideo?: string;
}

export function MediaItem({ item, bestVideo }: MediaItemProps) {
  const files = [bestVideo, item.videoUrl].filter(isXMediaAddress);
  const { src, onError } = usePicture(files);
  if (!isXMediaAddress(item.url)) return <span className="media__name">{mediaName(item)}</span>;
  // With its size known, the video takes its place before it loads.
  const size = item.width > 0 && item.height > 0 ? { width: item.width, height: item.height } : {};
  if (!isXMediaAddress(item.videoUrl)) {
    return (
      <div className="media__still">
        <XImage url={item.url} alt={item.alt} {...size} />
        <span className="label">{mediaName(item)}</span>
      </div>
    );
  }
  const gif = item.type === 'animated_gif';
  const moving = gif && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <video
      src={src ?? item.videoUrl}
      onError={onError}
      poster={item.url}
      aria-label={mediaName(item)}
      controls
      playsInline
      loop={gif}
      muted={gif}
      // The user has started the file that failed: the next one goes on by itself.
      autoPlay={moving || (src !== undefined && src !== files[0])}
      preload={moving ? undefined : 'none'}
      {...size}
    />
  );
}

export interface MediaContext {
  bookmarkId: string;
  // What Bookd read in the pictures, by their address.
  texts: ReadonlyMap<string, string>;
}

export function MediaBlock({ post, context: { bookmarkId, texts } }: { post: QuotedPost; context: MediaContext }) {
  const { media } = post;
  // One list for one post: with a new list the gallery drops the move that it shows.
  const pictures = useMemo(() => media.filter((item) => item.type === 'photo' && isXMediaAddress(item.url)), [media]);
  const others = media.filter((item) => !pictures.includes(item));
  const files = useMemo(() => mediaOfPost(bookmarkId, post), [bookmarkId, post]);
  if (media.length === 0) return null;
  const tools = (item: Media, first: boolean) => {
    const own = files.find((file) => file.item === item);
    return own && <MediaTools key={item.url} media={own} text={texts.get(item.url)} all={first ? files : undefined} />;
  };
  return (
    <div className="panel__media">
      {pictures.length > 0 && <Gallery pictures={pictures} tools={(item) => tools(item, true)} />}
      {others.length > 0 && (
        <div className="media">
          {others.map((item, i) => (
            <figure key={i}>
              <MediaItem item={item} />
              {item.alt !== '' && <figcaption>{item.alt}</figcaption>}
              {tools(item, i === 0 && pictures.length === 0)}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
