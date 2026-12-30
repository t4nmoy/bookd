import { filesAtSize } from '@/lib/images/pictures-of';
import type { Bookmark, Media } from '@/lib/model';
import { isXMediaAddress } from './format';

// The addresses to try for a small picture, the best first.
export const pictureFilesFor = (url: string | undefined): string[] => (isXMediaAddress(url) ? filesAtSize(url, '360x360') : []);

// The saved avatar has 48 pixels, which is too few for a sharp screen.
export function avatarFiles(url: string): string[] {
  if (!isXMediaAddress(url)) return [];
  const sharper = url.replace(/_normal(\.\w+)$/, '_bigger$1');
  return sharper === url ? [url] : [sharper, url];
}

export interface Thumb {
  url: string;
  name: string;
  kind: 'photo' | 'video' | 'gif' | 'article' | 'link';
  count: number;
}

const KINDS = { photo: 'photo', video: 'video', animated_gif: 'gif' } as const;
export const MEDIA_NAMES = { photo: 'Picture', video: 'Video', animated_gif: 'GIF' } as const;

function ofMedia(media: Media[], found?: string): Thumb | null {
  const ours = media.filter((item) => isXMediaAddress(item.url));
  const shown = ours.find((item) => item.url === found) ?? ours[0];
  if (!shown) return null;
  const count = media.length;
  const many = media.every((item) => item.type === 'photo') ? 'pictures' : 'pictures or videos';
  return { url: shown.url, name: count === 1 ? MEDIA_NAMES[shown.type] : `${count} ${many}`, kind: KINDS[shown.type], count };
}

// The one picture of a row: the one that a search found, or else the first one. null: the bookmark has none.
export function thumbOf({ media, article, links, quoted }: Bookmark, found?: string): Thumb | null {
  const thumbs = [
    ofMedia(media, found),
    ...[article?.coverUrl].filter(isXMediaAddress).map((url): Thumb => ({ url, name: 'Article', kind: 'article', count: 1 })),
    ...links.map((link) => link.cardImageUrl).filter(isXMediaAddress).map((url): Thumb => ({ url, name: 'Link', kind: 'link', count: 1 })),
    ofMedia(quoted?.media ?? [], found),
  ].filter((thumb) => thumb !== null);
  return thumbs.find(({ url }) => url === found) ?? thumbs[0] ?? null;
}

export function initialsOf(name: string, handle: string): string {
  const first = name.split(/\s+/).flatMap((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? []);
  return (first.slice(0, 2).join('') || handle.slice(0, 1)).toUpperCase();
}
