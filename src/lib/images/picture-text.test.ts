import { expect, it } from 'vitest';
import { countWords, pictureOf, pictureSource, sureText } from './picture-text';

const word = (text: string, confidence = 95) => ({ text, confidence });

it('keeps the lines, and only the words that the reader is sure of', () => {
  expect(sureText([[word('Raise'), word('your'), word('pr1c~s', 40)], [word('||', 90), word('~', 99)], [word('Today', 60)]])).toBe(
    'Raise your\nToday',
  );
});

it('keeps nothing of a picture with no words', () => {
  expect(sureText([])).toBe('');
  expect(sureText([[word('—'), word('a')]])).toBe('');
});

it('counts the words of a text', () => {
  expect(countWords('Raise your\nprices 20%')).toBe(4);
  expect(countWords('')).toBe(0);
});

it('knows the picture of a text by its source', () => {
  expect(pictureOf(pictureSource(2))).toBe(2);
  expect(pictureOf('main')).toBeUndefined();
});
