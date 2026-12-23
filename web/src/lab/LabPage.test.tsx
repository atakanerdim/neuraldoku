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
