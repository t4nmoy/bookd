import { expect, it } from 'vitest';
import type { Tag } from '@/lib/model';
import { tagChoices } from './tag-choices';

const tags: Tag[] = ['AI', 'AI tools', 'Cartoon', 'Fine art', 'Next.js'].map((name) => ({ id: `id of ${name}`, name }));
const shown = (typed: string, canMake = true) => tagChoices(tags, typed, canMake).map(({ tag, name }) => (tag ? name : `+ ${name}`));

it('shows every tag while nothing is typed', () => {
  expect(shown('')).toEqual(['AI', 'AI tools', 'Cartoon', 'Fine art', 'Next.js']);
  expect(shown('   ')).toHaveLength(5);
});

it('puts a new tag after the tags with such a word, and before the tags that only contain the letters', () => {
  expect(shown('art')).toEqual(['Fine art', '+ art', 'Cartoon']);
  expect(shown('JS')).toEqual(['Next.js', '+ JS']);
  expect(shown('rust')).toEqual(['+ rust']);
});

it('puts the tag with exactly this name first, and makes no second one', () => {
  expect(shown('ai')).toEqual(['AI', 'AI tools']);
  expect(shown('  fine   ART ')).toEqual(['Fine art']);
});

it('makes no tag where the caller takes none', () => {
  expect(shown('art', false)).toEqual(['Fine art', 'Cartoon']);
  expect(shown('rust', false)).toEqual([]);
});
