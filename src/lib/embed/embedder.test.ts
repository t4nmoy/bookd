import { expect, it, vi } from 'vitest';
import { createEmbedder } from './embedder';
import { TEXT_MODEL } from './model';
import type { WorkerClient, WorkerEvent } from './rpc';

function fakeWorker() {
  const calls: { cmd: string; args: any; resolve(value: unknown): void; reject(error: Error): void }[] = [];
  let listener: (event: WorkerEvent) => void = () => {};
  const client: WorkerClient = {
    call: (cmd, args) =>
      new Promise<any>((resolve, reject) => {
        calls.push({ cmd, args, resolve, reject });
      }),
    onEvent: (fn) => {
      listener = fn;
    },
    terminate: vi.fn(),
  };
  return { client, calls, emit: (event: WorkerEvent) => listener(event) };
}
const sent = (w: ReturnType<typeof fakeWorker>) =>
  w.calls.map((call) => (call.cmd === 'embed' ? `${call.args.kind}:${call.args.text}` : call.cmd));
const one = (value: number) => new Float32Array(TEXT_MODEL.dims).fill(value);

async function loaded() {
  const w = fakeWorker();
  const embedder = createEmbedder(() => w.client, 2);
  const loading = embedder.load(() => {});
  w.calls[0]!.resolve(undefined);
  await loading;
  return { w, embedder };
}

it('loads the model once and reports the download', async () => {
  const w = fakeWorker();
  const embedder = createEmbedder(() => w.client, 2);
  const progress: number[] = [];
  const loading = embedder.load((value) => progress.push(value));
  expect(w.calls[0]).toMatchObject({ cmd: 'load', args: { threads: 2 } });
  w.emit({ event: 'progress', progress: 0.4 });
  w.calls[0]!.resolve(undefined);
  await loading;
  await embedder.load(() => {});
  expect(progress).toEqual([0.4]);
  expect(sent(w)).toEqual(['load']);
});

it('runs one call at a time and lets a query pass the chunks that wait', async () => {
  const { w, embedder } = await loaded();
  const passage = embedder.passage('a long text');
  await vi.waitFor(() => expect(sent(w)).toEqual(['load', 'split']));
  w.calls[1]!.resolve(['one', 'two', 'three']);
  await vi.waitFor(() => expect(sent(w)).toHaveLength(3));
  const query = embedder.query('a question');
  w.calls[2]!.resolve(one(1));
  await vi.waitFor(() => expect(sent(w)).toHaveLength(4));
  w.calls[3]!.resolve(one(9));
  await vi.waitFor(() => expect(sent(w)).toHaveLength(5));
  w.calls[4]!.resolve(one(2));
  await vi.waitFor(() => expect(sent(w)).toHaveLength(6));
  w.calls[5]!.resolve(one(3));
  expect(sent(w)).toEqual(['load', 'split', 'passage:one', 'query:a question', 'passage:two', 'passage:three']);
  expect((await query)[0]).toBe(9);
  const vectors = await passage;
  expect(vectors).toHaveLength(3 * TEXT_MODEL.dims);
  expect([vectors[0], vectors[TEXT_MODEL.dims], vectors[2 * TEXT_MODEL.dims]]).toEqual([1, 2, 3]);
});

it('goes on with the next call after a call that failed', async () => {
  const { w, embedder } = await loaded();
  const bad = embedder.query('bad');
  const good = embedder.query('good');
  await vi.waitFor(() => expect(sent(w)).toHaveLength(2));
  w.calls[1]!.reject(new Error('odd text'));
  await expect(bad).rejects.toThrow('odd text');
  await vi.waitFor(() => expect(sent(w)).toHaveLength(3));
  w.calls[2]!.resolve(one(5));
  expect((await good)[0]).toBe(5);
});

it('starts a new worker after a stop and after a load that failed', async () => {
  const workers = [fakeWorker(), fakeWorker(), fakeWorker()];
  let started = 0;
  const embedder = createEmbedder(() => workers[started++]!.client, 1);
  const first = embedder.load(() => {});
  workers[0]!.calls[0]!.reject(new Error('no network'));
  await expect(first).rejects.toThrow('no network');
  const second = embedder.load(() => {});
  workers[1]!.calls[0]!.resolve(undefined);
  await second;
  embedder.stop();
  expect(workers[1]!.client.terminate).toHaveBeenCalled();
  const third = embedder.load(() => {});
  workers[2]!.calls[0]!.resolve(undefined);
  await third;
  expect(started).toBe(3);
});

it('embeds a word as it is, with no question to the model about its chunks', async () => {
  const { w, embedder } = await loaded();
  const word = embedder.word('linux');
  await vi.waitFor(() => expect(sent(w)).toEqual(['load', 'passage:linux']));
  w.calls[1]!.resolve(one(4));
  expect((await word)[0]).toBe(4);
});
