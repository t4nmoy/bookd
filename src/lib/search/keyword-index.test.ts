import { expect, it } from 'vitest';
import type { TextRow } from '@/lib/model';
import { KeywordIndex, upsertInChunks } from './keyword-index';

const row = (bookmarkId: string, source: string, text: string): TextRow => ({ bookmarkId, source, text, rev: 1 });

it('finds a bookmark by every word, with the last word as a start', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', 'Postgres index tips for large tables'), row('2', 'main', 'Sourdough starter notes')]);
  expect(index.search('postgres ind').map((h) => h.bookmarkId)).toEqual(['1']);
  expect(index.search('postgres sourdough')).toEqual([]);
  expect(index.search('POSTGRES')[0]).toMatchObject({ bookmarkId: '1', reason: 'words match', terms: ['postgres'] });
});

it('gives one hit for each bookmark and says where the words are', () => {
  const index = new KeywordIndex();
  index.upsert([
    row('1', 'main', 'A photo of my desk'),
    row('1', 'ocr:0', 'whiteboard: postgres postgres'),
    row('2', 'link:0:3', 'An article on postgres'),
  ]);
  const hits = index.search('postgres');
  expect(hits.map((h) => [h.bookmarkId, h.reason]).sort()).toEqual([
    ['1', 'text in the image'],
    ['2', 'in the linked page'],
  ]);
  expect(index.size).toBe(3);
});

it('replaces a text that was indexed before', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', 'old words')]);
  index.upsert([row('1', 'main', 'new words')]);
  expect(index.search('old')).toEqual([]);
  expect(index.search('new')).toHaveLength(1);
  expect(index.size).toBe(1);
});

it('handles odd queries without an error', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', 'C++ templates and (parentheses) *stars* "quotes" 🙂')]);
  for (const query of ['', '   ', '(', '*', '"', '+++']) expect(index.search(query)).toEqual([]);
  expect(index.search('C++').map((h) => h.bookmarkId)).toEqual(['1']);
  expect(index.search('🙂').map((h) => h.bookmarkId)).toEqual(['1']);
  expect(index.search('templates '.repeat(800)).map((h) => h.bookmarkId)).toEqual(['1']);
});

it('finds a word that touches an emoji or a symbol', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', '🚀launch day for $TSLA, see `useEffect` and C++ ❤️')]);
  for (const query of ['launch', 'tsla', '$TSLA', 'useeffect', 'C++', '🚀', 'launch day', 'tsla see']) {
    expect(
      index.search(query).map((h) => h.bookmarkId),
      query,
    ).toEqual(['1']);
  }
  expect(index.search('aunch')).toEqual([]);
});

it('gives the words of the text that matched, also for the start of a word', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', 'An index and two indexes')]);
  expect(index.search('ind')[0]!.terms.sort()).toEqual(['index', 'indexes']);
});

it('uses at most 32 different words of a long query', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', Array.from({ length: 32 }, (_, i) => `word${i}`).join(' '))]);
  const longQuery = Array.from({ length: 300 }, (_, i) => `word${i}`).join(' ');
  expect(index.search(longQuery).map((h) => h.bookmarkId)).toEqual(['1']);
  expect(index.search('word1 word1 word1 word2').map((h) => h.bookmarkId)).toEqual(['1']);
});

it('adds many texts in pieces, with a pause between the pieces', async () => {
  const index = new KeywordIndex();
  const rows = Array.from({ length: 1200 }, (_, i) => row(String(i), 'main', `text number${i}`));
  let pauses = 0;
  await upsertInChunks(index, rows, async () => {
    pauses += 1;
  });
  expect(pauses).toBe(2);
  expect(index.size).toBe(1200);
  expect(index.search('number1199').map((h) => h.bookmarkId)).toEqual(['1199']);
});

it('searches 5,000 bookmarks in less than 300 ms', () => {
  const words = ['postgres', 'index', 'sourdough', 'bread', 'fjord', 'walk', 'rate', 'limit', 'model', 'vector', 'browser', 'extension'];
  const text = (n: number) => Array.from({ length: 150 }, (_, i) => words[(n * 7 + i * 5) % words.length]).join(' ') + ` unique${n}`;
  const index = new KeywordIndex();
  index.upsert(Array.from({ length: 5000 }, (_, n) => row(String(n), 'main', text(n))));
  for (const query of ['postgres', 'sourdough bread fjo', 'unique4999']) {
    const start = performance.now();
    const hits = index.search(query);
    expect(performance.now() - start, query).toBeLessThan(300);
    expect(hits.length).toBeGreaterThan(0);
  }
});

it('names the picture that has the words', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', 'My desk'), row('1', 'ocr:2', 'raise your prices')]);
  expect(index.search('prices')[0]).toMatchObject({ bookmarkId: '1', picture: 2, terms: ['prices'] });
});

it('leaves out the text in pictures when the user turned it off', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', 'My desk'), row('1', 'ocr:0', 'raise your prices'), row('2', 'main', 'Lower prices')]);
  expect(index.search('prices', { pictureText: false }).map((hit) => hit.bookmarkId)).toEqual(['2']);
  expect(index.search('desk', { pictureText: false })).toHaveLength(1);
});

it('leaves out the words of the posts when the user turned them off', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'main', 'How to raise your prices'), row('1', 'ocr:0', 'raise your prices'), row('2', 'main', 'Lower prices')]);
  expect(index.search('prices', { postWords: false })).toMatchObject([{ bookmarkId: '1', reason: 'text in the image', picture: 0 }]);
  expect(index.search('prices', { postWords: false, pictureText: false })).toEqual([]);
});

it('names the post and not its picture when both have the words', () => {
  const index = new KeywordIndex();
  index.upsert([row('1', 'ocr:0', 'prices prices'), row('1', 'main', 'A long post about how you set and raise your prices this year')]);
  const [hit] = index.search('prices');
  expect(hit!.reason).toBe('words match');
  expect(hit!.picture).toBeUndefined();
});

it('says that the words are in the note, and names the post first', () => {
  const index = new KeywordIndex();
  index.upsert([
    row('1', 'main', 'My desk'),
    row('1', 'note', 'raise the prices'),
    row('2', 'main', 'Lower prices'),
    row('2', 'note', 'prices prices'),
  ]);
  expect(
    index
      .search('prices')
      .map((hit) => [hit.bookmarkId, hit.reason])
      .sort(),
  ).toEqual([
    ['1', 'in your note'],
    ['2', 'words match'],
  ]);
  expect(index.search('prices', { postWords: false })).toEqual([]);
});
