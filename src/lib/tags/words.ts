// Node also loads this file outside Vite (tools/), so its imports are relative and end in .ts.
import { averageOf, centered } from './vectors.ts';

// Words of many subjects. Their average is the part that the vector of every single word has, whatever the word means.
export const EVERYDAY_WORDS: readonly string[] = `time music food house river money school car game health art city weather book phone dog
garden doctor road holiday computer sport film family work shop sea mountain language law bank church
war science history kitchen train hotel tree coffee child teacher engine picture letter market farm army
hospital bridge song king paper metal flower bread election planet camera software water fire night friend`.split(/\s+/);

// The vector of each word with that average taken away, of length 1.
export type WordVectors = (words: string[]) => Promise<Map<string, Float32Array>>;

// embed: what the text model gives for a bare word. A word is asked once.
export function wordVectors(embed: (word: string) => Promise<Float32Array>): WordVectors {
  const asked = new Map<string, Float32Array>();
  let average: Float32Array | null = null;
  const vectorOf = async (word: string) => {
    let vector = asked.get(word);
    if (!vector) {
      vector = await embed(word);
      asked.set(word, vector);
    }
    return vector;
  };
  return async (words) => {
    if (average === null) {
      const everyday: Float32Array[] = [];
      for (const word of EVERYDAY_WORDS) everyday.push(await vectorOf(word));
      average = averageOf(everyday);
    }
    const vectors = new Map<string, Float32Array>();
    for (const word of words) vectors.set(word, centered(await vectorOf(word), average));
    return vectors;
  };
}
