import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Doku } from '../doku/Doku';
import type { Skill } from '../predict/lesson';
import { Glyph } from '../ui/Glyph';
import { formatPercent, TECHNIQUE_NAMES } from '../ui/labels';
import { isStill, useGlide, useQueue, useSeen, useSize } from '../ui/motion';
import { Pips } from '../ui/Pips';
import { formatCount, inTen, MOVES, plural, properName } from '../ui/words';
import styles from './Deck.module.css';
import { newsOf } from './News';
import { usePerson, YOU } from './text';

/** Cards that people have laid down by hand. */
const TILTS = [-1.6, 1.1, -0.6, 1.7, -1.2, 0.8, -1.5, 1.3, -0.9, 1.5];
const tilt = (i: number) => ({ '--tilt': `${TILTS[i % TILTS.length]}deg` }) as CSSProperties;

type CardProps = {
  skill: Skill;
  tilt: CSSProperties;
  /** Waits for its turn among the cards that have news. */
  queue: (start: () => void) => void;
  onOpen: () => void;
};

/** A card that lies face up. What the latest round did to it happens when someone sees it. */
function Card({ skill, tilt, queue, onOpen }: CardProps) {
  const { technique, chance, before } = skill;
  const news = newsOf(skill);
  const [card, seen] = useSeen<HTMLLIElement>();
  const [told, setTold] = useState(isStill);
  useEffect(() => {
    if (news && seen) queue(() => setTold(true));
  }, [news, seen, queue]);
  const from = news === 'changed' ? before : chance;
  const now = useGlide(from, chance, told && news === 'changed');
  const look = `paper ${styles.card} ${(told && news && styles[news]) || ''}`;
  return (
    <li style={tilt} ref={card}>
      <button type="button" className={look} onClick={onOpen}>
        <span className={styles.chance}>
          <b>{formatPercent(now)}</b>
          {news === 'changed' && <small>was {formatPercent(before)}</small>}
          {news === 'turned' && <small className={styles.new}>new</small>}
        </span>
        <Glyph technique={technique} />
        <Pips from={from} to={now} />
        <strong>{MOVES[technique].name}</strong>
        {news === 'turned' && !isStill() && (
          <span className={styles.cover}>
            <CardBack />
          </span>
        )}
      </button>
    </li>
  );
}

type DeckProps = {
  skills: readonly Skill[];
  /** The latest round still goes on. */
  open: boolean;
};

/** One card for every kind of move, face down until the player has met it. */
export function Deck({ skills, open: playing }: DeckProps) {
  const person = usePerson();
  const [open, setOpen] = useState<Skill | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const queue = useQueue(350);
  const show = (skill: Skill) => {
    setOpen(skill);
    sheet.current?.showModal();
  };
  const close = () => sheet.current?.close();
  const met = skills.filter(({ outcomes }) => outcomes.length > 0);
  const unmet = skills.filter(({ outcomes }) => outcomes.length === 0);

  return (
    <>
      <div className={styles.decks}>
        {met.length > 0 && (
          <ul className={styles.deck} aria-label="Kinds of moves">
            {met.map((skill, i) => (
              <Card
                key={skill.technique}
                skill={skill}
                tilt={tilt(i)}
                queue={queue}
                onOpen={() => show(skill)}
              />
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
      </div>

      <dialog
        ref={sheet}
        className={`paper ${styles.sheet}`}
        aria-labelledby="sheet-title"
        // A tap next to the sheet closes it, like the Escape key.
        onClick={(event) => event.target === event.currentTarget && close()}
        onClose={() => setOpen(null)}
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
            <Tries skill={open} round={playing ? 'this round' : 'last round'} />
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

type TriesProps = {
  skill: Skill;
  /** What to call the latest round. */
  round: string;
};

/**
 * Every try at the height of what Doku expected of it: a hit lifts the next one, a miss lowers it.
 * When the sheet opens, Doku walks along them.
 */
function Tries({ skill, round }: TriesProps) {
  const { technique, chance, outcomes, beliefs, latest } = skill;
  const { they, them, their } = usePerson();
  /** "a hinge" without its article. */
  const each = MOVES[technique].one.replace(/^an? /, '');
  const [box, size] = useSize<HTMLElement>();
  const width = size.width || 520;
  const shown = Math.floor((width - LEFT - RIGHT) / STEP) - 1;
  const from = Math.max(0, outcomes.length - shown);
  const [tries, path] = [outcomes.slice(from), beliefs.slice(from)];

  const gap = Math.min(56, (width - LEFT - RIGHT - 12) / Math.max(1, path.length - 1));
  const x = (i: number) => LEFT + 12 + i * gap;
  const y = (p: number) => 14 + (1 - p) * (HEIGHT - 28);
  const last = path.length - 1;

  const [walking, setWalking] = useState(isStill);
  const queue = useQueue(350);
  useEffect(() => queue(() => setWalking(true)), [queue]);
  const step = useGlide(0, last, walking, Math.min(2.4, 0.5 + last * 0.15));
  const past = Math.floor(step);
  const here = path[past]! + ((path[past + 1] ?? path[past]!) - path[past]!) * (step - past);
  const line = [...path.slice(0, past + 1).map((p, i) => [x(i), y(p)]), [x(step), y(here)]];

  /** The first try of the latest round; it needs no mark when there was no other round. */
  const since = Math.max(0, outcomes.length - latest - from);
  const marked = latest > 0 && latest < outcomes.length;

  return (
    <figure className={styles.tries} ref={box}>
      <svg
        width={width}
        height={HEIGHT + (marked ? 18 : 0)}
        role="img"
        aria-label={`It gives the next one ${formatPercent(chance)}, after ${plural(outcomes.length, 'try', 'tries')}.`}
      >
        {marked && (
          <g className={styles.latest}>
            <rect
              x={x(since) - 12}
              y="0"
              width={x(last - 1) - x(since) + 24}
              height={HEIGHT}
              rx="8"
            />
            <text x={x(last - 1) + 12} y={HEIGHT + 15} textAnchor="end">
              {round}
            </text>
          </g>
        )}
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
        <polyline points={line.join(' ')} />
        {tries.map(
          (hit, i) =>
            i < step && (
              <rect
                key={i}
                x={x(i) - 7}
                y={y(path[i]!) - 7}
                width="14"
                height="14"
                rx="4"
                className={hit ? styles.hit : styles.miss}
              />
            ),
        )}
        <svg x={x(step) - 20} y={y(here) - 20} width="40" height="40">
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
              the last {tries.length} of {formatCount(outcomes.length)}
            </span>
          )}
        </p>
      )}
      <figcaption>
        {outcomes.length === 0
          ? `I have never seen ${them} try one. From ${their} other moves I guess ${inTen(chance)}.`
          : `I expect ${them} to get ${inTen(chance)} right. Every ${each} ${they} get right lifts me, and every miss pulls me down.`}
      </figcaption>
    </figure>
  );
}
