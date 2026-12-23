import { useEffect, useRef } from 'react';
import type { CellDigit } from '../engine/techniques';
import type { Help } from '../game/session';
import { digitText, whereText, whyText } from './hintText';
import type { HintView } from './hintText';
import type { Highlight } from './Board';
import { TECHNIQUE_NAMES, TECHNIQUE_NOTES } from './labels';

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

/** On a phone the panel lies over the bottom of the page; moves the cells it is about out from under it. */
function uncoverMarkedCells(panel: HTMLElement) {
  const cells = document.querySelectorAll('.cell:is(.pattern, .target, .conflict)');
  const boxes = [...cells].map((cell) => cell.getBoundingClientRect());
  const { top, left } = panel.getBoundingClientRect();
  const highest = Math.min(...boxes.map((box) => box.top));
  const covered = Math.max(...boxes.filter((b) => b.right > left).map((b) => b.bottom)) - top;
  if (highest < 0) window.scrollBy(0, highest);
  else if (covered > 0) window.scrollBy(0, Math.min(covered, highest));
}

/** Reveals a hint one stage at a time, so the player can stop and go on alone. */
export function HintPanel({ help, views, index, highlight, onIndex, onPlace, onClose }: Props) {
  const panel = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  // The panel may open below the edge of the screen, and its text grows between stages.
  useEffect(() => {
    // Not returned: new browsers give a promise here, which React would call as a cleanup.
    void panel.current?.scrollIntoView({ block: 'nearest' });
    if (panel.current) uncoverMarkedCells(panel.current);
  }, [index]);

  const close = (
    <button type="button" onClick={onClose}>
      Close
    </button>
  );

  if (help.kind !== 'steps' || !highlight) {
    return (
      <section ref={panel} className="hint" aria-label="Hint">
        <p>
          {help.kind === 'wrong'
            ? help.cells.length === 1
              ? 'There is 1 wrong digit on the board; it is marked.'
              : `There are ${help.cells.length} wrong digits on the board; they are marked.`
            : 'The techniques I know give no further step on this board.'}
        </p>
        <div className="hint-actions">{close}</div>
      </section>
    );
  }

  const { step, stage, candidates } = highlight;
  const { step: number } = views[index]!;
  const { placement } = step;
  const text = {
    where: () => `${TECHNIQUE_NOTES[step.technique]}. ${whereText(step)}`,
    why: () =>
      whyText(step, candidates, number === 0) +
      (placement ? '' : ' The crossed-out candidates are eliminated.'),
    digit: () => digitText(step),
  }[stage]();
  const nextLabel = stage === 'where' ? 'Why?' : placement ? 'Show the digit' : 'Next step';

  return (
    <section ref={panel} className="hint" aria-label="Hint">
      <div className="hint-head">
        <h2>{TECHNIQUE_NAMES[step.technique]}</h2>
        {help.steps.length > 1 && (
          <p>
            Step {number + 1} / {help.steps.length}
          </p>
        )}
      </div>
      <p>{text}</p>
      <div className="hint-actions">
        {index > 0 && (
          <button
            type="button"
            onClick={() => {
              // The first screen has no Back button to keep the focus.
              if (index === 1) next.current?.focus();
              onIndex(index - 1);
            }}
          >
            Back
          </button>
        )}
        <button
          ref={next}
          type="button"
          className="primary"
          onClick={() => (stage === 'digit' && placement ? onPlace(placement) : onIndex(index + 1))}
        >
          {stage === 'digit' && placement ? `Place ${placement.digit}` : nextLabel}
        </button>
        {close}
      </div>
    </section>
  );
}
