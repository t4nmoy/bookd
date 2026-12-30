import type { LibraryDb } from '@/lib/db/library';
import { type Embedded, countTextJobs, failJob, finishTextJobs, nextTextJobs } from './jobs';

export const BATCH_SIZE = 16;
// The waits before the second, the third and the fourth try of a text that failed.
export const RETRY_WAITS_MS = [5_000, 30_000, 120_000];
export const PROBE_TEXT = 'Bookd checks that its model answers.';

export class ModelBroken extends Error {}

// null: the model works, and cannot take this one. Throws ModelBroken when probe, a call that a working model answers, fails too.
export async function vectorOrNull(embed: () => Promise<Float32Array>, probe: () => Promise<unknown>): Promise<Float32Array | null> {
  try {
    return await embed();
  } catch {
    await probe().catch((error: unknown) => {
      throw new ModelBroken(String(error));
    });
    return null;
  }
}

// 'broken': the model fails for a plain text too. 'storage': the disk is full.
export type DrainEnd = 'done' | 'stopped' | 'broken' | 'storage';

export interface DrainDeps {
  // The vectors of the chunks of one text, one after the other. Throws when the text cannot be embedded.
  embedPassage(text: string): Promise<Float32Array>;
  // After each batch: the texts that got vectors, and those that lost them (data null). The reader waits for it.
  // again: an older model read this text before.
  onSaved(saved: { bookmarkId: string; data: Float32Array | null; again: boolean }[]): void | Promise<void>;
  shouldStop(): boolean;
  now(): number;
  sleep(ms: number): Promise<void>;
}

export function isStorageFull(error: unknown): boolean {
  const named = error as { name?: string; inner?: { name?: string } } | null;
  return named?.name === 'QuotaExceededError' || named?.inner?.name === 'QuotaExceededError';
}

// Works until no text job is pending.
export async function drainTextJobs(db: LibraryDb, deps: DrainDeps): Promise<DrainEnd> {
  // The jobs that failed, each with the time of its next try.
  const waiting = new Map<string, number>();

  for (;;) {
    if (deps.shouldStop()) return 'stopped';
    const now = deps.now();
    const notYet = [...waiting].filter(([, at]) => at > now);
    const jobs = await nextTextJobs(db, BATCH_SIZE, new Set(notYet.map(([id]) => id)));
    if (jobs.length === 0) {
      if ((await countTextJobs(db)).pending === 0) return 'done';
      if (notYet.length > 0) await deps.sleep(Math.min(...notYet.map(([, at]) => at)) - now);
      continue;
    }

    const embedded: Embedded[] = [];
    let end: DrainEnd | null = null;
    for (const job of jobs) {
      if (deps.shouldStop()) {
        end = 'stopped';
        break;
      }
      try {
        const data = await deps.embedPassage(job.text);
        embedded.push({ job, data: data.length > 0 ? data : null });
        waiting.delete(job.id);
      } catch (error) {
        // A model that fails for this plain text is broken. Then the fault is not in the text of the job, and no try is counted.
        const modelWorks = await deps.embedPassage(PROBE_TEXT).then(
          () => true,
          () => false,
        );
        if (!modelWorks) {
          end = 'broken';
          break;
        }
        const failed = await failJob(db, job.id, String(error));
        if (failed.state === 'pending') waiting.set(job.id, deps.now() + RETRY_WAITS_MS[failed.attempts - 1]!);
        else waiting.delete(job.id);
      }
    }

    try {
      const done = new Set(await finishTextJobs(db, embedded));
      const saved = embedded.filter(({ job }) => done.has(job.bookmarkId));
      if (saved.length > 0) await deps.onSaved(saved.map(({ job, data }) => ({ bookmarkId: job.bookmarkId, data, again: job.again })));
    } catch (error) {
      if (isStorageFull(error)) return 'storage';
      throw error;
    }
    if (end) return end;
  }
}
