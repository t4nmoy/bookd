import type { FetchResult } from '@/lib/sync/engine';
import { cookieValue, readAccount } from './account';
import { isBookmarksUrl } from './request';

export interface PageEnv {
  fetch: typeof fetch;
  cookie(): string;
  doc(): Document;
}

const page: PageEnv = {
  fetch: (input, init) => fetch(input, init),
  cookie: () => document.cookie,
  doc: () => document,
};

function numberHeader(response: Response, name: string): number | null {
  const value = response.headers.get(name);
  return value === null || value.trim() === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}

export async function fetchBookmarksPage(request: { url: string; bearer: string }, env: PageEnv = page): Promise<FetchResult> {
  if (!isBookmarksUrl(request.url)) return { ok: false, reason: 'refused' };
  const cookie = env.cookie();
  const account = readAccount(cookie, env.doc());
  // The session token is read for this one request and goes into one header. It is never kept or returned.
  const ct0 = cookieValue(cookie, 'ct0');
  if (!account || !ct0) return { ok: false, reason: 'logged-out' };

  let response: Response;
  let body: string;
  try {
    response = await env.fetch(request.url, {
      method: 'GET',
      credentials: 'include',
      // A redirect could carry the token header to another host.
      redirect: 'error',
      headers: {
        authorization: request.bearer,
        'x-csrf-token': ct0,
        'x-twitter-active-user': 'yes',
        'x-twitter-auth-type': 'OAuth2Session',
        'x-twitter-client-language': env.doc().documentElement.lang || 'en',
        'content-type': 'application/json',
      },
    });
    body = await response.text();
  } catch {
    return { ok: false, reason: 'network' };
  }

  let json: unknown = null;
  try {
    json = JSON.parse(body);
  } catch {
    // An answer that is not JSON stays null. The status tells the sync what happened.
  }
  // The account can change while the request is on its way. The sync stops when this is not its account.
  const accountNow = readAccount(env.cookie(), env.doc());
  if (!accountNow) return { ok: false, reason: 'logged-out' };
  const resetSeconds = numberHeader(response, 'x-rate-limit-reset');
  return {
    ok: true,
    status: response.status,
    json,
    userId: accountNow.userId,
    rate: {
      remaining: numberHeader(response, 'x-rate-limit-remaining'),
      resetAt: resetSeconds === null ? null : resetSeconds * 1000,
    },
  };
}
