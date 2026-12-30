import type { Account } from '@/lib/model';

export function cookieValue(cookie: string, name: string): string | null {
  for (const part of cookie.split(';')) {
    const separator = part.indexOf('=');
    if (separator !== -1 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

function decoded(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

// null when the user is logged out.
export function readAccount(cookie: string, doc: Document): Account | null {
  if (!cookieValue(cookie, 'ct0')) return null;
  const userId = /^"?u=(\d+)"?$/.exec(decoded(cookieValue(cookie, 'twid') ?? '') ?? '')?.[1];
  if (!userId) return null;
  const profilePath = doc.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href') ?? '';
  return { userId, handle: /^\/(\w+)$/.exec(profilePath)?.[1] ?? '' };
}
