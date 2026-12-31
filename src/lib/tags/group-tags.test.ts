import { expect, it } from 'vitest';
import { type GroupTags, chooseTags, tagsOfGroups } from './group-tags.ts';
import { TAG_LIMITS } from './limits.ts';
import { unit } from './vectors.ts';

const v = (...numbers: number[]) => unit(Float32Array.from(numbers));
const keysOf = (...texts: string[]) => texts.map((text) => new Set(text.split(' ').filter(Boolean)));
const LIMITS = { wordsTried: 8, mostExtras: 2, minTagged: 3, sameThing: 0.45, wordShare: 0.9 };

// Six bookmarks. All say "linux"; 1, 3 and 4 say "infosec"; 0 and 2 say "cron".
const KEYS = keysOf('linux cron', 'linux infosec', 'linux cron', 'linux infosec', 'linux infosec', 'linux');
const GROUP = [4, 1, 3, 0, 2, 5];
const CENTER = v(1, 0, 0);
const VECTORS = new Map([
  ['linux', v(1, 0.2, 0)],
  ['infosec', v(0.2, 1, 0)],
  ['cron', v(0.2, 0, 1)],
]);
const choose = (
  words: string[],
  over: {
    keys?: Set<string>[];
    hashtags?: string[];
    vectors?: Map<string, Float32Array>;
    center?: Float32Array;
    group?: number[];
    limits?: typeof LIMITS;
  } = {},
): GroupTags =>
  chooseTags(
    over.group ?? GROUP,
    words,
    over.keys ?? KEYS,
    new Set(over.hashtags ?? ['linux', 'infosec', 'cron']),
    over.vectors ?? VECTORS,
    over.center ?? CENTER,
    over.limits ?? LIMITS,
  );

it('the main tag is the word nearest to the center of the group, not the most typical one', () => {
  expect(choose(['infosec', 'linux']).main).toBe('linux');
  expect(choose(['infosec', 'linux'], { center: v(0, 1, 0) }).main).toBe('infosec');
});

it('a tie for the main tag goes to the more typical word', () => {
  const same = new Map([
    ['index', v(1, 0, 0)],
    ['postgres', v(1, 0, 0)],
  ]);
  expect(choose(['index', 'postgres'], { vectors: same, hashtags: [] }).main).toBe('index');
});

it('a group that shares no word has no tag', () => {
  expect(choose([])).toEqual({ main: '', mainSaid: false, extras: [] });
});

it('a further tag goes on the bookmarks that say its word, in the order of the group', () => {
  expect(choose(['linux', 'infosec'])).toEqual({ main: 'linux', mainSaid: true, extras: [{ word: 'infosec', members: [4, 1, 3] }] });
});

it('a further tag needs three bookmarks that say it', () => {
  // "cron" is in two.
  expect(choose(['linux', 'cron', 'infosec']).extras.map((extra) => extra.word)).toEqual(['infosec']);
  expect(choose(['linux', 'cron'], { limits: { ...LIMITS, minTagged: 2 } }).extras).toEqual([{ word: 'cron', members: [0, 2] }]);
});

it('a further tag is a word that the library uses as a hashtag', () => {
  expect(choose(['linux', 'infosec'], { hashtags: ['linux'] }).extras).toEqual([]);
  // A plural counts with its singular.
  const keys = keysOf('linux agent', 'linux agent', 'linux agent');
  const vectors = new Map([...VECTORS, ['agents', v(0, 0, 1)]]);
  expect(choose(['linux', 'agents'], { keys, group: [0, 1, 2], vectors, hashtags: ['agent'] }).extras).toEqual([
    { word: 'agents', members: [0, 1, 2] },
  ]);
});

it('a word that means the same as the main tag is no further tag', () => {
  const at = (closeness: number) =>
    new Map([...VECTORS, ['infosec', v(closeness, Math.sqrt(1 - closeness * closeness), 0)], ['linux', v(1, 0, 0)]]);
  expect(choose(['linux', 'infosec'], { vectors: at(0.44) }).extras.map((extra) => extra.word)).toEqual(['infosec']);
  expect(choose(['linux', 'infosec'], { vectors: at(0.46) }).extras).toEqual([]);
});

it('a word that means the same as a further tag before it is no further tag', () => {
  const keys = keysOf('linux infosec security', 'linux infosec security', 'linux infosec security');
  const vectors = new Map([...VECTORS, ['security', v(0.2, 1, 0.1)]]);
  const extras = (words: string[]) =>
    choose(words, { keys, group: [0, 1, 2], vectors, hashtags: ['infosec', 'security'] }).extras.map((extra) => extra.word);
  expect(extras(['linux', 'infosec', 'security'])).toEqual(['infosec']);
  expect(extras(['linux', 'security', 'infosec'])).toEqual(['security']);
});

it('a group has two further tags at most, the most typical first', () => {
  const keys = keysOf('a b c d', 'a b c d', 'a b c d');
  const vectors = new Map([
    ['a', v(1, 0, 0, 0)],
    ['b', v(0, 1, 0, 0)],
    ['c', v(0, 0, 1, 0)],
    ['d', v(0, 0, 0, 1)],
  ]);
  const got = choose(['b', 'a', 'c', 'd'], { keys, group: [0, 1, 2], vectors, center: v(1, 0, 0, 0), hashtags: ['a', 'b', 'c', 'd'] });
  expect(got.main).toBe('a');
  expect(got.extras.map((extra) => extra.word)).toEqual(['b', 'c']);
  const one = choose(['b', 'a', 'c', 'd'], {
    keys,
    group: [0, 1, 2],
    vectors,
    center: v(1, 0, 0, 0),
    hashtags: ['a', 'b', 'c', 'd'],
    limits: { ...LIMITS, mostExtras: 1 },
  });
  expect(one.extras.map((extra) => extra.word)).toEqual(['b']);
});

it('the main tag keeps its word when nearly every bookmark of the group says it', () => {
  const group = Array.from({ length: 10 }, (_, i) => i);
  const saidBy = (count: number) => group.map((i) => new Set(i < count ? ['linux'] : ['other']));
  expect(choose(['linux'], { group, keys: saidBy(9) }).mainSaid).toBe(true);
  expect(choose(['linux'], { group, keys: saidBy(8) }).mainSaid).toBe(false);
});

it('gives the tags of several groups from one question to the model', async () => {
  const candidates = [
    { vector: v(1, 0, 0), text: 'Linux hardening checklist #linux #infosec' },
    { vector: v(1, 0.1, 0), text: 'Your Linux logs tell you who was there #infosec' },
    { vector: v(1, 0, 0.1), text: 'Linux privilege escalation cheat sheet. #infosec' },
    { vector: v(1, 0.1, 0.1), text: 'Linux file permissions explained' },
    { vector: v(0, 1, 0), text: 'Sourdough loaf, day one' },
    { vector: v(0, 1, 0.1), text: 'A sourdough loaf with an open crumb' },
    { vector: v(0, 0, 1), text: 'One' },
    { vector: v(0, 0.1, 1), text: 'Two' },
  ];
  const asked: string[][] = [];
  const vectorsOf = async (words: string[]) => {
    asked.push(words);
    const known: Record<string, Float32Array> = { linux: v(1, 0, 0), infosec: v(0.3, 0, 1), sourdough: v(0, 1, 0), loaf: v(0, 0.5, 1) };
    return new Map(words.map((word) => [word, known[word]!]));
  };
  const tags = await tagsOfGroups(
    candidates,
    [
      [0, 1, 2, 3],
      [4, 5],
      [6, 7],
    ],
    new Set(['linux', 'infosec']),
    vectorsOf,
    TAG_LIMITS,
  );
  expect(tags).toEqual([
    { main: 'linux', mainSaid: true, extras: [{ word: 'infosec', members: [0, 1, 2] }] },
    { main: 'sourdough', mainSaid: true, extras: [] },
    { main: '', mainSaid: false, extras: [] },
  ]);
  expect(asked).toHaveLength(1);
  expect([...asked[0]!].sort()).toEqual(['infosec', 'linux', 'loaf', 'sourdough']);
});

it('does not ask the model when no group shares a word', async () => {
  const candidates = [
    { vector: v(1, 0), text: 'One' },
    { vector: v(1, 0.1), text: 'Two' },
  ];
  let calls = 0;
  const vectorsOf = async () => {
    calls += 1;
    return new Map<string, Float32Array>();
  };
  expect(await tagsOfGroups(candidates, [[0, 1]], new Set(), vectorsOf, TAG_LIMITS)).toEqual([{ main: '', mainSaid: false, extras: [] }]);
  expect(calls).toBe(0);
});
