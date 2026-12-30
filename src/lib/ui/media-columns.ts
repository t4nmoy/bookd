import type { Media } from '@/lib/model';

export const GAP = 6;
const TARGET_WIDTH = 230;
// Outside these shapes a picture is cut, so that it leaves room for the others.
const TALLEST = 0.55;
const WIDEST = 2.4;

export function columnsIn(room: number): { count: number; width: number } {
  const count = Math.max(2, Math.round(room / TARGET_WIDTH));
  return { count, width: (room - GAP * (count - 1)) / count };
}

export function heightIn(columnWidth: number, { width, height }: Pick<Media, 'width' | 'height'>): number {
  const shape = width > 0 && height > 0 ? Math.min(WIDEST, Math.max(TALLEST, width / height)) : 4 / 3;
  return Math.round(columnWidth / shape);
}
