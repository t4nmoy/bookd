import { expect, it } from 'vitest';
import { makeLink, makeMedia, makePost } from '@/lib/testing/make-post';
import { contentText, mainText, meaningText } from './main-text';

it('joins the author, the text, the quoted post, alt texts and link cards', () => {
  const post = makePost(1, {
    text: 'Main words',
    quoted: makePost(9, { text: 'Quoted words', media: [makeMedia('photo', 'a red boat')] }),
    media: [makeMedia('photo', 'a loaf of bread'), makeMedia('video')],
    links: [makeLink({ cardTitle: 'Card title', cardDescription: 'Card text' })],
  });
  expect(mainText(post)).toBe(
    'Author 1 @author1\nMain words\nAuthor 0 @author0: Quoted words\na loaf of bread\na red boat\nCard title\nCard text',
  );
});

it('leaves out empty parts', () => {
  expect(mainText(makePost(2, { text: '' }))).toBe('Author 2 @author2');
});

it('adds the title and preview of an X Article, also of a quoted one', () => {
  const article = { id: '900', title: 'How rivers move', previewText: 'A river carries sand downstream.', coverUrl: '' };
  expect(mainText(makePost(1, { text: '', article }))).toBe('Author 1 @author1\nHow rivers move\nA river carries sand downstream.');
  const quoting = makePost(1, { text: 'Read this', quoted: makePost(9, { text: '', article }) });
  expect(mainText(quoting)).toBe('Author 1 @author1\nRead this\nAuthor 0 @author0\nHow rivers move\nA river carries sand downstream.');
});

it('puts the author last in the text for the model', () => {
  const post = makePost(1, {
    text: 'Main words',
    quoted: makePost(9, { text: 'Quoted words' }),
    media: [makeMedia('photo', 'a loaf of bread')],
    links: [makeLink({ cardTitle: 'Card title', cardDescription: 'Card text' })],
  });
  expect(meaningText(post)).toBe('Main words\nAuthor 0 @author0: Quoted words\na loaf of bread\nCard title\nCard text\nAuthor 1 @author1');
  expect(meaningText(makePost(2, { text: '' }))).toBe('Author 2 @author2');
});

it('gives what a post says without its author', () => {
  const post = makePost(1, {
    text: 'Main words',
    quoted: makePost(9, { text: 'Quoted words' }),
    links: [makeLink({ cardTitle: 'Card title' })],
  });
  expect(contentText(post)).toBe('Main words\nAuthor 0 @author0: Quoted words\nCard title');
  expect(contentText(makePost(2, { text: '' }))).toBe('');
});
