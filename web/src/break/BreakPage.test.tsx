import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { formatGrid } from '../engine/grid';
import { solveUnique } from '../engine/solver';
import { FakeWorker } from '../solver/fakeWorker';
import { NETWORK_ID } from '../solver/network';
import { loadBreaks, saveBreaks } from './breaks';
import BreakPage from './BreakPage';
import { checkPuzzle } from './puzzle';

const PUZZLE = '.9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => vi.unstubAllGlobals());

const onPlay = vi.fn();
const open = (inGame = false) => render(<BreakPage inGame={inGame} onPlay={onPlay} />);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const cells = () => screen.getAllByRole('gridcell');
const digitsLeft = () =>
  Number(/^\d+/.exec(screen.getByText(/digits left$/, { selector: 'figcaption' }).textContent)![0]);
const status = () => screen.getByRole('status');

/** The network answers the last question, rightly or with one wrong cell. */
function answer(right: boolean) {
  const { givens } = FakeWorker.last.requests.at(-1)!;
  const solution = solveUnique(givens)!;
  const empty = givens.indexOf(0);
  const digits = right ? solution : solution.with(empty, (solution[empty]! % 9) + 1);
  FakeWorker.last.answer(digits, { solved: right, last: true });
}

test('a pressed digit goes and comes back', () => {
  open();
  const before = digitsLeft();
  const cell = cells().find((c) => /, \d$/.test(c.getAttribute('aria-label')!))!;
  const name = cell.getAttribute('aria-label')!;
  fireEvent.click(cell);
  expect(cell).toHaveAccessibleName(/empty$/);
  expect(digitsLeft()).toBe(before - 1);
  fireEvent.click(cell);
  expect(cell).toHaveAccessibleName(name);
});

test('a digit that keeps the answer unique cannot go', () => {
  open();
  for (let i = 0; i < 20; i++) click(/^Take 3 away/);
  expect(status()).toHaveTextContent(/^Every digit left has to stay/);
  const before = digitsLeft();
  const cell = cells().find((c) => /, \d$/.test(c.getAttribute('aria-label')!))!;
  fireEvent.click(cell);
  expect(cell).toHaveAccessibleName(/, \d, has to stay$/);
  expect(digitsLeft()).toBe(before);
});

test('a solved puzzle counts as an attempt, not as a break', () => {
  open();
  click('Ask Doku');
  answer(true);
  expect(status()).toHaveTextContent('Solved at first sight');
  const attempts = screen.getByRole('list', { name: 'Your attempts on this puzzle' });
  expect(attempts).toHaveTextContent(`${digitsLeft()} digits left: solved in 1 step`);
  expect(loadBreaks()).toEqual([]);
});

test('a wrong answer is a break: it is shown, kept, and can be played', () => {
  open();
  const left = digitsLeft();
  click('Ask Doku');
  const { givens } = FakeWorker.last.requests[0]!;
  answer(false);
  expect(status()).toHaveTextContent(`You broke it with ${left} digits left.`);
  expect(screen.getByText(`Your best break: ${left} digits left`)).toBeInTheDocument();
  expect(cells().some((c) => /breaks a rule/.test(c.getAttribute('aria-label')!))).toBe(true);
  expect(loadBreaks()).toEqual([{ givens: formatGrid(givens), network: NETWORK_ID }]);

  click('Play it yourself');
  expect(onPlay).toHaveBeenCalledWith(
    expect.objectContaining({ givens, solution: solveUnique(givens) }),
    NETWORK_ID,
  );
  click('Back to the puzzle');
  expect(screen.getByRole('grid', { name: 'Your puzzle' })).toBeInTheDocument();
});

test('while it thinks, the board shows what it thinks and cannot be changed', () => {
  open();
  click('Ask Doku');
  const { givens } = FakeWorker.last.requests[0]!;
  FakeWorker.last.answer(solveUnique(givens)!.with(givens.indexOf(0), 1), {
    solved: false,
    last: false,
  });
  expect(screen.getByRole('grid', { name: 'The network’s answer so far' })).toBeInTheDocument();
  expect(status()).toHaveTextContent('Step 1 of up to 16.');
  expect(screen.getByRole('button', { name: 'Doku is thinking' })).toBeDisabled();
});

test('says that playing ends the current game', () => {
  open(true);
  click('Ask Doku');
  answer(false);
  expect(screen.getByRole('button', { name: 'Leave your game and play this' })).toBeInTheDocument();
});

test('a break of an earlier network is not the best break, but can be tried again', () => {
  saveBreaks([{ givens: PUZZLE, network: 'earlier.onnx' }]);
  open();
  expect(screen.getByText(/^No break yet/)).toBeInTheDocument();
  click(/Try it on the new network$/);
  click('Ask Doku');
  expect(formatGrid(FakeWorker.last.requests[0]!.givens)).toBe(PUZZLE);
  answer(false);
  const list = screen.getByRole('region', { name: 'Your breaks' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  click('Clear this list');
  expect(loadBreaks()).toEqual([]);
});

test('the visitor can bring a puzzle; a bad one is refused with the reason', async () => {
  open();
  const field = screen.getByLabelText(/^81 cells/);
  const bring = async (text: string) => {
    fireEvent.change(field, { target: { value: text } });
    click('Use this puzzle');
    await act(async () => {
      FakeWorker.last.onmessage?.({ data: checkPuzzle(text) as never });
      await Promise.resolve();
    });
  };
  await bring(PUZZLE.slice(1));
  expect(await screen.findByRole('alert')).toHaveTextContent('this has 80');
  await bring(PUZZLE);
  await vi.waitFor(() => expect(digitsLeft()).toBe(27));
});

test('arrow keys move between cells', () => {
  open();
  fireEvent.focus(cells()[0]!);
  fireEvent.keyDown(cells()[0]!, { key: 'ArrowUp' });
  expect(cells()[72]).toHaveFocus();
});
