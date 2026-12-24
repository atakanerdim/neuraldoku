import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { conflictsIn, digitsIn, has, PEERS, ROWS, sees, UNITS } from '../engine/grid';
import type { Step } from '../engine/techniques';
import type { HintStage } from '../game/events';
import type { GameState } from '../game/state';
import { cellName } from './labels';

export type Highlight = {
  /** The candidates the engine sees; shown in place of the player's notes. */
  candidates: readonly number[];
  step: Step;
  stage: HintStage;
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
  wrong: readonly number[];
  highlight: Highlight | null;
  /** The last digit was right: the tiles turn over. */
  solved?: boolean;
};

export function Board({ state, selected, onSelect, wrong, highlight, solved }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const { values, givens, notes } = state;
  const conflicts = conflictsIn(values);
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
      conflict: conflicts.has(cell) || wrong.includes(cell),
      pattern: inPattern,
      target: target !== 0,
    };
    const label = [
      cellName(cell),
      digit === 0 ? 'empty' : String(digit),
      flags.given && 'given',
      digit === 0 && marks !== 0 && `notes ${digitsIn(marks).join(', ')}`,
      flags.conflict && 'wrong',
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
          marks !== 0 && (
            <span className="marks">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                <span
                  key={d}
                  className={
                    eliminated.some((e) => e.digit === d)
                      ? 'eliminated'
                      : showsCandidates && step?.digits.includes(d)
                        ? 'key'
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
      className={solved ? 'board solved' : 'board'}
      role="grid"
      aria-label="Sudoku board"
      ref={grid}
    >
      {ROWS.map((cells, row) => (
        <div className="board-row" role="row" key={row} style={{ '--row': row } as CSSProperties}>
          {cells.map(cellView)}
        </div>
      ))}
    </div>
  );
}
