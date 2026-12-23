/** What the share card says about a finished daily game. It never contains a digit of the puzzle. */
import type { GameRecord } from '../game/events';
import { replay } from '../game/state';
import { attemptsInGame } from '../predict/attempts';
import { chancesFor } from '../predict/decision';
import { compare } from '../profile/analysis';
import type { Comparison } from '../profile/analysis';
import { formatTime, LEVEL_NAMES } from '../ui/labels';
import { formatDay } from './daily';

/** How a cell was filled; the first digit or hint decides, as in predict/attempts.ts. */
export type Outcome = 'given' | 'unaided' | 'hint' | 'mistake';

export type DailyGame = GameRecord & { daily: string };

export type Summary = {
  day: string;
  level: string;
  time: string;
  hints: number;
  mistakes: number;
  /** 1 unless the player had already started this puzzle and left it. */
  attempt: number;
  outcomes: Outcome[];
  /** The player's unaided moves next to what the model expected before the game. */
  model: Comparison | null;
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
  const predictions = attemptsInGame(record).map((attempt) => ({
    attempt,
    chance: chances[attempt.technique],
  }));
  return {
    day: formatDay(record.daily),
    level: LEVEL_NAMES[record.puzzle.level],
    time: formatTime(elapsed),
    hints,
    mistakes,
    attempt: earlier.filter((g) => g.daily === record.daily).length + 1,
    outcomes: outcomesOf(record),
    model: predictions.length > 0 ? compare(predictions) : null,
  };
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export const resultLine = ({ time, hints, mistakes, attempt }: Summary) =>
  [
    time,
    plural(hints, 'hint'),
    plural(mistakes, 'mistake'),
    ...(attempt > 1 ? [`attempt ${attempt}`] : []),
  ].join(', ');

export const playerLine = ({ attempts, actual }: Comparison) =>
  `I got ${Math.round(actual * attempts)} of ${attempts} moves right unaided.`;

export const modelLine = ({ attempts, expected }: Comparison) =>
  `The model expected ${Math.round(expected * attempts)}.`;

const SQUARES: Record<Outcome, string> = { given: '⬜', unaided: '🟦', hint: '🟨', mistake: '🟥' };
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

export const shareText = (summary: Summary): string =>
  [
    `Neuraldoku, daily puzzle, ${summary.day}`,
    `${summary.level}: ${resultLine(summary)}`,
    boxSquares(summary.outcomes),
    ...(summary.model ? [`${playerLine(summary.model)} ${modelLine(summary.model)}`] : []),
  ].join('\n');
