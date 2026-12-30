// For the workers of the models: where their files come from.
import { env } from '@huggingface/transformers';
import type { ModelFiles } from './model';
import { MODEL_CACHE, MODEL_HOST } from './model-cache';

export function useFilesOf(model: ModelFiles, threads: number): void {
  env.allowLocalModels = false;
  env.cacheKey = MODEL_CACHE;
  env.remoteHost = MODEL_HOST;
  // The rules for extensions block the blob: address that this cache makes.
  env.useWasmCache = false;
  const wasm = env.backends.onnx.wasm!;
  // The Chrome Web Store allows no code from a CDN, so ONNX Runtime comes from the package.
  wasm.wasmPaths = new URL('/ort/', self.location.href).href;
  wasm.numThreads = threads;
  // The commit is in the address and not in the revision option: that option does not reach every request.
  env.remotePathTemplate = `{model}/resolve/${model.revision}/`;
}
