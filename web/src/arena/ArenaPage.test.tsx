import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { formatGrid, parseGrid } from '../engine/grid';
import { solveUnique } from '../engine/solver';
import type { MatchMessage, MatchRequest } from './arena.worker';
import ArenaPage from './ArenaPage';
import { EXTREME, PUZZLE_SETS, puzzlesOf } from './puzzleSets';
import report from './results.json';

const GIVENS = puzzlesOf('easy', 1)[0]!;
const SOLUTION = solveUnique(GIVENS)!;

class FakeWorker {
  static last: FakeWorker;
  onmessage: ((event: { data: MatchMessage }) => void) | null = null;
  requests: MatchRequest[] = [];
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(request: MatchRequest) {
    this.requests.push(request);
  }
  terminate() {}
  answer(message: Omit<MatchMessage, 'run'>, run = this.requests.at(-1)!.run) {
    act(() => this.onmessage?.({ data: { run, ...message } }));
  }
}

beforeEach(() => vi.stubGlobal('Worker', FakeWorker));
afterEach(() => vi.unstubAllGlobals());

const card = (name: string) => within(screen.getByRole('region', { name }));
const start = () => fireEvent.click(screen.getByRole('button', { name: 'Start the match' }));

test('runs the puzzle just solved and reports how each solver did', () => {
  render(<ArenaPage played={{ givens: formatGrid(GIVENS), elapsed: 125_000 }} />);
  expect(card('You').getByText('Solved in 02:05')).toBeInTheDocument();
  start();
  const worker = FakeWorker.last;
  expect(worker.requests).toEqual([{ run: 1, givens: GIVENS }]);

  worker.answer({ who: 'search', attempt: { grid: SOLUTION, solved: true, effort: 3, ms: 1.234 } });
  expect(card('Brute force').getByText('Solved in 1.2 ms')).toBeInTheDocument();
  expect(card('Brute force').getByText('Took back 3 wrong digits.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Solving' })).toBeDisabled();

  const stuck = SOLUTION.with(0, 0).with(1, 0);
  worker.answer({ who: 'techniques', attempt: { grid: stuck, solved: false, effort: 9, ms: 1 } });
  expect(card('Rulebook').getByText('Stuck with 2 empty cells')).toBeInTheDocument();

  worker.answer({ who: 'network', attempt: null });
  expect(card('Doku').getByText(/^Could not start/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Run it again' })).toBeEnabled();
  expect(screen.getByRole('status')).toHaveTextContent(/^The match is over/);
});

test('without a solved puzzle the player is not in it', () => {
  render(<ArenaPage played={null} />);
  expect(screen.queryByRole('region', { name: 'You' })).toBeNull();
});

test('a wrong answer says how many cells break a rule', () => {
  render(<ArenaPage played={null} />);
  start();
  const { givens } = FakeWorker.last.requests[0]!;
  const solution = solveUnique(parseGrid(formatGrid(givens)))!;
  const cell = givens.indexOf(0);
  const grid = solution.with(cell, (solution[cell]! % 9) + 1);
  FakeWorker.last.answer({ who: 'network', attempt: { grid, solved: false, effort: 16, ms: 900 } });
  expect(card('Doku').getByText(/^Wrong: \d+ cells break a rule$/)).toBeInTheDocument();
});

test('results of an earlier run are ignored', () => {
  render(<ArenaPage played={null} />);
  start();
  const attempt = { grid: SOLUTION, solved: true, effort: 0, ms: 5 };
  FakeWorker.last.answer({ who: 'search', attempt }, 0);
  expect(card('Brute force').getByText('Solving')).toBeInTheDocument();
});

test('another match gets a new puzzle and starts by itself', async () => {
  render(<ArenaPage played={{ givens: formatGrid(GIVENS), elapsed: 125_000 }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Extreme' }));
  await waitFor(() => expect(FakeWorker.last.requests).toHaveLength(1));
  const puzzle = formatGrid(FakeWorker.last.requests[0]!.givens);
  expect(EXTREME).toContain(puzzle);
  // It is no longer the puzzle that the player solved.
  expect(screen.queryByRole('region', { name: 'You' })).toBeNull();
});

test('the tables show the measured shares and the source of the published ones', () => {
  render(<ArenaPage played={null} />);
  const table = within(screen.getByRole('table', { name: 'Who solves what?' }));
  expect(table.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
    'Easy',
    'Easy+',
    'Medium',
    'Hard',
    'Expert',
    'Extreme',
  ]);
  const shares = (name: RegExp) =>
    within(table.getByRole('row', { name }))
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
  expect(shares(/^Doku/)).toEqual(
    PUZZLE_SETS.map((set) => `${report.results[set].network.solved}%`),
  );
  expect(shares(/^Rulebook/).at(-1)).toBe(`${report.results.extreme.techniques.solved}%`);
  expect(screen.getByText(/We did not measure the language models/)).toBeInTheDocument();

  const models = within(screen.getByRole('table', { name: 'And the big language models?' }));
  expect(models.getByRole('row', { name: /^Doku/ })).toHaveTextContent(
    `Doku${report.results.extreme.network.solved}%free`,
  );
});
