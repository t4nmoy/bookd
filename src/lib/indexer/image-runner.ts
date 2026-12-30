import type { LibraryDb } from '@/lib/db/library';
import { NoAnswer } from '@/lib/images/fetch-picture';
import { countWords, pictureSource } from '@/lib/images/picture-text';
import type { SmallCopy } from '@/lib/images/small-copy';
import { NoReader } from '@/lib/images/text-reader';
import { type ImageJob, type ReadPicture, countImageJobs, finishImageJob, nextImageJob } from './image-jobs';
import { failJob } from './jobs';
import { ModelBroken, PROBE_TEXT, isStorageFull, vectorOrNull } from './runner';

// The few words of a sign or a logo say too little for a search by meaning.
export const WORDS_FOR_MEANING = 20;
// So many bookmarks in a row with no answer of X: the network is away, or X refuses, and the next picture would fail too.
const MOST_WITHOUT_ANSWER = 3;

// 'left': some jobs wait for another run. 'no answer': X gives no pictures now. 'no reader': the reader of the pictures does not start.
// 'broken': the text model fails. 'storage': the disk is full.
export type ImageDrainEnd = 'done' | 'left' | 'stopped' | 'no answer' | 'no reader' | 'broken' | 'storage';

export interface ImageDrainDeps {
  // null: X no longer has the picture. Throws NoAnswer when X did not say.
  getPicture(url: string): Promise<Blob | null>;
  readText(picture: Blob): Promise<string>;
  makeCopy(picture: Blob): Promise<SmallCopy>;
  embedPassage(text: string): Promise<Float32Array>;
  // vectors: every vector that the texts of its pictures have now, by their source. kept: the pictures that were saved before.
  onSaved(saved: { bookmarkId: string; vectors: Map<string, Float32Array>; kept: number[] }): void;
  // Asked before each picture.
  shouldStop(): boolean;
  // Asked before each bookmark: new texts go first.
  textsWait(): boolean;
}

class Stopped extends Error {}

async function vectorOf(text: string, embedPassage: ImageDrainDeps['embedPassage']): Promise<Float32Array | null> {
  if (countWords(text) < WORDS_FOR_MEANING) return null;
  return vectorOrNull(
    () => embedPassage(text),
    () => embedPassage(PROBE_TEXT),
  );
}

async function readPictures(job: ImageJob, deps: ImageDrainDeps): Promise<ReadPicture[]> {
  const pictures: ReadPicture[] = [];
  for (const [n, url] of job.urls.entries()) {
    if (deps.shouldStop()) throw new Stopped();
    let text = job.kept.get(n);
    let copy: SmallCopy | null = null;
    if (text === undefined) {
      const picture = await deps.getPicture(url);
      if (picture === null) continue;
      copy = await deps.makeCopy(picture);
      text = await deps.readText(picture);
    }
    pictures.push({ n, url, text, vector: await vectorOf(text, deps.embedPassage), copy });
  }
  return pictures;
}

// Reads the pictures of one bookmark after the other. A job that fails waits for the next run.
export async function drainImageJobs(db: LibraryDb, deps: ImageDrainDeps): Promise<ImageDrainEnd> {
  const tried = new Set<string>();
  // The jobs that got no answer since the last picture that came.
  const unanswered: string[] = [];
  let withoutPicture = 0;
  const getPicture = async (url: string) => {
    const picture = await deps.getPicture(url);
    withoutPicture = 0;
    // X answers, so the fault is in the pictures that got no answer.
    for (const id of unanswered.splice(0)) await failJob(db, id, 'X gave no answer for a picture.');
    return picture;
  };
  for (;;) {
    if (deps.shouldStop() || deps.textsWait()) return 'stopped';
    const job = await nextImageJob(db, tried);
    if (job === null) {
      if (unanswered.length > 0) return 'no answer';
      return (await countImageJobs(db)) > 0 ? 'left' : 'done';
    }
    let pictures: ReadPicture[];
    try {
      pictures = await readPictures(job, { ...deps, getPicture });
    } catch (error) {
      if (error instanceof Stopped || deps.shouldStop()) return 'stopped';
      if (error instanceof ModelBroken) return 'broken';
      if (error instanceof NoReader) return 'no reader';
      tried.add(job.id);
      if (!(error instanceof NoAnswer)) {
        await failJob(db, job.id, String(error));
        continue;
      }
      withoutPicture += 1;
      if (error.refused) await failJob(db, job.id, String(error));
      else unanswered.push(job.id);
      if (withoutPicture === MOST_WITHOUT_ANSWER) return 'no answer';
      continue;
    }
    try {
      if (!(await finishImageJob(db, job, pictures))) continue;
    } catch (error) {
      if (isStorageFull(error)) return 'storage';
      throw error;
    }
    const vectors = pictures.flatMap(({ n, vector }): [string, Float32Array][] => (vector === null ? [] : [[pictureSource(n), vector]]));
    deps.onSaved({ bookmarkId: job.bookmarkId, vectors: new Map(vectors), kept: [...job.kept.keys()] });
  }
}
