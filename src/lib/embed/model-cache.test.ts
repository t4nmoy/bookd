import { expect, it } from 'vitest';
import { PICTURE_MODEL, TEXT_MODEL } from './model';
import { isDownloaded } from './model-cache';
import { keepFiles } from './testing/keep-files';

it('a model is downloaded when the browser has every file of it', async () => {
  await keepFiles(PICTURE_MODEL, PICTURE_MODEL.files.slice(1));
  expect(await isDownloaded(PICTURE_MODEL)).toBe(false);
  await keepFiles(PICTURE_MODEL);
  expect(await isDownloaded(PICTURE_MODEL)).toBe(true);
  expect(await isDownloaded(TEXT_MODEL)).toBe(false);
});
