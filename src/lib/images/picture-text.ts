export interface ReadWord {
  text: string;
  // 0 to 100.
  confidence: number;
}

// The owner judged searches in the text of 300 pictures with this limit: every result was right.
const SURE = 60;

const LETTERS = /[\p{L}\p{N}]/u;

// The source of the words in picture n, for a row of texts or vectors.
export const pictureSource = (n: number) => `ocr:${n}`;

// The number of the picture. undefined: the text is not from a picture.
export function pictureOf(source: string): number | undefined {
  return source.startsWith('ocr:') ? Number(source.slice(4)) : undefined;
}

export function sureText(lines: ReadWord[][]): string {
  const text = lines
    .map((words) => words.flatMap((word) => (word.confidence >= SURE && LETTERS.test(word.text) ? [word.text] : [])).join(' '))
    .filter((line) => line !== '')
    .join('\n');
  // Single letters alone come from the shapes in a photo.
  return /[\p{L}\p{N}]{2}/u.test(text) ? text : '';
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => LETTERS.test(word)).length;
}
