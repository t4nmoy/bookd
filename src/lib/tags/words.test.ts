import { expect, it } from 'vitest';
import { dot, unit } from './vectors.ts';
import { EVERYDAY_WORDS, wordVectors } from './words.ts';

const OWN_AXIS: Record<string, number> = { linux: 1, infosec: 2 };

// Every word has axis 0, as the vectors of one model share a part. "linux" and "infosec" each have an axis of their own too.
function fakeModel() {
  const asked: string[] = [];
  const state = { fail: false, atOnce: 0, mostAtOnce: 0 };
  const embed = async (word: string) => {
    asked.push(word);
    state.atOnce += 1;
    state.mostAtOnce = Math.max(state.mostAtOnce, state.atOnce);
    await Promise.resolve();
    state.atOnce -= 1;
    if (state.fail) throw new Error('The model is not loaded.');
    const vector = new Float32Array(4);
    vector[0] = 1;
    if (word in OWN_AXIS) vector[OWN_AXIS[word]!] = 1;
    return unit(vector);
  };
  return { asked, state, embed };
}

it('has 64 everyday words, each once', () => {
  expect(EVERYDAY_WORDS).toHaveLength(64);
  expect(new Set(EVERYDAY_WORDS).size).toBe(64);
});

it('takes the average of the everyday words away from the vector of a word', async () => {
  const model = fakeModel();
  const vectors = await wordVectors(model.embed)(['linux', 'infosec']);
  const [linux, infosec] = [vectors.get('linux')!, vectors.get('infosec')!];
  expect(dot(linux, linux)).toBeCloseTo(1, 5);
  // The two words are at 0.5 by the part that every word has. Without that part they have little in common.
  expect(dot(await model.embed('linux'), await model.embed('infosec'))).toBeCloseTo(0.5, 5);
  expect(dot(linux, infosec)).toBeCloseTo(0.146, 3);
  expect(linux[1]).toBeGreaterThan(0.9);
});

it('asks the model once for a word, and for one word at a time', async () => {
  const model = fakeModel();
  const of = wordVectors(model.embed);
  await of(['linux', 'infosec', 'linux']);
  expect(model.asked).toEqual([...EVERYDAY_WORDS, 'linux', 'infosec']);
  const again = await of(['infosec', 'cron']);
  expect(model.asked).toEqual([...EVERYDAY_WORDS, 'linux', 'infosec', 'cron']);
  expect([...again.keys()]).toEqual(['infosec', 'cron']);
  expect(model.state.mostAtOnce).toBe(1);
});

it('asks again after the model failed', async () => {
  const model = fakeModel();
  const of = wordVectors(model.embed);
  model.state.fail = true;
  await expect(of(['linux'])).rejects.toThrow('The model is not loaded.');
  model.state.fail = false;
  expect((await of(['linux'])).get('linux')![1]).toBeGreaterThan(0.9);
});
