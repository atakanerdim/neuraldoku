import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import type { Technique } from '../engine/techniques';
import type { GameEvent, GameRecord } from '../game/events';
import { newRecord } from '../game/state';
import { memoryStore } from '../game/storage';
import { STUCK_MODEL } from '../predict/stuck';
import { MOVES } from '../ui/words';
import { ExamplePage, ProfilePage } from './ProfilePage';
import { lastStuckGame, offersIn } from './stuckGame';

const puzzle = generate('easy', 1);
const game = (id: string, startedAt: string, events: GameEvent[]): GameRecord => ({
  ...newRecord(puzzle, { id, player: 'p', startedAt: new Date(startedAt) }),
  events,
});
const empty = [...puzzle.givens].flatMap((d, cell) => (d === 0 ? [cell] : []));

/** One move per outcome, 10 seconds each. */
const moves = (technique: Technique, outcomes: boolean[], from = 0): GameEvent[] =>
  outcomes.map((correct, i) => {
    const cell = empty[from + i]!;
    const digit = puzzle.solution[cell]!;
    const wrong = (digit % 9) + 1;
    const t = (from + i + 1) * 10_000;
    return { t, type: 'place', cell, digit: correct ? digit : wrong, correct, technique };
  });

const row = (technique: Technique) =>
  within(screen.getByRole('region', { name: 'Where I was right and wrong' }))
    .getByText(MOVES[technique].name)
    .closest('li')!;

async function open(games: GameRecord[]) {
  const store = memoryStore();
  for (const g of games) await store.save(g);
  render(<ProfilePage store={store} target={0.85} />);
  return (await screen.findByRole('heading', { level: 1 })).textContent;
}

test('with no games every card is face down, and the page points to a round', async () => {
  expect(await open([])).toBe('Who are you?');
  expect(screen.getByRole('link', { name: 'Play the first round' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'See an example player' })).toBeInTheDocument();
  expect(screen.getAllByText('not met yet')).toHaveLength(10);
  expect(screen.getByRole('main')).not.toHaveTextContent('%');
});

test('the example player is marked as made up, and its weak spot is found', async () => {
  render(<ExamplePage />);
  // The page names twin-digit moves as the weak spot, so the model has to find it.
  expect(
    await screen.findByText('I expected too much of the example player on twin-digit moves.'),
  ).toBeInTheDocument();
  expect(screen.getByText('Made-up player')).toBeInTheDocument();
  expect(screen.getAllByText(/hint offered, they/)).not.toHaveLength(0);
  // On this page "you" is the visitor, never the example player. In order: it would see "yours",
  // the link to "your own page", a round of "your own", "your browser" and "your own" games.
  const about = screen.getByRole('main').textContent.match(/\byou\w*\b/gi);
  expect(about).toEqual(['yours', 'your', 'your', 'your', 'your']);
});

test('gives no verdict with few moves', async () => {
  const events = moves('hidden-single', [true, false, true]);
  await open([game('a', '2026-01-01', events)]);
  expect(screen.getByText('I am only getting to know you.')).toBeInTheDocument();
  expect(row('hidden-single')).toHaveTextContent('Too early to say');
  expect(row('hidden-single')).toHaveTextContent('you got 67% of 3 moves');
});

test('names the kind of move it was most wrong about', async () => {
  // It starts out expecting 7 in 10 of a new player, and learns more slowly than this one misses.
  const outcomes = Array<boolean>(20).fill(false);
  await open([game('a', '2026-01-01', moves('naked-pair', outcomes))]);
  expect(screen.getByText('I expected too much of you on twin-cell moves.')).toBeInTheDocument();
  expect(row('naked-pair')).toHaveTextContent('I expected too much');
  expect(row('naked-pair')).toHaveTextContent('you got 0% of 20 moves');
});

test('a card opens on the tries behind its number', async () => {
  await open([game('a', '2026-01-01', moves('naked-pair', [true, true, false]))]);
  const card = screen.getByRole('button', { name: /Twin cells/ });
  fireEvent.click(card);
  const sheet = screen.getByRole('dialog', { name: 'Twin cells' });
  expect(sheet).toHaveTextContent('Sudoku players call it a naked pair.');
  const share = card.textContent.match(/\d+%/)![0];
  expect(within(sheet).getByRole('img')).toHaveAccessibleName(
    `It gives the next one ${share}, after 3 tries.`,
  );
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('the page opens with what the latest round did to the cards', async () => {
  const done = (id: string, startedAt: string, events: GameEvent[]) =>
    game(id, startedAt, [...events, { t: events.at(-1)!.t, type: 'complete' }]);
  const many = done('a', '2026-01-01', moves('naked-pair', Array<boolean>(12).fill(true)));
  const misses = moves('naked-pair', [false, false, false, true]);
  const both = done('b', '2026-01-02', [...misses, ...moves('x-wing', [true], 4)]);
  await open([many, both]);

  const news = screen.getByRole('heading', { name: /last round/ });
  expect(news).toHaveTextContent('Your last round turned over 1 card and changed 1');
  const changed = screen.getByRole('button', { name: /Twin cells/ }).textContent;
  const [, now, before] = changed.match(/^(\d+)%was (\d+)%/)!;
  expect(Number(now)).toBeLessThan(Number(before));
  const reason = `You missed 3 of 4 twin-cell moves, so now I give you ${now}% there, not ${before}%.`;
  expect(news.nextSibling).toHaveTextContent(reason);
  expect(screen.getByRole('button', { name: /Rectangle/ })).toHaveTextContent(/^\d+%new/);

  // The sheet marks the tries of that round.
  fireEvent.click(screen.getByRole('button', { name: /Twin cells/ }));
  expect(within(screen.getByRole('dialog')).getByText('last round')).toBeInTheDocument();
});

test('the news speaks of the first round, of an open one, and of one without news', async () => {
  const first = game('a', '2026-01-01', moves('naked-pair', [true]));
  await open([first]);
  expect(screen.getByRole('heading', { name: 'This round turned over 1 card' })).toBeVisible();
  cleanup();

  const over = (record: GameRecord): GameRecord => ({
    ...record,
    events: [...record.events, { t: 900_000, type: 'abandon' }],
  });
  await open([over(first)]);
  const heading = screen.getByRole('heading', { name: 'Your first round turned over 1 card' });
  expect(heading.nextSibling).toHaveTextContent(/^You got a twin-cell move right, so now I give/);
  cleanup();

  const sure = moves('hidden-single', Array<boolean>(40).fill(true));
  const games = ['01', '02', '03', '04', '05', '06'].map((day) =>
    over(game(day, `2026-01-${day}`, sure)),
  );
  await open(games);
  const still = screen.getByRole('heading', { name: 'Your last round changed no card' });
  expect(still.nextSibling).toHaveTextContent(/^You played as I expected\./);
});

test('each round is listed with the guess and the time it took', async () => {
  const finished = (id: string, startedAt: string, expected: number): GameRecord => {
    const events = moves(
      'hidden-single',
      empty.map(() => true),
    );
    const record = game(id, startedAt, [...events, { t: events.at(-1)!.t, type: 'complete' }]);
    const range = { low: expected / 2, high: expected * 2 };
    const forecast = { model: 'test', expected, ...range, games: 0, sameLevel: 0 };
    return { ...record, forecast };
  };
  const time = empty.length * 10_000;
  await open([finished('a', '2026-01-01', 1.5 * time), finished('b', '2026-01-02', 4 * time)]);
  const times = within(screen.getByRole('region', { name: 'My guesses about your time' }));
  expect(times.getByText(/In 1 of 2 rounds you finished inside the range/)).toBeInTheDocument();
  expect(times.getAllByText(/^Round/).map((round) => round.textContent)).toEqual([
    'Round 2 Easy',
    'Round 1 Easy',
  ]);
  expect(screen.getByText('You lead 2 to 0')).toBeInTheDocument();
});

test('the next round is about the move whose chance is closest to the target', async () => {
  await open([game('a', '2026-01-01', moves('hidden-single', [true]))]);
  // After one success Elo is just above 85% for naked singles; the others are further away.
  expect(screen.getByRole('region', { name: 'So your next round' })).toHaveTextContent(
    'an only digit comes closest',
  );
});

test('it names the round that already waits on the start page', async () => {
  const store = memoryStore();
  await store.save(game('a', '2026-01-01', moves('hidden-single', [true])));
  const choice = { model: 'vote', target: 0.85, technique: 'hidden-pair', chance: 0.77 } as const;
  const next = async (more?: { trying: Technique[] }) => {
    const round = { puzzle, choice: { ...choice, ...more }, forecast: null };
    const { unmount } = render(<ProfilePage store={store} target={0.85} round={round} />);
    const text = (await screen.findByRole('region', { name: 'So your next round' })).textContent;
    unmount();
    return text;
  };
  expect(await next()).toContain('turns on a twin-digit move: I give you 77%.');
  expect(await next({ trying: ['x-wing'] })).toContain('see you try something new: a rectangle.');
});

test('the stuck curve is drawn from the last finished game', () => {
  const finish = (events: GameEvent[]): GameEvent[] => [
    ...events,
    { t: events.at(-1)!.t, type: 'abandon' },
  ];
  const long = game(
    'long',
    '2026-01-01',
    finish(moves('hidden-single', Array<boolean>(9).fill(true))),
  );
  const short = game('short', '2026-01-02', finish(moves('hidden-single', [true])));
  const ongoing = game(
    'ongoing',
    '2026-01-03',
    moves('hidden-single', Array<boolean>(9).fill(true)),
  );
  const last = lastStuckGame([ongoing, short, long])!;
  expect(last.game.id).toBe('long');
  expect(last.points).toHaveLength(90);
  expect(last.placements).toHaveLength(9);
  expect(lastStuckGame([short, ongoing])).toBeNull();
});

test('the answer to a hint offer is read from the event that follows', () => {
  const offer = (t: number): GameEvent => ({ t, type: 'offer', stuck: 0.9, model: STUCK_MODEL });
  const answers = offersIn([
    offer(1),
    { t: 2, type: 'check', wrong: [3] },
    offer(3),
    { t: 4, type: 'decline' },
    offer(5),
    { t: 6, type: 'note', cell: 1, digit: 1, on: true },
    ...moves('hidden-single', [true]),
    { t: 20_000, type: 'hint', techniques: ['hidden-single'], cell: 2, digit: 1 },
    offer(21_000),
  ]).map((o) => o.answer);
  expect(answers).toEqual(['accepted', 'declined', 'ignored', 'ignored']);
});
