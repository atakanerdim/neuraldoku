import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GameRecord } from '../game/events';
import { memoryStore } from '../game/storage';
import { attemptsOf } from '../predict/attempts';
import LabPage from './LabPage';
import { playGames } from './ml/testGames';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const map = (of = 'you') => screen.getByRole('region', { name: `How it got to know ${of}` });
const race = () => screen.getByRole('region', { name: 'Is there a faster way down?' });
const play = (seconds: number) => {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
};
/** Whatever would move really moves. */
const allowMotion = () =>
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));

async function open(games: readonly GameRecord[] = []) {
  const store = memoryStore();
  for (const game of games) await store.save(game);
  render(<LabPage store={store} />);
  await screen.findByRole('region', { name: 'Is there a faster way down?' });
}

test('the map is drawn from the player’s own games', async () => {
  const games = playGames(3, { mistakeEvery: 6 });
  await open(games);
  expect(screen.queryByText(/made-up player/)).not.toBeInTheDocument();
  expect(within(map()).getByRole('slider', { name: 'Games in its head' })).toHaveAttribute(
    'aria-valuetext',
    'After game 3',
  );
  // Every move is a small step or a jump.
  const [expected, misses] = within(map())
    .getAllByRole('listitem')
    .map((item) => Number(/^\d+/.exec(item.textContent)));
  expect(expected! + misses!).toBe(attemptsOf(games).length);
  expect(misses).toBeGreaterThan(0);
});

test('the slider goes back to what it knew after fewer games', async () => {
  await open(playGames(3, { mistakeEvery: 6 }));
  const guess = () => within(map()).getByRole('row', { name: /Doku’s guess/ }).textContent;
  const now = guess();
  fireEvent.change(within(map()).getByRole('slider'), { target: { value: '0' } });
  expect(within(map()).getByText('Before the first game')).toBeInTheDocument();
  expect(guess()).not.toBe(now);
  expect(map()).toHaveTextContent('0 moves went as expected');
  fireEvent.change(within(map()).getByRole('slider'), { target: { value: '3' } });
  expect(guess()).toBe(now);
});

test('what the last game changed plays by itself', async () => {
  allowMotion();
  await open(playGames(2, { mistakeEvery: 6 }));
  // First it stands where it was before that game.
  expect(within(map()).getByText('After game 1')).toBeInTheDocument();
  expect(screen.getByText('Your last game')).toBeInTheDocument();
  play(0.5);
  expect(within(map()).getByText('After game 1')).toBeInTheDocument();
  play(8);
  expect(within(map()).getByText('After game 2')).toBeInTheDocument();
  expect(screen.queryByText('Your last game')).not.toBeInTheDocument();
});

test('its games can be watched one after the other', async () => {
  allowMotion();
  await open(playGames(2, { mistakeEvery: 6 }));
  fireEvent.click(button('Watch it get to know you'));
  expect(within(map()).getByText('Before the first game')).toBeInTheDocument();
  play(1);
  expect(within(map()).getByText('After game 1')).toBeInTheDocument();
  play(20);
  expect(within(map()).getByText('After game 2')).toBeInTheDocument();
  expect(button('Watch it get to know you')).toBeInTheDocument();
});

test('someone who has not played sees a made-up player, and is told so', async () => {
  await open();
  expect(screen.getByText(/the map of a made-up player/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Play a round' })).toHaveAttribute('href', '#');
  expect(map('them')).toBeInTheDocument();
});

test('all games of the made-up player play by themselves, and can be skipped', async () => {
  allowMotion();
  await open();
  const slider = () => within(map('them')).getByRole<HTMLInputElement>('slider');
  const first = Number(slider().value);
  play(6);
  expect(Number(slider().value)).toBeGreaterThan(first);
  fireEvent.click(button('Skip to the end'));
  expect(slider().value).toBe(slider().max);
  expect(button('Watch it get to know them')).toBeInTheDocument();
});

test('unreadable games are reported, and the map of the made-up player is shown', async () => {
  const store = { ...memoryStore(), all: () => Promise.reject(new Error('unreadable')) };
  render(<LabPage store={store} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Your games could not be read');
  expect(map('them')).toBeInTheDocument();
});

test('the race names the first to arrive, and starts over when the steps change', async () => {
  allowMotion();
  await open(playGames(3, { mistakeEvery: 6 }));
  expect(within(race()).getByRole('status')).toHaveTextContent('All four start on the same spot.');
  fireEvent.click(button('Send them down'));
  play(0.5);
  expect(button(/^Step \d+, start over$/)).toBeInTheDocument();
  play(15);
  expect(within(race()).getByRole('status')).toHaveTextContent(/got there first, in \d+ steps/);
  expect(within(race()).getAllByRole('listitem')[0]).toHaveTextContent(/\d+ steps$/);
  expect(button('Send them again')).toBeInTheDocument();

  fireEvent.change(within(race()).getByRole('slider'), { target: { value: '0' } });
  expect(within(race()).getByRole('status')).toHaveTextContent('All four start on the same spot.');
});

test('without motion the race shows its end at once', async () => {
  await open(playGames(2, { mistakeEvery: 6 }));
  fireEvent.click(button('Send them down'));
  expect(within(race()).getByRole('status')).toHaveTextContent(/got there first/);
});

test('the lab leads to its other rooms', async () => {
  await open(playGames(1));
  const rooms = within(screen.getByRole('navigation', { name: 'Lab' }));
  expect(rooms.getByRole('link', { name: 'Its map of you' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // On a small screen, the rooms of the other half are behind a tab, which opens the first one.
  const tab = rooms.getByRole('link', { name: 'Solves sudoku' });
  expect(tab).toHaveAttribute('href', '#solver');
  expect(
    rooms
      .getAllByRole('link')
      .filter((link) => link !== tab)
      .map((link) => link.getAttribute('href')),
  ).toEqual(['#lab', '#models', '#training', '#solver', '#break', '#arena']);
});
