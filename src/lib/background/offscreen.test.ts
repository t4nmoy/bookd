import { expect, it } from 'vitest';
import type { ToOffscreen } from '@/lib/indexer/messages';
import { type OffscreenDeps, TELL_TRIES, createIndexWaker } from './offscreen';

function fake(over: Partial<OffscreenDeps> = {}) {
  const state = { open: false, created: 0, told: [] as ToOffscreen[], answers: [{ ok: true }] as unknown[] };
  const deps: OffscreenDeps = {
    exists: async () => state.open,
    create: async () => {
      state.created += 1;
      state.open = true;
    },
    tell: async (message) => {
      state.told.push(message);
      return state.answers.length > 1 ? state.answers.shift() : state.answers[0];
    },
    sleep: async () => {},
    ...over,
  };
  return { deps, state };
}
const LIBRARY: ToOffscreen = { to: 'offscreen', type: 'library', userId: '42' };

it('opens the offscreen document once and tells it the library', async () => {
  const t = fake();
  const wake = createIndexWaker(t.deps);
  expect(await Promise.all([wake('42'), wake('42')])).toEqual([true, true]);
  expect(t.state.created).toBe(1);
  expect(t.state.told).toEqual([LIBRARY, LIBRARY]);
});

it('asks again until the document answers', async () => {
  const t = fake();
  t.state.answers = [undefined, undefined, { ok: true }];
  expect(await createIndexWaker(t.deps)('42')).toBe(true);
  expect(t.state.told).toHaveLength(3);
});

it('gives up with no error when the document cannot open or does not answer', async () => {
  const closed = fake({
    create: async () => {
      throw new Error('no offscreen documents here');
    },
  });
  closed.state.answers = [undefined];
  expect(await createIndexWaker(closed.deps)('42')).toBe(false);
  expect(closed.state.told).toHaveLength(TELL_TRIES);
});

it('goes on when Chrome says that the document is there already', async () => {
  const t = fake({
    create: async () => {
      throw new Error('Only a single offscreen document may be created.');
    },
  });
  expect(await createIndexWaker(t.deps)('42')).toBe(true);
});
