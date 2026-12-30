export const PAGE_WAIT_MIN_MS = 600;
export const PAGE_WAIT_MAX_MS = 2000;
export const RATE_LIMIT_WAIT_MS = 90_000;
export const RATE_LIMIT_RETRIES = 3;
// Calls of a window that the sync leaves to X's own page.
export const RATE_RESERVE = 20;
// A longer wait for X's reset stops the sync.
export const MAX_RATE_WAIT_MS = 20 * 60_000;
export const ERROR_WAITS_MS = [5_000, 15_000, 45_000];
export const MAX_PAGES_PER_RUN = 3000;

export function pageWait(random: number): number {
  return Math.round(PAGE_WAIT_MIN_MS + random * (PAGE_WAIT_MAX_MS - PAGE_WAIT_MIN_MS));
}

export function rateLimitWait(attempt: number, resetAt: number | null, now: number): number {
  const untilReset = resetAt === null ? 0 : resetAt - now + 1000;
  return Math.max(RATE_LIMIT_WAIT_MS * attempt, untilReset);
}
