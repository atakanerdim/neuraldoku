/**
 * Plain words for what the models say. The proper names of the techniques are in labels.ts; here
 * each has a name that says what it looks like, for people who have never read about sudoku.
 */
import { completeAt } from '../engine/grid';
import type { Grid, Unit } from '../engine/grid';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { temperOf } from '../predict/decision';

type Move = {
  name: string;
  /** With its article, inside a sentence. */
  one: string;
  many: string;
  what: string;
};

export const MOVES: Record<Technique, Move> = {
  'hidden-single': {
    name: 'Only spot',
    one: 'an only spot',
    many: 'only spots',
    what: 'A digit has just one spot left in a box, a row or a column.',
  },
  'naked-single': {
    name: 'Only digit',
    one: 'an only digit',
    many: 'only digits',
    what: 'Everything around a cell rules out eight digits. One is left.',
  },
  'locked-candidates': {
    name: 'Box meets line',
    one: 'a box-meets-line move',
    many: 'box-meets-line moves',
    what: 'In one box, a digit can only sit on one line. So the rest of that line cannot have it.',
  },
  'naked-pair': {
    name: 'Twin cells',
    one: 'a twin-cell move',
    many: 'twin-cell moves',
    what: 'Two cells share the same two digits. No other cell nearby can use them.',
  },
  'hidden-pair': {
    name: 'Twin digits',
    one: 'a twin-digit move',
    many: 'twin-digit moves',
    what: 'Two digits fit in only two cells. Nothing else can go there.',
  },
  'naked-triple': {
    name: 'Three cells',
    one: 'a three-cell move',
    many: 'three-cell moves',
    what: 'Three cells share three digits. No other cell nearby can use them.',
  },
  'hidden-triple': {
    name: 'Three digits',
    one: 'a three-digit move',
    many: 'three-digit moves',
    what: 'Three digits fit in only three cells. Nothing else can go there.',
  },
  'x-wing': {
    name: 'Rectangle',
    one: 'a rectangle',
    many: 'rectangles',
    what: 'A digit makes a rectangle across two rows and two columns.',
  },
  'xy-wing': {
    name: 'Hinge',
    one: 'a hinge',
    many: 'hinges',
    what: 'One cell links two others. Whichever way it goes, a digit falls away.',
  },
  swordfish: {
    name: 'Triple rectangle',
    one: 'a triple rectangle',
    many: 'triple rectangles',
    what: 'The rectangle idea, stretched over three rows and three columns.',
  },
};

/** The proper name of a technique inside a sentence: "a hidden single", "an X-wing". */
export function properName(name: string): string {
  const inside = /^X/.test(name) ? name : name.toLowerCase();
  if (inside.endsWith('candidates')) return inside;
  return `${/^X/.test(name) ? 'an' : 'a'} ${inside}`;
}

/** "a, b and c". */
export const list = (items: readonly (string | number)[]): string =>
  items.length < 2 ? items.join() : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** "14,480": a large count is easier to read in groups. */
export const formatCount = (count: number) => count.toLocaleString('en-US');

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${formatCount(count)} ${count === 1 ? one : many}`;

/** "7 in 10", or "19 in 20" where tens would round a small difference away. */
export function inTen(chance: number): string {
  if (chance >= 0.985) return '99 in 100';
  if (chance >= 0.925) return `${Math.min(19, Math.round(chance * 20))} in 20`;
  if (chance <= 0.075) return '1 in 20';
  return `${Math.round(chance * 10)} in 10`;
}

/** The same as a frequency: "about 7 times in 10". */
export function timesInTen(chance: number): string {
  if (chance >= 0.985) return 'almost every time';
  if (chance >= 0.925) return `about ${Math.min(19, Math.round(chance * 20))} times in 20`;
  const times = Math.max(1, Math.round(chance * 10));
  if (times === 5) return 'about half the time';
  return times === 1 ? 'about once in 10 times' : `about ${times} times in 10`;
}

/** Why the model picked this puzzle. `met`: the player has tried its trickiest technique before. */
export function reasonFor(
  { technique, chance, target, trying }: NonNullable<GameRecord['choice']>,
  met: boolean,
): string {
  if (trying) {
    const moves = trying.map((id) => MOVES[id].one);
    return `I picked it to see you try something new: ${list(moves)}.`;
  }
  const trickiest = `The trickiest move in it is ${MOVES[technique].one}.`;
  if (!met) return `${trickiest} I have never seen you try one.`;
  const fit =
    Math.abs(chance - target) < 0.08
      ? `so it should feel ${temperOf(target).name.toLowerCase()}`
      : chance > target
        ? 'and I found nothing harder for you'
        : 'and I found nothing easier for you';
  return `${trickiest} I think you get those right ${timesInTen(chance)}, ${fit}.`;
}

/** Why a digit breaks a rule: "this column has an 8 already." */
export const hasAlready = (kind: Unit['kind'], digit: number): string =>
  `this ${kind} has ${digit === 8 ? 'an' : 'a'} ${digit} already.`;

/** What the last digit filled up, if that is worth a word. Right or wrong is not the question. */
export function filledUp(grid: Grid, cell: number): string | null {
  const digit = grid[cell]!;
  if (grid.filter((d) => d === digit).length === 9) return `That was the last ${digit}.`;
  const kinds = completeAt(grid, cell).map(({ kind }) => kind);
  if (kinds.length === 3) return 'Box, row and column at once!';
  return kinds.length === 2 ? `A ${kinds.join(' and a ')} at once!` : null;
}

/** Who is ahead in a round, as Doku puts it. `lead`: how many digits the player has more. */
export const standing = (lead: number): string =>
  lead === 0
    ? 'We are side by side.'
    : lead > 0
      ? `You are ${plural(lead, 'digit')} ahead of me.`
      : `I am ${plural(-lead, 'digit')} ahead of you.`;
