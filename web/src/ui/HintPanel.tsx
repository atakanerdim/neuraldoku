import { useEffect, useRef } from 'react';
import type { CellDigit } from '../engine/techniques';
import type { Help } from '../game/session';
import { digitText, whereText, whyText } from './hintText';
import type { HintView } from './hintText';
import type { Highlight } from './Board';
import styles from './HintPanel.module.css';
import { TECHNIQUE_NAMES } from './labels';
import { MOVES, properName } from './words';

type Props = {
  help: Help;
  views: readonly HintView[];
  index: number;
  /** What the board shows for this view; null if the hint has no steps. */
  highlight: Highlight | null;
  onIndex: (index: number) => void;
  onPlace: (placement: CellDigit) => void;
  onClose: () => void;
};

/** On a phone the hint lies over the bottom of the page; moves these cells out from under it. */
function uncover(hint: HTMLElement, cells: string) {
  const boxes = [...document.querySelectorAll(cells)].map((cell) => cell.getBoundingClientRect());
  const { top, left } = hint.getBoundingClientRect();
  const highest = Math.min(...boxes.map((box) => box.top));
  const covered = Math.max(...boxes.filter((b) => b.right > left).map((b) => b.bottom)) - top;
  const missing = highest < 0 ? highest : Math.max(0, Math.min(covered, highest));
  // Not with `scrollBy`: Firefox may take that back where the page was too short before the hint.
  if (missing) window.scrollTo(0, window.scrollY + missing);
}

/** Reveals a hint one stage at a time, so the player can stop and go on alone. */
export function HintPanel({ help, views, index, highlight, onIndex, onPlace, onClose }: Props) {
  const panel = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  // The panel may open below the edge of the screen, and its text grows between stages.
  useEffect(() => {
    // The panel itself is still on its way up. The place where it will lie does not move.
    const place = panel.current?.parentElement;
    if (!place) return;
    // Not returned: new browsers give a promise here, which React would call as a cleanup.
    void place.scrollIntoView({ block: 'nearest' });
    // The whole row, column or box and the reasons if there is room, the marked cells in any case.
    uncover(place, '.cell:is(.area, .because, .pattern, .target)');
    uncover(place, '.cell:is(.pattern, .target, .conflict)');
  }, [index]);

  const close = (
    <button type="button" className="text" onClick={onClose}>
      Close
    </button>
  );

  if (help.kind !== 'steps' || !highlight) {
    return (
      <section ref={panel} className={`paper ${styles.hint}`} aria-label="Hint">
        <p>
          {help.kind === 'wrong'
            ? help.cells.length === 1
              ? 'One of your digits is wrong: the red one.'
              : `${help.cells.length} of your digits are wrong: the red ones.`
            : 'None of the moves I know leads further on this board.'}
        </p>
        <div className={styles.buttons}>{close}</div>
      </section>
    );
  }

  const { step, stage, candidates, reasons } = highlight;
  const { step: number } = views[index]!;
  const { placement } = step;
  const text = {
    where: () => whereText(step),
    why: () =>
      whyText(step, candidates, number === 0) +
      (placement ? '' : ' The crossed-out digits cannot go there.'),
    digit: () => digitText(step, reasons, number === 0),
  }[stage]();
  const nextLabel = stage === 'where' ? 'Why?' : placement ? 'Show the digit' : 'Next step';

  return (
    <section ref={panel} className={`paper ${styles.hint}`} aria-label="Hint">
      <div className={styles.head}>
        <h2>Look for {MOVES[step.technique].one}</h2>
        <p className={styles.proper}>
          {help.steps.length > 1 && `Step ${number + 1} of ${help.steps.length}. `}
          <span className={stage === 'where' ? undefined : styles.said}>
            Sudoku players call it {properName(TECHNIQUE_NAMES[step.technique])}.
          </span>
        </p>
      </div>
      <p>{text}</p>
      <div className={styles.buttons}>
        <button
          ref={next}
          type="button"
          className="primary"
          onClick={() => (stage === 'digit' && placement ? onPlace(placement) : onIndex(index + 1))}
        >
          {stage === 'digit' && placement ? `Place ${placement.digit}` : nextLabel}
        </button>
        {index > 0 && (
          <button
            type="button"
            className="text"
            onClick={() => {
              // The first screen has no Back button to keep the focus.
              if (index === 1) next.current?.focus();
              onIndex(index - 1);
            }}
          >
            Back
          </button>
        )}
        {close}
      </div>
    </section>
  );
}
