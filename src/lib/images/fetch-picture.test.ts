import { expect, it, vi } from 'vitest';
import { NoAnswer, fetchPicture } from './fetch-picture';

const URL_A = 'https://pbs.twimg.com/media/A.jpg';
const picture = () => new Response(new Blob(['x'], { type: 'image/jpeg' }), { status: 200, headers: { 'content-type': 'image/jpeg' } });
const status = (code: number) => new Response('', { status: code });

it('asks with no cookie and no referrer, and follows no redirect', async () => {
  const ask = vi.fn(async () => picture());
  expect((await fetchPicture(URL_A, ask))?.size).toBe(1);
  expect(ask).toHaveBeenCalledExactlyOnceWith(
    'https://pbs.twimg.com/media/A?format=jpg&name=medium',
    expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' }),
  );
});

it('takes the saved address when X has no medium size', async () => {
  const ask = vi.fn(async (url: string) => (url === URL_A ? picture() : status(404)));
  expect(await fetchPicture(URL_A, ask)).not.toBeNull();
});

it('gives null for a picture that X no longer has', async () => {
  expect(await fetchPicture(URL_A, async () => status(404))).toBeNull();
  expect(await fetchPicture(URL_A, async () => status(410))).toBeNull();
});

it('tells a refused picture from a host that gives no answer', async () => {
  const fails = (ask: () => Promise<Response>) =>
    fetchPicture(URL_A, ask).then(
      () => null,
      (error) => error as NoAnswer,
    );
  for (const code of [403, 503]) expect(await fails(async () => status(code))).toMatchObject({ refused: true });
  expect(await fails(async () => status(429))).toMatchObject({ refused: false });
  const offline = await fails(() => Promise.reject(new TypeError('Failed to fetch')));
  expect(offline).toBeInstanceOf(NoAnswer);
  expect(offline).toMatchObject({ refused: false });
});

it('takes no page for a picture', async () => {
  const page = async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
  await expect(fetchPicture(URL_A, page)).rejects.toMatchObject({ refused: true });
});
