import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import type { Chances } from '../../engine/choose';
import { TECHNIQUES } from '../../engine/techniques';
import type { Technique } from '../../engine/techniques';
import type { GameRecord } from '../../game/events';
import { chancesFor, TEMPERS, temperOf } from '../../predict/decision';
import { capital } from '../../profile/text';
import { Speaker } from '../../solver/Speaker';
import { Glyph } from '../../ui/Glyph';
import { formatPercent } from '../../ui/labels';
import { isStill, useSeen, useSize } from '../../ui/motion';
import { NextSlip, Temper } from '../../ui/Slip';
import type { NextRound, Offer } from '../../ui/useNextRound';
import { MOVES, timesInTen } from '../../ui/words';
import landStyles from './Land.module.css';
import styles from './Pick.module.css';

const GAP = 4;
/** The line on the narrowest phone (px). Before it has been measured, nothing may stick out. */
const NARROWEST = 240;

type Tile = { id: Technique; left: number; row: number };

/** A tile for every kind of move, by its chance. One that would cover another stands on top of it. */
function tilesFor(chances: Chances, width: number, side: number): Tile[] {
  const rows: number[][] = [];
  return TECHNIQUES.map(({ id }) => {
    const left = chances[id] * (width - side);
    const taken = (row: number) => rows[row]?.some((other) => Math.abs(other - left) < side + GAP);
    let row = 0;
    while (taken(row)) row++;
    (rows[row] ??= []).push(left);
    return { id, left, row };
  });
}

type LineProps = {
  chances: Chances;
  target: number;
  /** The trickiest move of the puzzle it picked, or the new ones that the puzzle is there for. */
  picked: readonly Technique[];
  /** Someone sees it: the tiles may land. */
  there: boolean;
};

function Line({ chances, target, picked, there }: LineProps) {
  const [box, size] = useSize<HTMLDivElement>();
  const [asked, setAsked] = useState<Technique | null>(null);
  const width = size.width || NARROWEST;
  const side = Math.max(28, Math.min(46, width / 11));
  const tiles = useMemo(() => tilesFor(chances, width, side), [chances, width, side]);
  const high = Math.max(...tiles.map(({ row }) => row)) + 1;
  const shown = asked ?? picked[0];

  const ask = (event: PointerEvent) => {
    const { left, bottom } = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - left, bottom - event.clientY];
    const away = ({ left, row }: Tile) =>
      Math.hypot(left + side / 2 - x, (row + 0.5) * (side + GAP) - y);
    setAsked(tiles.reduce((a, b) => (away(b) < away(a) ? b : a)).id);
  };

  return (
    <div className={there ? styles.there : undefined}>
      <div
        ref={box}
        className={styles.line}
        style={{ '--side': `${side}px`, height: high * (side + GAP) + 48 } as CSSProperties}
        role="img"
        aria-label={`How often Doku expects each kind of move to go right: ${TECHNIQUES.map(
          ({ id }) => `${MOVES[id].name} ${formatPercent(chances[id])}`,
        ).join(', ')}. The flag stands at ${formatPercent(target)}.`}
        onPointerMove={ask}
        onPointerDown={ask}
        onPointerLeave={() => setAsked(null)}
      >
        <span
          className={styles.flag}
          // A share of the line, so that the flag does not lag behind when the window changes.
          style={{ left: there ? `calc(${target * 100}% + ${(0.5 - target) * side}px)` : '100%' }}
        >
          <b>{temperOf(target).name}</b>
        </span>
        {tiles.map(({ id, left, row }, i) => {
          const look = [picked.includes(id) && styles.picked, id === asked && styles.asked];
          const place = { left, bottom: row * (side + GAP) + GAP, '--turn': i } as CSSProperties;
          return (
            <span
              key={id}
              className={[styles.tile, ...look].filter(Boolean).join(' ')}
              style={place}
            >
              <Glyph technique={id} />
            </span>
          );
        })}
      </div>
      <p className={styles.axis} aria-hidden="true">
        <span>never right</span>
        <span>half</span>
        <span>always right</span>
      </p>
      <p className={styles.readout}>
        {shown && (
          <>
            <strong>{MOVES[shown].name}</strong>: right {timesInTen(chances[shown])}
          </>
        )}
      </p>
    </div>
  );
}

/** The picked tile goes over to the slip, where its picture is. */
function fly(section: HTMLElement) {
  const tile = section.querySelector(`.${styles.picked}`);
  const goal = section.querySelector(`.${styles.side} svg`);
  if (!tile || !goal || isStill() || !('animate' in Element.prototype)) return;
  const [from, to] = [tile.getBoundingClientRect(), goal.getBoundingClientRect()];
  const copy = tile.cloneNode(true) as HTMLElement;
  copy.className = styles.flying!;
  copy.style.cssText = `width: ${from.width}px`;
  document.body.append(copy);
  const at = ({ left, top, width, height }: DOMRect) =>
    `translate(${left + width / 2}px, ${top + height / 2}px) translate(-50%, -50%) scale(${width / from.width})`;
  const timing = { duration: 650, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' };
  goal.animate([{ opacity: 0 }, { opacity: 0, offset: 0.95 }, {}], timing);
  copy.animate([{ transform: at(from) }, { transform: at(to) }], timing).onfinish = () =>
    copy.remove();
  return () => copy.remove();
}

/** Why the pick is not the move closest to the flag. */
function whyNot(nearest: Technique, { technique, trying }: NextRound['choice']): string | null {
  if (trying)
    return 'Every fifth round is for a move you have never tried. Then the flag comes second.';
  if (technique === nearest) return null;
  const others = capital(MOVES[nearest].many);
  return `${others} are closer to the flag, but every puzzle with them had something trickier in it, too.`;
}

type Props = {
  games: readonly GameRecord[];
  /** The games are those of the made-up player. */
  example: boolean;
  offer: Offer;
  /** Goes on with the open game. Until it ends, nothing new is picked. */
  onBack: (() => void) | null;
};

/** From what Doku knows to what it does: the decision between one game and the next. */
export function Pick({ games, example, offer, onBack }: Props) {
  // The made-up player's puzzles are none of the visitor's business: this flag is only a trial.
  const [trial, setTrial] = useState<number>(TEMPERS[0].target);
  const chances = useMemo(() => chancesFor(games), [games]);
  const target = example ? trial : offer.target;
  const round = example || onBack ? null : offer.round;
  const nearest = TECHNIQUES.map(({ id }) => id).reduce((a, b) =>
    Math.abs(chances[b] - target) < Math.abs(chances[a] - target) ? b : a,
  );
  const choice = round?.choice;
  const picked = choice ? (choice.trying ?? [choice.technique]) : [nearest];

  // One thing after the other: the tiles land, the flag finds its place, and then a tile is picked.
  const [section, seen] = useSeen<HTMLElement>();
  const [settled, setSettled] = useState<number | null>(null);
  const ready = isStill() || settled === target;
  useEffect(() => {
    if (!seen || settled === target) return;
    const timer = setTimeout(() => setSettled(target), settled === null ? 1500 : 600);
    return () => clearTimeout(timer);
  }, [seen, settled, target]);
  const landed = ready && round;
  useEffect(() => {
    if (landed && section.current) return fly(section.current);
  }, [landed, section]);

  const waiting = !example && !onBack && !round;
  const but = ready && choice && whyNot(nearest, choice);
  const [them, their] = example ? ['them', 'their'] : ['you', 'your'];
  return (
    <section className={styles.pick} aria-labelledby="pick" ref={section}>
      <div className={landStyles.lead}>
        <h2 id="pick">How it picks {their} next round</h2>
        <p>
          Every tile is a kind of move: the further right, the more often Doku expects {them} to get
          it right. You plant the flag. Doku picks the puzzle whose trickiest move is closest to it.
        </p>
      </div>
      <div className={`paper ${styles.sheet}`}>
        <Temper on={them} target={target} onTarget={example ? setTrial : offer.onTarget} />
        <Line
          chances={chances}
          target={target}
          picked={ready && !waiting ? picked : []}
          there={seen || isStill()}
        />
        {but && <p className={styles.but}>{but}</p>}
      </div>
      <div className={styles.side}>
        {onBack ? (
          <>
            <Speaker second mood="smug">
              You have a game open. After it I pick again, with what it taught me.
            </Speaker>
            <button type="button" className="button primary big" onClick={onBack}>
              Back to your game
            </button>
          </>
        ) : example ? (
          <>
            <Speaker second mood="smug">
              Now I would look for a puzzle that turns on {MOVES[nearest].one}.
            </Speaker>
            <a href="#" className="button primary big">
              Play a round of your own
            </a>
          </>
        ) : (
          <NextSlip past={games} {...offer} plain />
        )}
      </div>
    </section>
  );
}
