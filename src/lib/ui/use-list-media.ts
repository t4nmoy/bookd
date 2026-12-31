import { useMemo } from 'react';
import type { PostMedia } from '@/lib/media/media-of';

export type MediaKind = 'all' | 'pictures' | 'videos';

export const isPicture = ({ item }: PostMedia) => item.type === 'photo';
export const mediaKey = ({ bookmarkId, post, n }: PostMedia): string => `${bookmarkId}/${post.id}/${n}`;

export interface ListMedia {
  // Of the whole list, in its order.
  all: PostMedia[];
  // Those of the kind.
  shown: PostMedia[];
}

// The media of the bookmarks of a list. library: the media of every bookmark. null: not read yet, or not asked for.
export function useListMedia(
  library: ReadonlyMap<string, PostMedia[]> | undefined,
  ids: string[] | null,
  kind: MediaKind,
): ListMedia | null {
  const all = useMemo(() => (library && ids ? ids.flatMap((id) => library.get(id) ?? []) : null), [library, ids]);
  const shown = useMemo(
    () => (kind === 'all' ? all : (all?.filter((one) => isPicture(one) === (kind === 'pictures')) ?? null)),
    [all, kind],
  );
  return all && shown && { all, shown };
}
