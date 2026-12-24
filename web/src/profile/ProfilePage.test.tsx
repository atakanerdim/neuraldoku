import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import type { Technique } from '../engine/techniques';
import type { GameEvent, GameRecord } from '../game/events';
import { newRecord } from '../game/state';
import { memoryStore } from '../game/storage';
import { MODELS } from '../predict';
import { STUCK_MODEL } from '../predict/stuck';
import { formatPercent, TECHNIQUE_NAMES } from '../ui/labels';
import { ExamplePage, ProfilePage } from './ProfilePage';
import { lastStuckGame, offersIn } from './stuckGame';
import { inSentence } from './text';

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

const skillRow = (technique: Technique) =>
  within(screen.getByRole('region', { name: 'You, technique by technique' })).getByRole('row', {
    name: new RegExp(`^${TECHNIQUE_NAMES[technique]}`),
  });

async function open(games: GameRecord[]) {
  const store = memoryStore();
  for (const g of games) await store.save(g);
  render(<ProfilePage store={store} target={0.85} />);
  return (await screen.findByRole('heading', { level: 1 })).textContent;
}

test('with no records it shows no numbers and points to a game', async () => {
  expect(await open([])).toBe('The model does not know you yet');
  expect(screen.getByRole('link', { name: 'Start a game' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'See an example player' })).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

test('the example player is marked as made up, and its weak spot is found', async () => {
  render(<ExamplePage />);
  // The page names hidden pairs as the weak spot, so the models have to find it.
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: 'The model overestimated the example player on hidden pair moves',
    }),
  ).toBeInTheDocument();
  expect(screen.getByText('Made-up player')).toBeInTheDocument();
  expect(screen.getAllByText(/hint offered, they/)).not.toHaveLength(0);
  // On this page "you" is the visitor, never the example player. In order: the models would see
  // "yours", the link to "your" profile, "Can you trust", a game of "your" own, "your" browser
  // and "your" records.
  const about = screen.getByRole('main').textContent.match(/\byou\w*\b/gi);
  expect(about).toEqual(['yours', 'your', 'you', 'your', 'your', 'your']);
});

test('gives no verdict with few attempts', async () => {
  const events = moves('hidden-single', [true, false, true]);
  expect(await open([game('a', '2026-01-01', events)])).toBe(
    'The model is just getting to know you',
  );
  const row = skillRow('hidden-single');
  expect(row).toHaveTextContent('Too little data yet');
  expect(row).toHaveTextContent(formatPercent(2 / 3));
  expect(screen.getByText(/takes 50 attempts; you have 3 so far/)).toBeInTheDocument();
});

test('numbers come from the player’s own records and change with the selected model', async () => {
  // The baseline always says 70% for naked pairs; the player succeeds 4 times in 20.
  const outcomes = Array.from({ length: 20 }, (_, i) => i % 5 === 0);
  await open([game('a', '2026-01-01', moves('naked-pair', outcomes))]);
  fireEvent.click(screen.getByRole('button', { name: MODELS.baseline.name }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    `The model overestimated you on ${inSentence('naked-pair')} moves`,
  );
  const cells = within(skillRow('naked-pair')).getAllByRole('cell');
  // For Binomial(20, 0.7) the 95% range is 10–18 successes.
  expect(cells.map((c) => c.textContent)).toEqual([
    'Overestimated you',
    `50–${formatPercent(0.9)}`,
    formatPercent(0.2),
    '20',
    formatPercent(0.7),
  ]);
});

test('the next puzzle names the technique the deciding model finds closest to the target', async () => {
  await open([game('a', '2026-01-01', moves('hidden-single', [true]))]);
  // After one success Elo is just above 85% for naked singles; other techniques are further away.
  expect(screen.getByRole('region', { name: 'So your next puzzle' })).toHaveTextContent(
    `closest to the target is ${inSentence('naked-single')}`,
  );
});

test('the page says how much each of the three voting models counts for this player', async () => {
  // Misses on the easiest moves: the Markov chain, which reacts fastest, gains weight.
  await open([game('a', '2026-01-01', moves('hidden-single', Array<boolean>(8).fill(false)))]);
  const details = screen.getByText(/the weights are now/);
  expect(details).toHaveTextContent('they start at 10%, 10%, 80%.');
  const weights = [...details.textContent.matchAll(/(\d+)%(?=, |;)/g)].map(([, w]) => Number(w));
  expect(weights.slice(0, 3).reduce((a, b) => a + b, 0)).toBeGreaterThan(98);
  expect(weights[2]).toBeLessThan(80);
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
