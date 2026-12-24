import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Doku } from '../doku/Doku';
import type { Skill } from '../predict/lesson';
import { Glyph } from '../ui/Glyph';
import { formatPercent, TECHNIQUE_NAMES } from '../ui/labels';
import { useSize } from '../ui/motion';
import { Pips } from '../ui/Pips';
import { inTen, MOVES, plural, properName } from '../ui/words';
import styles from './Deck.module.css';
import { usePerson, YOU } from './text';

/** Cards that people have laid down by hand. */
const TILTS = [-1.6, 1.1, -0.6, 1.7, -1.2, 0.8, -1.5, 1.3, -0.9, 1.5];
const tilt = (i: number) => ({ '--tilt': `${TILTS[i % TILTS.length]}deg` }) as CSSProperties;

/** One card for every kind of move, face down until the player has met it. */
export function Deck({ skills }: { skills: readonly Skill[] }) {
  const person = usePerson();
  const [open, setOpen] = useState<Skill | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const show = (skill: Skill) => {
    setOpen(skill);
    sheet.current?.showModal();
  };
  const close = () => sheet.current?.close();
  const met = skills.filter(({ outcomes }) => outcomes.length > 0);
  const unmet = skills.filter(({ outcomes }) => outcomes.length === 0);

  return (
    <>
      {met.length > 0 && (
        <ul className={styles.deck} aria-label="Kinds of moves">
          {met.map((skill, i) => (
            <li key={skill.technique} style={tilt(i)}>
              <button type="button" className={`paper ${styles.card}`} onClick={() => show(skill)}>
                <b>{formatPercent(skill.chance)}</b>
                <Glyph technique={skill.technique} />
                <Pips to={skill.chance} />
                <strong>{MOVES[skill.technique].name}</strong>
              </button>
            </li>
          ))}
        </ul>
      )}
      {unmet.length > 0 && (
        <ul className={`${styles.deck} ${styles.unmet}`} aria-label="Kinds of moves not met yet">
          {unmet.map((skill, i) => (
            <li key={skill.technique} style={tilt(met.length + i)}>
              <button
                type="button"
                className={`${styles.card} ${styles.down}`}
                onClick={() => show(skill)}
              >
                <CardBack />
                <strong>{MOVES[skill.technique].name}</strong>
                <small>not met yet</small>
              </button>
            </li>
          ))}
        </ul>
      )}

      <dialog
        ref={sheet}
        className={`paper ${styles.sheet}`}
        aria-labelledby="sheet-title"
        // A tap next to the sheet closes it, like the Escape key.
        onClick={(event) => event.target === event.currentTarget && close()}
      >
        {open && (
          <div>
            <div className={styles.head}>
              <Glyph technique={open.technique} />
              <div>
                <h2 id="sheet-title">{MOVES[open.technique].name}</h2>
                <p>{MOVES[open.technique].what}</p>
                <p className="soft">
                  Sudoku players call it {properName(TECHNIQUE_NAMES[open.technique])}.
                </p>
              </div>
            </div>
            <Tries skill={open} />
            <div className="actions">
              {person === YOU && (
                <a href="#" className="button primary" onClick={close}>
                  Play the next round
                </a>
              )}
              <button type="button" className="text" onClick={close}>
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}

const CardBack = () => (
  <svg className={styles.back} viewBox="0 0 60 60" aria-hidden="true">
    {Array.from({ length: 9 }, (_, i) => (
      <rect
        key={i}
        x={6 + (i % 3) * 17}
        y={6 + Math.floor(i / 3) * 17}
        width="14"
        height="14"
        rx="3.5"
      />
    ))}
  </svg>
);

const HEIGHT = 208;
/** Room for the words on the left, and for Doku on the right. */
const [LEFT, RIGHT] = [66, 30];
/** From one try to the next; the marks are 14 wide. */
const STEP = 17;

/** Every try at the height of what Doku expected of it: a hit lifts the next one, a miss lowers it. */
function Tries({ skill: { technique, chance, outcomes, beliefs } }: { skill: Skill }) {
  const { they, them, their } = usePerson();
  const [box, size] = useSize<HTMLElement>();
  const width = size.width || 520;
  const shown = Math.floor((width - LEFT - RIGHT) / STEP) - 1;
  const from = Math.max(0, outcomes.length - shown);
  const [tries, path] = [outcomes.slice(from), beliefs.slice(from)];

  const gap = Math.min(56, (width - LEFT - RIGHT - 12) / Math.max(1, path.length - 1));
  const x = (i: number) => LEFT + 12 + i * gap;
  const y = (p: number) => 14 + (1 - p) * (HEIGHT - 28);
  const last = path.length - 1;

  return (
    <figure className={styles.tries} ref={box}>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`It gives the next one ${formatPercent(chance)}, after ${plural(outcomes.length, 'try', 'tries')}.`}
      >
        {(
          [
            [1, 'always'],
            [0.5, 'half'],
            [0, 'never'],
          ] as const
        ).map(([p, name]) => (
          <g key={name}>
            <line x1={LEFT - 6} x2={width} y1={y(p)} y2={y(p)} />
            <text x={LEFT - 14} y={y(p) + 5} textAnchor="end">
              {name}
            </text>
          </g>
        ))}
        <polyline points={path.map((p, i) => `${x(i)},${y(p)}`).join(' ')} />
        {tries.map((hit, i) => (
          <rect
            key={i}
            x={x(i) - 7}
            y={y(path[i]!) - 7}
            width="14"
            height="14"
            rx="4"
            className={hit ? styles.hit : styles.miss}
          />
        ))}
        <svg x={x(last) - 20} y={y(path[last]!) - 20} width="40" height="40">
          <Doku look={{ x: -0.6, y: 0.2 }} />
        </svg>
      </svg>
      {tries.length > 0 && (
        <p className={`key ${styles.legend}`} aria-hidden="true">
          <span>
            <i className={styles.hitKey} />
            right
          </span>
          <span>
            <i className={styles.missKey} />
            missed
          </span>
          {from > 0 && (
            <span>
              the last {tries.length} of {outcomes.length}
            </span>
          )}
        </p>
      )}
      <figcaption>
        {outcomes.length === 0
          ? `I have never seen ${them} try one. From ${their} other moves I guess ${inTen(chance)}.`
          : `I expect ${them} to get ${inTen(chance)} right. Every ${MOVES[technique].name.toLowerCase()} ${they} get right lifts me, and every miss pulls me down.`}
      </figcaption>
    </figure>
  );
}
