import type { Embedder } from '@/lib/embed/embedder';
import { PICTURE_MODEL, TEXT_MODEL } from '@/lib/embed/model';
import type { PictureEmbedder } from '@/lib/embed/picture-embedder';

// A vector of the model's size that points along axis n. Two of them with other axes have the score 0.
export function axis(n: number): Float32Array {
  const vector = new Float32Array(TEXT_MODEL.dims);
  vector[n] = 1;
  return vector;
}

// An embedder with no model: a text gets the vector of the first key that it contains, else axis(9).
export function fakeEmbedder(vectors: Record<string, Float32Array> = {}) {
  // stallLoad: a load gives no answer until stop() ends it. holdLoad: a load waits for this promise first. hold: a passage does.
  const state = {
    loads: 0,
    stops: 0,
    passages: 0,
    failLoad: false,
    failPassage: false,
    stallLoad: false,
    holdLoad: null as Promise<void> | null,
    hold: null as Promise<void> | null,
    progress: [] as number[],
    // The words that were asked for.
    words: [] as string[],
    failWords: false,
  };
  let endLoad: ((error: Error) => void) | null = null;
  const vectorOf = (text: string) => Object.entries(vectors).find(([key]) => text.includes(key))?.[1] ?? axis(9);
  const embedder: Embedder = {
    load: async (onProgress) => {
      state.loads += 1;
      for (const value of state.progress) onProgress(value);
      if (state.holdLoad) await state.holdLoad;
      if (state.failLoad) throw new Error('no network');
      if (state.stallLoad) {
        await new Promise<void>((_, reject) => {
          endLoad = reject;
        });
      }
    },
    passage: async (text) => {
      state.passages += 1;
      if (state.hold) await state.hold;
      if (state.failPassage) throw new Error('the model is broken');
      return vectorOf(text);
    },
    query: async (text) => vectorOf(text),
    word: async (text) => {
      state.words.push(text);
      if (state.failWords) throw new Error('the model is broken');
      return vectorOf(text);
    },
    stop: () => {
      state.stops += 1;
      endLoad?.(new Error('The worker was stopped.'));
      endLoad = null;
    },
  };
  return { embedder, state };
}

// The same for the model that sees pictures. Every picture and every search gets one vector.
export function fakeSight() {
  const same = new Float32Array(PICTURE_MODEL.dims);
  same[0] = 1;
  let end: ((error: Error) => void) | null = null;
  // hold: a load gives no answer until stop() ends it.
  const state = { loads: 0, stops: 0, looks: 0, failLoad: false, hold: false, broken: false, progress: [] as number[] };
  const answer = async () => {
    if (state.broken) throw new Error('the model is broken');
    return same;
  };
  const sight: PictureEmbedder = {
    load: async (onProgress) => {
      state.loads += 1;
      for (const value of state.progress) onProgress(value);
      if (state.failLoad) throw new Error('no network');
      if (state.hold) {
        await new Promise<void>((_, reject) => {
          end = reject;
        });
      }
    },
    picture: () => {
      state.looks += 1;
      return answer();
    },
    query: answer,
    stop: () => {
      state.stops += 1;
      end?.(new Error('The worker was stopped.'));
      end = null;
    },
  };
  return { sight, state };
}
