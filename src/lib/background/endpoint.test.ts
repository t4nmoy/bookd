import { beforeEach, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { authorizationOf, endpointItem, rememberEndpoint } from './endpoint';

beforeEach(() => fakeBrowser.reset());

const request = (operation: string, authorization: string | undefined = 'Bearer T') => ({
  url: `https://x.com/i/api/graphql/Q1/${operation}?variables=${encodeURIComponent('{"count":20}')}&features=${encodeURIComponent('{"a":true}')}`,
  authorization,
});

it("keeps what X's Bookmarks request shows, in session storage only", async () => {
  await rememberEndpoint(request('Bookmarks'));
  expect(await endpointItem.getValue()).toEqual({
    queryId: 'Q1',
    operation: 'Bookmarks',
    variables: '{"count":20}',
    features: '{"a":true}',
    fieldToggles: '',
    bearer: 'Bearer T',
  });
  expect(await fakeBrowser.storage.local.get(null)).toEqual({});
});

it('ignores other requests and keeps a token it has', async () => {
  await rememberEndpoint(request('HomeTimeline'));
  expect(await endpointItem.getValue()).toBeNull();
  await rememberEndpoint(request('Bookmarks'));
  await rememberEndpoint(request('Bookmarks', undefined));
  await rememberEndpoint(request('Bookmarks', 'Basic other'));
  expect((await endpointItem.getValue())!.bearer).toBe('Bearer T');
});

it('ignores a Bookmarks request whose variables are not JSON', async () => {
  await rememberEndpoint({ url: 'https://x.com/i/api/graphql/Q1/Bookmarks?variables=oops&features=%7B%7D', authorization: 'Bearer T' });
  expect(await endpointItem.getValue()).toBeNull();
});

it('takes only the authorization value from the headers of a request', () => {
  const headers = [
    { name: 'x-csrf-token', value: 'never-read' },
    { name: 'Authorization', value: 'Bearer T' },
  ];
  expect(authorizationOf(headers)).toBe('Bearer T');
  expect(authorizationOf([{ name: 'x-csrf-token', value: 'never-read' }])).toBeUndefined();
  expect(authorizationOf(undefined)).toBeUndefined();
});
