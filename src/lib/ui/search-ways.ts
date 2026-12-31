import { type SearchIn, searchInItem } from './settings';

export interface SearchWay {
  way: keyof SearchIn;
  name: string;
  does: string;
  // What turning it on costs while the browser does not have the files of the model.
  cost?: string;
}

export const SEARCH_WAYS: SearchWay[] = [
  { way: 'postWords', name: 'Words in the post', does: 'Also its author, links and your note' },
  { way: 'pictureText', name: 'Text in pictures', does: 'Words inside a screenshot or a slide' },
  // Checked with TEXT_MODEL: another model needs another example.
  { way: 'meaning', name: 'Similar meaning', does: '"cheap flights" finds "low-cost airlines"' },
  { way: 'pictureMeaning', name: 'What pictures show', does: '"a red car" finds photos of red cars', cost: 'Downloads 154 MB, once' },
];

// Of the ways that are on at the start. "What pictures show" is not one of them: it needs a download.
export const waysOff = (value: SearchIn) => SEARCH_WAYS.filter(({ way }) => searchInItem.fallback[way] && !value[way]);

export const withWaysOn = (value: SearchIn): SearchIn => ({
  ...value,
  ...Object.fromEntries(waysOff(value).map(({ way }) => [way, true])),
});
