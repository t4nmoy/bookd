// Node also loads this file outside Vite (tools/), so it imports nothing.

// Measured on made-up long posts: a search finds a paragraph of a long post better in small chunks than in large ones.
export const CHUNK_TOKENS = 128;
export const OVERLAP_TOKENS = 24;

// countTokens gives the number of tokens of a piece of text. A text of one chunk comes back whole.
export function chunkText(text: string, countTokens: (piece: string) => number): string[] {
  if (text.trim() === '') return [];
  if (countTokens(text) <= CHUNK_TOKENS) return [text];

  const words: string[] = [];
  const startsParagraph: boolean[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    paragraph
      .split(/\s+/)
      .filter((word) => word !== '')
      .forEach((word, i) => {
        words.push(word);
        startsParagraph.push(i === 0);
      });
  }
  const counts = words.map(countTokens);

  const chunks: string[] = [];
  let start = 0;
  let tokens = 0;
  // The words of the chunk that the chunk before it does not have.
  let fresh = 0;
  words.forEach((_word, i) => {
    const count = counts[i]!;
    const paragraphEnds = startsParagraph[i]! && tokens >= CHUNK_TOKENS / 2;
    if (fresh > 0 && (paragraphEnds || tokens + count > CHUNK_TOKENS)) {
      chunks.push(words.slice(start, i).join(' '));
      let from = i;
      let overlap = 0;
      // A new paragraph starts clean. Inside a paragraph, the next chunk repeats the last words of this one.
      while (!startsParagraph[i]! && from > start && overlap + counts[from - 1]! <= OVERLAP_TOKENS) {
        from -= 1;
        overlap += counts[from]!;
      }
      // A word that is too large for a chunk with an overlap stands alone.
      if (overlap + count > CHUNK_TOKENS) {
        from = i;
        overlap = 0;
      }
      start = from;
      tokens = overlap;
      fresh = 0;
    }
    tokens += count;
    fresh += 1;
  });
  chunks.push(words.slice(start).join(' '));
  return chunks;
}
