import { expect, it } from 'vitest';
import { makeBookmark, makeLink, makeMedia } from '@/lib/testing/make-post';
import { excerpt, matchPlace } from './match-place';

const article = { id: '9', title: 'How rivers move', previewText: 'A river carries sand downstream.', coverUrl: '' };
const { author, createdAt } = makeBookmark(2);
const quoted = { id: '2', author, createdAt, text: 'Glaciers move too', links: [], article: null, media: [] };

it('is silent when the row already shows the match, or when no word matched', () => {
  const bookmark = makeBookmark(1, { text: 'An index is small', links: [makeLink({ cardTitle: 'The index' })], article });
  expect(matchPlace(bookmark, ['index'])).toBeNull();
  expect(matchPlace(bookmark, ['rivers'])).toBeNull();
  expect(matchPlace(bookmark, [])).toBeNull();
  expect(matchPlace(bookmark, ['nothing'])).toBeNull();
});

it('names the part of the bookmark that has the match', () => {
  const bookmark = makeBookmark(1, {
    text: 'Look at this',
    links: [makeLink({ cardTitle: 'Query planning', cardDescription: 'How the planner picks an index' })],
    media: [makeMedia('photo', 'A cat on a fence')],
    article,
    quoted,
  });
  expect(matchPlace(bookmark, ['planning'])).toEqual({ place: 'link', text: 'Query planning' });
  expect(matchPlace(bookmark, ['index'])).toEqual({ place: 'link', text: 'How the planner picks an index' });
  expect(matchPlace(bookmark, ['sand'])).toEqual({ place: 'article', text: 'A river carries sand downstream.' });
  expect(matchPlace(bookmark, ['glaciers'])).toEqual({ place: 'quote', text: 'Glaciers move too' });
  expect(matchPlace(bookmark, ['fence'])).toEqual({ place: 'picture', text: 'A cat on a fence' });
  expect(matchPlace(bookmark, [author.handle])).toEqual({ place: 'quote', text: `${author.name} @${author.handle}` });
});

it('starts a long text near its first match', () => {
  const long = `${'word '.repeat(60)}the needle is here ${'more '.repeat(60)}`;
  const cut = excerpt(long, ['needle']);
  expect(cut.startsWith('…')).toBe(true);
  expect(cut.indexOf('needle')).toBeLessThan(50);
  expect(excerpt('A needle at the start of the text', ['needle'])).toBe('A needle at the start of the text');
  expect(excerpt(long, [])).toBe(long);
});

it('starts where the most of the searched words are, not at a small word before them', () => {
  const text = `They gain status by games. ${'word '.repeat(40)}Use leverage, as Kim says. ${'word '.repeat(40)}Made by Kim.`;
  const cut = excerpt(text, ['by', 'kim', 'leverage']);
  expect(cut.startsWith('…')).toBe(true);
  expect(cut.indexOf('leverage')).toBeLessThan(50);
});

it('stays at the first of two places that are equally good', () => {
  const text = `The needle is here. ${'word '.repeat(40)}The needle is there.`;
  expect(excerpt(text, ['needle'])).toBe(text);
});

it('starts later when the match would end after the part that a row shows', () => {
  const text = `${'word '.repeat(17)}needle and thread ${'word '.repeat(40)}`;
  expect(excerpt(text, ['needle', 'thread']).indexOf('thread')).toBeLessThan(60);
});

it('starts at the line of the match when the lines before it would push it out of the row', () => {
  expect(excerpt('One\n\nTwo\n\nThree\nthe needle', ['needle'])).toBe('…the needle');
});
