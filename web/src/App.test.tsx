import { act, render, screen, waitFor, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';
import { dailyRequest, dateKey } from './daily/daily';
import { generate } from './engine/generator';
import { CELLS, clash, DIGITS, formatGrid, parseGrid, sees } from './engine/grid';
import { solveUnique } from './engine/solver';
import { newRecord } from './game/state';
import { memoryStore } from './game/storage';
import type { GameStore } from './game/storage';
import { FakeWorker } from './solver/fakeWorker';
import { NETWORK_ID } from './solver/network';
import { formatMinutes, formatTime } from './ui/labels';
import { hasAlready, MOVES } from './ui/words';

let store: GameStore;

beforeEach(() => {
  window.location.hash = '';
  localStorage.clear();
  store = { ...memoryStore(), persistent: true };
});

afterEach(() => void vi.useRealTimers());

const open = () => act(async () => render(<App store={store} games={await store.all()} />));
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

/** The title of the end screen; nobody in these tests is slower than the forecast. */
const endOfRound = () => screen.findByRole('heading', { name: /^You beat Doku by/ });
const part = (name: string | RegExp) => screen.getByRole('region', { name });

test('a game played entirely by keyboard ends on the result screen', async () => {
  await open();
  await startEasy();
  await solveByKeyboard();

  const heading = await endOfRound();
  // The focus moves a moment after the heading has appeared.
  await waitFor(() => expect(heading).toHaveFocus());
  const [record] = await store.all();
  expect(record!.events.at(-1)?.type).toBe('complete');
  expect(record!.version).toMatch(/^\d+\.\d+\.\d+(\+[0-9a-f]+)?$/);
});

test('Doku guesses the time of every game, and learns from how long it took', async () => {
  await open();
  const { forecast, puzzle } = await startEasy();
  expect(forecast).toMatchObject({ games: 0, sameLevel: 0 });
  const left = [...puzzle.givens].filter((given) => given === '.').length;
  const clock = formatTime(forecast!.expected);
  expect(screen.getByText(`I say ${formatMinutes(forecast!.expected)}.`)).toBeInTheDocument();
  expect(part('You and Doku')).toHaveTextContent(`Doku0 of ${left}${clock}`);
  await solveByKeyboard();

  await endOfRound();
  expect(
    screen.getByRole('img', { name: /^Digits over time\. You had all \d+ after 00:0\d; Doku/ }),
  ).toHaveAccessibleName(new RegExp(`Doku’s time was ${clock}\\.$`));
  // The next round is on the same page, and it has learned from this one.
  const slip = part('Round 2');
  await waitFor(() => expect(slip).toHaveTextContent('is my guess for you.'));
  fireEvent.click(within(slip).getByRole('button', { name: 'Play round 2' }));
  await screen.findByRole('grid');
  const next = (await store.all()).at(-1)!.forecast!;
  expect(next.games).toBe(1);
  expect(next.expected).toBeLessThan(forecast!.expected);
}, 30_000);

test('a digit taken back leaves Doku with its first words', async () => {
  await open();
  const { forecast, puzzle } = await startEasy();
  const greeting = `I say ${formatMinutes(forecast!.expected)}.`;
  const cell = puzzle.givens.indexOf('.');
  fireEvent.click(cells()[cell]!);
  key(`Digit${puzzle.solution[cell]}`);
  expect(screen.queryByText(greeting)).not.toBeInTheDocument();
  key('Backspace');
  expect(screen.getByText(greeting)).toBeInTheDocument();
});

test('Doku says which rule a digit breaks, and notices what else the player does', async () => {
  await open();
  const { puzzle } = await startEasy();
  const givens = parseGrid(puzzle.givens);
  const put = (cell: number, digit: number) => {
    fireEvent.click(cells()[cell]!);
    key(`Digit${digit}`);
  };
  const [first, ...others] = CELLS.filter((cell) => givens[cell] === 0);
  put(first!, Number(puzzle.solution[first!]));

  // A cell whose digits are wrong in both ways: some break a rule, one does not.
  const quiet = (cell: number) =>
    DIGITS.find((d) => d !== Number(puzzle.solution[cell]) && !clash(givens, cell, d));
  const cell = others.find((c) => !sees(first!, c) && quiet(c))!;
  const loud = DIGITS.find((d) => clash(givens, cell, d))!;
  put(cell, loud);
  const { kind } = clash(givens, cell, loud)!;
  expect(screen.getByText(`Hey, ${hasAlready(kind, loud)}`)).toBeInTheDocument();
  key('Backspace');
  expect(screen.getByText('Changed your mind?')).toBeInTheDocument();

  // The other kind of mistake stays a secret until a hint is asked for.
  put(cell, quiet(cell)!);
  expect(screen.queryByText(/already|mind/)).toBeNull();

  // After a break, what it said to the last digit is old news.
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  expect(screen.getByText('Wake me when you are back.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Go on' }));
  expect(screen.getByText('There you are. Your move.')).toBeInTheDocument();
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
  press('Go on');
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
    ['#records', 'Your games – Neuraldoku'],
    ['#profile', 'You – Neuraldoku'],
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

test('a hint marks the wrong digits until they are gone, and never a digit of the puzzle', async () => {
  await open();
  const { puzzle } = await startEasy();
  const { givens, solution } = puzzle;
  const free = [...givens].flatMap((given, cell) => (given === '.' ? [cell] : []));
  const put = (cell: number, digit: string) => {
    fireEvent.click(cells()[cell]!);
    key(`Digit${digit}`);
  };
  const named = (name: RegExp) =>
    screen.queryAllByRole('gridcell', { name }).map((cell) => Number(cell.dataset.cell));

  // Two digits that repeat a given one in their row.
  const mistakes = free
    .flatMap((cell) => {
      const row = Math.floor(cell / 9) * 9;
      const digit = [...givens.slice(row, row + 9)].find((given) => given !== '.');
      return digit ? [{ cell, digit }] : [];
    })
    .filter(({ cell }, i, all) => i === 0 || (cell > 40 && all[i - 1]!.cell <= 40));
  expect(mistakes).toHaveLength(2);
  const [first, second] = mistakes as [(typeof mistakes)[0], (typeof mistakes)[0]];
  put(free.at(-1)!, solution[free.at(-1)!]!);
  put(first.cell, first.digit);
  put(second.cell, second.digit);
  expect(named(/breaks a rule$/).length).toBeGreaterThan(3);

  fireEvent.click(screen.getByRole('button', { name: 'Hint' }));
  expect(part('Hint')).toHaveTextContent('2 of your digits are wrong: the red ones.');
  expect(named(/wrong$/)).toEqual([first.cell, second.cell]);
  expect(named(/breaks a rule$/)).toEqual([]);

  // Correcting one of them closes the hint. The other one is still wrong.
  put(first.cell, solution[first.cell]!);
  expect(screen.queryByRole('region', { name: 'Hint' })).toBeNull();
  expect(named(/wrong$/)).toEqual([second.cell]);
  fireEvent.click(cells()[second.cell]!);
  key('Backspace');
  expect(named(/wrong$/)).toEqual([]);
});

test('a long silence brings a hint offer; it can be declined or accepted', async () => {
  await open();
  const { puzzle } = await startEasy();
  const offer = () => screen.queryByRole('region', { name: 'Hint offer' });
  const wait = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
  const cell = puzzle.givens.indexOf('.');
  // Remount the screen so that its clock runs on fake time.
  window.location.hash = '#records';
  await screen.findByRole('heading', { name: 'Your games' });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  window.location.hash = '#game';
  fireEvent.click(await screen.findByRole('button', { name: 'Go on' }));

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
  fireEvent.click(within(offer()!).getByRole('button', { name: 'Yes, show a hint' }));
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

test('Doku says so when it goes past a player who is thinking', async () => {
  await open();
  const { puzzle } = await startEasy();
  // Remount the screen so that its clock runs on fake time.
  window.location.hash = '#records';
  await screen.findByRole('heading', { name: 'Your games' });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  window.location.hash = '#game';
  fireEvent.click(await screen.findByRole('button', { name: 'Go on' }));
  const cell = puzzle.givens.indexOf('.');
  fireEvent.click(cells()[cell]!);
  key(`Digit${puzzle.solution[cell]}`);

  const passed = () => screen.queryByText('I just passed you.');
  const lanes = part('You and Doku');
  for (let i = 0; i < 100 && !passed(); i++) {
    expect(lanes).not.toHaveTextContent('Doku is');
    act(() => void vi.advanceTimersByTime(1000));
  }
  expect(passed()).toBeInTheDocument();
  expect(lanes).toHaveTextContent('Doku is 1 digit ahead');
});

test('a digit placed after an offer does not bring the offer straight back', async () => {
  await open();
  const { puzzle } = await startEasy();
  const offer = () => screen.queryByRole('region', { name: 'Hint offer' });
  const wait = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
  window.location.hash = '#records';
  await screen.findByRole('heading', { name: 'Your games' });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  window.location.hash = '#game';
  fireEvent.click(await screen.findByRole('button', { name: 'Go on' }));
  // Pausing mid-second puts the once-a-second check out of step with the game's own seconds.
  wait(0.5);
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  fireEvent.click(screen.getByRole('button', { name: 'Go on' }));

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
  expect(within(part('Your game is waiting')).getByRole('button', { name: 'Go on' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: /^Easy(?!\+)/ }));
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Leave it and start' }));
  await screen.findByRole('grid');

  const [old, current] = (await store.all()).sort((a) => (a.id === id ? -1 : 1));
  expect(old!.events.at(-1)?.type).toBe('abandon');
  expect(current!.events).toEqual([]);
});

test('the address of a game that is over leads to the start page after a reload', async () => {
  window.location.hash = '#game';
  await open();
  expect(screen.getByRole('button', { name: /^Easy(?!\+)/ })).toBeInTheDocument();
});

test('a game that opens while the player looks away waits for them', async () => {
  await open();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: /^Easy(?!\+)/ }));
  expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument();
  hidden.mockRestore();
});

test('games are listed, and deleted after confirmation', async () => {
  await open();
  await startEasy();
  window.location.hash = '#records';
  const game = await screen.findByRole('listitem');
  expect(game).toHaveTextContent(/^Easy.*Still open00:00, no mistakes$/);
  const remove = screen.getByRole('button', { name: 'Delete all games' });
  remove.focus();
  fireEvent.click(remove);
  expect(await store.all()).toHaveLength(1);
  // The question neither drops keyboard focus nor puts it on the button that deletes.
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Delete 1 game for good' }));
  expect(await screen.findByText(/There are no games yet/)).toBeInTheDocument();
  expect(await store.all()).toEqual([]);
});

test('of many games the latest are listed, and the others on request', async () => {
  const puzzle = generate('easy', 7);
  for (let day = 1; day <= 12; day++) {
    const startedAt = new Date(2026, 0, day, 12);
    await store.save(newRecord(puzzle, { id: `day ${day}`, player: 'me', startedAt }));
  }
  window.location.hash = '#records';
  await open();
  const dates = () =>
    screen.getAllByRole('listitem').map((row) => /Jan \d+/.exec(row.textContent)![0]);
  await screen.findByRole('list');
  expect(dates()).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((day) => `Jan ${day}`));
  fireEvent.click(screen.getByRole('button', { name: 'Show all 12 games' }));
  expect(dates().slice(-3)).toEqual(['Jan 3', 'Jan 2', 'Jan 1']);
  fireEvent.click(screen.getByRole('button', { name: 'Only the latest games' }));
  expect(dates()).toHaveLength(10);
});

/** Saves a game that ended after one right digit. */
async function playOneMove() {
  const puzzle = generate('easy', 7);
  const played = newRecord(puzzle, { id: 'old', player: 'me', startedAt: new Date(0) });
  const cell = puzzle.givens.indexOf(0);
  const place = { type: 'place', cell, digit: puzzle.solution[cell]!, correct: true } as const;
  await store.save({
    ...played,
    events: [
      { t: 5000, ...place, technique: 'hidden-single' },
      { t: 6000, type: 'abandon' },
    ],
  });
}

test('Doku and the arena try the puzzle that the player solved last, on any later day too', async () => {
  const puzzle = generate('easy', 8);
  const solved = newRecord(puzzle, { id: 'solved', player: 'me', startedAt: new Date(0) });
  await store.save({ ...solved, events: [{ t: 125_000, type: 'complete' }] });
  await playOneMove();
  await open();
  window.location.hash = '#solver';
  expect(await screen.findByText('You have solved this one. Now let me try.')).toBeVisible();
  const board = cells().map((cell) => cell.textContent || '.');
  expect(board.join('')).toBe(formatGrid(puzzle.givens));
  window.location.hash = '#arena';
  expect(await screen.findByRole('region', { name: 'You' })).toHaveTextContent('Solved in 02:05');
});

test('the model picks the round, says why, and plays by how hard it should be', async () => {
  await playOneMove();
  await open();
  const slip = part('Round 1');
  expect(within(slip).getByRole('radio', { name: /^Kind/ })).toBeChecked();
  await waitFor(() => expect(slip).toHaveTextContent('The trickiest move in it is'));
  fireEvent.click(within(slip).getByRole('radio', { name: /^Mean/ }));
  expect(slip).toHaveTextContent('Let me think');
  await waitFor(() => expect(slip).toHaveTextContent('The trickiest move in it is'));
  expect(within(slip).getByRole('link', { name: 'See how I pick' })).toBeVisible();
  const shown = slip.textContent;
  fireEvent.click(within(slip).getByRole('button', { name: 'Play round 1' }));
  await screen.findByRole('grid');

  // The puzzle on the slip is the one that is played, and the record keeps why it was picked.
  const { choice, forecast } = (await store.all()).at(-1)!;
  expect(choice).toMatchObject({ model: 'vote', target: 0.5 });
  expect(shown).toContain(formatMinutes(forecast!.expected));
  expect(shown).toContain(MOVES[choice!.technique].one);
}, 30_000);

test('the lab shows how the round is picked; it can be changed and played there', async () => {
  await playOneMove();
  await open();
  window.location.hash = '#lab';
  const section = { name: 'How it picks your next round' };
  const pick = await screen.findByRole('region', section);
  fireEvent.click(within(pick).getByRole('radio', { name: /^Mean/ }));
  await waitFor(() => expect(pick).toHaveTextContent('The trickiest move in it is'));
  expect(within(pick).queryByRole('link')).not.toBeInTheDocument();
  fireEvent.click(within(pick).getByRole('button', { name: 'Play round 1' }));
  await screen.findByRole('grid');
  expect((await store.all()).at(-1)!.choice).toMatchObject({ target: 0.5 });

  // While that game is open, the lab leads back to it.
  window.location.hash = '#pick';
  const again = await screen.findByRole('region', section);
  fireEvent.click(within(again).getByRole('button', { name: 'Back to your game' }));
  expect(await screen.findByRole('grid')).toBeInTheDocument();
  expect((await store.all()).at(-1)!.events.at(-1)!.type).toBe('resume');
}, 30_000);

test('every fifth round tries a move the player has not met, and says so', async () => {
  const choice = { model: 'elo', target: 0.85, technique: 'hidden-single', chance: 0.9 } as const;
  const puzzle = generate('easy', 0);
  const cell = puzzle.givens.indexOf(0);
  for (let game = 0; game < 4; game++) {
    const about = { id: `${game}`, player: 'me', startedAt: new Date(game), choice };
    const place = { cell, digit: puzzle.solution[cell]!, correct: true } as const;
    await store.save({
      ...newRecord(puzzle, about),
      events: [
        { t: 5000, type: 'place', ...place, technique: 'naked-single' },
        { t: 6000, type: 'abandon' },
      ],
    });
  }
  await open();
  const slip = part('Round 1');
  const why = await within(slip).findByText(/to see you try something new: an only spot\.$/);
  // Next to the words is the picture of an only spot: a full box with a 5 in it.
  expect(why.previousElementSibling).toHaveTextContent(/^5$/);
  fireEvent.click(within(slip).getByRole('button', { name: 'Play round 1' }));
  await screen.findByRole('grid');

  const { trying } = (await store.all()).at(-1)!.choice!;
  expect(trying).toContain('hidden-single');
  expect(screen.getByText('New to you: only spot.')).toBeInTheDocument();
}, 30_000);

test('in a race Doku plays the same puzzle, and the end says who was faster', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: /^Race Doku/ }));
  await screen.findByRole('grid', undefined, { timeout: 20_000 });
  const { puzzle, race, choice } = (await store.all())[0]!;
  expect(race!.ghost.at(-1)!.type).toBe('complete');
  expect(race).toMatchObject({ slowness: 2, moves: 0 });
  expect(choice).toBeDefined();

  const lanes = part('You and Doku');
  const empty = [...puzzle.givens].flatMap((given, cell) => (given === '.' ? [cell] : []));
  expect(lanes).toHaveTextContent(`You0 of ${empty.length}00:00Doku0 of ${empty.length}`);
  for (const cell of empty) {
    fireEvent.click(cells()[cell]!);
    key(`Digit${puzzle.solution[cell]}`);
    if (cell === empty[0]) {
      expect(lanes).toHaveTextContent(`You1 of ${empty.length}`);
      expect(lanes).toHaveTextContent('You are 1 digit ahead');
    }
  }
  await endOfRound();
  expect(screen.getByText(/^Doku, done at \d\d:\d\d$/)).toBeInTheDocument();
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
  await screen.findByRole('grid');
  await solveByKeyboard();
  await endOfRound();
  expect(await screen.findByRole('img', { name: /^Neuraldoku, daily puzzle/ })).toBeInTheDocument();

  window.location.hash = '';
  fireEvent.click(await screen.findByRole('button', { name: /^Daily.*Solved/ }));
  expect(await screen.findByRole('heading', { name: 'Solved for today' })).toBeInTheDocument();
  // jsdom has no clipboard, so the text is offered for copying by hand.
  fireEvent.click(await screen.findByRole('button', { name: 'Copy as text' }));
  expect(await screen.findByRole<HTMLTextAreaElement>('textbox')).toHaveTextContent(
    /I beat Doku by \d+/,
  );
  expect(await store.all()).toHaveLength(1);
}, 30_000);

test('the page of the day has the guess that the game then logs', async () => {
  window.location.hash = '#daily';
  await open();
  const slip = part('Round 1');
  await waitFor(() => expect(slip).toHaveTextContent('is my guess for someone I never met.'));
  const guess = slip.textContent;
  fireEvent.click(within(slip).getByRole('button', { name: 'Play it' }));
  await screen.findByRole('grid');
  const { daily, forecast } = (await store.all())[0]!;
  expect(daily).toBe(dateKey(new Date()));
  expect(guess).toContain(formatMinutes(forecast!.expected));
});

test('a puzzle that broke the network becomes a game, and its record says so', async () => {
  vi.stubGlobal('Worker', FakeWorker);
  window.location.hash = '#break';
  await open();
  expect(screen.getByRole('link', { name: 'Lab' })).toHaveAttribute('aria-current', 'true');
  fireEvent.click(await screen.findByRole('button', { name: 'Ask Doku' }));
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

test('someone who never played learns the rules first, and goes on to an easy game', async () => {
  await open();
  const lesson = screen.getByRole('link', { name: /^Never played sudoku/ });
  expect(lesson).toHaveAttribute('href', '#learn');
  window.location.hash = '#learn';
  expect(await screen.findByRole('group', { name: 'Digits' })).toBeInTheDocument();
  expect(document.title).toBe('Sudoku in a minute – Neuraldoku');
  // The lesson is no game: nothing about the player is learned from it.
  expect(await store.all()).toEqual([]);
});
