import { type ModelFiles, modelPath } from '../model';
import { MODEL_CACHE, MODEL_HOST } from '../model-cache';

// Puts the files of a model into the cache of the browser, as a download does.
export async function keepFiles(model: ModelFiles, files = model.files): Promise<void> {
  const cache = await caches.open(MODEL_CACHE);
  for (const file of files) await cache.put(MODEL_HOST + modelPath(model, file), new Response('made up'));
}
