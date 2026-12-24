import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { EXTREME } from '../arena/puzzleSets';
import { generate } from '../engine/generator';
import { bit, candidatesOf, parseGrid } from '../engine/grid';
import { FakeWorker } from './fakeWorker';
import SolverPage from './SolverPage';

// The real one runs in a worker, and the only worker here is the stand-in for the network.
vi.mock('../game/newPuzzle', () => ({
  newPuzzle: () => Promise.resolve(generate('easy', 1)),
}));

const PUZZLE = '.9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4';
const ANSWER = parseGrid(
  '598461273731528496264397581879632145426159738153874962615943827342785619987216354',
);
const WRONG = ANSWER.with(0, 9);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const more = { solved: false, last: false };
/** The first steps stay on the board for so long. */
const FRAME = 1100;
const says = () => screen.getByRole('status');

function startThinking() {
  render(<SolverPage finished={PUZZLE} />);
  click('Watch it think');
  return FakeWorker.last;
}

test('opens with the puzzle just finished and gives it to the network', () => {
  const worker = startThinking();
  expect(worker.requests).toEqual([{ run: 1, givens: parseGrid(PUZZLE), name: 'trained' }]);
});

test('shows steps one by one even when the network is fast, and the verdict last', () => {
  const worker = startThinking();
  worker.answer(WRONG, more);
  worker.answer(ANSWER, { solved: true, last: true });
  wait(0);
  expect(screen.getByText('Step 1 of up to 16')).toBeInTheDocument();
  expect(says()).toHaveTextContent(/^My first guess, all at once\. \d+ cells break a rule\.$/);
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 9, breaks a rule$/);

  wait(FRAME);
  expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();
  expect(says()).toHaveTextContent('Solved. It took me 2 steps');
});

test('its first guess comes up even after a pause while the network was getting ready', () => {
  const worker = startThinking();
  click('Pause');
  worker.answer(WRONG, more);
  worker.answer(ANSWER, { solved: true, last: true });
  expect(says()).toHaveTextContent('Getting my network ready.');
  wait(0);
  expect(says()).toHaveTextContent(/^My first guess, all at once\. [1-9]\d* cells break a rule\.$/);
  wait(5000);
  expect(screen.getByText('Step 1 of up to 16')).toBeInTheDocument();
});

test('says so when it cannot solve the puzzle, which then goes to the player', () => {
  const worker = startThinking();
  worker.answer(WRONG, { solved: false, last: true });
  wait(0);
  expect(says()).toHaveTextContent(/^Not solved\. .* break a rule\. This one goes to you\.$/);
});

test('tries again from a random draft, and a new puzzle starts over', async () => {
  const worker = startThinking();
  worker.answer(WRONG, { solved: false, last: true });
  wait(0);
  click('Let it try again');
  const again = worker.requests.at(-1)!;
  expect(again).toMatchObject({ run: 2, givens: parseGrid(PUZZLE) });
  expect(again.draft).toEqual(expect.any(Number));
  worker.answer(WRONG, more);
  wait(0);
  expect(says()).toHaveTextContent(/^A fresh start, all at once\./);
  worker.answer(ANSWER, { solved: true, last: true });
  wait(FRAME);
  expect(says()).toHaveTextContent('Solved on try 2.');
  expect(screen.queryByRole('button', { name: 'Let it try again' })).not.toBeInTheDocument();

  click(/^Easy, solves/);
  await act(() => Promise.resolve());
  click('Watch it think');
  expect(worker.requests.at(-1)).not.toHaveProperty('draft');
});

test('says how often it changed its mind, and when it is stuck', () => {
  const worker = startThinking();
  worker.answer(WRONG, more);
  worker.answer(WRONG.with(1, 1).with(2, 1), more);
  worker.answer(WRONG.with(1, 1).with(2, 1), more);
  wait(0);
  wait(FRAME);
  expect(says()).toHaveTextContent(
    /^I changed my mind about 2 cells\. \d+ cells break a rule now\.$/,
  );
  wait(FRAME);
  expect(says()).toHaveTextContent(/^I would leave it like this, but \d+ cells break a rule\.$/);
});

test('an unsure cell shows its likely digits until the puzzle is solved', () => {
  const worker = startThinking();
  worker.answer(WRONG.with(1, 1), more, 0.6);
  wait(0);
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 9, unsure: 1, 9/);

  worker.answer(ANSWER, { solved: true, last: true }, 0.6);
  wait(FRAME);
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 5$/);
});

test('a picture in the film goes back to its step and stops there', () => {
  const worker = startThinking();
  worker.answer(WRONG, more);
  worker.answer(ANSWER, { solved: true, last: true });
  wait(0);
  wait(FRAME);
  click(/^Step 1, \d+ cells break a rule$/);
  wait(5000);
  expect(screen.getByText('Step 1 of 2')).toBeInTheDocument();
  // The later picture is still there.
  expect(
    screen.getByRole('button', { name: 'Step 2, 1 cell changed, solved' }),
  ).toBeInTheDocument();
  click('Go on');
  wait(FRAME);
  expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();
  click('Watch again');
  expect(screen.getByText('Step 1 of 2')).toBeInTheDocument();
});

test('can be retried when the network does not open', () => {
  const worker = startThinking();
  act(() => worker.onmessage?.({ data: { type: 'error' } }));
  expect(says()).toHaveTextContent('could not be opened');
  click('Watch it think');
  expect(worker.requests).toHaveLength(2);
});

test('another puzzle takes the place of this one', async () => {
  const worker = startThinking();
  worker.answer(WRONG, { solved: false, last: true });
  wait(0);
  vi.useRealTimers();
  click(/^Easy, solves\s*\d+%$/);
  expect(await screen.findByRole('button', { name: 'Watch it think' })).toBeEnabled();
  expect(says()).toHaveTextContent('Let me try this one');
  click('Watch it think');
  expect(worker.requests).toHaveLength(2);
  expect(worker.requests[1]!.givens).not.toEqual(parseGrid(PUZZLE));
});

test('offers the extreme puzzles of the arena, which are the ones it can fail', async () => {
  const worker = startThinking();
  worker.answer(ANSWER, { solved: true, last: true });
  wait(0);
  vi.useRealTimers();
  click(/^Extreme, solves\s*\d+%$/);
  fireEvent.click(await screen.findByRole('button', { name: 'Watch it think' }));
  expect(EXTREME.map(parseGrid)).toContainEqual(worker.requests[1]!.givens);
});

test('leaving the page stops the network', () => {
  const { unmount } = render(<SolverPage finished={null} />);
  click('Watch it think');
  unmount();
  expect(FakeWorker.last.terminated).toBe(true);
});

test('shows how much of the network has been downloaded, until it starts', () => {
  const worker = startThinking();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  worker.download(45);
  expect(screen.getByRole('progressbar', { name: 'Download' })).toHaveValue(45);
  worker.answer(WRONG, more);
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

test('shows the digits the network counts as possible, and where it is mistaken', () => {
  const worker = startThinking();
  const possible = candidatesOf(parseGrid(PUZZLE));
  // The first cell can hold 4, 5, 7 or 8.
  const mind = possible.with(0, bit(4) | bit(5) | bit(8) | bit(9));
  worker.answer(WRONG, more, 1, mind);
  wait(0);
  fireEvent.click(screen.getByRole('radio', { name: 'Its notes' }));
  const cells = screen.getAllByRole('gridcell');
  expect(cells[0]).toHaveAccessibleName(/possible: 4, 5, 8, wrongly possible: 9, dropped: 7$/);
  expect(cells[1]).toHaveAccessibleName(/, 9, given$/);
  const total = 9 * possible.filter((mask) => mask !== 0).length;
  expect(screen.getByText(`On this board, ${total - 2} of ${total} digits match the clues.`));

  fireEvent.click(screen.getByRole('radio', { name: 'Its answer' }));
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 9, breaks a rule$/);
});
