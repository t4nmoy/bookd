import { Play } from 'lucide-react';
import { type Thumb as ThumbData, pictureFilesFor } from './pictures';
import { usePicture } from './use-picture';

function badgeOf({ kind, count }: ThumbData): string | null {
  if (count > 1) return count.toLocaleString('en');
  if (kind === 'article') return 'Article';
  return kind === 'gif' ? 'GIF' : null;
}

export function Thumb({ thumb }: { thumb: ThumbData }) {
  const { src, onError } = usePicture(pictureFilesFor(thumb.url), thumb.url);
  const badge = badgeOf(thumb);
  return (
    <span className="thumb" role="img" aria-label={thumb.name}>
      {src !== undefined && <img src={src} alt="" decoding="async" draggable={false} onError={onError} />}
      {thumb.kind === 'video' && (
        <span className="thumb__play">
          <Play />
        </span>
      )}
      {badge !== null && <span className="thumb__badge">{badge}</span>}
    </span>
  );
}
