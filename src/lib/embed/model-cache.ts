// The files of the models in the cache of the browser. It leaves out the library of the models, so the dashboard can use it too.
import { MODELS, type ModelFiles, modelPath } from './model';

export const MODEL_CACHE = 'transformers-cache';
export const MODEL_HOST = 'https://huggingface.co/';

// Files from the cache of the browser are no download.
export async function isDownloaded(model: ModelFiles): Promise<boolean> {
  const cache = await caches.open(MODEL_CACHE);
  const found = await Promise.all(model.files.map((file) => cache.match(MODEL_HOST + modelPath(model, file))));
  return found.every((file) => file !== undefined);
}

// A change of a model leaves the files of the older one in the cache.
export async function dropOlderFiles(): Promise<void> {
  try {
    const cache = await caches.open(MODEL_CACHE);
    const inUse = MODELS.map((model) => `/${modelPath(model, '')}`);
    for (const request of await cache.keys()) if (!inUse.some((path) => request.url.includes(path))) await cache.delete(request);
  } catch (error) {
    console.warn('Bookd could not remove the files of an older model.', error);
  }
}
