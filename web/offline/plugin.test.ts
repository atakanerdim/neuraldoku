import { expect, test } from 'vitest';
import { offline } from './plugin';

test('the service worker is made for the site, not for modules built by the scripts', () => {
  const { apply } = offline();
  if (typeof apply !== 'function') throw new Error('Expected a function');
  const env = { command: 'build', mode: 'production' } as const;
  expect(apply({}, env)).toBe(true);
  expect(apply({ build: { ssr: 'src/arena/measure.ts' } }, env)).toBe(false);
  expect(apply({}, { ...env, command: 'serve' })).toBe(false);
});
