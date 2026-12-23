import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bit, candidatesOf, parseGrid } from '../engine/grid';
import { FakeWorker } from './fakeWorker';
import SolverPage from './SolverPage';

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

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const more = { solved: false, last: false };

function startThinking() {
  render(<SolverPage finished={PUZZLE} />);
  click('Start thinking');
  return FakeWorker.last;
}

test('opens with the puzzle just finished and gives it to the network', () => {
  const worker = startThinking();
  expect(worker.requests).toEqual([{ run: 1, givens: parseGrid(PUZZLE) }]);
});

test('shows steps one by one even when the network is fast, and the verdict last', () => {
  const worker = startThinking();
  worker.answer(WRONG, more);
  worker.answer(ANSWER, { solved: true, last: true });
  wait(0);
  expect(screen.getByText(/^Step 1/)).toBeInTheDocument();
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 9, breaks a rule$/);

  wait(900);
  expect(screen.getByText(/^Step 2/)).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Solved: the answer at step 2');
});

test('says so when it cannot solve the puzzle', () => {
  const worker = startThinking();
  worker.answer(WRONG, { solved: false, last: true });
  wait(0);
  expect(screen.getByRole('status')).toHaveTextContent(/^Not solved: .* still break a rule/);
});

test('an unsure cell shows its likely digits until the puzzle is solved', () => {
  const worker = startThinking();
  worker.answer(WRONG.with(1, 1), more, 0.6);
  wait(0);
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 9, unsure: 1, 9/);

  worker.answer(ANSWER, { solved: true, last: true }, 0.6);
  wait(900);
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 5$/);
});

test('the slider goes back to an earlier step and stops playback', () => {
  const worker = startThinking();
  worker.answer(WRONG, more);
  worker.answer(ANSWER, { solved: true, last: true });
  wait(0);
  wait(900);
  fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
  wait(5000);
  expect(screen.getByText(/^Step 1/)).toBeInTheDocument();
  click('Resume');
  wait(900);
  expect(screen.getByText(/^Step 2/)).toBeInTheDocument();
});

test('can be retried when the network does not open', () => {
  const worker = startThinking();
  act(() => worker.onmessage?.({ data: { type: 'error' } }));
  expect(screen.getByRole('status')).toHaveTextContent('could not be opened');
  click('Start thinking');
  expect(worker.requests).toHaveLength(2);
});

test('leaving the page stops the network', () => {
  const { unmount } = render(<SolverPage finished={null} />);
  click('Start thinking');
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
  click('Its pencil marks');
  const cells = screen.getAllByRole('gridcell');
  expect(cells[0]).toHaveAccessibleName(/possible: 4, 5, 8, wrongly possible: 9, dropped: 7$/);
  expect(cells[1]).toHaveAccessibleName(/, 9, given$/);
  const total = 9 * possible.filter((mask) => mask !== 0).length;
  expect(screen.getByText(`On this board, ${total - 2} of ${total} digits match the clues.`));

  click('Its answer');
  expect(screen.getAllByRole('gridcell')[0]).toHaveAccessibleName(/, 9, breaks a rule$/);
});
