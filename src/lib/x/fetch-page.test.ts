import { expect, it, vi } from 'vitest';
import { fetchBookmarksPage } from './fetch-page';

const CT0 = 'secret-ct0-value';
const url = 'https://x.com/i/api/graphql/Q1/Bookmarks?variables=%7B%7D';

function env(response: Response | Error, cookie = `ct0=${CT0}; twid=u%3D4242`) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  const doc = document.implementation.createHTMLDocument('x');
  return { env: { fetch: fetchMock as unknown as typeof fetch, cookie: () => cookie, doc: () => doc }, fetchMock };
}

it('sends ct0 only as the csrf header of one GET to X', async () => {
  const headers = { 'x-rate-limit-remaining': '498', 'x-rate-limit-reset': '1800000000' };
  const t = env(new Response('{"data":{}}', { status: 200, headers }));
  const result = await fetchBookmarksPage({ url, bearer: 'Bearer T' }, t.env);
  expect(t.fetchMock).toHaveBeenCalledTimes(1);
  const [calledUrl, init] = t.fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(calledUrl).toBe(url);
  expect(init.method).toBe('GET');
  expect(init.credentials).toBe('include');
  expect(init.redirect).toBe('error');
  expect(init.headers).toMatchObject({
    authorization: 'Bearer T',
    'x-csrf-token': CT0,
    'x-twitter-active-user': 'yes',
    'x-twitter-auth-type': 'OAuth2Session',
  });
  expect(result).toEqual({
    ok: true,
    status: 200,
    json: { data: {} },
    userId: '4242',
    rate: { remaining: 498, resetAt: 1_800_000_000_000 },
  });
  expect(JSON.stringify(result)).not.toContain(CT0);
});

it('sends nothing to an address that is not the Bookmarks address of X', async () => {
  const t = env(new Response('{}'));
  expect(await fetchBookmarksPage({ url: 'https://evil.example/i/api/graphql/Q1/Bookmarks', bearer: 'Bearer T' }, t.env)).toEqual({
    ok: false,
    reason: 'refused',
  });
  expect(await fetchBookmarksPage({ url: 'https://x.com/i/api/graphql/Q1/DeleteBookmark', bearer: 'Bearer T' }, t.env)).toEqual({
    ok: false,
    reason: 'refused',
  });
  expect(t.fetchMock).not.toHaveBeenCalled();
});

it('sends nothing when the user is logged out', async () => {
  const t = env(new Response('{}'), 'lang=en');
  expect(await fetchBookmarksPage({ url, bearer: 'Bearer T' }, t.env)).toEqual({ ok: false, reason: 'logged-out' });
  expect(t.fetchMock).not.toHaveBeenCalled();
});

it('reports a failed request and an answer that is not JSON', async () => {
  expect(await fetchBookmarksPage({ url, bearer: 'Bearer T' }, env(new TypeError('offline')).env)).toEqual({
    ok: false,
    reason: 'network',
  });
  const result = await fetchBookmarksPage({ url, bearer: 'Bearer T' }, env(new Response('Rate limit exceeded', { status: 429 })).env);
  expect(result).toMatchObject({ ok: true, status: 429, json: null, rate: { remaining: null, resetAt: null } });
});

it('reports a connection that drops while the answer arrives', async () => {
  const broken = new Response(
    new ReadableStream({
      start(controller) {
        controller.error(new TypeError('connection lost'));
      },
    }),
  );
  expect(await fetchBookmarksPage({ url, bearer: 'Bearer T' }, env(broken).env)).toEqual({ ok: false, reason: 'network' });
});

it('reports the account that is logged in when the answer arrives', async () => {
  const cookies = [`ct0=${CT0}; twid=u%3D4242`, `ct0=${CT0}; twid=u%3D777`, `ct0=${CT0}; twid=u%3D4242`, 'lang=en'];
  const t = env(new Response('{}'));
  const changing = { ...t.env, cookie: () => cookies.shift()! };
  expect(await fetchBookmarksPage({ url, bearer: 'Bearer T' }, changing)).toMatchObject({ ok: true, userId: '777' });
  t.fetchMock.mockResolvedValue(new Response('{}'));
  expect(await fetchBookmarksPage({ url, bearer: 'Bearer T' }, changing)).toEqual({ ok: false, reason: 'logged-out' });
});
