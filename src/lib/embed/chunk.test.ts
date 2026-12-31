import { expect, it } from 'vitest';
import { chunkText } from './chunk';

const oneTokenForEachWord = (piece: string) => piece.split(/\s+/).filter(Boolean).length;
const words = (count: number, name = 'w') => Array.from({ length: count }, (_, i) => `${name}${i}`).join(' ');

it('keeps a text within the limit whole', () => {
  const text = `${words(60)}\n\n${words(68, 'x')}`;
  expect(chunkText(text, oneTokenForEachWord)).toEqual([text]);
});

it('cuts a long text into chunks that overlap', () => {
  const chunks = chunkText(words(400), oneTokenForEachWord).map((chunk) => chunk.split(' '));
  expect(chunks.map((chunk) => [chunk[0], chunk.at(-1), chunk.length])).toEqual([
    ['w0', 'w127', 128],
    ['w104', 'w231', 128],
    ['w208', 'w335', 128],
    ['w312', 'w399', 88],
  ]);
});

it('cuts at the end of a paragraph when the chunk is half full, with no overlap', () => {
  const text = `${words(100, 'a')}\n\n${words(70, 'b')}\n \n${words(100, 'c')}`;
  expect(chunkText(text, oneTokenForEachWord)).toEqual([words(100, 'a'), words(70, 'b'), words(100, 'c')]);
});

it('keeps a short paragraph together with the next one', () => {
  const text = `${words(100, 'a')}\n\n${words(20, 'b')}\n\n${words(60, 'c')}`;
  expect(chunkText(text, oneTokenForEachWord)).toEqual([words(100, 'a'), `${words(20, 'b')} ${words(60, 'c')}`]);
});

it('gives a word that is too large a chunk of its own', () => {
  const count = (piece: string) =>
    piece
      .split(/\s+/)
      .filter(Boolean)
      .reduce((sum, word) => sum + (word === 'GIANT' ? 2000 : 1), 0);
  const chunks = chunkText(`${words(60, 'a')} GIANT ${words(60, 'b')}`, count);
  expect(chunks).toEqual([words(60, 'a'), 'GIANT', words(60, 'b')]);
});

it('gives no chunk for an empty text', () => {
  expect(chunkText('', oneTokenForEachWord)).toEqual([]);
  expect(chunkText(' \n ', oneTokenForEachWord)).toEqual([]);
});
