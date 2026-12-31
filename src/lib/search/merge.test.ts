import { expect, it } from 'vitest';
import type { MeaningHit } from '@/lib/indexer/messages';
import type { KeywordHit } from './keyword-index';
import { mergeHits } from './merge';

const word = (bookmarkId: string, terms: string[] = ['bread']): KeywordHit => ({ bookmarkId, score: 1, reason: 'words match', terms });
const near = (bookmarkId: string): MeaningHit => ({ bookmarkId, score: 0.7 });

it('keeps the keyword hits as they are when search by meaning took no part', () => {
  expect(mergeHits([word('1'), word('2')], null, null)).toEqual([
    { bookmarkId: '1', reason: 'words match', terms: ['bread'] },
    { bookmarkId: '2', reason: 'words match', terms: ['bread'] },
  ]);
});

it('puts a bookmark of both lists first and says why each one matched', () => {
  expect(mergeHits([word('A'), word('B')], [near('C'), near('B')], null)).toEqual([
    { bookmarkId: 'B', reason: 'words match', terms: ['bread'] },
    { bookmarkId: 'A', reason: 'words match', terms: ['bread'] },
    { bookmarkId: 'C', reason: 'similar meaning', terms: [] },
  ]);
});

it('lists the bookmarks that are only close in meaning', () => {
  expect(mergeHits([], [near('X'), near('Y')], null).map((hit) => [hit.bookmarkId, hit.reason])).toEqual([
    ['X', 'similar meaning'],
    ['Y', 'similar meaning'],
  ]);
});

it('keeps the picture of a hit, and names the words when both ways find the bookmark', () => {
  const words = [{ bookmarkId: '1', score: 2, reason: 'text in the image' as const, terms: ['prices'], picture: 0 }];
  const meaning = [
    { bookmarkId: '2', score: 0.8, picture: 1 },
    { bookmarkId: '1', score: 0.7, picture: 3 },
  ];
  expect(mergeHits(words, meaning, null)).toEqual([
    { bookmarkId: '1', reason: 'text in the image', terms: ['prices'], picture: 0 },
    { bookmarkId: '2', reason: 'similar meaning', terms: [], picture: 1 },
  ]);
});

it('puts a bookmark that only its picture finds after all others, best first', () => {
  const pictures = [
    { bookmarkId: '4', score: 0.31, picture: 2 },
    { bookmarkId: '1', score: 0.3, picture: 0 },
    { bookmarkId: '3', score: 0.28, picture: 0 },
  ];
  expect(mergeHits([word('1')], [near('2')], pictures)).toEqual([
    { bookmarkId: '1', reason: 'words match', terms: ['bread'] },
    { bookmarkId: '2', reason: 'similar meaning', terms: [] },
    { bookmarkId: '4', reason: 'similar picture', terms: [], picture: 2 },
    { bookmarkId: '3', reason: 'similar picture', terms: [], picture: 0 },
  ]);
});
