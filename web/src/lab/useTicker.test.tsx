import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useTicker } from './useTicker';

/** What waits for the next picture. */
let waiting: FrameRequestCallback[] = [];
let now = 0;

beforeEach(() => {
  waiting = [];
  now = 1000;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    waiting.push(callback),
  );
  vi.stubGlobal('cancelAnimationFrame', () => (waiting = []));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Draws one picture `ms` after the one before it. */
const draw = (ms: number) => {
  now += ms;
  const callbacks = waiting;
  waiting = [];
  act(() => callbacks.forEach((callback) => callback(now)));
};
/** Two seconds at 30 ticks a second, on a device that needs `ms` for a picture. */
const watch = (ms: number) => {
  const calls: number[] = [];
  renderHook(() => useTicker(true, (ticks) => calls.push(ticks), 30));
  draw(ms);
  for (let passed = 0; passed < 2000; passed += ms) draw(ms);
  return { calls, ticks: calls.reduce((sum, ticks) => sum + ticks, 0) };
};

test('a quick screen shows every tick', () => {
  const { calls, ticks } = watch(1000 / 60);
  expect(new Set(calls)).toEqual(new Set([1]));
  expect(Math.abs(ticks - 60)).toBeLessThanOrEqual(2);
});

test('a slow device takes bigger steps, not more time', () => {
  const { calls, ticks } = watch(100);
  expect(calls.length).toBeLessThan(25);
  expect(Math.abs(ticks - 60)).toBeLessThanOrEqual(3);
});

test('after a pause of the browser it goes on where it was', () => {
  const calls: number[] = [];
  renderHook(() => useTicker(true, (ticks) => calls.push(ticks), 30));
  draw(20);
  draw(60_000);
  expect(calls).toEqual([1, 15]);
});
