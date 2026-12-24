/** Four little tasks on one board, from the first rule to finding a digit. */
import { BOXES, CELLS, colOf, COLUMNS, parseGrid, ROWS, rowOf } from '../engine/grid';
import type { Grid } from '../engine/grid';

/** The whole board, as Doku fills it in at the end. */
export const SOLUTION = parseGrid(
  '831974562254681739769352814483796251617825943592143678348569127926417385175238496',
);

export type Lesson = {
  rule: string;
  /** What Doku asks. */
  question: string;
  /** The part of the board that it is about. */
  lit: readonly number[];
  /** Where the digit goes. */
  cell: number;
  digit: number;
  /** The learner looks for the missing digit, or for the place of a digit. */
  find: 'digit' | 'cell';
  praise: string;
  /** Worth knowing, once it is solved. */
  note: string;
};

const lesson = (cell: number, rest: Omit<Lesson, 'cell' | 'digit'>): Lesson => ({
  cell,
  digit: SOLUTION[cell]!,
  ...rest,
});

export const LESSONS: readonly Lesson[] = [
  lesson(10, {
    rule: 'Every box has the digits 1 to 9, once each.',
    question: 'A box has nine tiles, like me. Which digit is missing in this one?',
    lit: BOXES[0]!,
    find: 'digit',
    praise: 'Yes, the 5!',
    note: 'There is no math in sudoku. The digits could just as well be nine colors.',
  }),
  lesson(42, {
    rule: 'So does every row.',
    question: 'A row runs right across the board. What is missing here?',
    lit: ROWS[4]!,
    find: 'digit',
    praise: 'The 9 it is.',
    note: 'Every digit counts for its row and for its box at the same time.',
  }),
  lesson(70, {
    rule: 'And so does every column.',
    question: 'The same from top to bottom. Which one is missing?',
    lit: COLUMNS[7]!,
    find: 'digit',
    praise: 'Right, the 8.',
    note: 'Boxes, rows and columns: those are all the rules there are.',
  }),
  lesson(78, {
    rule: 'Together, the rules leave only one spot.',
    question: 'Where in this box can the 4 go? Look at the other 4s first.',
    lit: BOXES[8]!,
    find: 'cell',
    praise: 'Found it!',
    note: 'You did not have to guess. There is always a next spot that the rules give away.',
  }),
];

/** Shown from the start, besides what the lessons are about: a board is never this empty. */
const EXTRAS = [3, 7, 13, 15, 21, 27, 29, 32, 35, 45, 50, 53, 58, 59, 65, 73];
const ANSWERS = LESSONS.map(({ cell }) => cell);
/** The 4s that the last lesson is about. */
const FOURS = [26, 55, 66];
export const GIVEN: ReadonlySet<number> = new Set(
  [...LESSONS.slice(0, 3).flatMap(({ lit }) => lit), ...FOURS, ...EXTRAS].filter(
    (cell) => !ANSWERS.includes(cell),
  ),
);

/** The board when that many lessons are solved. */
export const boardAfter = (solved: number): Grid =>
  CELLS.map((cell) => {
    const lesson = ANSWERS.indexOf(cell);
    const shown = lesson < 0 ? GIVEN.has(cell) : lesson < solved;
    return shown ? SOLUTION[cell]! : 0;
  });

/** Why a digit cannot go there: a cell that has it already, and the line or box they share. */
export function clash(grid: Grid, cell: number, digit: number) {
  const units = [
    { name: 'box', cells: BOXES.find((cells) => cells.includes(cell))! },
    { name: 'row', cells: ROWS[rowOf(cell)]! },
    { name: 'column', cells: COLUMNS[colOf(cell)]! },
  ];
  for (const { name, cells } of units) {
    const other = cells.find((c) => c !== cell && grid[c] === digit);
    if (other !== undefined) return { name, cells, cell: other };
  }
  return null;
}
