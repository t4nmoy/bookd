import { expect, it } from 'vitest';
import type { IndexState, SightState } from '@/lib/indexer/messages';
import { meaningText } from './meaning-text';

const OFF: IndexState = { model: 'off', download: null, full: false, revision: 0 };
const NONE = { pending: 0, failed: 0 };

it('says what search by meaning does, or nothing', () => {
  expect(meaningText(null, NONE)).toBeNull();
  expect(meaningText({ ...OFF, model: 'ready' }, { pending: 0, failed: 3 })).toBeNull();
  expect(meaningText({ ...OFF, model: 'loading', download: 0.4 }, { pending: 12, failed: 0 })).toBe(
    'Search by meaning: downloading the model (110 MB), 40%.',
  );
  expect(meaningText({ ...OFF, model: 'loading', download: 1 }, { pending: 12, failed: 0 })).toBe(
    'Search by meaning: reading your bookmarks, 12 left.',
  );
  expect(meaningText({ ...OFF, model: 'ready' }, { pending: 1_240, failed: 0 })).toBe(
    'Search by meaning: reading your bookmarks, 1,240 left.',
  );
  expect(meaningText(null, { pending: 1, failed: 0 })).toBe('Search by meaning: reading your bookmarks, 1 left.');
  expect(meaningText({ ...OFF, model: 'error' }, { pending: 5, failed: 0 })).toBe(
    'Search by meaning is not ready: Bookd could not load its model. Bookd tries again when you open this page. Search by words still works.',
  );
  expect(meaningText({ ...OFF, model: 'ready', full: true }, { pending: 5, failed: 0 })).toBe(
    'Search by meaning stopped: the disk is full. Search by words still works.',
  );
});

it('says how many bookmarks wait for the text in their pictures, after the posts are read', () => {
  const ready: IndexState = { ...OFF, model: 'ready' };
  expect(meaningText(ready, NONE, 1_240)).toBe('Reading the text in your pictures, 1,240 bookmarks left.');
  expect(meaningText(ready, NONE, 1)).toBe('Reading the text in your pictures, 1 bookmark left.');
  expect(meaningText(ready, { pending: 3, failed: 0 }, 1_240)).toBe('Search by meaning: reading your bookmarks, 3 left.');
  expect(meaningText({ ...ready, noPictures: true }, NONE, 1_240)).toBe(
    'X gives no pictures now, so the text in the pictures of 1,240 bookmarks waits. Bookd tries again when you open this page.',
  );
  expect(meaningText({ ...ready, noPictures: true }, NONE, 0)).toBeNull();
});

it('says what the search in pictures does, after the posts and before the texts of pictures', () => {
  const withSight = (sight: Partial<SightState>, more: Partial<IndexState> = {}): IndexState => ({
    ...OFF,
    model: 'ready',
    sight: { model: 'ready', download: null, left: 0, ...sight },
    ...more,
  });
  expect(meaningText(withSight({ model: 'loading', download: 0.4 }), NONE, 12)).toBe(
    'What pictures show: downloading the model (154 MB), 40%.',
  );
  expect(meaningText(withSight({ model: 'loading' }), NONE)).toBeNull();
  expect(meaningText(withSight({ left: 1_240 }), NONE, 12)).toBe('What pictures show: looking at your pictures, 1,240 left.');
  expect(meaningText(withSight({ left: 5 }), { pending: 3, failed: 0 })).toBe('Search by meaning: reading your bookmarks, 3 left.');
  expect(meaningText(withSight({}), NONE, 1)).toBe('Reading the text in your pictures, 1 bookmark left.');
  expect(meaningText(withSight({ model: 'error' }), { pending: 3, failed: 0 })).toBe(
    '"What pictures show" is not ready: Bookd could not load its model. Bookd tries again when you open this page. The other ways of search still work.',
  );
});
