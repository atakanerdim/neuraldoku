/** Why a digit goes into its cell, as something to point at on the board. */
import { CELLS, colOf, digitsIn, PEERS, rowOf, sees, UNITS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import type { Step } from '../engine/techniques';
import type { HintStage } from '../game/events';

export type Reasons = {
  /** The other empty cells of the row, column or box: the digit cannot go there. */
  crossed: readonly number[];
  /** Digits on the board that rule something out. */
  because: readonly number[];
  /** From such a digit to the cells it keeps the same digit out of. */
  beams: readonly { from: number; to: number }[];
};

const NONE: Reasons = { crossed: [], because: [], beams: [] };

/** The cells of the row, column or box that the step looks at. */
export const unitOf = ({ units: [unit] }: Step): readonly number[] =>
  UNITS.find(({ kind, index }) => kind === unit?.kind && index === unit.index)?.cells ?? [];

/**
 * What the hint may point at by now. The digit comes last, so before that nothing here gives it
 * away. Eliminations of earlier steps can be a reason, too; they are not on the board.
 */
export function reasonsFor(step: Step, stage: HintStage, values: Grid): Reasons {
  const { placement, technique } = step;
  if (!placement || stage === 'where') return NONE;
  const { cell, digit } = placement;

  if (technique === 'naked-single') {
    const seen = new Map(PEERS[cell]!.map((peer) => [values[peer]!, peer]));
    seen.delete(0);
    return { ...NONE, because: [...seen.values()] };
  }

  const crossed = unitOf(step).filter((c) => values[c] === 0 && c !== cell);
  if (stage === 'why') return { ...NONE, crossed };
  const same = CELLS.filter((c) => values[c] === digit);
  const because: number[] = [];
  for (let open = crossed; ;) {
    const reach = (from: number) => open.filter((to) => sees(from, to)).length;
    const [best] = same.toSorted((a, b) => reach(b) - reach(a));
    if (best === undefined || reach(best) === 0) break;
    because.push(best);
    open = open.filter((to) => !sees(best, to));
  }
  return { crossed, because, beams: because.flatMap((from) => beamsFrom(from, crossed)) };
}

/** One beam in each direction, to the last cell there. */
function beamsFrom(from: number, cells: readonly number[]) {
  const last = new Map<string, number>();
  const distance = (to: number) =>
    Math.abs(rowOf(to) - rowOf(from)) + Math.abs(colOf(to) - colOf(from));
  for (const to of cells.filter((cell) => sees(from, cell))) {
    const [down, right] = [rowOf(to) - rowOf(from), colOf(to) - colOf(from)];
    const straight = down === 0 || right === 0;
    const way = straight ? `${Math.sign(down)} ${Math.sign(right)}` : `to ${to}`;
    const before = last.get(way);
    if (before === undefined || distance(to) > distance(before)) last.set(way, to);
  }
  return [...last.values()].map((to) => ({ from, to }));
}

/** The digits that a row, column or box still needs, from the candidates of its cells. */
export const missingFrom = (cells: readonly number[], candidates: readonly number[]): number[] =>
  digitsIn(cells.reduce((mask, cell) => mask | candidates[cell]!, 0));
