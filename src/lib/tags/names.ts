// Node also loads this file outside Vite (tools/), so it imports nothing.

// Words that carry no subject. "it's" counts as "it": such an ending is taken off before the look-up.
const STOP = new Set(
  `a an the this that these those my your his her its our their me you he she it we they him them us i mine yours ours theirs
myself yourself himself herself itself ourselves themselves who whom whose which what
am is are was were be been being have has had having do does did doing will would shall should can could may might must
don't doesn't didn't isn't aren't wasn't weren't can't couldn't won't wouldn't shouldn't haven't hasn't hadn't ain't
of in on at by for with about against between into through during before after above below to from up down out off over under
again further then once and but or nor so yet if because as until while than too very not no only own same just also both each
few more most other some such any all every another either neither several whole half enough here there when where why how
around across along without within upon per since almost already often usually sometimes finally
now ever never always really still even much many lot lots way ways well back quite rather maybe perhaps actually basically
literally simply
get gets got getting go goes going went gone make makes made making take takes took see saw seen say says said know knew think
thought want wants need needs use used using look looks like likes come came give gave put let
today tomorrow yesterday day days week weeks month months year years time times
one two three four five six seven eight nine ten first second last next
rt via amp lol lmao omg yes yeah ok okay thanks thank please pls
thing things stuff people guy guys everyone someone anyone something anything everything nothing
new good great best better bad big small little right`.split(/\s+/),
);

const LINK = /https?:\/\/\S+/g;
const HANDLE = /@\w+/g;
const NOT_A_WORD = /[^\p{L}\p{N}+#']+/u;
const ENDING = /'(s|m|re|ve|ll|d)$/;
const HAS_LETTER = /\p{L}/u;

// Lower case, no link, no @handle. A piece keeps a # at its start.
function pieces(text: string): string[] {
  return text.toLowerCase().replace(/’/g, "'").replace(LINK, ' ').replace(HANDLE, ' ').split(NOT_A_WORD);
}

const bare = (piece: string) =>
  STOP.has(piece)
    ? piece
    : piece
        .replace(/^[#']+/, '')
        .replace(/'+$/, '')
        .replace(ENDING, '');
const canName = (word: string) => word.length >= 2 && HAS_LETTER.test(word) && !STOP.has(word);

// The words of a text that can be in a name: lower case, no link, no @handle, no stop word, a letter in each.
export function nameWords(text: string): string[] {
  return pieces(text).map(bare).filter(canName);
}

export function meaningWords(text: string): number {
  return nameWords(text).length;
}

// The form under which a word is counted: a plural counts with its singular.
export function wordKey(word: string): string {
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

export function textKeys(text: string): Set<string> {
  return new Set(nameWords(text).map(wordKey));
}

// The keys of the words that a text marks with #.
export function hashtagKeys(text: string): string[] {
  return pieces(text)
    .filter((piece) => piece.startsWith('#'))
    .map(bare)
    .filter(canName)
    .map(wordKey);
}

// A word must be in this share of the texts of a group, and in two of them.
const MIN_SHARE = 0.15;

// texts[i] is what bookmark i says; a group is a list of such indexes.
// For each group: up to `most` words that many of its texts have and few other texts have, the most typical first.
export function typicalWords(texts: string[], groups: number[][], most = 3): string[][] {
  const words = texts.map(nameWords);
  const keys = words.map((list) => new Set(list.map(wordKey)));
  const textsWith = new Map<string, number>();
  for (const set of keys) for (const key of set) textsWith.set(key, (textsWith.get(key) ?? 0) + 1);

  return groups.map((group) => {
    const inGroup = new Map<string, number>();
    const forms = new Map<string, Map<string, number>>();
    for (const i of group) {
      for (const key of keys[i] ?? []) inGroup.set(key, (inGroup.get(key) ?? 0) + 1);
      for (const word of words[i] ?? []) {
        const counts = forms.get(wordKey(word)) ?? new Map<string, number>();
        counts.set(word, (counts.get(word) ?? 0) + 1);
        forms.set(wordKey(word), counts);
      }
    }
    const least = Math.max(2, Math.ceil(group.length * MIN_SHARE));
    return [...inGroup]
      .filter(([, count]) => count >= least)
      .map(([key, count]) => ({ key, score: (count / group.length) * Math.log((texts.length + 1) / textsWith.get(key)!) }))
      .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key, 'en'))
      .slice(0, most)
      .map(({ key }) => [...forms.get(key)!].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'))[0]![0]);
  });
}
