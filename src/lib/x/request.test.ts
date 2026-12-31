import { expect, it } from 'vitest';
import { type Endpoint, buildBookmarksUrl, isBookmarksUrl, parseGraphqlUrl } from './request';

const endpoint: Endpoint = {
  queryId: 'Q1',
  operation: 'Bookmarks',
  variables: '{"count":20,"includePromotedContent":true}',
  features: '{"a":true}',
  fieldToggles: '',
  bearer: 'Bearer T',
};

it('builds the first page and a later page from the request of X', () => {
  const firstPage = new URL(buildBookmarksUrl(endpoint, null));
  expect(firstPage.origin + firstPage.pathname).toBe('https://x.com/i/api/graphql/Q1/Bookmarks');
  expect(JSON.parse(firstPage.searchParams.get('variables')!)).toEqual({ count: 20, includePromotedContent: true });
  expect(firstPage.searchParams.get('features')).toBe('{"a":true}');
  expect(firstPage.searchParams.has('fieldToggles')).toBe(false);
  expect(JSON.parse(new URL(buildBookmarksUrl(endpoint, 'c1')).searchParams.get('variables')!).cursor).toBe('c1');
  const stale = { ...endpoint, variables: '{"count":20,"cursor":"old"}' };
  expect(JSON.parse(new URL(buildBookmarksUrl(stale, null)).searchParams.get('variables')!)).toEqual({ count: 20 });
});

it('accepts only the Bookmarks address of X', () => {
  expect(isBookmarksUrl('https://x.com/i/api/graphql/Q1/Bookmarks?variables=%7B%7D')).toBe(true);
  for (const url of [
    'https://x.com/i/api/graphql/..%2f..%2fother/Bookmarks',
    'https://x.com/i/api/graphql/Q1/CreateBookmark',
    'https://api.x.com/graphql/Q1/BookmarkTimeline',
    'https://evil.example/i/api/graphql/Q1/Bookmarks',
    'https://x.com.evil.example/i/api/graphql/Q1/Bookmarks',
    'http://x.com/i/api/graphql/Q1/Bookmarks',
    'not a url',
  ]) {
    expect(isBookmarksUrl(url)).toBe(false);
  }
});

it('reads the ID and the name of a GraphQL request', () => {
  expect(parseGraphqlUrl('https://x.com/i/api/graphql/Q1/Bookmarks?features=%7B%7D')).toMatchObject({
    queryId: 'Q1',
    operation: 'Bookmarks',
  });
  expect(parseGraphqlUrl('https://x.com/home')).toBeNull();
});

it('builds and accepts the address of the BookmarkTimeline request', () => {
  const url = buildBookmarksUrl(
    { ...endpoint, operation: 'BookmarkTimeline', variables: '{"count":20,"cursor":null}', features: '' },
    'c1',
  );
  const { origin, pathname, searchParams } = new URL(url);
  expect(origin + pathname).toBe('https://x.com/i/api/graphql/Q1/BookmarkTimeline');
  expect([...searchParams.keys()]).toEqual(['variables']);
  expect(JSON.parse(searchParams.get('variables')!)).toEqual({ count: 20, cursor: 'c1' });
  expect(isBookmarksUrl(url)).toBe(true);
});
