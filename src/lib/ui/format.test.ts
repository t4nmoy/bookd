import { expect, it } from 'vitest';
import { makeBookmark, makeLink, makeMedia, makePost } from '@/lib/testing/make-post';
import { pictureFiles, sampleText, shortDate } from './format';

const SAVED = 'https://pbs.twimg.com/media/made-up.jpg';
const photo = (width: number, height: number, url = SAVED) => ({ ...makeMedia('photo'), url, width, height });
const sizes = (width: number, height: number) => pictureFiles(photo(width, height)).map((file) => `${file.width}x${file.height}`);

it('names the saved file of a photo and the larger files that X keeps of it', () => {
  expect(pictureFiles(photo(3000, 2000))).toEqual([
    { src: SAVED, width: 1200, height: 800 },
    { src: 'https://pbs.twimg.com/media/made-up?format=jpg&name=large', width: 2048, height: 1365 },
    { src: 'https://pbs.twimg.com/media/made-up?format=jpg&name=4096x4096', width: 3000, height: 2000 },
  ]);
});

it('names no file that holds no more than the file before it', () => {
  expect(sizes(1600, 900)).toEqual(['1200x675', '1600x900']);
  expect(sizes(1200, 800)).toEqual(['1200x800']);
  expect(sizes(800, 600)).toEqual(['800x600']);
});

it('measures a tall photo by its height', () => {
  expect(sizes(1000, 5000)).toEqual(['240x1200', '410x2048', '819x4096']);
});

it('keeps the type of the file in the address', () => {
  const files = pictureFiles(photo(2000, 1000, 'https://pbs.twimg.com/media/Made_Up-1.png'));
  expect(files[1]!.src).toBe('https://pbs.twimg.com/media/Made_Up-1?format=png&name=large');
});

it('names no file when it does not know the size of the photo or the form of its address', () => {
  expect(pictureFiles(photo(0, 0))).toEqual([]);
  expect(pictureFiles(photo(3000, 2000, 'https://pbs.twimg.com/media/made-up?format=jpg&name=small'))).toEqual([]);
});

it('gives the text of a bookmark for a sample line, or what it has in place of a text', () => {
  const article = { id: '900', title: 'How rivers move', previewText: 'A river carries sand downstream.', coverUrl: '' };
  expect(sampleText(makeBookmark(1, { text: 'Main words' }))).toBe('Main words');
  expect(sampleText(makeBookmark(1, { text: '', article }))).toBe('How rivers move');
  expect(sampleText(makeBookmark(1, { text: '', quoted: makePost(9, { text: 'Quoted words' }) }))).toBe('Quoted words');
  expect(sampleText(makeBookmark(1, { text: '', links: [makeLink({ cardTitle: 'Card title' })] }))).toBe('Card title');
  expect(sampleText(makeBookmark(1, { text: '' }))).toBe('');
});

it('gives a short date for a row', () => {
  const now = new Date(2026, 11, 29, 9, 0).getTime();
  const at = (year: number, month: number, day: number) => shortDate(new Date(year, month, day, 23, 0).getTime(), now);
  expect([at(2026, 11, 29), at(2026, 11, 28), at(2026, 11, 27), at(2026, 0, 3), at(2025, 11, 30)]).toEqual([
    'Today',
    'Yesterday',
    'Dec 27',
    'Jan 3',
    'Dec 30, 2025',
  ]);
});
