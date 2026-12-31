import { expect, it, vi } from 'vitest';
import { NAME_SAMPLES, builtInNamer, cleanModelName } from './name-model';

// Chrome's built-in model, as far as Bookd uses it.
function fakeModel() {
  const state = {
    availability: 'available',
    answer: '{"name":"Databases"}',
    failCreate: false,
    failPrompt: false,
    created: [] as Record<string, unknown>[],
    prompts: [] as { input: string; options: Record<string, unknown> | undefined }[],
    destroyed: 0,
  };
  const LanguageModel = {
    availability: vi.fn(async (_options: object) => state.availability),
    create: vi.fn(async (options: Record<string, unknown>) => {
      if (state.failCreate) throw new Error('The model cannot start.');
      state.created.push(options);
      return {
        prompt: async (input: string, options?: Record<string, unknown>) => {
          state.prompts.push({ input, options });
          if (state.failPrompt) throw new Error('The model stopped.');
          return state.answer;
        },
        destroy: () => {
          state.destroyed += 1;
        },
      };
    }),
  };
  return { scope: { LanguageModel }, state, LanguageModel };
}

it('has no namer when Chrome has no built-in model', async () => {
  expect(await builtInNamer({})).toBeNull();
  expect(await builtInNamer({ LanguageModel: {} })).toBeNull();
});

it('has no namer, and starts no download, while the model is not ready on the machine', async () => {
  const t = fakeModel();
  for (const availability of ['unavailable', 'downloadable', 'downloading']) {
    t.state.availability = availability;
    expect(await builtInNamer(t.scope)).toBeNull();
  }
  t.LanguageModel.availability.mockRejectedValueOnce(new Error('not allowed here'));
  expect(await builtInNamer(t.scope)).toBeNull();
  expect(t.LanguageModel.create).not.toHaveBeenCalled();
});

it('asks with ten texts at most and takes the name', async () => {
  const t = fakeModel();
  const namer = (await builtInNamer(t.scope))!;
  const texts = Array.from({ length: 12 }, (_, i) => (i === 0 ? `First\n  post ${'x'.repeat(400)}` : `Post ${i}`));
  expect(await namer.name(texts)).toBe('Databases');
  // English in and out, as for the check that the model is ready.
  const languages = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
  expect(t.LanguageModel.availability).toHaveBeenCalledWith(languages);
  expect(t.state.created).toMatchObject([languages]);
  expect(t.state.created[0]!.initialPrompts).toMatchObject([{ role: 'system' }]);
  const { input, options } = t.state.prompts[0]!;
  const lines = input.split('\n').filter((line) => line.startsWith('- '));
  expect(lines).toHaveLength(NAME_SAMPLES);
  expect(lines[0]).toBe(`- ${`First post ${'x'.repeat(400)}`.slice(0, 280)}`);
  expect(lines[9]).toBe('- Post 9');
  expect(options).toMatchObject({ responseConstraint: { type: 'object', required: ['name'] } });
  expect(t.state.destroyed).toBe(1);
});

it('frees the session after a prompt that fails, and gives null', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const t = fakeModel();
  const namer = (await builtInNamer(t.scope))!;
  t.state.failPrompt = true;
  expect(await namer.name(['A post'])).toBeNull();
  expect(t.state.destroyed).toBe(1);
  t.state.failCreate = true;
  expect(await namer.name(['A post'])).toBeNull();
  expect(warned).toHaveBeenCalledTimes(2);
});

it('gives null for an answer that is no name', async () => {
  const t = fakeModel();
  const namer = (await builtInNamer(t.scope))!;
  t.state.answer = '{"name":"A very long sentence about many things at once"}';
  expect(await namer.name(['A post'])).toBeNull();
  expect(t.state.destroyed).toBe(1);
});

it('takes the name of a JSON answer, or of a plain first line', () => {
  expect(cleanModelName('{"name":"AI agents"}')).toBe('AI agents');
  expect(cleanModelName('{ "name": "  Design   systems. " }')).toBe('Design systems');
  expect(cleanModelName(' "Startup fundraising". \nThe posts are about money.')).toBe('Startup fundraising');
  expect(cleanModelName('Name: Rust tips')).toBe('Rust tips');
  expect(cleanModelName('C++')).toBe('C++');
});

it('refuses an answer that is no name', () => {
  for (const answer of [
    '',
    '   ',
    '{"title":"Databases"}',
    '{"name":5}',
    '[]',
    '12345',
    'one two three four five',
    'x'.repeat(41),
    '{"name":""}',
  ]) {
    expect(cleanModelName(answer), answer).toBeNull();
  }
});
