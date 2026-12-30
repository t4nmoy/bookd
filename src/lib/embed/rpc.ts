// Calls between a page and its worker.
// A call is { id, cmd, args }. An answer is { id, ok: true, result } or { id, ok: false, error }. An event is { event, … } with no id.

export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message' | 'error' | 'messageerror', listener: (event: { data?: unknown; message?: string }) => void): void;
  terminate(): void;
}

export interface WorkerEvent {
  event: string;
  [key: string]: unknown;
}

export interface WorkerClient {
  // Rejects when the command throws, and when the worker failed or was terminated, also before the call.
  call<T>(cmd: string, args?: unknown): Promise<T>;
  onEvent(listener: (event: WorkerEvent) => void): void;
  terminate(): void;
}

export function workerClient(worker: WorkerLike): WorkerClient {
  let lastId = 0;
  const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  let listener: ((event: WorkerEvent) => void) | null = null;
  // Why the worker is of no more use. A call to such a worker would wait for ever.
  let ended: string | null = null;

  const failAll = (reason: string) => {
    const calls = [...waiting.values()];
    waiting.clear();
    for (const call of calls) call.reject(new Error(reason));
  };
  const end = (reason: string) => {
    ended ??= reason;
    failAll(reason);
  };

  worker.addEventListener('message', ({ data }) => {
    const message = (data ?? {}) as { id?: number; ok?: boolean; result?: unknown; error?: string; event?: unknown };
    if (typeof message.event === 'string') {
      listener?.(message as WorkerEvent);
      return;
    }
    const call = waiting.get(message.id ?? -1);
    if (!call) return;
    waiting.delete(message.id!);
    if (message.ok) call.resolve(message.result);
    else call.reject(new Error(message.error ?? 'The worker gave no reason.'));
  });
  worker.addEventListener('error', (event) => end(`The worker failed: ${event.message ?? 'no reason given'}`));
  worker.addEventListener('messageerror', () => failAll('A message of the worker could not be read.'));

  return {
    call<T>(cmd: string, args?: unknown): Promise<T> {
      if (ended !== null) return Promise.reject(new Error(ended));
      return new Promise<T>((resolve, reject) => {
        lastId += 1;
        waiting.set(lastId, { resolve: resolve as (value: unknown) => void, reject });
        worker.postMessage({ id: lastId, cmd, args });
      });
    },
    onEvent(next) {
      listener = next;
    },
    terminate() {
      worker.terminate();
      end('The worker was stopped.');
    },
  };
}

export interface WorkerScope {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: { data?: unknown }) => void): void;
}

// The side of the worker. A handler can return { result, transfer } to move buffers with no copy.
export function serve(scope: WorkerScope, handlers: Record<string, (args: any) => unknown>): void {
  scope.addEventListener('message', (event) => {
    const { id, cmd, args } = (event.data ?? {}) as { id?: unknown; cmd?: string; args?: unknown };
    if (typeof id !== 'number') return;
    void (async () => {
      try {
        const handler = handlers[cmd ?? ''];
        if (!handler) throw new Error(`The worker has no command "${cmd}".`);
        const out = await handler(args);
        const moved = out as { result: unknown; transfer: Transferable[] } | null;
        if (typeof moved === 'object' && moved !== null && Array.isArray(moved.transfer) && 'result' in moved) {
          scope.postMessage({ id, ok: true, result: moved.result }, moved.transfer);
        } else {
          scope.postMessage({ id, ok: true, result: out });
        }
      } catch (error) {
        scope.postMessage({ id, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    })();
  });
}

export function emit(scope: WorkerScope, event: string, data: Record<string, unknown> = {}): void {
  scope.postMessage({ event, ...data });
}
