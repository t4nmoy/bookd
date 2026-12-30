import { type LoadedModel, createModelClient } from './model-client';
import type { WorkerClient } from './rpc';

export interface Embedder extends LoadedModel {
  // The vectors of the chunks of the text, one after the other.
  passage(text: string): Promise<Float32Array>;
  // Waits for one chunk of a passage at most.
  query(text: string): Promise<Float32Array>;
  // The vector of a single word, with nothing in front of it.
  word(text: string): Promise<Float32Array>;
}

export function createEmbedder(startWorker: () => WorkerClient, threads: number): Embedder {
  const { load, call, stop } = createModelClient(startWorker, threads);
  return {
    load,

    async passage(text) {
      const chunks = await call<string[]>('split', { text });
      const vectors: Float32Array[] = [];
      // One call for each chunk, and the next one joins the queue only after it: a query that came meanwhile goes first.
      for (const chunk of chunks) vectors.push(await call<Float32Array>('embed', { text: chunk, kind: 'passage' }));
      const all = new Float32Array(vectors.reduce((sum, vector) => sum + vector.length, 0));
      let at = 0;
      for (const vector of vectors) {
        all.set(vector, at);
        at += vector.length;
      }
      return all;
    },

    query: (text) => call<Float32Array>('embed', { text, kind: 'query' }),
    word: (text) => call<Float32Array>('embed', { text, kind: 'passage' }),
    stop,
  };
}
