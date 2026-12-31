import type { Author } from '@/lib/model';
import { avatarFiles, initialsOf } from './pictures';
import { usePicture } from './use-picture';

export function Avatar({ author, className = '' }: { author: Author; className?: string }) {
  const { src, onError } = usePicture(avatarFiles(author.avatarUrl));
  return (
    <span className={`avatar ${className}`} aria-hidden="true">
      {src === undefined ? (
        initialsOf(author.name, author.handle)
      ) : (
        <img src={src} alt="" decoding="async" draggable={false} onError={onError} />
      )}
    </span>
  );
}
