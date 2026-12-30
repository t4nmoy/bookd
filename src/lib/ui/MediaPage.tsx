import type { ReactNode } from 'react';
import type { LibraryDb } from '@/lib/db/library';
import type { PostMedia } from '@/lib/media/media-of';
import { MediaGrid } from './MediaGrid';
import { NO_MEDIA_TEXT } from './media-text';
import type { ListMedia, MediaKind } from './use-list-media';
import type { Reveal } from './use-reveal';

interface MediaPageProps {
  db: LibraryDb;
  // null: not read yet.
  media: ListMedia | null;
  kind: MediaKind;
  // What the page says when there is no bookmark to take media from.
  empty?: ReactNode;
  // Names the tag, the search and the kind: another one starts at the top.
  scope: string;
  openKey: string | null;
  onOpen(media: PostMedia): void;
  reveal: Reveal | null;
}

// The pictures and videos of the library, or of the chosen tags.
export function MediaPage({ db, media, kind, empty, scope, openKey, onOpen, reveal }: MediaPageProps) {
  if (empty || media?.shown.length === 0) return <div className="list__empty">{empty || <p>{NO_MEDIA_TEXT[kind]}</p>}</div>;
  return media && <MediaGrid key={scope} db={db} media={media.shown} openKey={openKey} onOpen={onOpen} reveal={reveal} />;
}
