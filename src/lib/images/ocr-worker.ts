import { OEM, createWorker } from 'tesseract.js';
import type { OcrWorker } from './text-reader';

// The Chrome Web Store allows no code from a CDN, so every file of tesseract.js comes from the package.
export async function startOcrWorker(): Promise<OcrWorker> {
  const files = new URL('/ocr', location.origin).href;
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${files}/worker.min.js`,
    corePath: files,
    langPath: files,
    workerBlobURL: false,
    cacheMethod: 'none',
    // Without this, a picture that cannot be read is an error of the page too.
    errorHandler: () => {},
  });
  return {
    async lines(picture) {
      const { data } = await worker.recognize(picture, {}, { blocks: true, text: false });
      return (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines.map((line) => line.words)));
    },
    terminate: () => void worker.terminate(),
  };
}
