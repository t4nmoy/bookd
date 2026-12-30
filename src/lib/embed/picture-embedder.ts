import type { SmallCopy } from '@/lib/images/small-copy';
import { type LoadedModel, createModelClient } from './model-client';
import type { WorkerClient } from './rpc';

export interface PictureEmbedder extends LoadedModel {
  picture(copy: SmallCopy): Promise<Float32Array>;
  // The vector of a search, to compare with those of pictures.
  query(text: string): Promise<Float32Array>;
}

export function createPictureEmbedder(startWorker: () => WorkerClient, threads: number): PictureEmbedder {
  const { load, call, stop } = createModelClient(startWorker, threads);
  return {
    load,
    picture: ({ type, data }) => call('picture', { type, data }),
    query: (text) => call('query', { text }),
    stop,
  };
}
