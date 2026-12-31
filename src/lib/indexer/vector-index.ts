import type { LibraryDb } from '@/lib/db/library';
import { PICTURE_MODEL, TEXT_MODEL } from '@/lib/embed/model';
import { pictureOf, pictureSource } from '@/lib/images/picture-text';
import { MAX_PICTURES } from '@/lib/images/pictures-of';
import { centerOf } from '@/lib/tags/vectors';
import type { MeaningHit } from './messages';

// The vectors of one library in memory. A search is a plain scan: every vector has length 1, so the score is the dot product.
export class VectorIndex {
  private readonly dims: number;
  private readonly texts = new Map<string, { bookmarkId: string; source: string; data: Float32Array }>();

  constructor(dims: number) {
    this.dims = dims;
  }

  // The number of texts.
  get size(): number {
    return this.texts.size;
  }

  // data holds one vector for each chunk of the text, one after the other. It replaces what the text had.
  set(bookmarkId: string, source: string, data: Float32Array): void {
    this.texts.set(`${bookmarkId}|${source}`, { bookmarkId, source, data });
  }

  delete(bookmarkId: string, source: string): void {
    this.texts.delete(`${bookmarkId}|${source}`);
  }

  // vectors: every vector that the texts of its pictures have now, by their source. false: nothing changed.
  setPictures(bookmarkId: string, vectors: Map<string, Float32Array>): boolean {
    let changed = vectors.size > 0;
    for (let n = 0; n < MAX_PICTURES; n += 1) changed = this.texts.delete(`${bookmarkId}|${pictureSource(n)}`) || changed;
    for (const [source, data] of vectors) this.set(bookmarkId, source, data);
    return changed;
  }

  // Every text of these bookmarks.
  forget(bookmarkIds: ReadonlySet<string>): void {
    for (const [key, { bookmarkId }] of this.texts) if (bookmarkIds.has(bookmarkId)) this.texts.delete(key);
  }

  // One vector of length 1 for each bookmark that has a main text: the middle of its chunks. For the work on tags.
  mains(): Map<string, Float32Array> {
    const { dims } = this;
    const mains = new Map<string, Float32Array>();
    for (const { bookmarkId, source, data } of this.texts.values()) {
      if (source !== 'main') continue;
      const chunks: Float32Array[] = [];
      for (let start = 0; start + dims <= data.length; start += dims) chunks.push(data.subarray(start, start + dims));
      if (chunks.length > 0) mains.set(bookmarkId, chunks.length === 1 ? chunks[0]! : centerOf(chunks));
    }
    return mains;
  }

  // Best first: one hit for each post, from its best vector, and one for the texts in the pictures of a bookmark.
  // lowest gets the score of every post, and then that of every bookmark with a text in a picture. It gives the lowest score that stays.
  search(query: Float32Array, lowest: (scores: Float32Array) => number): MeaningHit[] {
    const { dims } = this;
    const posts = new Map<string, MeaningHit>();
    const pictures = new Map<string, MeaningHit>();
    for (const { bookmarkId, source, data } of this.texts.values()) {
      let top = Number.NEGATIVE_INFINITY;
      for (let start = 0; start + dims <= data.length; start += dims) {
        let score = 0;
        for (let i = 0; i < dims; i += 1) score += query[i]! * data[start + i]!;
        if (score > top) top = score;
      }
      const picture = pictureOf(source);
      const kind = picture === undefined ? posts : pictures;
      const known = kind.get(bookmarkId);
      if (known === undefined || top > known.score)
        kind.set(bookmarkId, picture === undefined ? { bookmarkId, score: top } : { bookmarkId, score: top, picture });
    }
    const hits: MeaningHit[] = [];
    for (const kind of [posts, pictures]) {
      if (kind.size === 0) continue;
      const all = [...kind.values()];
      const least = lowest(Float32Array.from(all, (hit) => hit.score));
      for (const hit of all) if (hit.score >= least) hits.push(hit);
    }
    return hits.sort((a, b) => b.score - a.score);
  }
}

export interface LibraryVectors {
  // The posts and the texts in their pictures.
  texts: VectorIndex;
  // What the pictures show.
  pictures: VectorIndex;
}

// The vectors of the models in use.
export async function loadVectors(db: LibraryDb): Promise<LibraryVectors> {
  const vectors = { texts: new VectorIndex(TEXT_MODEL.dims), pictures: new VectorIndex(PICTURE_MODEL.dims) };
  await db.vectors.each(({ bookmarkId, source, model, dims, data }) => {
    const index = model === TEXT_MODEL.id ? vectors.texts : model === PICTURE_MODEL.id ? vectors.pictures : null;
    if (data.length > 0 && data.length % dims === 0) index?.set(bookmarkId, source, data);
  });
  return vectors;
}
