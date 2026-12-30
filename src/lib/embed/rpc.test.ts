import { expect, it, vi } from 'vitest';
import { type WorkerEvent, type WorkerLike, type WorkerScope, emit, serve, workerClient } from './rpc';

// The two ends of a worker in one test: what one side posts, the other side gets a moment later.
function pair() {
  const toWorker: ((event: { data?: unknown }) => void)[] = [];
  const toPage: Record<string, ((event: { data?: unknown; message?: string }) => void)[]> = { message: [], error: [], messageerror: [] };
  const later = (run: () => void) => void Promise.resolve().then(run);
  const scope: WorkerScope = {
    postMessage: (data) => later(() => toPage.message!.forEach((listener) => listener({ data }))),
    addEventListener: (_type, listener) => toWorker.push(listener),
  };
  const worker: WorkerLike = {
    postMessage: (data) => later(() => toWorker.forEach((listener) => listener({ data }))),
    addEventListener: (type, listener) => toPage[type]!.push(listener),
    terminate: vi.fn(),
  };
  return { scope, worker, fail: (message: string) => toPage.error!.forEach((listener) => listener({ message })) };
}

it('answers a call with what its handler returns', async () => {
  const { scope, worker } = pair();
  serve(scope, { double: ({ n }: { n: number }) => n * 2, later: async () => ({ result: 'moved', transfer: [] }) });
  const client = workerClient(worker);
  expect(await client.call('double', { n: 4 })).toBe(8);
  expect(await client.call('later')).toBe('moved');
});

it('rejects a call whose handler throws, and a call for a command that it does not know', async () => {
  const { scope, worker } = pair();
  serve(scope, {
    bad: () => {
      throw new Error('odd text');
    },
  });
  const client = workerClient(worker);
  await expect(client.call('bad')).rejects.toThrow('odd text');
  await expect(client.call('nothing')).rejects.toThrow('nothing');
});

it('rejects the calls that wait when the worker fails or is terminated', async () => {
  const { worker, fail } = pair();
  const client = workerClient(worker);
  const first = client.call('never');
  fail('out of memory');
  await expect(first).rejects.toThrow('out of memory');
  const second = client.call('never');
  client.terminate();
  await expect(second).rejects.toThrow();
  expect(worker.terminate).toHaveBeenCalled();
});

it('rejects a later call at once after the worker failed', async () => {
  const { worker, fail } = pair();
  const client = workerClient(worker);
  fail('out of memory');
  const later = client.call('never').then(
    () => 'answered',
    (error: Error) => error.message,
  );
  const waits = new Promise<string>((resolve) => setTimeout(() => resolve('still waits'), 50));
  expect(await Promise.race([later, waits])).toContain('out of memory');
});

it('passes the events of the worker on', async () => {
  const { scope, worker } = pair();
  const events: WorkerEvent[] = [];
  workerClient(worker).onEvent((event) => events.push(event));
  emit(scope, 'progress', { progress: 0.5 });
  await vi.waitFor(() => expect(events).toEqual([{ event: 'progress', progress: 0.5 }]));
});
