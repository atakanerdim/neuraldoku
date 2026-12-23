import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GameRecord } from '../game/events';
import { memoryStore } from '../game/storage';
import LabPage from './LabPage';
import { playGames } from './ml/testGames';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (region: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(region).getByLabelText(label), { target: { value } });
const training = () => screen.getByRole('region', { name: /Train your own model/ });
const race = () => screen.getByRole('region', { name: /bottom of the valley/ });
const models = () => screen.getByRole('region', { name: /get to know you/ });
const play = (seconds: number) => {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
};

async function open(games: readonly GameRecord[] = []) {
  const store = memoryStore();
  for (const game of games) await store.save(game);
  render(<LabPage store={store} />);
  await screen.findByRole('region', { name: /Train your own model/ });
}

test('a new player sees generated data and how many moves are missing', async () => {
  await open();
  expect(screen.getByText(/^Generated examples, not your games/)).toHaveTextContent(
    'once there are 50 moves; so far there are 0.',
  );
  expect(within(training()).getByLabelText('Data')).toBeDisabled();
  expect(within(training()).getByLabelText('Data')).toHaveValue('synthetic');
  click('1 epoch');
  expect(within(training()).getByText('1 / 200')).toBeInTheDocument();
});

test('a player with enough moves trains on them, and can switch to generated data', async () => {
  await open(playGames(2));
  expect(screen.getByText(/^Your own games: your latest \d+ moves, from 2 games/)).toBeVisible();
  expect(training()).not.toHaveTextContent('hidden true rule');
  expect(within(training()).getByLabelText('Noise in the data')).toBeDisabled();
  click('Train');
  play(8);
  expect(within(training()).getByText('200 / 200')).toBeInTheDocument();
  choose(training(), 'Data', 'synthetic');
  expect(screen.getByText(/^Generated examples, not your games\.$/)).toBeInTheDocument();
  expect(training()).toHaveTextContent('hidden true rule');
});

test('too few mistakes: only the mistake task falls back to generated data', async () => {
  await open(playGames(2));
  choose(training(), 'Task', 'classification');
  expect(screen.getByText(/^Generated examples/)).toHaveTextContent('5 mistakes');
  choose(training(), 'Task', 'regression');
  expect(screen.getByText(/^Your own games/)).toBeInTheDocument();
});

test('with enough mistakes, the mistake task uses the player’s moves', async () => {
  await open(playGames(3, { mistakeEvery: 6 }));
  choose(training(), 'Task', 'classification');
  expect(screen.getByText(/^Your own games/)).toBeInTheDocument();
});

test('a ready-made experiment runs on generated data even if the player has moves', async () => {
  await open(playGames(2));
  click('Step too far');
  expect(screen.getByText(/^Generated examples, not your games\.$/)).toBeInTheDocument();
  play(8);
  expect(screen.getByRole('status')).toHaveTextContent('Training blew up');
});

test('unreadable records are reported and the lab still works', async () => {
  render(<LabPage store={{ ...memoryStore(), all: () => Promise.reject(new Error('broken')) }} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be read');
  expect(within(training()).getByLabelText('Data')).toHaveValue('synthetic');
});

test('the step buttons advance by one batch and one epoch', async () => {
  await open();
  click('1 batch');
  expect(within(training()).getByText('0 / 200')).toBeInTheDocument();
  click('1 epoch');
  expect(within(training()).getByText('1 / 200')).toBeInTheDocument();
});

test('training plays, pauses and restarts when a setting changes', async () => {
  await open();
  click('Train');
  play(1);
  click('Pause');
  expect(within(training()).queryByText('0 / 200')).not.toBeInTheDocument();
  choose(training(), 'Optimizer', 'sgd');
  expect(within(training()).getByText('0 / 200')).toBeInTheDocument();
  expect(within(training()).getByLabelText(/^Momentum/)).toBeDisabled();
});

test('the learning rate experiment blows up and says why', async () => {
  await open();
  click('Step too far');
  play(8);
  expect(screen.getByRole('status')).toHaveTextContent('Training blew up');
  expect(screen.getByText(/pinned: learning rate 0.1/)).toBeInTheDocument();
});

test('changing the data removes the pinned run', async () => {
  await open();
  click('Gain momentum');
  expect(screen.getByText(/pinned:/)).toBeInTheDocument();
  click(/New data/);
  expect(screen.queryByText(/pinned:/)).not.toBeInTheDocument();
});

test('the race finishes; a learning rate above the limit shows a warning', async () => {
  await open();
  click('Start the race');
  play(15);
  expect(within(race()).getByText('Step 300 / 300')).toBeInTheDocument();
  expect(within(race()).queryByText(/above the limit/)).not.toBeInTheDocument();
  fireEvent.change(within(race()).getByLabelText(/Learning rate/), { target: { value: '9' } });
  expect(within(race()).getByText(/above the limit/)).toBeInTheDocument();
});

/** A row of the summary table: with the visitor's settings, and with the game's. */
const row = (name: RegExp) =>
  within(within(models()).getByRole('row', { name }))
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

test('player models: a slider moves only the visitor’s estimate, and can be put back', async () => {
  await open();
  click('Lucky guess');
  const [yours, game] = row(/^You know the technique/);
  expect(yours).not.toBe(game);
  click('Back to the game’s settings');
  expect(row(/^You know the technique/)).toEqual([game, game]);
  fireEvent.change(within(models()).getByLabelText('Learn'), { target: { value: '0' } });
  const [changed, same] = row(/^You know the technique/);
  expect(same).toBe(game);
  expect(changed).toBe('<1%');
  choose(models(), 'Technique', 'x-wing');
  const [afterwards, inGame] = row(/^You know the technique/);
  expect(afterwards).toBe(inGame);
});

test('player models: the visitor decides what happens next', async () => {
  await open();
  click('Markov chain');
  click('Next: miss');
  expect(within(models()).getByText(/it was a miss\. All it keeps/)).toBeInTheDocument();
  expect(row(/^Success on the next try/)).toEqual(['36%', '36%']);
  // Going back and choosing again replaces what was to come.
  click('1 back');
  click('Next: right');
  expect(row(/^Success on the next try/)).toEqual(['80%', '80%']);
  expect(within(models()).getByText('After 9 of 9 attempts')).toBeInTheDocument();
});

test('player models: the results play one by one from the start', async () => {
  await open();
  click('Elo');
  click('Play from the start');
  expect(within(models()).getByText(/^Before the first try/)).toBeInTheDocument();
  play(1);
  expect(within(models()).getByText(/^After [23] of 8 attempts$/)).toBeInTheDocument();
  play(4);
  expect(within(models()).getByText('After 8 of 8 attempts')).toBeInTheDocument();
  expect(within(models()).getByRole('button', { name: 'Play from the start' })).toBeEnabled();
});

test('player models: opens on the player’s own results', async () => {
  await open(playGames(3, { mistakeEvery: 6 }));
  // Nothing to choose: with a miss in the records, the section opens on them.
  expect(within(models()).getByText(/^Your own results: your latest 40/)).toBeInTheDocument();
  expect(within(models()).getByText('After 40 of 40 attempts')).toBeInTheDocument();
  expect(within(models()).getByRole('button', { name: 'Next: right' })).toBeDisabled();
  // No made-up game has needed a swordfish, so the lab says that these are not the player's.
  choose(models(), 'Technique', 'swordfish');
  expect(within(models()).getByText(/^Made-up results, not yours/)).toBeInTheDocument();
  choose(models(), 'Technique', 'hidden-single');
  choose(models(), 'Results', 'own');
  expect(within(models()).getByText(/^Your own results/)).toBeInTheDocument();
});
