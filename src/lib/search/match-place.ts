import type { Bookmark } from '@/lib/model';
import { highlightParts } from './highlight';

export interface MatchPlace {
  place: 'link' | 'article' | 'quote' | 'picture';
  text: string;
}

const matches = (text: string, terms: string[]) => highlightParts(text, terms).some((part) => part.hit);

// The part of the bookmark that has the match, when the row does not show that part anyway.
export function matchPlace(bookmark: Bookmark, terms: string[]): MatchPlace | null {
  if (terms.length === 0) return null;
  const { text, article, links, media, quoted, author } = bookmark;
  if ([text, article?.title ?? '', `${author.name} @${author.handle}`].some((shown) => matches(shown, terms))) return null;
  const parts: MatchPlace[] = [
    ...links.flatMap((link) => [link.cardTitle, link.cardDescription]).map((part) => ({ place: 'link' as const, text: part })),
    { place: 'article', text: article?.previewText ?? '' },
    ...(quoted
      ? [quoted.text, quoted.article?.title ?? '', quoted.article?.previewText ?? '', `${quoted.author.name} @${quoted.author.handle}`]
      : []
    ).map((part) => ({ place: 'quote' as const, text: part })),
    ...[...media, ...(quoted?.media ?? [])].map((item) => ({ place: 'picture' as const, text: item.alt })),
  ];
  return parts.find((part) => matches(part.text, terms)) ?? null;
}

// A row shows about this many characters.
const SHOWN = 90;
const LEAD = 30;

// The place with the most letters of different searched words: a name says more than a "by".
function bestSpot(text: string, terms: string[]): { at: number; end: number } | null {
  const hits: { at: number; end: number; word: string }[] = [];
  let at = 0;
  for (const { text: piece, hit } of highlightParts(text, terms)) {
    const end = at + piece.length;
    if (hit) hits.push({ at, end, word: piece.toLowerCase() });
    at = end;
  }
  let best: { at: number; end: number } | null = null;
  let most = 0;
  hits.forEach((first, i) => {
    const words = new Set<string>();
    let { end } = first;
    for (let j = i; j < hits.length && hits[j]!.at < first.at + SHOWN - LEAD; j++) {
      words.add(hits[j]!.word);
      end = hits[j]!.end;
    }
    const letters = [...words].join('').length;
    if (letters > most) {
      most = letters;
      best = { at: first.at, end };
    }
  });
  return best;
}

// The text from a little before its best match, when that match is too far down for a row.
export function excerpt(text: string, terms: string[]): string {
  const spot = bestSpot(text, terms);
  if (!spot) return text;
  const { at, end } = spot;
  const lineStart = text.lastIndexOf('\n', at) + 1;
  const nearLineStart = at - lineStart <= LEAD;
  if (lineStart === 0 && (nearLineStart || end <= SHOWN)) return text;
  if (nearLineStart) return `…${text.slice(lineStart)}`;
  const space = text.indexOf(' ', at - LEAD);
  return `…${text.slice(space === -1 || space >= at ? at : space + 1)}`;
}
