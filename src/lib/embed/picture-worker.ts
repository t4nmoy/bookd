// The worker of the offscreen document that holds the model for what pictures show.
import {
  AutoImageProcessor,
  AutoTokenizer,
  CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection,
  type ImageProcessor,
  type PreTrainedModel,
  type PreTrainedTokenizer,
  type ProgressInfo,
  RawImage,
  type Tensor,
} from '@huggingface/transformers';
import { PICTURE_MODEL } from './model';
import { dropOlderFiles, isDownloaded } from './model-cache';
import { useFilesOf } from './model-files';
import { type WorkerScope, emit, serve } from './rpc';

const scope = self as unknown as WorkerScope;
// The model sees the middle square of a picture, with this side.
const SIDE = 224;

interface Parts {
  tokenizer: PreTrainedTokenizer;
  processor: ImageProcessor;
  forTexts: PreTrainedModel;
  forPictures: PreTrainedModel;
}
let parts: Parts | null = null;

function loaded(): Parts {
  if (parts === null) throw new Error('The model is not loaded.');
  return parts;
}

async function load({ threads }: { threads: number }): Promise<void> {
  useFilesOf(PICTURE_MODEL, threads);
  const downloaded = await isDownloaded(PICTURE_MODEL);
  // The two halves download side by side, and each tells only of its own files.
  const halves = [
    { loaded: 0, total: 0 },
    { loaded: 0, total: 0 },
  ];
  const optionsOf = (half: number) => ({
    dtype: PICTURE_MODEL.dtype,
    device: 'wasm' as const,
    progress_callback: downloaded
      ? undefined
      : (info: ProgressInfo) => {
          if (info.status !== 'progress_total') return;
          halves[half] = info;
          if (halves.every(({ total }) => total > 0)) {
            emit(scope, 'progress', {
              progress: halves.reduce((sum, one) => sum + one.loaded, 0) / halves.reduce((sum, one) => sum + one.total, 0),
            });
          }
        },
  });
  const [tokenizer, processor, forTexts, forPictures] = await Promise.all([
    AutoTokenizer.from_pretrained(PICTURE_MODEL.repo),
    AutoImageProcessor.from_pretrained(PICTURE_MODEL.repo),
    CLIPTextModelWithProjection.from_pretrained(PICTURE_MODEL.repo, optionsOf(0)),
    CLIPVisionModelWithProjection.from_pretrained(PICTURE_MODEL.repo, optionsOf(1)),
  ]);
  parts = { tokenizer, processor, forTexts, forPictures };
  await dropOlderFiles();
}

function answer(vector: Tensor) {
  const result = Float32Array.from(vector.normalize().data as Float32Array);
  return { result, transfer: [result.buffer] };
}

// PICTURE_LIMITS are measured with this scaling: another one gives clearly different vectors.
async function scaled(picture: Blob): Promise<RawImage> {
  const bitmap = await createImageBitmap(picture);
  const scale = SIDE / Math.min(bitmap.width, bitmap.height);
  const width = Math.max(SIDE, Math.round(bitmap.width * scale));
  const height = Math.max(SIDE, Math.round(bitmap.height * scale));
  const small = await createImageBitmap(bitmap, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
  bitmap.close();
  const pen = new OffscreenCanvas(width, height).getContext('2d')!;
  pen.drawImage(small, 0, 0);
  small.close();
  return new RawImage(pen.getImageData(0, 0, width, height).data, width, height, 4).rgb();
}

async function picture({ type, data }: { type: string; data: ArrayBuffer }) {
  const { processor, forPictures } = loaded();
  const { image_embeds } = (await forPictures(await processor(await scaled(new Blob([data], { type }))))) as { image_embeds: Tensor };
  return answer(image_embeds);
}

async function query({ text }: { text: string }) {
  const { tokenizer, forTexts } = loaded();
  const { text_embeds } = (await forTexts(tokenizer(text, { truncation: true }))) as { text_embeds: Tensor };
  return answer(text_embeds);
}

serve(scope, { load, picture, query });
