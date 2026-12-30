// The worker of the offscreen document that holds Transformers.js and the text model.
import { type FeatureExtractionPipeline, pipeline } from '@huggingface/transformers';
import { chunkText } from './chunk';
import { QUERY_INSTRUCTION, TEXT_MODEL } from './model';
import { dropOlderFiles, isDownloaded } from './model-cache';
import { useFilesOf } from './model-files';
import { type WorkerScope, emit, serve } from './rpc';

const scope = self as unknown as WorkerScope;

let extractor: FeatureExtractionPipeline | null = null;

function model(): FeatureExtractionPipeline {
  if (extractor === null) throw new Error('The model is not loaded.');
  return extractor;
}

async function load({ threads }: { threads: number }): Promise<void> {
  useFilesOf(TEXT_MODEL, threads);
  const downloaded = await isDownloaded(TEXT_MODEL);
  extractor = await pipeline('feature-extraction', TEXT_MODEL.repo, {
    dtype: TEXT_MODEL.dtype,
    device: 'wasm',
    progress_callback: downloaded
      ? undefined
      : (info) => {
          if (info.status === 'progress_total') emit(scope, 'progress', { progress: info.progress / 100 });
        },
  });
  await dropOlderFiles();
}

function split({ text }: { text: string }): string[] {
  const { tokenizer } = model();
  return chunkText(text, (piece) => tokenizer.encode(piece, { add_special_tokens: false }).length);
}

async function embed({ text, kind }: { text: string; kind: 'passage' | 'query' }) {
  const input = kind === 'query' ? QUERY_INSTRUCTION + text : text;
  const output = await model()(input, { pooling: TEXT_MODEL.pooling, normalize: true });
  const result = Float32Array.from(output.data as Float32Array);
  return { result, transfer: [result.buffer] };
}

serve(scope, { load, split, embed });
