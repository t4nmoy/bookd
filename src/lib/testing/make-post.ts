import type { Bookmark, Link, Media, MediaType, ParsedEntry, ParsedPage, Post } from '../model';

export const TOPICS = ['sourdough bread', 'postgres indexes', 'fjord walks', 'rate limits'];

export function makePost(n: number, over: Partial<Post> = {}): Post {
  const author = n % 3;
  return {
    id: String(n),
    author: { id: `u${author}`, name: `Author ${author}`, handle: `author${author}`, avatarUrl: '' },
    text: `Post ${n} about ${TOPICS[n % 4]}`,
    createdAt: 1_700_000_000_000 + n * 60_000,
    lang: 'en',
    quoted: null,
    links: [],
    media: [],
    article: null,
    communityNote: '',
    ...over,
  };
}

// A smaller n is a newer bookmark.
export function makeEntry(n: number, over: Partial<Post> = {}): ParsedEntry {
  return { post: makePost(n, over), raw: { madeUp: n }, sortIndex: String(1_000_000 - n).padStart(20, '0') };
}

export function makeParsedPage(ns: number[], bottomCursor: string | null = null): ParsedPage {
  return { entries: ns.map((n) => makeEntry(n)), unavailable: 0, unread: [], uncertain: false, bottomCursor };
}

export function makeBookmark(n: number, over: Partial<Bookmark> = {}): Bookmark {
  return {
    ...makePost(n),
    sortIndex: makeEntry(n).sortIndex,
    firstSeenAt: 1000,
    lastSeenAt: 1000,
    onX: 1,
    note: '',
    foldedUnder: null,
    ...over,
  };
}

export function makeMedia(type: MediaType = 'photo', alt = ''): Media {
  const videoUrl = type === 'photo' ? '' : 'https://video.twimg.com/amplify_video/1/vid/made-up.mp4';
  return { type, url: 'https://pbs.twimg.com/media/made-up.jpg', videoUrl, alt, width: 1200, height: 800 };
}

export function makeLink(over: Partial<Link> = {}): Link {
  return {
    url: 'https://t.co/made-up',
    expandedUrl: 'https://example.com/a',
    displayUrl: 'example.com/a',
    cardTitle: '',
    cardDescription: '',
    cardImageUrl: '',
    cardImageSquare: false,
    ...over,
  };
}
