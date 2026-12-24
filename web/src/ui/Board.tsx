import { useEffect, useRef } from 'react';
import type { CSSProperties, RefObject } from 'react';
import {
  CELLS,
  colOf,
  completeAt,
  conflictsIn,
  digitsIn,
  has,
  PEERS,
  rowOf,
  ROWS,
  sees,
  UNITS,
} from '../engine/grid';
import type { Grid } from '../engine/grid';
import type { Step } from '../engine/techniques';
import type { HintStage } from '../game/events';
import type { GameState } from '../game/state';
import { cellName } from './labels';
import { isStill } from './motion';
import type { Reasons } from './reasons';

export type Highlight = {
  /** The candidates the engine sees; shown in place of the player's notes. */
  candidates: readonly number[];
  step: Step;
  stage: HintStage;
  reasons: Reasons;
};

/** The part of the board a step looks at: its units, or what its cells see if it has none. */
function areaOf({ units, cells }: Step): Set<number> {
  const inUnits = UNITS.filter((u) => units.some((v) => v.kind === u.kind && v.index === u.index));
  if (inUnits.length > 0) return new Set(inUnits.flatMap((u) => u.cells));
  return new Set(cells.flatMap((c) => PEERS[c]!));
}

type Props = {
  state: GameState;
  selected: number;
  onSelect: (cell: number) => void;
  /** Cells whose digit a hint has shown to be wrong. */
  wrong: readonly number[];
  highlight: Highlight | null;
  /** The last digit was right: the tiles turn over. */
  solved?: boolean;
};

export function Board({ state, selected, onSelect, wrong, highlight, solved }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const { values, givens, notes } = state;
  // What a digit known to be wrong clashes with is not to blame.
  const known = values.map((digit, cell) => (wrong.includes(cell) ? 0 : digit));
  const conflicts = conflictsIn(known);
  useWave(grid, known, !!solved);
  const activeDigit = values[selected]!;
  const area = highlight && areaOf(highlight.step);

  // Focus follows the selected cell during arrow-key moves, but is not taken from elsewhere.
  useEffect(() => {
    if (grid.current?.contains(document.activeElement))
      grid.current.querySelector<HTMLElement>(`[data-cell="${selected}"]`)?.focus();
  }, [selected]);

  const cellView = (cell: number) => {
    const digit = values[cell]!;
    const step = highlight?.step;
    const explained = !!highlight && highlight.stage !== 'where';
    const eliminated = (explained && step?.eliminations.filter((e) => e.cell === cell)) || [];
    const shown = highlight?.stage === 'digit' ? step?.placement : null;
    const target = shown?.cell === cell ? shown.digit : 0;
    const inPattern = !target && !!step?.cells.includes(cell);
    // Candidates would give away the digit of a placement before its stage.
    const showsCandidates =
      digit === 0 && explained && !step?.placement && (inPattern || eliminated.length > 0);
    const marks = showsCandidates ? highlight.candidates[cell]! : notes[cell]!;

    const flags = {
      given: givens[cell] !== 0,
      filled: digit !== 0 && givens[cell] === 0,
      selected: cell === selected,
      related: area ? area.has(cell) : sees(cell, selected),
      area: !!area?.has(cell),
      same: !highlight && activeDigit !== 0 && digit === activeDigit,
      conflict: wrong.includes(cell) || (conflicts.has(cell) && givens[cell] === 0),
      // A given digit is never wrong, but another one gets in its way.
      against: conflicts.has(cell) && givens[cell] !== 0,
      because: !!highlight?.reasons.because.includes(cell),
      crossed: !!highlight?.reasons.crossed.includes(cell),
      pattern: inPattern,
      target: target !== 0,
    };
    const label = [
      cellName(cell),
      digit === 0 ? 'empty' : String(digit),
      flags.given && 'given',
      digit === 0 && marks !== 0 && `notes ${digitsIn(marks).join(', ')}`,
      wrong.includes(cell) ? 'wrong' : conflicts.has(cell) && 'breaks a rule',
      flags.because && 'a reason',
      flags.crossed && 'crossed out',
      flags.pattern && 'hint pattern',
      flags.target && `hint: ${target}`,
      eliminated.length > 0 && `eliminated ${eliminated.map((e) => e.digit).join(', ')}`,
    ];

    return (
      <button
        key={cell}
        type="button"
        role="gridcell"
        data-cell={cell}
        tabIndex={cell === selected ? 0 : -1}
        aria-selected={flags.selected}
        aria-label={label.filter(Boolean).join(', ')}
        className={['cell', ...Object.entries(flags).flatMap(([k, on]) => (on ? [k] : []))].join(
          ' ',
        )}
        onClick={() => onSelect(cell)}
        onFocus={() => onSelect(cell)}
      >
        {digit !== 0 ? (
          digit
        ) : target ? (
          <span className="target-digit">{target}</span>
        ) : (
          marks !== 0 &&
          !flags.crossed && (
            <span className="marks">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                <span
                  key={d}
                  className={
                    eliminated.some((e) => e.digit === d)
                      ? 'eliminated'
                      : showsCandidates && inPattern && step?.digits.includes(d)
                        ? 'about'
                        : undefined
                  }
                >
                  {has(marks, d) ? d : ''}
                </span>
              ))}
            </span>
          )
        )}
      </button>
    );
  };

  return (
    <div
      className={solved ? 'board solved' : highlight ? 'board explained' : 'board'}
      role="grid"
      aria-label="Sudoku board"
      ref={grid}
    >
      {ROWS.map((cells, row) => (
        <div className="board-row" role="row" key={row} style={{ '--row': row } as CSSProperties}>
          {cells.map(cellView)}
        </div>
      ))}
      {highlight && highlight.reasons.beams.length > 0 && <Beams {...highlight.reasons} />}
    </div>
  );
}

/**
 * The last digit completed a box, a row or a column, or is the ninth of its kind: those tiles hop,
 * the nearest first. It says that they are full, and not that they are right.
 */
function useWave(board: RefObject<HTMLElement | null>, values: Grid, solved: boolean) {
  const before = useRef(values);
  useEffect(() => {
    const placed = values.findIndex((digit, cell) => digit !== 0 && digit !== before.current[cell]);
    before.current = values;
    if (placed < 0 || solved || isStill() || !('animate' in Element.prototype)) return;
    const alike = CELLS.filter((cell) => values[cell] === values[placed]);
    const full = completeAt(values, placed).flatMap(({ cells }) => cells);
    for (const cell of new Set([...full, ...(alike.length === 9 ? alike : [])])) {
      const tile = board.current?.querySelector(`[data-cell="${cell}"]`);
      const steps = Math.max(
        Math.abs(rowOf(cell) - rowOf(placed)),
        Math.abs(colOf(cell) - colOf(placed)),
      );
      const timing = { duration: 480, delay: 50 * steps };
      const lit = (look: Keyframe) => [{}, { ...look, offset: 0.12 }, { ...look, offset: 0.7 }, {}];
      const top = { offset: 0.35, transform: 'translateY(-20%)', easing: 'ease-in' };
      tile?.animate([{ easing: 'ease-out' }, top, {}], timing);
      tile?.animate(lit({ color: 'var(--dark)' }), timing);
      tile?.animate(lit({ background: 'var(--mint)' }), { ...timing, pseudoElement: '::before' });
    }
  });
}

/** Lines from the digits that are the reason to the cells they block. */
function Beams({ beams }: Reasons) {
  return (
    <svg className="beams" viewBox="0 0 9 9" aria-hidden="true">
      {beams.map(({ from, to }) => {
        const [right, down] = [colOf(to) - colOf(from), rowOf(to) - rowOf(from)];
        const length = Math.hypot(right, down);
        // From the edge of the tile, so that its digit stays easy to read.
        const [x, y] = [
          colOf(from) + 0.5 + (right / length) * 0.42,
          rowOf(from) + 0.5 + (down / length) * 0.42,
        ];
        return (
          <line
            key={`${from} ${to}`}
            x1={x}
            y1={y}
            x2={colOf(to) + 0.5}
            y2={rowOf(to) + 0.5}
            pathLength="1"
          />
        );
      })}
    </svg>
  );
}
