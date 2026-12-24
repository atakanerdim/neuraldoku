import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { generate } from '../engine/generator';
import type { Technique } from '../engine/techniques';
import type { GameEvent, GameRecord } from '../game/events';
import { newRecord } from '../game/state';
import { memoryStore } from '../game/storage';
import { MOVES } from '../ui/words';
import { playGames } from './ml/testGames';
import ModelsPage from './ModelsPage';
import { OWN_RESULTS } from './playerModels';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const pick = (group: HTMLElement, name: string | RegExp) =>
  fireEvent.click(within(group).getByRole('radio', { name }));
const contest = () => screen.getByRole('region', { name: /knows .* best\?/ });
const eyes = () => screen.getByRole('region', { name: /^What .* expected of/ });
const playground = () => screen.getByRole('region', { name: 'Change their minds' });
const inside = () => screen.getByRole('region', { name: /^Inside/ });
const tries = () =>
  within(playground()).getByRole('slider', { name: 'Tries they have seen' }).ariaValueText;
const play = (seconds: number) => {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
};

async function open(games: readonly GameRecord[] = []) {
  const store = memoryStore();
  for (const game of games) await store.save(game);
  render(<ModelsPage store={store} />);
  await screen.findByRole('region', { name: 'Change their minds' });
}

/** One finished game with one try per outcome. */
function tryGame(technique: Technique, outcomes: readonly boolean[]): GameRecord {
  const puzzle = generate('easy', 1);
  const empty = puzzle.givens.flatMap((digit, cell) => (digit === 0 ? [cell] : []));
  const events = outcomes.map((correct, i): GameEvent => {
    const cell = empty[i]!;
    const digit = puzzle.solution[cell]!;
    return {
      t: (i + 1) * 10_000,
      type: 'place',
      cell,
      digit: correct ? digit : (digit % 9) + 1,
      correct,
      technique,
    };
  });
  return { ...newRecord(puzzle, { id: 'a', player: 'p', startedAt: new Date(0) }), events };
}

test('what a model expected comes from the player’s own games and changes with the model', async () => {
  // Sleeper always says 70% for naked pairs; the player succeeds 4 times in 20.
  await open([
    tryGame(
      'naked-pair',
      Array.from({ length: 20 }, (_, i) => i % 5 === 0),
    ),
  ]);
  const row = () =>
    within(eyes())
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes(MOVES['naked-pair'].name));
  expect(eyes()).toHaveAccessibleName('What Scout expected of you');
  pick(contest(), /Sleeper/);
  expect(eyes()).toHaveAccessibleName('What Sleeper expected of you');
  // For Binomial(20, 0.7) the 95% range is 10–18 successes.
  expect(row()).toHaveTextContent('It expected 50 to 90%, you got 20% of 20 moves');
  expect(row()).toHaveTextContent('It expected too much');
});

test('the four are compared once there are enough moves to compare them on', async () => {
  await open([tryGame('hidden-single', [true, false, true])]);
  expect(contest()).toHaveTextContent(
    'They get a score once there are 50 moves. So far there are 3.',
  );
  expect(contest()).not.toHaveTextContent(/\d%/);
});

test('with enough moves, the best one comes first and is named', async () => {
  await open(playGames(3, { mistakeEvery: 6 }));
  const minds = within(contest()).getAllByRole('radio');
  const scores = minds.map((radio) =>
    Number(/([\d.]+)%/.exec(radio.closest('label')!.textContent)![1]),
  );
  expect(scores).toEqual(scores.toSorted((a, b) => b - a));
  const [best] = ['Scout', 'Detective', 'Goldfish', 'Sleeper'].filter((name) =>
    minds[0]!.closest('label')!.textContent.includes(name),
  );
  expect(contest()).toHaveTextContent(new RegExp(`${best} (knows you best so far|leads)`));
});

const trust = () => screen.getByRole('region', { name: 'Whom does Doku listen to?' });
const share = (name: string) =>
  Number(new RegExp(`(\\d+)% ${name}`).exec(trust().textContent)?.[1] ?? NaN);

test('whoever was right about the player gets more say in the vote', async () => {
  // Eight misses in a row: Scout changes its mind the slowest, so it is wrong the longest.
  await open([
    tryGame(
      'hidden-single',
      Array.from({ length: 8 }, () => false),
    ),
  ]);
  expect(share('Scout')).toBeLessThan(80);
  expect(Math.max(share('Detective'), share('Goldfish'))).toBeGreaterThan(10);
  expect(trust()).toHaveTextContent(/(Detective|Goldfish) has gained the most/);
  expect(trust()).toHaveTextContent('80% for Scout, 10% for Detective, 10% for Goldfish');
  // Too few moves to say how well anybody does.
  expect(trust()).not.toHaveTextContent('Together they score');
});

test('the vote is compared with Scout alone once there are enough moves', async () => {
  await open(playGames(3, { mistakeEvery: 6 }));
  expect(trust()).toHaveTextContent(
    /Together they score [\d.]+%; Scout alone would score [\d.]+%\./,
  );
});

test('someone who has not played reads about a made-up player', async () => {
  await open();
  expect(screen.getByText(/this is about a made-up player/)).toBeInTheDocument();
  expect(contest()).toHaveAccessibleName('Who knows the example player best?');
});

test('unreadable games are reported', async () => {
  const store = { ...memoryStore(), all: () => Promise.reject(new Error('unreadable')) };
  render(<ModelsPage store={store} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Your games could not be read');
});

test('one slip: all four take the same miss, and the one it moves most is named', async () => {
  await open(playGames(1));
  click('One slip');
  expect(within(playground()).getByRole('radio', { name: 'All four' })).toBeChecked();
  expect(playground()).toHaveTextContent('It moves Goldfish the most: from 80% to 36%.');
  // After many right ones in a row, one more is no news.
  for (let i = 0; i < 30; i++) click('Next try: right');
  expect(playground()).toHaveTextContent('was right. It hardly moves any of them.');
});

/** A row of the table: with the visitor's settings, and with the game's. */
const row = (name: RegExp) =>
  within(within(inside()).getAllByRole('table')[0]!)
    .getByRole('row', { name })
    .querySelectorAll('td');
const values = (name: RegExp) => [...row(name)].map((cell) => cell.textContent);

test('a slider moves only the visitor’s estimate, and can be put back', async () => {
  await open(playGames(1));
  click('Lucky guess');
  const [yours, game] = values(/^The move is known/);
  expect(yours).not.toBe(game);
  click('Back to the game’s settings');
  expect(values(/^The move is known/)).toEqual([game, game]);
  fireEvent.change(within(inside()).getByLabelText('Learn'), { target: { value: '0' } });
  expect(values(/^The move is known/)).toEqual(['<1%', game]);
  fireEvent.change(within(playground()).getByLabelText('Kind of move'), {
    target: { value: 'x-wing' },
  });
  const [afterwards, inGame] = values(/^The move is known/);
  expect(afterwards).toBe(inGame);
});

test('the visitor decides how the next try goes', async () => {
  await open(playGames(1));
  click('One slip');
  pick(playground(), 'Goldfish');
  click('Next try: missed');
  expect(tries()).toBe('After try 10 of 10');
  expect(within(playground()).getByText(/it was a miss\. All it keeps/)).toBeInTheDocument();
  expect(values(/^The next try goes right/)).toEqual(['36%', '36%']);
  // Going back and choosing again replaces what was to come.
  fireEvent.change(within(playground()).getByRole('slider', { name: 'Tries they have seen' }), {
    target: { value: '4' },
  });
  click('Next try: right');
  expect(tries()).toBe('After try 5 of 5');
  expect(values(/^The next try goes right/)).toEqual(['80%', '80%']);
});

test('the tries play one by one from the start', async () => {
  await open(playGames(1));
  click('One slip');
  click('Play');
  expect(tries()).toBe('Before the first try');
  play(1);
  expect(tries()).toMatch(/^After try [23] of 9$/);
  play(4);
  expect(tries()).toBe('After try 9 of 9');
  expect(within(playground()).getByRole('button', { name: 'Play' })).toBeEnabled();
});

test('it opens on the player’s own tries, and says when they are made up', async () => {
  await open(playGames(3, { mistakeEvery: 6 }));
  expect(playground()).toHaveTextContent(`Your latest ${OWN_RESULTS} tries with only spots.`);
  click('Next try: missed');
  expect(playground()).toHaveTextContent(
    `Your latest ${OWN_RESULTS} tries with only spots, then 1 of your choice.`,
  );
  // No made-up game has needed a swordfish, so the page says that these are not the player's.
  fireEvent.change(within(playground()).getByLabelText('Kind of move'), {
    target: { value: 'swordfish' },
  });
  expect(playground()).toHaveTextContent('These tries are made up.');
  fireEvent.change(within(playground()).getByLabelText('Kind of move'), {
    target: { value: 'hidden-single' },
  });
  click('Use your own tries');
  expect(playground()).toHaveTextContent(/Your latest \d+ tries/);
});
