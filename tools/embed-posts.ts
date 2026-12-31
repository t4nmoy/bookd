// Vectors of made-up posts as the product makes them, with the copy of the model in .cache/models/.
// A vector is kept in .cache/tune-tags/, under the id of TEXT_MODEL: a change of what is embedded needs a new id.
import fs from 'node:fs';
import path from 'node:path';
import { type FeatureExtractionPipeline, env, pipeline } from '@huggingface/transformers';
import { contentText, meaningText } from '../src/lib/db/main-text.ts';
import { chunkText } from '../src/lib/embed/chunk.ts';
import { TEXT_MODEL } from '../src/lib/embed/model.ts';
import type { Post } from '../src/lib/model.ts';
import { centerOf } from '../src/lib/tags/vectors.ts';

export interface EmbeddedPost {
  // The middle of the chunks of the text, as VectorIndex.mains() gives it.
  vector: Float32Array;
  // What the post says, without its author.
  text: string;
}

const postOf = (text: string, name: string, handle: string): Post => ({
  id: '',
  author: { id: '', name, handle, avatarUrl: '' },
  text,
  createdAt: 0,
  lang: 'en',
  quoted: null,
  links: [],
  media: [],
  article: null,
});

// The author that the fake X of the end-to-end tests gives post n.
export const e2eAuthor = (n: number): [name: string, handle: string] => [`Made Up Author ${n % 3}`, `madeup_author${n % 3}`];

const FIRST = ['Mara', 'Jonas', 'Priya', 'Tomasz', 'Aiko', 'Lucas', 'Ingrid', 'Omar', 'Chloe', 'Dmitri', 'Sofia', 'Kwame'];
const LAST = ['Lindqvist', 'Okafor', 'Tanaka', 'Moreau', 'Novak', 'Haddad', 'Berg', 'Castillo', 'Ivanov', 'Mensah'];
// A made-up author for post n, because the product embeds the author with the text.
export const tuneAuthor = (n: number): [name: string, handle: string] => {
  const first = FIRST[n % FIRST.length]!;
  const last = LAST[(n * 7) % LAST.length]!;
  return [`${first} ${last}`, `${first.toLowerCase()}_${last.toLowerCase()}${n % 90}`];
};

// The vectors that were made before, and the model, which loads at the first text that has none.
function openModel() {
  const file = path.resolve(import.meta.dirname, '../.cache/tune-tags', `${TEXT_MODEL.id.replace(/[^\w.-]+/g, '_')}.json`);
  const kept = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, number[]>) : {};
  let extractor: FeatureExtractionPipeline | null = null;
  let changed = false;
  process.on('exit', () => {
    if (!changed) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(kept));
  });
  const model = async () => {
    if (extractor === null) {
      env.localModelPath = `${path.resolve(import.meta.dirname, '../.cache/models')}/`;
      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      extractor = await pipeline('feature-extraction', TEXT_MODEL.repo, { dtype: TEXT_MODEL.dtype });
    }
    return extractor;
  };
  const keep = (key: string, vector: number[]) => {
    kept[key] = vector;
    changed = true;
  };
  return { kept, model, keep };
}

let opened: ReturnType<typeof openModel> | null = null;
const shared = () => (opened ??= openModel());

export async function loadEmbedder(): Promise<(text: string, author: [name: string, handle: string]) => Promise<EmbeddedPost>> {
  const { kept, model, keep } = shared();
  return async (text, [name, handle]) => {
    const post = postOf(text, name, handle);
    const embedded = meaningText(post);
    if (!kept[embedded]) {
      const extractor = await model();
      const countTokens = (piece: string) => extractor.tokenizer.encode(piece, { add_special_tokens: false }).length;
      const chunks: Float32Array[] = [];
      // One text at a time, as the product does.
      for (const chunk of chunkText(embedded, countTokens)) {
        chunks.push(Float32Array.from((await extractor(chunk, { pooling: TEXT_MODEL.pooling, normalize: true })).data as Float32Array));
      }
      keep(embedded, [...centerOf(chunks)]);
    }
    return { vector: Float32Array.from(kept[embedded]!), text: contentText(post) };
  };
}

// The vector of a bare word, as the offscreen document asks the model for it.
export async function loadWordEmbedder(): Promise<(word: string) => Promise<Float32Array>> {
  const { kept, model, keep } = shared();
  return async (word) => {
    // No post is kept under such a key: the text of a post ends with its author.
    const key = `word: ${word}`;
    if (!kept[key]) keep(key, [...((await (await model())(word, { pooling: TEXT_MODEL.pooling, normalize: true })).data as Float32Array)]);
    return Float32Array.from(kept[key]!);
  };
}
