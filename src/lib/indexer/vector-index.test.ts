import { expect, it } from 'vitest';
import { openLibrary } from '@/lib/db/library';
import { PICTURE_MODEL, TEXT_MODEL } from '@/lib/embed/model';
import type { VectorRow } from '@/lib/model';
import { axis } from './testing';
import { VectorIndex, loadVectors } from './vector-index';

const v = (...numbers: number[]) => new Float32Array(numbers);
const all = () => -1;

it('gives one hit for each post, from its best vector, best first', () => {
  const index = new VectorIndex(3);
  index.set('1', 'main', v(1, 0, 0));
  index.set('2', 'main', v(0, 1, 0, 0.6, 0.8, 0));
  const hits = index.search(v(0.6, 0.8, 0), all);
  expect(hits.map((hit) => hit.bookmarkId)).toEqual(['2', '1']);
  expect(hits[0]!.score).toBeCloseTo(1);
  expect(hits[1]!.score).toBeCloseTo(0.6);
  expect(index.size).toBe(2);
});

it('gives one main vector for each bookmark, the middle of its chunks', () => {
  const index = new VectorIndex(3);
  index.set('1', 'main', v(1, 0, 0, 0, 1, 0));
  index.set('2', 'main', v(0, 0, 1));
  index.set('2', 'ocr:0', v(1, 0, 0));
  index.set('3', 'ocr:0', v(1, 0, 0));
  const mains = index.mains();
  expect([...mains.keys()]).toEqual(['1', '2']);
  expect([...mains.get('1')!].map((x) => Math.round(x * 1000) / 1000)).toEqual([0.707, 0.707, 0]);
  expect([...mains.get('2')!]).toEqual([0, 0, 1]);
});

it('replaces and removes the vectors of a text', () => {
  const index = new VectorIndex(3);
  index.set('1', 'main', v(1, 0, 0));
  index.set('1', 'main', v(0, 1, 0));
  expect(index.size).toBe(1);
  expect(index.search(v(1, 0, 0), all)[0]!.score).toBeCloseTo(0);
  index.delete('1', 'main');
  expect(index.search(v(1, 0, 0), all)).toEqual([]);
});

it('gives every bookmark that is not under the lowest score of the search', () => {
  const index = new VectorIndex(2);
  index.set('1', 'main', v(1, 0));
  index.set('2', 'main', v(0.8, 0.6));
  index.set('3', 'main', v(0.5, 0.866));
  const ids = (lowest: number) => index.search(v(1, 0), () => lowest).map((hit) => hit.bookmarkId);
  expect(ids(0.6)).toEqual(['1', '2']);
  expect(ids(0.4)).toEqual(['1', '2', '3']);
  expect(ids(1.1)).toEqual([]);
});

it('sets the lowest score from the best score of every bookmark', () => {
  const index = new VectorIndex(2);
  index.set('1', 'main', v(1, 0));
  index.set('2', 'main', v(0.5, 0.866, 0.8, 0.6));
  index.set('3', 'main', v(0.5, 0.866));
  let seen: number[] = [];
  const hits = index.search(v(1, 0), (scores) => {
    seen = [...scores].sort();
    return 0.7;
  });
  expect(seen.map((score) => Math.round(score * 10) / 10)).toEqual([0.5, 0.8, 1]);
  expect(hits.map((hit) => hit.bookmarkId)).toEqual(['1', '2']);
});

it('scans 20,000 texts in under 300 ms', () => {
  // A small generator with a fixed start, so that every run scans the same vectors.
  let seed = 1;
  const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648 - 0.5;
  const unit = () => {
    const data = Float32Array.from({ length: TEXT_MODEL.dims }, random);
    const length = Math.hypot(...data);
    return data.map((value) => value / length);
  };
  const index = new VectorIndex(TEXT_MODEL.dims);
  for (let i = 0; i < 20_000; i += 1) index.set(String(i), 'main', unit());
  const query = unit();
  const start = performance.now();
  expect(index.search(query, all)).toHaveLength(20_000);
  expect(performance.now() - start).toBeLessThan(300);
  // Making the 20,000 vectors takes seconds on a busy machine. Only the scan is timed.
}, 20_000);

it('loads the vectors of the two models in use, each into its own index', async () => {
  const db = openLibrary('920');
  const row: VectorRow = {
    bookmarkId: '1',
    source: 'main',
    model: TEXT_MODEL.id,
    index: 'text',
    textRev: 1,
    dims: TEXT_MODEL.dims,
    data: axis(0),
  };
  const seen = new Float32Array(PICTURE_MODEL.dims).fill(1);
  const picture: VectorRow = { ...row, source: 'ocr:1', model: PICTURE_MODEL.id, index: 'image', dims: PICTURE_MODEL.dims, data: seen };
  await db.vectors.bulkPut([row, { ...row, bookmarkId: '2', model: 'text:older' }, { ...row, bookmarkId: '3', data: new Float32Array(5) }]);
  // The second picture is one that the model could not take.
  await db.vectors.bulkPut([picture, { ...picture, bookmarkId: '2', data: new Float32Array(0) }]);
  const { texts, pictures } = await loadVectors(db);
  expect(texts.search(axis(0), all).map((hit) => hit.bookmarkId)).toEqual(['1']);
  expect(pictures.search(seen, all).map(({ bookmarkId, picture }) => [bookmarkId, picture])).toEqual([['1', 1]]);
});

it('forgets every text of a bookmark', () => {
  const index = new VectorIndex(3);
  index.set('1', 'main', v(1, 0, 0));
  index.set('1', 'ocr:0', v(0, 1, 0));
  index.set('2', 'main', v(0, 0, 1));
  index.forget(new Set(['1', '99']));
  expect(index.size).toBe(1);
  expect(index.search(v(1, 0, 0), all).map((hit) => hit.bookmarkId)).toEqual(['2']);
});

it('gives a hit of its own for the text in the pictures of a bookmark, and names the picture', () => {
  const index = new VectorIndex(2);
  index.set('1', 'main', v(0.6, 0.8));
  index.set('1', 'ocr:0', v(0, 1));
  index.set('1', 'ocr:2', v(1, 0));
  const hits = index.search(v(1, 0), all);
  expect(hits.map(({ bookmarkId, picture }) => [bookmarkId, picture])).toEqual([
    ['1', 2],
    ['1', undefined],
  ]);
});

it('compares a post with the posts, and the text of a picture with the other such texts', () => {
  const index = new VectorIndex(2);
  index.set('1', 'main', v(1, 0));
  index.set('2', 'main', v(0.6, 0.8));
  index.set('1', 'ocr:0', v(0.8, 0.6));
  const crowds: number[][] = [];
  index.search(v(1, 0), (scores) => {
    crowds.push([...scores].map((score) => Math.round(score * 10) / 10));
    return -1;
  });
  expect(crowds).toEqual([[1, 0.6], [0.8]]);
});

it('puts the vectors of the pictures of a bookmark in the place of the older ones', () => {
  const index = new VectorIndex(2);
  index.set('1', 'main', v(1, 0));
  index.set('1', 'ocr:0', v(1, 0));
  index.set('2', 'ocr:0', v(1, 0));
  expect(index.setPictures('1', new Map([['ocr:1', v(0, 1)]]))).toBe(true);
  expect(index.search(v(0, 1), () => 0.9).map(({ bookmarkId, picture }) => [bookmarkId, picture])).toEqual([['1', 1]]);
  expect(index.size).toBe(3);
  expect(index.setPictures('1', new Map())).toBe(true);
  expect(index.setPictures('1', new Map())).toBe(false);
});
