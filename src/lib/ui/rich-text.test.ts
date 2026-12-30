import { expect, it } from 'vitest';
import { makeLink } from '@/lib/testing/make-post';
import { textParts } from './rich-text';

const linked = (text: string) => textParts(text, []).filter((part) => part.href !== null);

it('keeps plain text in one part', () => {
  expect(textParts('Bread is good.', [])).toEqual([{ text: 'Bread is good.', href: null }]);
});

it('links a web address, and leaves the full stop after it', () => {
  expect(textParts('Read https://example.com/a?b=1. Then rest.', [])).toEqual([
    { text: 'Read ', href: null },
    { text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
    { text: '. Then rest.', href: null },
  ]);
});

it('shows the short form of an address that X gave for a link of the post', () => {
  const link = makeLink({ expandedUrl: 'https://example.com/a/very/long/path?with=words', displayUrl: 'example.com/a/very/long…' });
  expect(textParts(`Read ${link.expandedUrl} now`, [link])).toEqual([
    { text: 'Read ', href: null },
    { text: 'example.com/a/very/long…', href: link.expandedUrl },
    { text: ' now', href: null },
  ]);
});

it('keeps the whole address of a known link that ends with a sentence mark', () => {
  const link = makeLink({ expandedUrl: 'https://example.com/wiki/Bread_(food)', displayUrl: 'example.com/wiki/Bread_(food)' });
  expect(textParts(`(see ${link.expandedUrl}).`, [link])).toEqual([
    { text: '(see ', href: null },
    { text: 'example.com/wiki/Bread_(food)', href: link.expandedUrl },
    { text: ').', href: null },
  ]);
});

it('takes the longest known link when one address starts with another', () => {
  const short = makeLink({ expandedUrl: 'https://example.com/a', displayUrl: 'example.com/a' });
  const long = makeLink({ expandedUrl: 'https://example.com/a/b', displayUrl: 'example.com/a/b' });
  expect(textParts('https://example.com/a/b', [short, long])).toEqual([{ text: 'example.com/a/b', href: 'https://example.com/a/b' }]);
});

it('links a handle, a hashtag and a stock symbol to X', () => {
  expect(linked('Thanks @madeup_author1 for #SourDough and $MADE!')).toEqual([
    { text: '@madeup_author1', href: 'https://x.com/madeup_author1' },
    { text: '#SourDough', href: 'https://x.com/hashtag/SourDough' },
    { text: '$MADE', href: 'https://x.com/search?q=%24MADE' },
  ]);
});

it('does not link a mail address, a price, a number, or a sign inside a word', () => {
  expect(linked('Write to owner@example.com about C#7, issue#12, #1 and $100 or US$BILLS')).toEqual([]);
});
