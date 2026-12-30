import { expect, it, vi } from 'vitest';
import { createPictureEmbedder } from './picture-embedder';
import type { WorkerClient } from './rpc';

it('sends the bytes of a picture, and the text of a search', async () => {
  const call = vi.fn(async (cmd: string, _args?: unknown) => (cmd === 'load' ? undefined : new Float32Array([1])));
  const embedder = createPictureEmbedder(() => ({ call, onEvent: () => {}, terminate: () => {} }) as WorkerClient, 2);
  await expect(embedder.query('a map')).rejects.toThrow('not loaded');
  await embedder.load(() => {});
  const picture = { type: 'image/webp', data: new ArrayBuffer(3) };
  expect(await embedder.picture({ ...picture, width: 400, height: 300 })).toEqual(new Float32Array([1]));
  await embedder.query('a map');
  expect(call.mock.calls).toEqual([
    ['load', { threads: 2 }],
    ['picture', picture],
    ['query', { text: 'a map' }],
  ]);
});
