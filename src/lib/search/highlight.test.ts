import { expect, it } from 'vitest';
import { highlightParts } from './highlight';

it('marks the words that matched and keeps the rest', () => {
  expect(highlightParts('Postgres index tips', ['index'])).toEqual([
    { text: 'Postgres ', hit: false },
    { text: 'index', hit: true },
    { text: ' tips', hit: false },
  ]);
  expect(
    highlightParts('Indexes and INDEXING', ['indexes', 'indexing'])
      .filter((p) => p.hit)
      .map((p) => p.text),
  ).toEqual(['Indexes', 'INDEXING']);
});

it('treats a term as plain text', () => {
  const parts = highlightParts('a (b) c++ d', ['c++', '(', '*']);
  expect(parts.map((p) => p.text).join('')).toBe('a (b) c++ d');
});

it('returns the whole text when there are no terms', () => {
  expect(highlightParts('plain', [])).toEqual([{ text: 'plain', hit: false }]);
});

const hitsOf = (text: string, terms: string[]) =>
  highlightParts(text, terms)
    .filter((part) => part.hit)
    .map((part) => part.text);

it('marks a word only when the whole word matched', () => {
  expect(hitsOf('go to Google, it is good', ['go'])).toEqual(['go']);
});

it('marks the word inside a piece of text that has an emoji or a symbol on it', () => {
  const text = '🚀launch day for $TSLA and C++';
  expect(hitsOf(text, ['launch', 'tsla', 'c++'])).toEqual(['launch', 'TSLA', 'C++']);
  expect(
    highlightParts(text, ['launch', 'tsla', 'c++'])
      .map((part) => part.text)
      .join(''),
  ).toBe(text);
});
