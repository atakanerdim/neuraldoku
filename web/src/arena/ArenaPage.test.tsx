import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { formatGrid, parseGrid } from '../engine/grid';
import { solveUnique } from '../engine/solver';
import type { MatchMessage, MatchRequest } from './arena.worker';
import ArenaPage from './ArenaPage';
import { puzzlesOf } from './puzzleSets';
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

test('runs the puzzle just solved and reports how each solver did', () => {
  render(<ArenaPage played={{ givens: formatGrid(GIVENS), elapsed: 125_000 }} />);
  expect(screen.getByText('02:05')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Start the match' }));
  const worker = FakeWorker.last;
  expect(worker.requests).toEqual([{ run: 1, givens: GIVENS }]);

  worker.answer({ who: 'search', attempt: { grid: SOLUTION, solved: true, effort: 3, ms: 1.234 } });
  expect(card('Search').getByText('Solved in 1.2 ms')).toBeInTheDocument();
  expect(card('Search').getByText('Took back 3 wrong digits.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Solving' })).toBeDisabled();

  const stuck = SOLUTION.with(0, 0).with(1, 0);
  worker.answer({ who: 'techniques', attempt: { grid: stuck, solved: false, effort: 9, ms: 1 } });
  expect(card('Techniques').getByText('Stuck with 2 empty cells')).toBeInTheDocument();

  worker.answer({ who: 'network', attempt: null });
  expect(card('Network').getByText(/^Could not start/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Run again' })).toBeEnabled();
});

test('a wrong answer says how many cells break a rule', () => {
  render(<ArenaPage played={null} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start the match' }));
  const { givens } = FakeWorker.last.requests[0]!;
  const solution = solveUnique(parseGrid(formatGrid(givens)))!;
  const cell = givens.indexOf(0);
  const grid = solution.with(cell, (solution[cell]! % 9) + 1);
  FakeWorker.last.answer({ who: 'network', attempt: { grid, solved: false, effort: 16, ms: 900 } });
  expect(card('Network').getByText(/^Wrong: \d+ cells break a rule$/)).toBeInTheDocument();
});

test('results of an earlier run are ignored', () => {
  render(<ArenaPage played={null} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start the match' }));
  const attempt = { grid: SOLUTION, solved: true, effort: 0, ms: 5 };
  FakeWorker.last.answer({ who: 'search', attempt }, 0);
  expect(card('Search').getByText('Solving')).toBeInTheDocument();
});

test('the table shows the measured shares and the source of the published ones', () => {
  render(<ArenaPage played={null} />);
  const row = screen.getByRole('row', { name: /^Sudoku-Extreme/ });
  const { search, techniques, network } = report.results.extreme;
  const shown = within(row)
    .getAllByText(/^\d+%$/)
    .map((cell) => cell.textContent);
  expect(shown).toEqual([search, techniques, network].map(({ solved }) => `${solved}%`));
  expect(screen.getByText(/We did not measure these/)).toBeInTheDocument();
});
