import { piecesOf } from './words';

const WORD = /[^\n\r\p{Z}\p{P}]+/gu;

export interface TextPart {
  text: string;
  hit: boolean;
}

// terms are words of the text as the search index returns them: whole words, in lower case.
export function highlightParts(text: string, terms: string[]): TextPart[] {
  const wanted = new Set(terms.map((term) => term.toLowerCase()));
  const parts: TextPart[] = [];
  const push = (piece: string, hit: boolean) => {
    if (piece === '') return;
    const last = parts.at(-1);
    if (last && last.hit === hit) last.text += piece;
    else parts.push({ text: piece, hit });
  };

  let end = 0;
  if (wanted.size > 0) {
    for (const match of text.matchAll(WORD)) {
      const word = match[0];
      // "C++" can match as a whole. In "$TSLA" only the piece "TSLA" can.
      const pieces = wanted.has(word.toLowerCase()) ? [word] : piecesOf(word);
      let at = match.index;
      for (const piece of pieces) {
        const start = text.indexOf(piece, at);
        if (wanted.has(piece.toLowerCase())) {
          push(text.slice(end, start), false);
          push(piece, true);
          end = start + piece.length;
        }
        at = start + piece.length;
      }
    }
  }
  push(text.slice(end), false);
  return parts;
}
