import { expect, it } from 'vitest';
import { TEXT_MODEL, threadsFor } from './model';

it('uses half of the cores, four at most, and one without isolation', () => {
  expect([16, 11, 8, 4, 3, 2, 1, 0, Number.NaN].map((cores) => threadsFor(cores, true))).toEqual([4, 4, 4, 2, 1, 1, 1, 1, 1]);
  expect(threadsFor(16, false)).toBe(1);
});

it('names the base model of the family, in its 8-bit form', () => {
  expect(TEXT_MODEL).toMatchObject({ repo: 'Xenova/bge-base-en-v1.5', dtype: 'q8', dims: 768 });
});

it('has an id that changes with the model, its form and its commit', () => {
  expect(TEXT_MODEL.id).toBe(`text:${TEXT_MODEL.repo.split('/')[1]}:${TEXT_MODEL.dtype}:${TEXT_MODEL.revision.slice(0, 7)}`);
});
