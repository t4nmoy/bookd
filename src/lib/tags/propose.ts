// Node also loads this file outside Vite (tools/), so its imports are relative and end in .ts.
import { meaningWords } from './names.ts';

// X's codes for a post with no language: only a link, only media, only emoji and so on.
const NO_LANGUAGE = new Set(['', 'und', 'zxx', 'qme', 'qam', 'qct', 'qht', 'qst', 'art']);

// false for a bookmark that the model puts with others by its form and not by a subject: another language, or too few words.
export function canBeGrouped(lang: string, text: string, minWords: number): boolean {
  return (lang === 'en' || NO_LANGUAGE.has(lang)) && meaningWords(text) >= minWords;
}

export interface Candidate {
  // With the average of the library taken away.
  vector: Float32Array;
  text: string;
}
