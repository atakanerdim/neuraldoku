import { act, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { generate } from '../engine/generator';
import { TECHNIQUES } from '../engine/techniques';
import type { Chances } from '../engine/choose';
import type { GameRecord } from '../game/events';
import { newRecord, replay } from '../game/state';
import { memoryStore } from '../game/storage';
import { playGhost } from '../predict/ghost';
import { lessonOf, notesOf } from '../predict/lesson';
import { useTurning } from './Cards';
import { End } from './End';
import { MOVES } from './words';

/** A finished game of someone who gets every kind of move right with the given chance. */
function gameOf(chance: number, seed: number): GameRecord {
  const chances = Object.fromEntries(TECHNIQUES.map(({ id }) => [id, chance])) as Chances;
  const startedAt = new Date(seed * 86_400_000);
  const record = newRecord(generate('medium', seed), { id: `${seed}`, player: 'me', startedAt });
  const events = playGhost(record, { pace: { slowness: 1, moves: 0 }, chances }, seed);
  return { ...record, events };
}

/** Doku knows a player who is hardly ever wrong; then comes a round full of slips. */
const past = [1, 2, 3].map((seed) => gameOf(0.97, seed));
const record = gameOf(0.8, 4);
const lesson = lessonOf(past, record);

const open = () =>
  render(
    <End record={record} state={replay(record)} past={[...past, record]} store={store}>
      <p>The next round</p>
    </End>,
  );
const store = { ...memoryStore(), persistent: true };
const bubble = () => screen.getByRole('status').textContent;

beforeEach(() => void (window.location.hash = '#game'));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('the notes say what the round changed, and own up to a round worse than expected', () => {
  open();
  const { calls, right } = lesson;
  expect(calls.length - right).toBeGreaterThan(3);
  expect(bubble()).toContain(`I was right about ${right} of your ${calls.length} moves.`);

  const notes = within(screen.getByRole('region', { name: 'What I wrote down about you' }));
  const items = notes.getAllByRole('listitem');
  notesOf(lesson)
    .slice(0, 3)
    .forEach(({ technique, moves, successes, expected, luck }, i) => {
      expect(items[i]).toHaveTextContent(MOVES[technique].name);
      if (!/^You missed \d/.test(items[i]!.querySelector('p:last-child')!.textContent)) return;
      const words =
        successes < expected - 1.5 * luck ? 'more than I expected' : 'about as many as I expected';
      expect(items[i]).toHaveTextContent(`You missed ${moves - successes} of ${moves}, ${words}`);
    });
});

/** Whatever would move really moves. */
const allowMotion = () =>
  vi
    .spyOn(window, 'matchMedia')
    .mockImplementation(
      () => Object.assign(new EventTarget(), { matches: false }) as MediaQueryList,
    );

test('while the cards turn over, Doku talks about the latest surprise until the next one', () => {
  allowMotion();
  vi.useFakeTimers();
  open();
  const heard = [bubble()];
  for (let i = 0; i < 2000 && !bubble().startsWith('I was right'); i++) {
    act(() => void vi.advanceTimersByTime(20));
    if (bubble() !== heard.at(-1)) heard.push(bubble());
  }
  expect(heard[0]).toMatch(/^You took /);
  expect(heard.at(-1)).toMatch(/^I was right about /);
  const kinds = lesson.calls
    .filter(({ surprise }) => surprise)
    .map(({ technique }) => MOVES[technique].name);
  const between = heard.slice(1, -1).map((words) => words.split('. '));
  expect(new Set(between.map(([kind]) => kind))).toEqual(new Set(kinds));
  for (const [, words] of between) expect(words).toMatch(/^I (was sure|thought) you would/);
});

test('a slow device turns several cards at a time, but every surprise by itself', () => {
  allowMotion();
  vi.useFakeTimers();
  const { calls } = lesson;
  const steps: number[] = [];
  renderHook(() => {
    const { turned } = useTurning(calls);
    if (turned !== steps.at(-1)) {
      steps.push(turned);
      // So long takes a picture here.
      vi.advanceTimersByTime(200);
    }
  });
  for (let i = 0; i < 2000 && steps.at(-1)! < calls.length; i++)
    act(() => void vi.advanceTimersByTime(10));
  expect(steps.at(-1)).toBe(calls.length);
  expect(steps.length).toBeLessThan(0.7 * calls.length);
  const surprises = calls.flatMap(({ surprise }, i) => (surprise ? [i + 1] : []));
  expect(steps).toEqual(expect.arrayContaining(surprises));
});

test('the card of the day is drawn once, however many cards turn over meanwhile', async () => {
  allowMotion();
  vi.useFakeTimers();
  const pictures = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const daily = { ...record, daily: '2026-01-05' };
  render(
    <End record={daily} state={replay(daily)} past={[...past, daily]} store={store}>
      <p>The next round</p>
    </End>,
  );
  for (let i = 0; i < 40; i++) await act(() => vi.advanceTimersByTimeAsync(50));
  expect(pictures).toHaveBeenCalledTimes(1);
});
