import { cleanTagName, sameName } from '@/lib/db/tags';
import type { Tag } from '@/lib/model';

// A line of a tag menu. tag null: "Create", which makes a tag of the name.
export interface TagChoice {
  tag: Tag | null;
  name: string;
}

export const choiceOf = (tag: Tag): TagChoice => ({ tag, name: tag.name });

const isWordPart = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);

function hasWordFrom(name: string, start: string): boolean {
  for (let at = name.indexOf(start); at !== -1; at = name.indexOf(start, at + 1)) {
    if (!isWordPart(name[at - 1])) return true;
  }
  return false;
}

// Enter takes the first line. So "Create" comes before a tag that has the letters only inside a word: "art" is not "Cartoon".
export function tagChoices(tags: Tag[], typed: string, canMake: boolean): TagChoice[] {
  const name = cleanTagName(typed);
  const start = name.toLowerCase();
  const found = tags.filter((tag) => tag.name.toLowerCase().includes(start)).map(choiceOf);
  if (start === '') return found;
  const same = found.filter((choice) => sameName(choice.name, name));
  const others = found.filter((choice) => !same.includes(choice));
  const near = others.filter((choice) => hasWordFrom(choice.name.toLowerCase(), start));
  const make = canMake && same.length === 0 ? [{ tag: null, name }] : [];
  return [...same, ...near, ...make, ...others.filter((choice) => !near.includes(choice))];
}
