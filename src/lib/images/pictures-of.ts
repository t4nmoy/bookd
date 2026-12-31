import type { Post } from '@/lib/model';

export const MAX_PICTURES = 4;

// The one host that the manifest lets Bookd read pictures from.
const HOST = 'https://pbs.twimg.com/';

export const isXPicture = (url: string | undefined): url is string => url?.startsWith(HOST) ?? false;

// The dashboard loads pictures and videos from these two hosts of X and from no other host.
export const isXMediaAddress = (url: string | undefined): url is string =>
  url !== undefined && /^https:\/\/(?:pbs|video)\.twimg\.com\//.test(url);

// The saved addresses of the pictures that Bookd reads and keeps, in the order in which a row chooses its picture.
export function picturesOf({ media, article, links, quoted }: Pick<Post, 'media' | 'article' | 'links' | 'quoted'>): string[] {
  const all = [
    ...media.map((item) => item.url),
    article?.coverUrl,
    ...links.map((link) => link.cardImageUrl),
    ...(quoted?.media ?? []).map((item) => item.url),
  ];
  const ours = all.filter(isXPicture);
  return [...new Set(ours)].slice(0, MAX_PICTURES);
}

const partsOf = (url: string) => /^([^?]+)\.(jpg|png|webp)$/.exec(url) ?? /^([^?]+)\?format=(\w+)&name=\w+$/.exec(url);

// The type of the file, as in the address.
export const formatOf = (url: string): string => partsOf(url)?.[2] ?? 'jpg';

// The addresses to try for this size of a picture. X can have no file of the size: the saved address is then the second try.
export function filesAtSize(url: string, size: '360x360' | 'medium' | 'orig'): string[] {
  const parts = partsOf(url);
  const sized = parts && `${parts[1]}?format=${parts[2]}&name=${size}`;
  return sized && sized !== url ? [sized, url] : [url];
}
