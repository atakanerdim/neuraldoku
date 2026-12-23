import { beforeEach, expect, test } from 'vitest';
import { addBreak, digitsLeft, loadBreaks, saveBreaks } from './breaks';

const withDigits = (count: number, network = 'new') => ({
  givens: '1'.repeat(count).padEnd(81, '.'),
  network,
});

beforeEach(() => localStorage.clear());

test('keeps the five breaks with the most digits, and those of earlier networks', () => {
  const old = withDigits(40, 'old');
  const breaks = [25, 30, 22, 31, 27, 24, 31].reduce(
    (list, count) => addBreak(list, withDigits(count)),
    [old],
  );
  expect(breaks.map(digitsLeft)).toEqual([31, 30, 27, 25, 24, 40]);
  saveBreaks(breaks);
  expect(loadBreaks()).toEqual(breaks);
});

test('ignores a stored list it cannot read', () => {
  localStorage.setItem('neuraldoku-breaks', '[{"givens":"12"},null,3]');
  expect(loadBreaks()).toEqual([]);
  localStorage.setItem('neuraldoku-breaks', 'not a list');
  expect(loadBreaks()).toEqual([]);
});
