import type { Grid } from '../engine/grid';
import { plural } from '../ui/words';
import styles from './Film.module.css';
import { MiniBoard } from './MiniBoard';
import { brokenCells, changedCells, MAX_STEPS } from './thought';
import type { Thought } from './thought';

/** The button that started the thinking is gone by the time this one appears. */
const takeFocus = (button: HTMLElement | null) => button?.focus({ preventScroll: true });

type Props = {
  givens: Grid;
  thoughts: readonly Thought[];
  /** The step on the board, from 1. */
  shown: number;
  /** No more steps will come. */
  ended: boolean;
  playing: boolean;
  onShow: (step: number) => void;
  onPlay: () => void;
};

/** Every step of its thinking as a small picture of the board. Red is what breaks a rule. */
export function Film({ givens, thoughts, shown, ended, playing, onShow, onPlay }: Props) {
  const last = shown === thoughts.length;
  return (
    <section aria-label="Steps" className={styles.film}>
      <ol>
        {Array.from({ length: MAX_STEPS }, (_, i) => {
          const thought = thoughts[i];
          const step = i + 1;
          if (!thought) {
            return (
              <li key={i} aria-hidden="true" className={ended ? styles.unused : styles.slot}>
                {step}
              </li>
            );
          }
          const broken = brokenCells(givens, thought.digits);
          const before = thoughts[i - 1];
          const changed = before && changedCells(before.digits, thought.digits).length;
          const label = [
            `Step ${step}`,
            changed !== undefined && `${plural(changed, 'cell')} changed`,
            broken.size === 0
              ? 'solved'
              : `${plural(broken.size, 'cell breaks', 'cells break')} a rule`,
          ];
          return (
            <li key={i}>
              <button
                type="button"
                aria-label={label.filter(Boolean).join(', ')}
                aria-current={step === shown ? 'step' : undefined}
                onClick={() => onShow(step)}
              >
                <MiniBoard givens={givens} digits={thought.digits} broken={broken} />
              </button>
            </li>
          );
        })}
      </ol>
      <div className={styles.row}>
        <p>
          Step {Math.max(shown, 1)}
          {ended ? ` of ${thoughts.length}` : ` of up to ${MAX_STEPS}`}
        </p>
        <button ref={takeFocus} type="button" onClick={onPlay}>
          {playing ? 'Pause' : ended && last ? 'Watch again' : 'Go on'}
        </button>
      </div>
    </section>
  );
}
