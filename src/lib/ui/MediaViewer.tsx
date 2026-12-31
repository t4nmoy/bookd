import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef } from 'react';
import type { PostMedia } from '@/lib/media/media-of';
import { Gallery } from './Gallery';
import { MediaItem } from './MediaBlock';
import { MediaTools } from './MediaTools';
import { SmallPicture } from './SmallPicture';
import { Tip } from './Tip';
import { isPicture, mediaKey } from './use-list-media';

function Step({ to, name, icon, onClick }: { to: 'previous' | 'next'; name: string; icon: ReactNode; onClick?(): void }) {
  return (
    <Tip text={name}>
      <button
        type="button"
        className={`viewer__step viewer__step--${to}`}
        aria-label={name}
        disabled={onClick === undefined}
        onClick={onClick}
      >
        {icon}
      </button>
    </Tip>
  );
}

interface MediaViewerProps {
  media: PostMedia;
  // All media of its post.
  all: PostMedia[];
  // The text that Bookd read in the picture.
  text?: string;
  // The address of the best file, for a video.
  bestVideo?: string;
  // undefined: there is none on that side.
  onPrevious?(): void;
  onNext?(): void;
  // The post, beside the picture.
  children: ReactNode;
}

// The open picture or video of the page "Media", large and over the grid.
export function MediaViewer({ media, all, text, bestVideo, onPrevious, onNext, children }: MediaViewerProps) {
  const { item, n } = media;
  const pictures = useMemo(() => [item], [item]);
  const [width, height] = item.width > 0 && item.height > 0 ? [item.width, item.height] : [1200, 900];
  const stage = useRef<HTMLElement>(null);
  useEffect(() => stage.current?.focus({ preventScroll: true }), []);
  return (
    <section className="viewer" aria-label="Open picture or video">
      <figure className="viewer__stage" ref={stage} tabIndex={-1}>
        <div className="viewer__room">
          <div key={mediaKey(media)} className="viewer__frame" style={{ '--width': width, '--height': height } as CSSProperties}>
            {/* Under the large file, until that one is loaded. */}
            <SmallPicture url={item.url} />
            {isPicture(media) ? <Gallery pictures={pictures} stage /> : <MediaItem item={item} bestVideo={bestVideo} />}
          </div>
          <Step to="previous" name="Previous picture" icon={<ChevronLeft />} onClick={onPrevious} />
          <Step to="next" name="Next picture" icon={<ChevronRight />} onClick={onNext} />
        </div>
        {item.alt !== '' && <figcaption>{item.alt}</figcaption>}
        <div className="viewer__tools">
          {all.length > 1 && <span className="viewer__place">{`${all.findIndex((one) => one.n === n) + 1} of ${all.length}`}</span>}
          <MediaTools key={mediaKey(media)} media={media} text={text} all={all} />
        </div>
      </figure>
      <div className="viewer__side">{children}</div>
    </section>
  );
}
