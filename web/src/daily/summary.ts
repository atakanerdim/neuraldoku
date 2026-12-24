/** What the share card says about a finished daily game. It never contains a digit of the puzzle. */
import type { GameRecord } from '../game/events';
import { replay } from '../game/state';
import { attemptsInGame } from '../predict/attempts';
import { chancesFor } from '../predict/decision';
import type { Forecast } from '../predict/forecast';
import { endingOf } from '../predict/rounds';
import type { Ending } from '../predict/rounds';
import { formatGap, formatMinutes, formatTime, LEVEL_NAMES } from '../ui/labels';
import { plural } from '../ui/words';
import { formatDay } from './daily';

/** How a cell was filled; the first digit or hint decides, as in predict/attempts.ts. */
export type Outcome = 'given' | 'unaided' | 'hint' | 'mistake';

export type DailyGame = GameRecord & { daily: string };

export type Summary = {
  day: string;
  level: string;
  /** ms */
  time: number;
  hints: number;
  mistakes: number;
  /** 1 unless the player had already started this puzzle and left it. */
  attempt: number;
  outcomes: Outcome[];
  /** The time that Doku had guessed before the game, and who won; null if it had guessed none. */
  round: (Ending & { forecast: Forecast }) | null;
  /** The moves right at once, and how many of them Doku had expected before the game. */
  moves: { right: number; of: number; expected: number };
};

export function outcomesOf({ puzzle, events }: GameRecord): Outcome[] {
  const outcomes = [...puzzle.givens].map((c): Outcome | null => (c === '.' ? null : 'given'));
  for (const event of events) {
    if (event.type === 'hint') outcomes[event.cell] ??= 'hint';
    if (event.type === 'place') outcomes[event.cell] ??= event.correct ? 'unaided' : 'mistake';
  }
  // Every cell of a finished game has been filled; null is left only in an unfinished one.
  return outcomes.map((outcome) => outcome ?? 'given');
}

/** `games`: all records of the player; the ones that started later are ignored. */
export function summarize(record: DailyGame, games: readonly GameRecord[]): Summary {
  const { elapsed, hints, mistakes } = replay(record);
  const earlier = games.filter((g) => g.startedAt < record.startedAt);
  const chances = chancesFor(earlier);
  const attempts = attemptsInGame(record);
  const ending = endingOf(record);
  const { forecast } = record;
  return {
    day: formatDay(record.daily),
    level: LEVEL_NAMES[record.puzzle.level],
    time: elapsed,
    hints,
    mistakes,
    attempt: earlier.filter((g) => g.daily === record.daily).length + 1,
    outcomes: outcomesOf(record),
    round: ending && forecast ? { ...ending, forecast } : null,
    moves: {
      right: attempts.filter(({ success }) => success).length,
      of: attempts.length,
      expected: Math.round(attempts.reduce((sum, { technique }) => sum + chances[technique], 0)),
    },
  };
}

/** How the round went, in the player's own words and in two lines. */
export function headline({ round, time }: Summary): [string, string] {
  if (!round) return ['Solved in', formatTime(time)];
  const gap = `by ${formatGap(Math.abs(round.lead))}`;
  switch (round.verdict) {
    case 'won':
      return ['I beat Doku', gap];
    case 'lost':
      return ['Doku beat me', gap];
    case 'known':
      return ['Doku knew', 'my time'];
    case 'even':
      return ['Doku and I', 'finished together'];
  }
}

const resultLine = ({ time, hints, mistakes, attempt }: Summary) =>
  [
    formatTime(time),
    plural(hints, 'hint'),
    plural(mistakes, 'mistake'),
    ...(attempt > 1 ? [`attempt ${attempt}`] : []),
  ].join(', ');

const SQUARES: Record<Outcome, string> = { given: '⬜', unaided: '🟩', hint: '🟨', mistake: '🟥' };
/** The worst thing that happened in a box gives the box its color. */
const WORST_FIRST: readonly Outcome[] = ['mistake', 'hint', 'unaided', 'given'];

/** One square per box, three rows of three: short enough for any chat. */
function boxSquares(outcomes: readonly Outcome[]): string {
  const square = (box: number) => {
    const inBox = outcomes.filter(
      (_, c) => Math.floor(c / 27) * 3 + (Math.floor(c / 3) % 3) === box,
    );
    return SQUARES[WORST_FIRST.find((o) => inBox.includes(o))!];
  };
  return [0, 3, 6].map((row) => [0, 1, 2].map((i) => square(row + i)).join('')).join('\n');
}

/** `link`: where a friend can play it too. */
export function shareText(summary: Summary, link?: string): string {
  const { day, level, outcomes, round, moves } = summary;
  const guesses = [
    ...(round ? [`${formatMinutes(round.forecast.expected)} for me`] : []),
    ...(moves.of > 0 ? [`${moves.expected} of ${moves.of} moves right at once`] : []),
  ];
  return [
    `Neuraldoku, daily puzzle, ${day}, ${level.toLowerCase()}`,
    `${round ? `${headline(summary).join(' ')}.` : 'Solved in'} ${resultLine(summary)}.`,
    boxSquares(outcomes),
    ...(guesses.length > 0
      ? [
          `Doku is an AI that studies how I play. It guessed ${guesses.join(' and ')}.` +
            (moves.of > 0 ? ` I got ${moves.right}.` : ''),
        ]
      : []),
    ...(link ? [link] : []),
  ].join('\n');
}
