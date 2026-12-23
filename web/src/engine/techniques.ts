import {
  bit,
  boxOf,
  CELLS,
  colOf,
  COLUMNS,
  count,
  digitOf,
  DIGITS,
  digitsIn,
  has,
  PEERS,
  rowOf,
  ROWS,
  sees,
  UNITS,
} from './grid';
import type { Candidates, Grid, Unit } from './grid';

export type Technique =
  | 'hidden-single'
  | 'naked-single'
  | 'locked-candidates'
  | 'naked-pair'
  | 'hidden-pair'
  | 'naked-triple'
  | 'hidden-triple'
  | 'x-wing'
  | 'xy-wing'
  | 'swordfish';

export type CellDigit = { cell: number; digit: number };

/** One application of a technique: it either places a digit or eliminates candidates. */
export type Step = {
  technique: Technique;
  /** The cells that form the pattern. */
  cells: number[];
  digits: number[];
  units: Unit[];
  placement: CellDigit | null;
  eliminations: CellDigit[];
};

/** Yields steps one at a time; a caller that wants only the first does not compute the rest. */
type Finder = (candidates: Candidates) => Generator<Step>;

const unit = ({ kind, index }: Unit): Unit => ({ kind, index });

function* combinations<T>(items: readonly T[], size: number, from = 0): Generator<T[]> {
  if (size === 0) {
    yield [];
    return;
  }
  for (let i = from; i <= items.length - size; i++) {
    for (const rest of combinations(items, size - 1, i + 1)) yield [items[i]!, ...rest];
  }
}

/** Which of the digits in `mask` are still candidates in `cells`. */
const present = (candidates: Candidates, cells: readonly number[], mask: number): CellDigit[] =>
  cells.flatMap((cell) => digitsIn(candidates[cell]! & mask).map((digit) => ({ cell, digit })));

const hiddenSingles: Finder = function* (candidates) {
  for (const u of UNITS) {
    // Whole masks at once: this runs on every board of every search.
    let once = 0;
    let twice = 0;
    for (const c of u.cells) {
      twice |= once & candidates[c]!;
      once |= candidates[c]!;
    }
    for (const digit of digitsIn(once & ~twice)) {
      const cell = u.cells.find((c) => has(candidates[c]!, digit))!;
      yield {
        technique: 'hidden-single',
        cells: [cell],
        digits: [digit],
        units: [unit(u)],
        placement: { cell, digit },
        eliminations: [],
      };
    }
  }
};

const nakedSingles: Finder = function* (candidates) {
  for (const cell of CELLS) {
    if (count(candidates[cell]!) !== 1) continue;
    const digit = digitOf(candidates[cell]!);
    yield {
      technique: 'naked-single',
      cells: [cell],
      digits: [digit],
      units: [],
      placement: { cell, digit },
      eliminations: [],
    };
  }
};

/** The unit of another kind that contains all the cells: a line crossing a box, or a box. */
function crossingUnit({ kind }: Unit, cells: readonly number[]) {
  const within = (of: (cell: number) => number) => cells.every((c) => of(c) === of(cells[0]!));
  if (kind !== 'box') return within(boxOf) ? UNITS[boxOf(cells[0]!)] : undefined;
  if (within(rowOf)) return UNITS[9 + rowOf(cells[0]!)];
  return within(colOf) ? UNITS[18 + colOf(cells[0]!)] : undefined;
}

/** If all spots for a digit in one unit lie in another, the rest of the other unit loses it. */
const lockedCandidates: Finder = function* (candidates) {
  for (const u of UNITS) {
    for (const digit of DIGITS) {
      const cells: number[] = [];
      for (const c of u.cells) if (has(candidates[c]!, digit)) cells.push(c);
      if (cells.length < 2 || cells.length > 3) continue;
      const other = crossingUnit(u, cells);
      if (!other) continue;
      const rest = other.cells.filter((c) => has(candidates[c]!, digit) && !cells.includes(c));
      if (rest.length === 0) continue;
      yield {
        technique: 'locked-candidates',
        cells,
        digits: [digit],
        units: [unit(u), unit(other)],
        placement: null,
        eliminations: rest.map((cell) => ({ cell, digit })),
      };
    }
  }
};

/** If `size` cells in a unit hold `size` candidates in total, the other cells lose those digits. */
const nakedSubsets = (size: number, technique: Technique): Finder =>
  function* (candidates) {
    for (const u of UNITS) {
      const open = u.cells.filter((c) => candidates[c] !== 0);
      const eligible = open.filter((c) => count(candidates[c]!) <= size);
      for (const cells of combinations(eligible, size)) {
        const mask = cells.reduce((m, c) => m | candidates[c]!, 0);
        if (count(mask) !== size) continue;
        const rest = open.filter((c) => !cells.includes(c));
        const eliminations = present(candidates, rest, mask);
        if (eliminations.length === 0) continue;
        yield {
          technique,
          cells,
          digits: digitsIn(mask),
          units: [unit(u)],
          placement: null,
          eliminations,
        };
      }
    }
  };

/** If `size` digits fit in only `size` cells of a unit, those cells lose their other candidates. */
const hiddenSubsets = (size: number, technique: Technique): Finder =>
  function* (candidates) {
    for (const u of UNITS) {
      const spots = DIGITS.map((digit) => ({
        digit,
        cells: u.cells.filter((c) => has(candidates[c]!, digit)),
      })).filter(({ cells }) => cells.length >= 1 && cells.length <= size);
      for (const chosen of combinations(spots, size)) {
        const cells = u.cells.filter((c) => chosen.some((s) => s.cells.includes(c)));
        if (cells.length !== size) continue;
        const digits = chosen.map((s) => s.digit);
        const mask = digits.reduce((m, d) => m | bit(d), 0);
        const eliminations = present(candidates, cells, ~mask);
        if (eliminations.length === 0) continue;
        yield { technique, cells, digits, units: [unit(u)], placement: null, eliminations };
      }
    }
  };

/** X-wing (2) and swordfish (3): a digit in `size` rows fits only `size` columns, or vice versa. */
const fish = (size: number, technique: Technique): Finder =>
  function* (candidates) {
    const directions = [
      { base: ROWS, cover: COLUMNS, crossOf: colOf, baseKind: 'row', coverKind: 'column' },
      { base: COLUMNS, cover: ROWS, crossOf: rowOf, baseKind: 'column', coverKind: 'row' },
    ] as const;
    for (const { base, cover, crossOf, baseKind, coverKind } of directions) {
      for (const digit of DIGITS) {
        const lines = base
          .map((line, index) => ({ index, cells: line.filter((c) => has(candidates[c]!, digit)) }))
          .filter((l) => l.cells.length >= 2 && l.cells.length <= size);
        for (const chosen of combinations(lines, size)) {
          const cells = chosen.flatMap((l) => l.cells);
          const crosses = [...new Set(cells.map(crossOf))].sort((a, b) => a - b);
          if (crosses.length !== size) continue;
          const rest = crosses.flatMap((i) => cover[i]!).filter((c) => !cells.includes(c));
          const eliminations = present(candidates, rest, bit(digit));
          if (eliminations.length === 0) continue;
          yield {
            technique,
            cells,
            digits: [digit],
            units: [
              ...chosen.map((l) => ({ kind: baseKind, index: l.index })),
              ...crosses.map((index) => ({ kind: coverKind, index })),
            ],
            placement: null,
            eliminations,
          };
        }
      }
    }
  };

/** Pivot {x,y}, wings {x,z} and {y,z}: cells that see both wings cannot be z. */
const xyWings: Finder = function* (candidates) {
  for (const pivot of CELLS) {
    const pivotMask = candidates[pivot]!;
    if (count(pivotMask) !== 2) continue;
    const wings = PEERS[pivot]!.filter(
      (c) => count(candidates[c]!) === 2 && count(candidates[c]! & pivotMask) === 1,
    );
    for (const pair of combinations(wings, 2)) {
      const [a, b] = pair as [number, number];
      const shared = candidates[a]! & candidates[b]! & ~pivotMask;
      const together = (candidates[a]! | candidates[b]!) & pivotMask;
      if (count(shared) !== 1 || together !== pivotMask) continue;
      const seen = PEERS[a]!.filter((c) => c !== pivot && sees(c, b));
      const eliminations = present(candidates, seen, shared);
      if (eliminations.length === 0) continue;
      yield {
        technique: 'xy-wing',
        cells: [pivot, a, b],
        digits: digitsIn(pivotMask | shared),
        units: [],
        placement: null,
        eliminations,
      };
    }
  }
};

/** Easiest first; at each step the engine uses the first technique in the list that applies. */
export const TECHNIQUES: readonly { id: Technique; find: Finder }[] = [
  { id: 'hidden-single', find: hiddenSingles },
  { id: 'naked-single', find: nakedSingles },
  { id: 'locked-candidates', find: lockedCandidates },
  { id: 'naked-pair', find: nakedSubsets(2, 'naked-pair') },
  { id: 'hidden-pair', find: hiddenSubsets(2, 'hidden-pair') },
  { id: 'naked-triple', find: nakedSubsets(3, 'naked-triple') },
  { id: 'hidden-triple', find: hiddenSubsets(3, 'hidden-triple') },
  { id: 'x-wing', find: fish(2, 'x-wing') },
  { id: 'xy-wing', find: xyWings },
  { id: 'swordfish', find: fish(3, 'swordfish') },
];

const ORDER = TECHNIQUES.map(({ id }) => id);

export const hardestOf = (techniques: readonly Technique[]): Technique =>
  techniques.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a));

export function findSteps(candidates: Candidates, technique: Technique): Step[] {
  return [...TECHNIQUES.find((t) => t.id === technique)!.find(candidates)];
}

export function nextStep(candidates: Candidates): Step | null {
  for (const { find } of TECHNIQUES) {
    for (const step of find(candidates)) return step;
  }
  return null;
}

/**
 * What the easiest next digit needs. The only place for a digit is easier to see in a box than in
 * a row or column; people take several times longer (ml/reports/human-times.md).
 */
export type MoveKind = 'box-single' | 'line-single' | 'naked-single' | 'advanced';

/** `advanced`: something has to be eliminated first, or the techniques here are not enough. */
export function easiestMove(candidates: Candidates): MoveKind {
  const hidden = findSteps(candidates, 'hidden-single');
  if (hidden.some((step) => step.units[0]!.kind === 'box')) return 'box-single';
  if (hidden.length > 0) return 'line-single';
  return findSteps(candidates, 'naked-single').length > 0 ? 'naked-single' : 'advanced';
}

export function eliminate(candidates: Candidates, eliminations: readonly CellDigit[]): number[] {
  const next = [...candidates];
  for (const { cell, digit } of eliminations) next[cell]! &= ~bit(digit);
  return next;
}

function place(candidates: Candidates, { cell, digit }: CellDigit): number[] {
  const next = [...candidates];
  next[cell] = 0;
  for (const peer of PEERS[cell]!) next[peer]! &= ~bit(digit);
  return next;
}

export const applyStep = (candidates: Candidates, step: Step): number[] =>
  step.placement ? place(candidates, step.placement) : eliminate(candidates, step.eliminations);

export type LogicalSolution = { solved: boolean; grid: Grid; steps: Step[] };

/** Solves the puzzle without guessing, by applying the techniques alone. */
export function solveLogically(grid: Grid, start: Candidates): LogicalSolution {
  const values = [...grid];
  let candidates: Candidates = start;
  const steps: Step[] = [];
  while (values.includes(0)) {
    const step = nextStep(candidates);
    if (!step) return { solved: false, grid: values, steps };
    if (step.placement) values[step.placement.cell] = step.placement.digit;
    candidates = applyStep(candidates, step);
    steps.push(step);
  }
  return { solved: true, grid: values, steps };
}

const sameStep = (a: Step, b: Step) =>
  a.cells.join() === b.cells.join() &&
  a.digits.join() === b.digits.join() &&
  a.placement?.cell === b.placement?.cell &&
  JSON.stringify(a.units) === JSON.stringify(b.units);

/**
 * The steps that lead to the next digit on the board; the last step is the placement.
 * Eliminations the digit does not need are dropped. Null if the engine is stuck.
 */
export function deduceNext(start: Candidates): Step[] | null {
  let candidates: Candidates = start;
  let steps: Step[] = [];
  for (;;) {
    const step = nextStep(candidates);
    if (!step) return null;
    steps.push(step);
    if (step.placement) break;
    candidates = applyStep(candidates, step);
  }

  const replay = (list: Step[]): Step[] | null => {
    let current: Candidates = start;
    const result: Step[] = [];
    for (const wanted of list) {
      const found = findSteps(current, wanted.technique).find((s) => sameStep(s, wanted));
      if (!found) return null;
      result.push(found);
      current = applyStep(current, found);
    }
    return result;
  };

  for (let i = steps.length - 2; i >= 0; i--) {
    steps = replay(steps.filter((_, j) => j !== i)) ?? steps;
  }
  return steps;
}

/**
 * The hardest technique needed to fill the cell on this board without placing any other digit.
 * Techniques are unlocked one by one, easiest first; null if the listed ones are not enough.
 */
export function techniqueFor(start: Candidates, cell: number): Technique | null {
  const isSingle = (candidates: Candidates) =>
    count(candidates[cell]!) === 1 ||
    UNITS.some(
      (u) =>
        u.cells.includes(cell) &&
        digitsIn(candidates[cell]!).some(
          (d) => !u.cells.some((c) => c !== cell && has(candidates[c]!, d)),
        ),
    );

  for (const single of ['hidden-single', 'naked-single'] as const)
    if (findSteps(start, single).some((s) => s.placement!.cell === cell)) return single;

  const eliminating = TECHNIQUES.filter(({ id }) => !id.endsWith('-single'));
  let candidates: Candidates = start;
  for (let allowed = 1; allowed <= eliminating.length; allowed++) {
    const step = () => {
      for (const { find } of eliminating.slice(0, allowed))
        for (const found of find(candidates)) return found;
      return null;
    };
    for (let next = step(); next; next = step()) {
      candidates = applyStep(candidates, next);
      if (isSingle(candidates)) return eliminating[allowed - 1]!.id;
    }
  }
  return null;
}
