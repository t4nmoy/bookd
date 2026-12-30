export const SMALL_WIDTH = 400;
const QUALITY = 0.75;

export interface SmallCopy {
  type: string;
  data: ArrayBuffer;
  width: number;
  height: number;
}

export async function smallCopy(picture: Blob): Promise<SmallCopy> {
  const bitmap = await createImageBitmap(picture);
  try {
    const scale = Math.min(1, SMALL_WIDTH / bitmap.width);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const pen = canvas.getContext('2d')!;
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(bitmap, 0, 0, width, height);
    const small = await canvas.convertToBlob({ type: 'image/webp', quality: QUALITY });
    return { type: small.type, data: await small.arrayBuffer(), width, height };
  } finally {
    bitmap.close();
  }
}
