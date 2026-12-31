import { TAG_NAME_MAX, cleanTagName } from '@/lib/db/tags';

export interface Namer {
  // A name for the group of bookmarks that say these texts. null: the model gave no name.
  name(texts: string[]): Promise<string | null>;
}

// The model reads this many bookmarks of a group, and this much of each.
export const NAME_SAMPLES = 10;
const TEXT_CHARS = 280;
const MOST_WORDS = 4;

// The part of Chrome's Prompt API that Bookd uses.
interface ModelSession {
  prompt(input: string, options?: { responseConstraint?: unknown }): Promise<string>;
  destroy(): void;
}
interface ModelApi {
  availability(options: object): Promise<string>;
  create(options: object): Promise<ModelSession>;
}

const LANGUAGES = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
const SYSTEM = 'You name groups of saved posts. For a group, you give one name of one to three words for the subject that its posts share.';
const ANSWER = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false };

// The name in the answer of the model: the "name" of a JSON answer, or a plain first line. null when that is no name of a tag.
export function cleanModelName(answer: string): string | null {
  let name = answer;
  try {
    const parsed: unknown = JSON.parse(answer);
    if (typeof parsed !== 'string') {
      const given = parsed !== null && typeof parsed === 'object' ? (parsed as { name?: unknown }).name : undefined;
      if (typeof given !== 'string') return null;
      name = given;
    }
  } catch {
    // Not JSON: a plain line.
  }
  const line = name.split('\n').find((part) => part.trim() !== '') ?? '';
  const clean = cleanTagName(line.replace(/^\s*name\s*:/i, '').replace(/^["'“”‘’\s]+|["'“”‘’\s.,:;!]+$/g, ''));
  const tooLong = [...line.trim()].length > TAG_NAME_MAX || clean.split(' ').length > MOST_WORDS;
  return clean === '' || tooLong || !/\p{L}/u.test(clean) ? null : clean;
}

// null: this Chrome has no built-in model that is ready now. `scope` is the page's global object, or a fake in a test.
export async function builtInNamer(scope: { LanguageModel?: unknown } = globalThis as { LanguageModel?: unknown }): Promise<Namer | null> {
  const api = scope.LanguageModel as Partial<ModelApi> | undefined;
  if (typeof api?.availability !== 'function' || typeof api.create !== 'function') return null;
  const model = api as ModelApi;
  try {
    // Only a model that is on the machine already: Bookd never starts the download of it.
    if ((await model.availability(LANGUAGES)) !== 'available') return null;
  } catch {
    return null;
  }
  return {
    async name(texts) {
      let session: ModelSession | null = null;
      try {
        session = await model.create({ ...LANGUAGES, initialPrompts: [{ role: 'system', content: SYSTEM }] });
        const posts = texts.slice(0, NAME_SAMPLES).map((text) => `- ${text.replace(/\s+/g, ' ').slice(0, TEXT_CHARS)}`);
        return cleanModelName(
          await session.prompt(`Posts:\n${posts.join('\n')}\n\nGive the name of this group.`, { responseConstraint: ANSWER }),
        );
      } catch (error) {
        console.warn("Bookd got no name from Chrome's built-in model.", error);
        return null;
      } finally {
        session?.destroy();
      }
    },
  };
}
