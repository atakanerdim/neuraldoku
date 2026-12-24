/** 81 cells, row by row. 0 = empty, 1–9 = digit. */
export type Grid = readonly number[];
/** Candidate set per cell: bit (d-1) means digit d is possible. */
export type Candidates = readonly number[];
export type Unit = { kind: 'row' | 'column' | 'box'; index: number };

export const ALL = 0x1ff;
export const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const CELLS: readonly number[] = Array.from({ length: 81 }, (_, i) => i);

export const rowOf = (cell: number) => Math.floor(cell / 9);
export const colOf = (cell: number) => cell % 9;
export const boxOf = (cell: number) =>
  Math.floor(rowOf(cell) / 3) * 3 + Math.floor(colOf(cell) / 3);

export const ROWS = DIGITS.map((_, i) => CELLS.filter((c) => rowOf(c) === i));
export const COLUMNS = DIGITS.map((_, i) => CELLS.filter((c) => colOf(c) === i));
export const BOXES = DIGITS.map((_, i) => CELLS.filter((c) => boxOf(c) === i));

export const UNITS: readonly (Unit & { cells: readonly number[] })[] = [
  ...BOXES.map((cells, index) => ({ kind: 'box' as const, index, cells })),
  ...ROWS.map((cells, index) => ({ kind: 'row' as const, index, cells })),
  ...COLUMNS.map((cells, index) => ({ kind: 'column' as const, index, cells })),
];

/** The other 20 cells in the same row, column or box. */
export const PEERS: readonly (readonly number[])[] = CELLS.map((a) =>
  CELLS.filter(
    (b) => a !== b && (rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b)),
  ),
);
const PEER_SETS = PEERS.map((cells) => new Set(cells));

export const sees = (a: number, b: number) => PEER_SETS[a]!.has(b);

export const bit = (digit: number) => 1 << (digit - 1);
export const has = (mask: number, digit: number) => (mask & bit(digit)) !== 0;
export const digitsIn = (mask: number): number[] => DIGITS.filter((d) => has(mask, d));
export function count(mask: number): number {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}
/** The digit of a mask with a single bit. */
export const digitOf = (mask: number) => 32 - Math.clz32(mask);

export function parseGrid(text: string): Grid {
  const compact = text.replace(/\s/g, '');
  if (!/^[0-9.]{81}$/.test(compact))
    throw new Error('A puzzle must have 81 cells (1–9, with 0 or . for empty)');
  return Array.from(compact, (ch) => (ch === '.' ? 0 : Number(ch)));
}

export const formatGrid = (grid: Grid) => grid.map((d) => (d === 0 ? '.' : String(d))).join('');

export function candidatesOf(grid: Grid): number[] {
  return grid.map((digit, cell) => {
    if (digit !== 0) return 0;
    let mask = ALL;
    for (const peer of PEERS[cell]!) if (grid[peer]) mask &= ~bit(grid[peer]);
    return mask;
  });
}

/** Why a digit cannot go into a cell: the box, row or column that has it already, and where. */
export function clash(grid: Grid, cell: number, digit: number) {
  for (const { kind, cells } of UNITS) {
    if (!cells.includes(cell)) continue;
    const other = cells.find((c) => c !== cell && grid[c] === digit);
    if (other !== undefined) return { kind, cells, cell: other };
  }
  return null;
}

/** Which of the box, row and column of a cell have every digit. */
export const completeAt = (grid: Grid, cell: number) =>
  UNITS.filter(
    ({ cells }) => cells.includes(cell) && DIGITS.every((d) => cells.some((c) => grid[c] === d)),
  );

/** Cells whose digit repeats within a unit. */
export function conflictsIn(grid: Grid): Set<number> {
  return new Set(
    CELLS.filter((cell) => grid[cell] !== 0 && PEERS[cell]!.some((p) => grid[p] === grid[cell])),
  );
}
