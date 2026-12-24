import { afterEach, expect, test, vi } from 'vitest';
import { HASTE, PATIENCE, swap } from './swap';

type Moving = Partial<Pick<Document, 'startViewTransition'>>;

/**
 * A browser that can move from page to page, and a player who likes motion. It asks for the new
 * page after its picture of the old one, which takes `ms`, or at once if it is not to move.
 */
function motion(ms = 0) {
  let changed: Promise<void> | undefined;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  (document as Moving).startViewTransition = (change) => {
    let skipTransition = () => undefined as void;
    const asked = new Promise<void>((resolve) => {
      skipTransition = resolve;
      if (ms) setTimeout(resolve, ms);
      else resolve();
    });
    changed = asked.then(change as () => Promise<void>);
    const ready = Promise.reject(new Error('hidden'));
    return { ready, skipTransition } as unknown as ViewTransition;
  };
  return () => changed;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (document as Moving).startViewTransition;
  document.body.innerHTML = '';
});

test('without motion, the page changes at once', () => {
  const moved = motion();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const change = vi.fn();
  swap(change);
  expect(change).toHaveBeenCalledOnce();
  expect(moved()).toBeUndefined();
});

test('the old page stays until the new one has read the games, but not for long', async () => {
  vi.useFakeTimers();
  const moved = motion();
  swap(() => void (document.body.innerHTML = '<main aria-busy="true"></main>'));
  const done = vi.fn();
  void moved()!.then(done);

  await vi.advanceTimersByTimeAsync(100);
  expect(done).not.toHaveBeenCalled();
  document.querySelector('main')!.setAttribute('aria-busy', 'false');
  await vi.advanceTimersByTimeAsync(10);
  expect(done).toHaveBeenCalledOnce();

  swap(() => void (document.body.innerHTML = ''));
  const given = vi.fn();
  void moved()!.then(given);
  await vi.advanceTimersByTimeAsync(PATIENCE - 20);
  expect(given).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(40);
  expect(given).toHaveBeenCalledOnce();
});

test('a device that is busy gets the new page without the motion', async () => {
  vi.useFakeTimers();
  motion(5000);
  const change = vi.fn();
  swap(change);
  await vi.advanceTimersByTimeAsync(HASTE - 10);
  expect(change).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20);
  expect(change).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(5000);
  expect(change).toHaveBeenCalledOnce();
});
