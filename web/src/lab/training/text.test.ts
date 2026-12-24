import { expect, test } from 'vitest';
import { spell } from './text';

test.each([
  [0.5, '0.5 s'],
  [4.96, '5 s'],
  [8.13, '8.1 s'],
  [31.4, '31 s'],
  [59.6, '1 min'],
  [131, '2 min 10 s'],
  [180, '3 min'],
  [754, '12 min'],
  [3600, '1 h'],
  [Infinity, 'forever'],
])('%d seconds are said as “%s”', (seconds, text) => {
  expect(spell(seconds)).toBe(text);
});
