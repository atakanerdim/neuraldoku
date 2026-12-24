import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GameRecord } from '../game/events';
import { memoryStore } from '../game/storage';
import { playGames } from './ml/testGames';
import TrainingPage from './TrainingPage';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const choice = (name: string) => screen.getByRole('radio', { name });
/** Where the examples come from: one of the settings. */
const source = () => screen.getByLabelText('It studies');
const exam = () => screen.getByRole('region', { name: 'Exam' });
const points = () => Number(/(\d+) of 100 points/.exec(exam().textContent)?.[1] ?? NaN);
const picture = () => screen.getByRole('img', { name: /it expects for each move/ });
/** In small pieces, because how much it studies at a time depends on what is on the screen. */
const play = (seconds: number) => {
  for (let tenth = 0; tenth < 10 * seconds; tenth++) {
    act(() => {
      vi.advanceTimersByTime(100);
    });
  }
};
/** Whatever would move really moves. */
const allowMotion = () =>
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));

async function open(games: readonly GameRecord[] = []) {
  const store = memoryStore();
  for (const game of games) await store.save(game);
  render(<TrainingPage store={store} />);
  await screen.findByRole('button', { name: 'Train it' });
}

test('it studies the player’s own moves and passes an exam on the others', async () => {
  await open(playGames(2));
  expect(screen.queryByText(/made-up player/)).not.toBeInTheDocument();
  expect(source()).toHaveDisplayValue('Your moves');
  expect(screen.getByText(/^I have never seen you play/)).toBeInTheDocument();
  expect(exam()).toHaveTextContent('moves lie face down');
  expect(points()).toBeNaN();
  click('Train it');
  expect(points()).toBeGreaterThan(90);
  expect(
    screen.getByText(/^I expect about .+ for a quick move of yours, and .+ for a tricky one\.$/),
  ).toBeInTheDocument();
  expect(button('Train it again')).toBeInTheDocument();
});

test('the tiles of very quick moves lie above the words on the axis', async () => {
  const hurried = playGames(2).map((game) => ({
    ...game,
    events: game.events.map((event) => ({ ...event, t: event.t / 20 })),
  }));
  await open(hurried);
  click('Train it');
  const words = Number(within(picture()).getByText('first digit').getAttribute('y'));
  const tiles = [...picture().querySelectorAll('g[style*="translate"]')].map((tile) =>
    Number(/, ([\d.-]+)px/.exec(tile.getAttribute('style')!)![1]),
  );
  expect(tiles.length).toBeGreaterThan(80);
  // A letter reaches up some 12 pixels, and half a tile down 5.
  expect(Math.max(...tiles)).toBeLessThan(words - 17);
});

test('someone who has not played sees it learn from a made-up player', async () => {
  await open();
  expect(screen.getByText(/so it learns from a made-up player/)).toBeInTheDocument();
  expect(source()).toHaveDisplayValue('Their moves');
  click('Train it');
  expect(points()).toBeGreaterThan(5);
});

test('with too few moves it studies made-up puzzles and says how many are missing', async () => {
  await open(playGames(1));
  expect(source()).toBeDisabled();
  expect(source()).toHaveDisplayValue('Made-up ones');
  expect(screen.getByText(/^It takes 50 moves to learn from your own games/)).toHaveTextContent(
    /so far there are 4\d\. Until then it studies made-up puzzles\.$/,
  );
});

test('the visitor can switch to made-up puzzles and back', async () => {
  await open(playGames(2));
  fireEvent.change(source(), { target: { value: 'synthetic' } });
  expect(screen.getByText(/^Every tile is a made-up puzzle/)).toBeInTheDocument();
  click('Train it');
  expect(screen.getByText(/minutes for an easy puzzle and \d+ for a hard one/)).toBeInTheDocument();
  click('Back to your moves');
  expect(screen.getByText(/^Every tile is a digit you placed/)).toBeInTheDocument();
  expect(source()).toHaveDisplayValue('Your moves');
  expect(button('Train it')).toBeInTheDocument();
});

test('too few mistakes: only the guess about mistakes needs made-up moves', async () => {
  await open(playGames(2));
  fireEvent.click(choice('Mistakes'));
  expect(screen.getByText(/^It takes 5 mistakes/)).toHaveTextContent('it studies made-up moves');
  expect(source()).toHaveDisplayValue('Made-up ones');
  fireEvent.click(choice('How long'));
  expect(source()).toHaveDisplayValue('Your moves');
});

test('with enough mistakes it learns from the player’s own', async () => {
  await open(playGames(3, { mistakeEvery: 6 }));
  fireEvent.click(choice('Mistakes'));
  expect(source()).toHaveDisplayValue('Your moves');
  click('Train it');
  expect(
    screen.getByText(/^(The riskiest of these is|I am no better than|I was better after)/),
  ).toBeInTheDocument();
});

test('giant steps blow up while the twin arrives', async () => {
  await open(playGames(2));
  click(/^Giant steps/);
  expect(screen.getByRole('heading', { name: 'Giant steps' })).toBeInTheDocument();
  // The claims hold for made-up puzzles, so these are studied even if the player has moves.
  expect(source()).toHaveDisplayValue('Made-up ones');
  expect(screen.getByText(/^Every giant step overshot/)).toBeInTheDocument();
  expect(screen.getByText(/^Help!/)).toBeInTheDocument();
  expect(exam()).toHaveTextContent(/Nothing to grade.* Its twin gets \d+ of 100 points/);
});

test('other puzzles or another source send the twin away', async () => {
  await open(playGames(2));
  const twin = () => screen.queryByText(/^the twin: /);
  for (const leave of ['Make up other puzzles', 'Back to your moves']) {
    click(/^With a run-up/);
    expect(twin()).toHaveTextContent('the twin: no momentum');
    click(leave);
    expect(twin()).not.toBeInTheDocument();
  }
});

test('after an experiment the rookie is the usual one again', async () => {
  await open(playGames(2));
  const rate = () => screen.getByLabelText('Learning rate').ariaValueText;
  const usual = rate();
  click(/^Giant steps/);
  expect(rate()).not.toBe(usual);
  // What it guesses belongs to the experiment.
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  click('Back to your moves');
  expect(rate()).toBe(usual);
  expect(choice('How long')).toBeChecked();
  expect(screen.queryByRole('heading', { name: 'Giant steps' })).not.toBeInTheDocument();
});

test('one step and one pass at a time', async () => {
  await open(playGames(2));
  const before = picture().innerHTML;
  click('One step');
  expect(picture().innerHTML).not.toBe(before);
  expect(button('Go on')).toBeInTheDocument();
  click('One pass');
  expect(points()).toBeGreaterThan(0);
  click('Start over');
  expect(picture().innerHTML).toBe(before);
  expect(button('Start over')).toBeDisabled();
});

test('it can be stopped for the exam at any time, and goes on from there', async () => {
  allowMotion();
  await open(playGames(2));
  click('Train it');
  play(1);
  expect(screen.getByText(/^Step \d+\. Each one bends my line a little\.$/)).toBeInTheDocument();
  expect(exam()).toHaveTextContent('lie face down');
  click('Stop for the exam');
  const early = points();
  expect(early).toBeGreaterThan(0);
  click('Go on');
  play(15);
  expect(points()).toBeGreaterThan(early);
  expect(button('Train it again')).toBeInTheDocument();
});

test('settings make another student, and the old one can stay as its twin', async () => {
  await open(playGames(2));
  click('Train it');
  fireEvent.click(screen.getByText('Build your own'));
  click('Keep these settings as a twin');
  fireEvent.change(screen.getByLabelText('Hidden layers'), { target: { value: '0' } });
  expect(screen.getByText('the twin: 1 layer, momentum, step 0.01')).toBeInTheDocument();
  // Without a hidden layer there is nothing to set about it.
  expect(screen.getByLabelText('Neurons per layer')).toBeDisabled();
  click('Train it');
  const table = screen.getByRole('table');
  expect(
    within(table)
      .getAllByRole('rowheader')
      .map((cell) => cell.textContent),
  ).toEqual([
    'This one',
    'Its twin (1 layer, momentum, step 0.01)',
    expect.stringMatching(/^Someone who always says [\d.]+ s$/),
  ]);
  click('Send the twin away');
  expect(screen.queryByText(/^the twin: /)).not.toBeInTheDocument();
});

test('games that cannot be read are reported, and the room still works', async () => {
  const broken = { ...memoryStore(), all: () => Promise.reject(new Error('broken')) };
  render(<TrainingPage store={broken} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be read');
  click('Train it');
  expect(points()).toBeGreaterThan(5);
});
