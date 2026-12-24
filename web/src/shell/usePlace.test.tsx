import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { usePlace } from './usePlace';

/** jsdom has no layout, so the window here is as tall as it likes. */
function scroll(y: number) {
  vi.stubGlobal('scrollY', y);
  window.dispatchEvent(new Event('scroll'));
}

beforeEach(() => {
  window.history.pushState(null, '');
  document.body.innerHTML = '<main></main>';
  vi.stubGlobal('scrollTo', (_: number, y: number) => scroll(y));
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const open = (screen: string, hook = usePlace) => renderHook(hook, { initialProps: screen });

/** What a link does before the app shows the new page: to `#`, the browser scrolls up at once. */
const press = () => {
  window.history.pushState(null, '');
  scroll(0);
};

const back = () =>
  act(async () => {
    const there = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    );
    window.history.back();
    await there;
  });

test('a new page opens at its top, an old one where it was left', async () => {
  const { rerender } = open('');
  scroll(400);
  press();
  rerender('#lab');
  expect(window.scrollY).toBe(0);
  scroll(1500);
  press();
  rerender('');
  expect(window.scrollY).toBe(0);

  await back();
  rerender('#lab');
  expect(window.scrollY).toBe(1500);
  await back();
  rerender('');
  expect(window.scrollY).toBe(400);
});

test('two screens at the same address do not share a place', () => {
  const { rerender } = open('#game');
  rerender('#end-1');
  scroll(900);
  rerender('#game');
  expect(window.scrollY).toBe(0);
  rerender('#end-2');
  expect(window.scrollY).toBe(0);
});

test('a page that still reads the games gets the room for its old place', async () => {
  const { rerender } = open('#lab');
  scroll(1500);
  press();
  rerender('');
  await back();
  document.body.innerHTML = '<main aria-busy="true"></main>';
  rerender('#lab');
  expect(document.body.style.minHeight).toBe(`${1500 + window.innerHeight}px`);
  document.querySelector('main')!.setAttribute('aria-busy', 'false');
  await vi.waitFor(() => expect(document.body.style.minHeight).toBe(''));
});

test('a reload returns to the same place', async () => {
  const { unmount } = open('#lab');
  scroll(700);
  window.dispatchEvent(new Event('pagehide'));
  unmount();
  scroll(0);
  vi.resetModules();
  const reloaded = await import('./usePlace');
  open('#lab', reloaded.usePlace);
  expect(window.scrollY).toBe(700);
});
