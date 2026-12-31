// Node also loads this file outside Vite (tools/), so its imports are relative and end in .ts.
import type { TagLimits } from './limits.ts';
import { textKeys, typicalWords, wordKey } from './names.ts';
import type { Candidate } from './propose.ts';
import { centerOf, dot } from './vectors.ts';
import type { WordVectors } from './words.ts';

export interface GroupTags {
  // The word for every bookmark of the group. '' for a group that shares no word.
  main: string;
  // true when nearly every bookmark of the group says the main word.
  mainSaid: boolean;
  // Further tags, each for the members that say its word: indexes into the candidates, in the order of the group.
  extras: { word: string; members: number[] }[];
}

export type SplitLimits = Pick<TagLimits, 'wordsTried' | 'mostExtras' | 'minTagged' | 'sameThing' | 'wordShare'>;

// words: the most typical first. keys[i]: the word keys of candidate i.
export function chooseTags(
  group: number[],
  words: string[],
  keys: Set<string>[],
  hashtags: ReadonlySet<string>,
  vectors: Map<string, Float32Array>,
  center: Float32Array,
  limits: SplitLimits,
): GroupTags {
  if (words.length === 0) return { main: '', mainSaid: false, extras: [] };
  const saying = (word: string) => group.filter((member) => keys[member]!.has(wordKey(word)));

  let main = words[0]!;
  let nearest = Number.NEGATIVE_INFINITY;
  for (const word of words) {
    const closeness = dot(vectors.get(word)!, center);
    if (closeness > nearest) {
      nearest = closeness;
      main = word;
    }
  }

  const tags = [main];
  const extras: GroupTags['extras'] = [];
  for (const word of words) {
    if (extras.length >= limits.mostExtras) break;
    if (word === main || !hashtags.has(wordKey(word))) continue;
    const members = saying(word);
    if (members.length < limits.minTagged) continue;
    const vector = vectors.get(word)!;
    if (tags.some((tag) => dot(vector, vectors.get(tag)!) >= limits.sameThing)) continue;
    tags.push(word);
    extras.push({ word, members });
  }
  return { main, mainSaid: saying(main).length >= limits.wordShare * group.length, extras };
}

// The tags of each group. The vectors of the candidates have the average of the library taken away.
export async function tagsOfGroups(
  candidates: Candidate[],
  groups: number[][],
  hashtags: ReadonlySet<string>,
  vectorsOf: WordVectors,
  limits: SplitLimits,
): Promise<GroupTags[]> {
  const words = typicalWords(
    candidates.map((candidate) => candidate.text),
    groups,
    limits.wordsTried,
  );
  const all = [...new Set(words.flat())];
  const vectors = all.length > 0 ? await vectorsOf(all) : new Map<string, Float32Array>();
  const keys: Set<string>[] = [];
  for (const group of groups) for (const member of group) keys[member] ??= textKeys(candidates[member]!.text);
  return groups.map((group, at) =>
    chooseTags(
      group,
      words[at]!,
      keys,
      hashtags,
      vectors,
      centerOf(group.map((member) => candidates[member]!.vector)),
      limits,
    ),
  );
}
