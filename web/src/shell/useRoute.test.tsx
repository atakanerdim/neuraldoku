import { act, render, renderHook, screen } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { lazyPage } from './lazyPage';
import { PATIENCE } from './swap';
import { useRoute } from './useRoute';

beforeEach(() => void (window.location.hash = ''));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (document as Partial<Document>).startViewTransition;
});

/** Pages whose code comes when the test says so. */
function open() {
  const arrive: Record<string, () => void> = {};
  const page = (hash: string) => ({
    download: () => new Promise<void>((resolve) => (arrive[hash] = resolve)),
  });
  const pages = { '#lab': page('#lab'), '#arena': page('#arena') };
  const { result } = renderHook(() => useRoute(pages));
  return {
    arrive: (hash: string) =>
      act(async () => {
        arrive[hash]!();
        await Promise.resolve();
      }),
    route: () => result.current[0],
    go: (...to: Parameters<(typeof result.current)[1]>) => act(() => result.current[1](...to)),
  };
}

/** What a link does. */
const press = (hash: string) =>
  act(async () => {
    const changed = new Promise((resolve) =>
      window.addEventListener('hashchange', resolve, { once: true }),
    );
    window.location.hash = hash;
    await changed;
  });

test('the old page stays until the code of the new one is there', async () => {
  const { arrive, route } = open();
  await press('#lab');
  expect(route()).toBe('');
  await arrive('#lab');
  expect(route()).toBe('#lab');
});

test('a slow download does not hold the old page for long', async () => {
  const { route } = open();
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  await press('#lab');
  await act(() => vi.advanceTimersByTimeAsync(PATIENCE - 1));
  expect(route()).toBe('');
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(route()).toBe('#lab');
});

test('of two pages opened one after the other, only the second one is shown', async () => {
  const { arrive, route } = open();
  await press('#lab');
  await press('#arena');
  await arrive('#lab');
  expect(route()).toBe('');
  await arrive('#arena');
  expect(route()).toBe('#arena');
});

test('the Back button does not wait', async () => {
  const { route } = open();
  vi.spyOn(window.history, 'state', 'get').mockReturnValue({ id: 'seen' });
  await press('#lab');
  expect(route()).toBe('#lab');
});

test('Back is not overtaken by the page that was about to open', async () => {
  const { arrive, route } = open();
  let change = () => undefined as unknown;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  // The browser first takes a picture of the old page, and only then asks for the new one.
  Object.assign(document, {
    startViewTransition: (update: () => unknown) => {
      change = update;
      return { ready: Promise.resolve(), skipTransition: () => undefined };
    },
  });
  await press('#lab');
  await arrive('#lab');
  vi.spyOn(window.history, 'state', 'get').mockReturnValue({ id: 'seen' });
  await press('');
  await act(async () => void (await change()));
  expect(route()).toBe('');
});

test('what belongs to a page changes together with it', () => {
  const { go, route } = open();
  const change = vi.fn();
  go('#game', change);
  expect(route()).toBe('#game');
  expect(window.location.hash).toBe('#game');
  expect(change).toHaveBeenCalledOnce();
});

test('a page opens at once when its code is there', async () => {
  const Page = lazyPage(() =>
    Promise.resolve({ default: ({ who }: { who: string }) => <p>{who}</p> }),
  );
  await Page.download();
  // Without waiting for anything after the first drawing.
  render(<Page who="Doku" />);
  expect(screen.getByText('Doku')).toBeInTheDocument();
});

test('a page whose code does not come says what to do', async () => {
  vi.spyOn(console, 'warn').mockReturnValue();
  const Page = lazyPage<object>(() => Promise.reject(new Error('offline')));
  await Page.download();
  render(<Page />);
  expect(screen.getByRole('alert')).toHaveTextContent('Check your connection');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
});

test('an address that changes while the first page is being drawn is not missed', async () => {
  // The event of the change before this test.
  await new Promise((resolve) => setTimeout(resolve));
  const { result } = renderHook(() => {
    // Before the page listens, so that no event tells it.
    useLayoutEffect(() => window.history.replaceState(null, '', '#records'), []);
    return useRoute({});
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, PATIENCE + 50)));
  expect(result.current[0]).toBe('#records');
});
