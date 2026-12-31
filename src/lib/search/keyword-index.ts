import MiniSearch from 'minisearch';
import { pictureOf } from '@/lib/images/picture-text';
import { indexTermsOf, wordsOf } from './words';

export type MatchReason =
  'words match' | 'in your note' | 'text in the image' | 'in the linked page' | 'similar meaning' | 'similar picture';

export const NOTE_SOURCE = 'note';

export function reasonOf(source: string): MatchReason {
  if (source === NOTE_SOURCE) return 'in your note';
  if (pictureOf(source) !== undefined) return 'text in the image';
  if (source.startsWith('link:')) return 'in the linked page';
  return 'words match';
}

export interface KeywordHit {
  bookmarkId: string;
  score: number;
  reason: MatchReason;
  terms: string[];
  // The picture that has the words.
  picture?: number;
}

export interface SearchText {
  bookmarkId: string;
  source: string;
  text: string;
}

interface IndexedText extends SearchText {
  key: string;
}

// A pasted paragraph is not a keyword search. The first words are enough to find its post.
const MAX_QUERY_WORDS = 32;
const CHUNK_SIZE = 500;

export class KeywordIndex {
  private readonly index = new MiniSearch<IndexedText>({
    idField: 'key',
    fields: ['text'],
    storeFields: ['bookmarkId', 'source'],
    tokenize: indexTermsOf,
    searchOptions: { tokenize: wordsOf, combineWith: 'AND', prefix: (_term, i, terms) => i === terms.length - 1 },
  });

  get size(): number {
    return this.index.documentCount;
  }

  upsert(rows: SearchText[]): void {
    for (const { bookmarkId, source, text } of rows) {
      const document = { key: `${bookmarkId}|${source}`, bookmarkId, source, text };
      if (this.index.has(document.key)) this.index.replace(document);
      else this.index.add(document);
    }
  }

  search(query: string, { postWords = true, pictureText = true }: { postWords?: boolean; pictureText?: boolean } = {}): KeywordHit[] {
    const words = [...new Set(wordsOf(query.toLowerCase()))].slice(0, MAX_QUERY_WORDS);
    const hits = new Map<string, KeywordHit>();
    // The results come best first. A bookmark keeps the place of its best row, and names its post when that has the words too.
    for (const result of this.index.search(words.join(' '))) {
      const bookmarkId = result.bookmarkId as string;
      const source = result.source as string;
      const picture = pictureOf(source);
      if (!(picture === undefined ? postWords : pictureText)) continue;
      const known = hits.get(bookmarkId);
      if (known && source !== 'main') continue;
      hits.set(bookmarkId, {
        bookmarkId,
        score: known?.score ?? result.score,
        reason: reasonOf(source),
        terms: result.terms,
        ...(picture !== undefined && { picture }),
      });
    }
    return [...hits.values()];
  }
}

// Indexing a whole library in one go blocks the page for seconds. The pause between the pieces lets the page answer.
export async function upsertInChunks(index: KeywordIndex, rows: SearchText[], pause: () => Promise<void>): Promise<void> {
  for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
    if (start > 0) await pause();
    index.upsert(rows.slice(start, start + CHUNK_SIZE));
  }
}
