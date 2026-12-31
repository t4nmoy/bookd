import { expect, it } from 'vitest';
import { makeBookmark, makeLink, makeMedia } from '@/lib/testing/make-post';
import { avatarFiles, initialsOf, pictureFilesFor, thumbOf } from './pictures';

const X = 'https://pbs.twimg.com';
const photo = (name: string) => ({ ...makeMedia(), url: `${X}/media/${name}.jpg` });

it('asks for a small file first and keeps the saved address as the second choice', () => {
  expect(pictureFilesFor(`${X}/media/abc.jpg`)).toEqual([`${X}/media/abc?format=jpg&name=360x360`, `${X}/media/abc.jpg`]);
  expect(pictureFilesFor(`${X}/card_img/1/ab-c?format=png&name=800x419`)).toEqual([
    `${X}/card_img/1/ab-c?format=png&name=360x360`,
    `${X}/card_img/1/ab-c?format=png&name=800x419`,
  ]);
  expect(pictureFilesFor(`${X}/other/abc`)).toEqual([`${X}/other/abc`]);
});

it('loads nothing from another host', () => {
  expect(pictureFilesFor('https://example.com/a.jpg')).toEqual([]);
  expect(avatarFiles('https://example.com/a_normal.jpg')).toEqual([]);
  expect(avatarFiles('')).toEqual([]);
  expect(thumbOf(makeBookmark(1, { media: [{ ...makeMedia(), url: 'https://example.com/a.jpg' }] }))).toBeNull();
});

it('asks for a sharper avatar', () => {
  expect(avatarFiles(`${X}/profile_images/1/ab_normal.jpg`)).toEqual([
    `${X}/profile_images/1/ab_bigger.jpg`,
    `${X}/profile_images/1/ab_normal.jpg`,
  ]);
});

it('takes the first picture of the post and says how many there are', () => {
  expect(thumbOf(makeBookmark(1))).toBeNull();
  expect(thumbOf(makeBookmark(1, { media: [photo('one')] }))).toEqual({
    url: `${X}/media/one.jpg`,
    name: 'Picture',
    kind: 'photo',
    count: 1,
  });
  expect(thumbOf(makeBookmark(1, { media: [photo('one'), photo('two')] }))).toMatchObject({ name: '2 pictures', count: 2 });
  const film = { ...makeMedia('video'), url: `${X}/ext_tw_video_thumb/1/pu/img/v.jpg` };
  expect(thumbOf(makeBookmark(1, { media: [film] }))).toMatchObject({ name: 'Video', kind: 'video' });
  expect(thumbOf(makeBookmark(1, { media: [{ ...film, type: 'animated_gif' }] }))).toMatchObject({ name: 'GIF', kind: 'gif' });
  expect(thumbOf(makeBookmark(1, { media: [film, photo('one')] }))).toMatchObject({ name: '2 pictures or videos', count: 2 });
});

it('falls back to the cover of the article, the picture of the link card, then the quoted post', () => {
  const article = { id: '9', title: 'T', previewText: '', coverUrl: `${X}/media/cover.jpg` };
  const links = [makeLink(), makeLink({ cardImageUrl: `${X}/card_img/1/a?format=jpg&name=600x314` })];
  expect(thumbOf(makeBookmark(1, { article, links }))).toMatchObject({ url: article.coverUrl, name: 'Article', kind: 'article' });
  expect(thumbOf(makeBookmark(1, { links }))).toMatchObject({ url: links[1]!.cardImageUrl, name: 'Link', kind: 'link' });
  const { author, createdAt } = makeBookmark(2);
  const quoted = { id: '2', author, createdAt, text: '', links: [], article: null, media: [photo('q')] };
  expect(thumbOf(makeBookmark(1, { quoted }))).toMatchObject({ url: `${X}/media/q.jpg`, kind: 'photo' });
});

it('shows the picture that a search found in the place of the first one', () => {
  const article = { id: '9', title: 'T', previewText: '', coverUrl: `${X}/media/cover.jpg` };
  const bookmark = makeBookmark(1, { media: [photo('one'), photo('two')], article });
  expect(thumbOf(bookmark, `${X}/media/two.jpg`)).toEqual({ url: `${X}/media/two.jpg`, name: '2 pictures', kind: 'photo', count: 2 });
  expect(thumbOf(bookmark, article.coverUrl)).toMatchObject({ url: article.coverUrl, kind: 'article' });
  expect(thumbOf(bookmark, `${X}/media/gone.jpg`)).toMatchObject({ url: `${X}/media/one.jpg` });
});

it('makes initials from any name', () => {
  expect(initialsOf('Maya Lindqvist', 'maya')).toBe('ML');
  expect(initialsOf('Ana Maria de Souza', 'ana')).toBe('AM');
  expect(initialsOf('🚀 élodie', 'e')).toBe('É');
  expect(initialsOf('🚀', 'rocket')).toBe('R');
});
