import { act, render, screen, waitFor, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';
import { dailyRequest, dateKey } from './daily/daily';
import { generate } from './engine/generator';
import { solveUnique } from './engine/solver';
import { newRecord } from './game/state';
import { memoryStore } from './game/storage';
import type { GameStore } from './game/storage';
import { FakeWorker } from './solver/fakeWorker';
import { NETWORK_ID } from './solver/network';

let store: GameStore;

beforeEach(() => {
  window.location.hash = '';
  localStorage.clear();
  store = { ...memoryStore(), persistent: true };
});

afterEach(() => void vi.useRealTimers());

const open = async () => render(<App store={store} games={await store.all()} />);
const key = (code: string, init = {}) =>
  fireEvent.keyDown(window, { code, key: code.replace('Digit', ''), ...init });
const cells = () => screen.getAllByRole('gridcell');

async function startEasy() {
  fireEvent.click(screen.getByRole('button', { name: /^Easy(?!\+)/ }));
  await screen.findByRole('grid');
  return (await store.all()).at(-1)!;
}

async function solveByKeyboard() {
  const { puzzle } = (await store.all()).at(-1)!;
  [...puzzle.givens].forEach((given, cell) => {
    if (given !== '.') return;
    fireEvent.click(cells()[cell]!);
    key(`Digit${puzzle.solution[cell]}`);
  });
}

test('a game played entirely by keyboard ends on the result screen', async () => {
  await open();
  await startEasy();
  await solveByKeyboard();

  expect(screen.getByRole('heading', { name: 'Solved' })).toBeInTheDocument();
  const [record] = await store.all();
  expect(record!.events.at(-1)?.type).toBe('complete');
  expect(record!.version).toMatch(/^\d+\.\d+\.\d+(\+[0-9a-f]+)?$/);
});

test('a game shows a forecast of its time, and afterwards whether it was right', async () => {
  await open();
  const { forecast } = await startEasy();
  expect(forecast).toMatchObject({ games: 0, sameLevel: 0 });
  const note = () => screen.getByText(/^Forecast/);
  expect(note()).toHaveTextContent(`about ${forecast!.expected / 60_000} min, likely`);
  expect(note()).toHaveTextContent('It does not know you yet.');
  await solveByKeyboard();

  const result = screen.getByRole('region', { name: 'Time forecast' });
  expect(result).toHaveTextContent('The time forecast was wrong: you were faster');
  expect(result).toHaveTextContent('it guessed for a new player');
  const again = screen.getByRole('button', { name: 'New easy game' });
  expect(again).toHaveFocus();

  fireEvent.click(again);
  await waitFor(() => expect(note()).toHaveTextContent(/^Forecast for you/));
  const next = (await store.all()).at(-1)!.forecast!;
  expect(next).toMatchObject({ games: 1, sameLevel: 1 });
  expect(next.expected).toBeLessThan(forecast!.expected);
});

test('focus goes to the board when the control in use disappears', async () => {
  await open();
  const press = (name: string | RegExp) => {
    const button = screen.getAllByRole('button', { name }).at(-1)!;
    button.focus();
    fireEvent.click(button);
  };
  const onBoard = () => expect(document.activeElement).toHaveAttribute('role', 'gridcell');
  press(/^Easy(?!\+)/);
  await screen.findByRole('grid');
  onBoard();
  press('Pause');
  press('Resume');
  onBoard();

  press('Hint');
  press('Why?');
  press('Back');
  expect(screen.getByRole('button', { name: 'Why?' })).toHaveFocus();
  press('Close');
  onBoard();
  press('Hint');
  press('Why?');
  press('Show the digit');
  press(/^Place/);
  onBoard();
});

test('every screen has its own page title', async () => {
  await open();
  expect(document.title).toBe('Neuraldoku');
  for (const [hash, title] of [
    ['#records', 'Records – Neuraldoku'],
    ['#profile', 'Profile – Neuraldoku'],
    ['', 'Neuraldoku'],
  ] as const) {
    window.location.hash = hash;
    await waitFor(() => expect(document.title).toBe(title));
  }
});

test('the home page leads to the code and the technical report', async () => {
  await open();
  const repository = 'https://github.com/atakanerdim/neuraldoku';
  expect(screen.getByRole('link', { name: /^Code/ })).toHaveAttribute('href', repository);
  expect(screen.getByRole('link', { name: /^Technical report/ })).toHaveAttribute(
    'href',
    `${repository}/blob/main/docs/technical-report.md`,
  );
});

test('note mode and Shift tell notes from digits', async () => {
  await open();
  const { puzzle } = await startEasy();
  const cell = puzzle.givens.indexOf('.');
  fireEvent.click(cells()[cell]!);
  key('Digit4', { shiftKey: true });
  key('KeyN', { key: 'n' });
  key('Digit7');
  expect(cells()[cell]).toHaveAccessibleName(/empty, notes 4, 7/);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(cells()[cell]).toHaveAccessibleName(/empty, notes 4$/);
});

test('a key held down counts once', async () => {
  await open();
  const { puzzle } = await startEasy();
  const cell = puzzle.givens.indexOf('.');
  fireEvent.click(cells()[cell]!);
  const hold = (code: string, init = {}) =>
    [false, true, true].forEach((repeat) => key(code, { ...init, repeat }));

  hold('KeyN', { key: 'n' });
  hold('Digit4');
  expect(cells()[cell]).toHaveAccessibleName(/empty, notes 4$/);
  hold('KeyN', { key: 'n' });
  hold(`Digit${puzzle.solution[cell]}`);
  expect((await store.all())[0]!.events.map(({ type }) => type)).toEqual(['note', 'place']);
});

test('a hint reveals its place, then the reason, then the digit, and places it on request', async () => {
  await open();
  const { puzzle } = await startEasy();
  fireEvent.click(screen.getByRole('button', { name: 'Hint' }));
  const hint = screen.getByRole('region', { name: 'Hint' });
  const press = (name: string | RegExp) =>
    fireEvent.click(within(hint).getByRole('button', { name }));
  const target = () => screen.getByRole('gridcell', { name: /hint pattern/ });

  // Neither the cell nor the panel gives the digit away; a note does not close the hint.
  expect(target()).toHaveAccessibleName(/empty, hint pattern$/);
  fireEvent.click(target());
  key('Digit4', { shiftKey: true });
  key('Digit4', { shiftKey: true });
  press('Why?');
  expect(hint).toHaveTextContent(/fits only here|Only one is left/);
  expect(target()).toHaveAccessibleName(/empty, hint pattern$/);
  expect(within(hint).queryByRole('button', { name: /^Place/ })).toBeNull();
  // The Hint button goes on with the open hint.
  fireEvent.click(screen.getByRole('button', { name: 'Hint' }));
  press('Back');
  press('Show the digit');
  press(/^Place \d$/);

  const events = (await store.all())[0]!.events;
  expect(events.map((e) => e.type)).toEqual(['hint', 'note', 'note', 'reveal', 'reveal', 'place']);
  expect(events[5]).toMatchObject({ correct: true });
  const placed = events[5] as { cell: number };
  expect(cells()[placed.cell]).toHaveAccessibleName(
    new RegExp(`, ${puzzle.solution[placed.cell]}$`),
  );
});

test('a long silence brings a hint offer; it can be declined or accepted', async () => {
  await open();
  const { puzzle } = await startEasy();
  const offer = () => screen.queryByRole('region', { name: 'Hint offer' });
  const wait = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
  const cell = puzzle.givens.indexOf('.');
  // Remount the screen so that its clock runs on fake time.
  window.location.hash = '#records';
  await screen.findByRole('table');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  window.location.hash = '#game';
  fireEvent.click((await screen.findAllByRole('button', { name: 'Resume' }))[0]!);

  wait(10);
  expect(offer()).toBeNull();
  wait(140);
  fireEvent.click(within(offer()!).getByRole('button', { name: 'No, thanks' }));
  expect(offer()).toBeNull();
  wait(300);
  expect(offer()).toBeNull();

  fireEvent.click(cells()[cell]!);
  key(`Digit${puzzle.solution[cell]}`);
  wait(300);
  fireEvent.click(within(offer()!).getByRole('button', { name: 'Show a hint' }));
  expect(offer()).toBeNull();
  expect(screen.getByRole('region', { name: 'Hint' })).toBeInTheDocument();
  wait(300);

  const types = (await store.all())[0]!.events.map((e) => e.type);
  expect(types.filter((t) => t !== 'pause' && t !== 'resume')).toEqual([
    'offer',
    'decline',
    'place',
    'offer',
    'hint',
  ]);
});

test('a digit placed after an offer does not bring the offer straight back', async () => {
  await open();
  const { puzzle } = await startEasy();
  const offer = () => screen.queryByRole('region', { name: 'Hint offer' });
  const wait = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
  window.location.hash = '#records';
  await screen.findByRole('table');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  window.location.hash = '#game';
  fireEvent.click((await screen.findAllByRole('button', { name: 'Resume' }))[0]!);
  // Pausing mid-second puts the once-a-second check out of step with the game's own seconds.
  wait(0.5);
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Resume' })[0]!);

  wait(200);
  expect(offer()).toBeInTheDocument();
  wait(0.7);
  const cell = puzzle.givens.indexOf('.');
  fireEvent.click(cells()[cell]!);
  key(`Digit${puzzle.solution[cell]}`);
  for (let second = 0; second < 5; second++) {
    wait(1);
    expect(offer()).toBeNull();
  }
});

test('an unfinished game survives a reload; a new game marks it unfinished', async () => {
  const first = await open();
  const { id } = await startEasy();
  first.unmount();
  window.location.hash = '';

  await open();
  expect(screen.getByRole('region', { name: 'Current game' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Easy(?!\+)/ }));
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Leave it and start' }));
  await screen.findByRole('grid');

  const [old, current] = (await store.all()).sort((a) => (a.id === id ? -1 : 1));
  expect(old!.events.at(-1)?.type).toBe('abandon');
  expect(current!.events).toEqual([]);
});

test('records are listed, and deleted after confirmation', async () => {
  await open();
  await startEasy();
  window.location.hash = '#records';
  expect(await screen.findByRole('cell', { name: 'Easy' })).toBeInTheDocument();
  const remove = screen.getByRole('button', { name: 'Delete records' });
  remove.focus();
  fireEvent.click(remove);
  expect(await store.all()).toHaveLength(1);
  // The question neither drops keyboard focus nor puts it on the button that deletes.
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Permanently delete 1 record' }));
  await waitFor(() => expect(screen.getByText(/No records yet/)).toBeInTheDocument());
  expect(await store.all()).toEqual([]);
});

test('"Pick for me" lets the model choose; the basis is recorded and shown', async () => {
  await open();
  fireEvent.change(screen.getByRole('slider', { name: /Target success/ }), {
    target: { value: '0.9' },
  });
  expect(screen.getByText('Target success: 90%')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Pick for me' }));
  await screen.findByRole('grid', {}, { timeout: 20_000 });

  const { puzzle, choice } = (await store.all())[0]!;
  expect(puzzle.level).toBe('easy');
  expect(choice).toMatchObject({ model: 'vote', target: 0.9, technique: 'hidden-single' });
  expect(choice!.chance).toBeCloseTo(0.9, 10);

  [...puzzle.givens].forEach((given, cell) => {
    if (given !== '.') return;
    fireEvent.click(cells()[cell]!);
    key(`Digit${puzzle.solution[cell]}`);
  });
  expect(screen.getByText(/Hardest technique for you.*Hidden single/)).toHaveTextContent('90%');
  expect(screen.getByRole('button', { name: 'Pick another for me' })).toHaveClass('primary');
}, 30_000);

test('the fifth "Pick for me" game tries a technique the player has not met, and says so', async () => {
  const choice = { model: 'elo', target: 0.85, technique: 'hidden-single', chance: 0.9 } as const;
  for (let game = 0; game < 4; game++) {
    const puzzle = generate('easy', game);
    const about = { id: `${game}`, player: 'me', startedAt: new Date(game), choice };
    await store.save({ ...newRecord(puzzle, about), events: [{ t: 0, type: 'abandon' }] });
  }
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Pick for me' }));
  await screen.findByRole('grid', {}, { timeout: 20_000 });

  const { trying } = (await store.all()).at(-1)!.choice!;
  expect(trying).toContain('hidden-single');
  expect(screen.getByText(/^New to you in this puzzle/)).toHaveTextContent('Hidden single');
  await solveByKeyboard();
  expect(screen.getByText(/picked to try something new to you: Hidden single/)).toBeInTheDocument();
}, 30_000);

test('a race shows the ghost, keeps its game apart and ends with the outcome', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: /^Race a ghost/ }));
  await screen.findByRole('grid', undefined, { timeout: 20_000 });
  const { puzzle, race, choice } = (await store.all())[0]!;
  expect(race!.ghost.at(-1)!.type).toBe('complete');
  expect(race).toMatchObject({ slowness: 2, moves: 0 });
  expect(choice).toBeDefined();

  const strip = screen.getByRole('region', { name: 'Race' });
  const empty = [...puzzle.givens].flatMap((given, cell) => (given === '.' ? [cell] : []));
  expect(strip).toHaveTextContent(`You0 of ${empty.length}Ghost0 of ${empty.length}`);
  for (const cell of empty) {
    fireEvent.click(cells()[cell]!);
    key(`Digit${puzzle.solution[cell]}`);
    if (cell === empty[0]) expect(strip).toHaveTextContent(`You1 of ${empty.length}`);
  }

  const result = screen.getByRole('region', { name: 'Race result' });
  expect(result).toHaveTextContent(/You beat the ghost by/);
  expect(result).toHaveTextContent('The ghost is a model, not a person');
  expect(result).toHaveTextContent('no games of yours to go by');
  expect(screen.getByRole('button', { name: 'Race again' })).toBeInTheDocument();
}, 30_000);

test('the daily puzzle is logged with its date, ends in a card and is played once', async () => {
  const today = dateKey(new Date());
  await open();
  fireEvent.click(screen.getByRole('button', { name: /^Daily/ }));
  await screen.findByRole('grid', {}, { timeout: 20_000 });
  const { puzzle, daily } = (await store.all())[0]!;
  expect(daily).toBe(today);
  expect(puzzle).toMatchObject(dailyRequest(today));

  // Going home and choosing it again goes on with the same game, without asking about leaving it.
  window.location.hash = '';
  fireEvent.click(await screen.findByRole('button', { name: /^Daily/ }));
  fireEvent.click((await screen.findAllByRole('button', { name: 'Resume' }))[0]!);
  [...puzzle.givens].forEach((given, cell) => {
    if (given !== '.') return;
    fireEvent.click(cells()[cell]!);
    key(`Digit${puzzle.solution[cell]}`);
  });
  expect(await screen.findByRole('img', { name: /daily puzzle/ })).toBeInTheDocument();

  window.location.hash = '';
  fireEvent.click(await screen.findByRole('button', { name: /^Daily.*solved/ }));
  expect(await screen.findByRole('heading', { name: 'Daily puzzle' })).toBeInTheDocument();
  // jsdom has no clipboard, so the text is offered for copying by hand.
  fireEvent.click(await screen.findByRole('button', { name: 'Copy as text' }));
  expect(await screen.findByRole<HTMLTextAreaElement>('textbox')).toHaveTextContent(
    /0 hints, 0 mistakes/,
  );
  expect(await store.all()).toHaveLength(1);
}, 30_000);

test('a puzzle that broke the network becomes a game, and its record says so', async () => {
  vi.stubGlobal('Worker', FakeWorker);
  window.location.hash = '#break';
  await open();
  expect(screen.getByRole('link', { name: 'Solver' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(await screen.findByRole('button', { name: 'Ask the network' }));
  const { givens } = FakeWorker.last.requests[0]!;
  FakeWorker.last.answer(
    givens.map((digit) => digit || 1),
    { solved: false, last: true },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Play it yourself' }));
  expect(await screen.findByRole('heading', { name: 'Broke the AI, easy' })).toBeInTheDocument();
  vi.unstubAllGlobals();

  fireEvent.click(cells()[givens.indexOf(0)]!);
  key(`Digit${solveUnique(givens)![givens.indexOf(0)]}`);
  const [record] = await store.all();
  expect(record!.broke).toBe(NETWORK_ID);
  expect(record!.events[0]).toMatchObject({ type: 'place', correct: true });
});
