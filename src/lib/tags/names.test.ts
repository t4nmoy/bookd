import { expect, it } from 'vitest';
import { hashtagKeys, meaningWords, nameWords, textKeys, typicalWords, wordKey } from './names.ts';

const BREAD = ['Sourdough starter doubled overnight', 'Feeding the sourdough starter twice', 'My sourdough loaf and its starter'];
const OTHERS = ['Postgres index on the orders table', 'A marathon in the rain', 'The rain in Spain'];

it('picks the words that the group shares and the others do not', () => {
  expect(typicalWords([...BREAD, ...OTHERS], [[0, 1, 2]])).toEqual([['sourdough', 'starter']]);
});

it('a word that the other texts have too is less typical', () => {
  const texts = ['rain on the yeast', 'rain and yeast', 'yeast in the rain', 'rain again', 'more rain', 'rain rain'];
  expect(typicalWords(texts, [[0, 1, 2]])).toEqual([['yeast', 'rain']]);
});

it('gives the three most typical words at most, and fewer when asked', () => {
  const texts = ['red green blue pink', 'red green blue pink', 'grey', 'white'];
  expect(typicalWords(texts, [[0, 1]])).toEqual([['blue', 'green', 'pink']]);
  expect(typicalWords(texts, [[0, 1]], 1)).toEqual([['blue']]);
});

it('leaves out stop words, links and handles', () => {
  expect(nameWords('Read THIS: https://t.co/abc123 by @Baker about the #Bread!')).toEqual(['read', 'bread']);
  expect(nameWords('It’s the baker’s loaf, isn’t it?')).toEqual(['baker', 'loaf']);
  expect(nameWords('C++ and C# in 2024, with GPT4 and AI')).toEqual(['c++', 'c#', 'gpt4', 'ai']);
  const texts = ['the loaf https://t.co/a @baker', 'the loaf https://t.co/a @baker', 'other'];
  expect(typicalWords(texts, [[0, 1]])).toEqual([['loaf']]);
});

it('counts a plural with its singular and shows the form used most', () => {
  const texts = ['An agent with tools', 'Two agents talk', 'Agents and more agents', 'A loaf'];
  // Each form is in one text of this group.
  expect(typicalWords(texts, [[0, 1]])).toEqual([['agent']]);
  expect(typicalWords(texts, [[0, 1, 2]])).toEqual([['agents']]);
  // "class" and "glass" keep their last letter.
  expect(typicalWords(['a glass class', 'the glass class', 'a loaf'], [[0, 1]])).toEqual([['class', 'glass']]);
});

it('a word of one text is not typical', () => {
  expect(typicalWords(['one apple', 'two pears', 'three plums', 'four figs'], [[0, 1, 2]])).toEqual([[]]);
});

it('a word must be in a share of a large group', () => {
  // 20 texts: "loaf" is in all of them, "seed" in 2 of them, which is under 15%.
  const texts = Array.from({ length: 20 }, (_, i) => (i < 2 ? 'loaf seed' : 'loaf'));
  expect(typicalWords([...texts, 'other'], [texts.map((_, i) => i)])).toEqual([['loaf']]);
});

it('names several groups from one reading of the texts', () => {
  expect(typicalWords([...BREAD, ...OTHERS], [[0, 1, 2], [4, 5], []])).toEqual([['sourdough', 'starter'], ['rain'], []]);
});

it('counts the words of a text that carry meaning', () => {
  expect(meaningWords('this is insane 🤯 https://t.co/x @you')).toBe(1);
  expect(meaningWords('New paper on diffusion models')).toBe(3);
  expect(meaningWords('lol')).toBe(0);
  expect(meaningWords('')).toBe(0);
});

it('counts a word under the key of its singular', () => {
  expect(wordKey('agents')).toBe('agent');
  expect(wordKey('glass')).toBe('glass');
  expect(wordKey('ai')).toBe('ai');
  expect([...textKeys('Two #Agents talk about AI')].sort()).toEqual(['agent', 'ai', 'talk']);
  expect(textKeys('lol')).toEqual(new Set());
});

it('reads the words that a text marks with #', () => {
  expect(hashtagKeys('Linux tips #linux #InfoSec, c# and #100 #a')).toEqual(['linux', 'infosec']);
  expect(hashtagKeys('#Agents and one #agent')).toEqual(['agent', 'agent']);
  // A stop word, the # in a link and a text with no # give none.
  expect(hashtagKeys('#the #new https://example.com/#linux and Linux')).toEqual([]);
});
