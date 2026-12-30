import type { WorkerClient } from './rpc';

export interface LoadedModel {
  // Loads the model. onProgress gets 0 to 1 while the files download. With the model in memory, a call does nothing.
  // After stop(), or after a load that failed, a call starts a new worker.
  load(onProgress: (progress: number) => void): Promise<void>;
  // Ends the worker. Calls that wait are rejected.
  stop(): void;
}

export interface ModelClient extends LoadedModel {
  // One call at a time, in the order of the calls.
  call<T>(cmd: string, args: unknown): Promise<T>;
}

export function createModelClient(startWorker: () => WorkerClient, threads: number): ModelClient {
  let worker: WorkerClient | null = null;
  let loading: Promise<void> | null = null;
  let ready = false;
  let busy = false;
  const queue: (() => void)[] = [];

  // The model takes one text at a time.
  function next(): void {
    if (busy) return;
    const start = queue.shift();
    if (!start) return;
    busy = true;
    start();
  }

  function call<T>(cmd: string, args: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        const sent = worker && ready ? worker.call<T>(cmd, args) : Promise.reject(new Error('The model is not loaded.'));
        sent.then(resolve, reject).finally(() => {
          busy = false;
          next();
        });
      });
      next();
    });
  }

  function stop(): void {
    const old = worker;
    worker = null;
    loading = null;
    ready = false;
    old?.terminate();
  }

  return {
    load(onProgress) {
      if (loading) return loading;
      const started = startWorker();
      worker = started;
      started.onEvent((event) => {
        if (event.event === 'progress' && typeof event.progress === 'number') onProgress(event.progress);
      });
      loading = started.call<void>('load', { threads }).then(
        () => {
          if (worker === started) ready = true;
        },
        (error: unknown) => {
          // A worker whose model did not load is of no use. The next load starts a new one.
          if (worker === started) stop();
          else started.terminate();
          throw error;
        },
      );
      return loading;
    },
    call,
    stop,
  };
}
