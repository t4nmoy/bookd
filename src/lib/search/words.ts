// How a text is cut into words. The index and the highlighter share it, so a marked word is a word the index knows.
const SEPARATORS = /[\n\r\p{Z}\p{P}]+/u;
const PIECES = /\p{S}+|[^\p{S}]+/gu;
const ONLY_MARKS = /^[\p{M}\p{Cf}]+$/u;

// The words as written: cut at spaces and punctuation. "C++" and "$TSLA" stay whole.
export function wordsOf(text: string): string[] {
  return text.split(SEPARATORS).filter((word) => word !== '');
}

// The runs of symbols and the runs between them: "🚀launch" gives "🚀" and "launch". A word with no symbol gives nothing.
export function piecesOf(word: string): string[] {
  const pieces = (word.match(PIECES) ?? []).filter((piece) => !ONLY_MARKS.test(piece));
  return pieces.length > 1 ? pieces : [];
}

// What the index keeps for a text: each word, and the pieces of a word that has a symbol on it.
export function indexTermsOf(text: string): string[] {
  return wordsOf(text).flatMap((word) => [word, ...piecesOf(word)]);
}
