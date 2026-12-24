import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Doku } from '../../doku/Doku';
import type { GameRecord } from '../../game/events';
import { formatPercent } from '../../ui/labels';
import { isStill, useFrames, useSeen } from '../../ui/motion';
import { formatCount, MOVES } from '../../ui/words';
import { DOKU_SIZE, paintDoku } from './figures';
import { filmOf } from './film';
import type { Beat } from './film';
import { frameAround, groundOf, middleOf, placeOf } from './ground';
import type { Frame, Place } from './ground';
import { journeyOf } from './journey';
import { landOf, sharesAt } from './land';
import styles from './Land.module.css';
import { LandMap } from './LandMap';
import type { MapHandle, View } from './LandMap';

/** Room around the journey, in units of the land. */
const MARGIN = 0.34;
/** Footprints closer together than this would only smear. */
const APART = 0.034;

type Print = Place & { index: number; surprise: boolean; success: boolean };

/** What stays on the paper: a dot for a step, a tile where a surprise made it jump. */
function printsOf(beats: readonly Beat[], frame: Frame, from: Place): Print[] {
  const prints: Print[] = [];
  const last = { step: from, surprise: { u: 9, v: 9 } };
  beats.forEach(({ from, to, surprise, success }, index) => {
    const place = placeOf(frame, surprise ? from : to);
    const kind = surprise ? 'surprise' : 'step';
    if (Math.hypot(place.u - last[kind].u, place.v - last[kind].v) < APART) return;
    last[kind] = place;
    prints.push({ ...place, index, surprise, success });
  });
  return prints;
}

const gameText = (game: number) => (game === 0 ? 'Before the first game' : `After game ${game}`);

type Shown = {
  /** So many games are in its head. */
  upTo: number;
  /** While the film runs: the latest surprise, and whether Doku is still in the air. */
  surprise?: Beat;
  startled?: boolean;
};

/** What runs: all games, or the player's last one, which starts by itself. */
type Showing = 'all' | 'last';
/** The last game waits a moment before it starts, and then takes about this long (s). */
const [PAUSE, SHORT] = [0.8, 5];

type Props = {
  games: readonly GameRecord[];
  /** Not the visitor's own games. */
  example: boolean;
  title: ReactNode;
  /** What the map is, in a few words. On a wide screen they stand next to it, below the title. */
  children: ReactNode;
};

const Count = ({ of, one, many = `${one}s` }: { of: number; one: string; many?: string }) => (
  <>
    <b>{formatCount(of)}</b> {of === 1 ? one : many}
  </>
);

/** The decision model on its map: with every move of the player it takes one step. */
export function Journey({ games, example, title, children }: Props) {
  const map = useRef<MapHandle>(null);
  const [head, inView] = useSeen<HTMLDivElement>();

  const journey = useMemo(() => journeyOf(games), [games]);
  const { beats, before, end } = useMemo(() => filmOf(journey), [journey]);
  const count = journey.games.length;
  /** The land as it was before the film, and after each of its games. */
  const lands = useMemo(
    () =>
      Array.from({ length: count - before + 1 }, (_, i) =>
        landOf(journey.games.slice(0, before + i).flatMap(({ attempts }) => attempts)),
      ),
    [journey, before, count],
  );
  const whole = lands.at(-1)!;
  const frame = useMemo(() => {
    const spots = [journey.from, ...lands.map(({ best }) => best), ...beats.map(({ to }) => to)];
    return frameAround(middleOf(spots), spots, MARGIN);
  }, [journey, lands, beats]);
  const home = placeOf(frame, journey.from);
  const prints = useMemo(
    () => printsOf(beats, frame, placeOf(frame, journey.from)),
    [beats, frame, journey],
  );

  // Whoever opens the lab sees at once what their last game changed. A visitor without games sees
  // all those of the made-up player.
  const [playing, setPlaying] = useState<Showing | null>(() =>
    isStill() ? null : example ? 'all' : 'last',
  );
  const [shown, setShown] = useState<Shown>({
    upTo: playing === 'last' ? count - 1 : playing ? before : count,
  });
  const { upTo, surprise, startled } = shown;
  const ground = useMemo(
    () => groundOf(lands[upTo - before]!, frame),
    [lands, upTo, before, frame],
  );

  const lastOf = (game: number) => beats.findLastIndex((beat) => beat.game <= game);
  const placeAt = (index: number, share: number): Place & { lift: number } => {
    const beat = beats[index];
    if (!beat) return { ...home, lift: 0 };
    // It rests a moment before the next step.
    const part = Math.min(1, share / 0.7);
    const way = part * part * (3 - 2 * part);
    const [from, to] = [placeOf(frame, beat.from), placeOf(frame, beat.to)];
    return {
      u: from.u + (to.u - from.u) * way,
      v: from.v + (to.v - from.v) * way,
      lift: beat.surprise ? Math.sin(Math.PI * part) : 0,
    };
  };
  /** When the first step of what plays begins. */
  const since = beats[lastOf(playing === 'last' ? count - 1 : before) + 1]?.start ?? 0;
  /** The step it is taking, how far it is into it, and how long it still waits before the first. */
  const now = useRef({ time: since, index: lastOf(upTo), share: 1, wait: PAUSE });
  const standing = () => placeAt(now.current.index, now.current.share);
  const eyesOn = ({ u, v }: Place) => ({ x: u, y: 0.7 - 0.3 * v });
  const [gaze, setGaze] = useState(() => eyesOn(placeAt(lastOf(upTo), 1)));
  const look = () => {
    const { x, y } = eyesOn(standing());
    if (Math.hypot(x - gaze.x, y - gaze.y) > 0.05) setGaze({ x, y });
  };

  const paint = (c: CanvasRenderingContext2D, { x, y, unit }: View) => {
    const { index } = now.current;
    const here = standing();
    c.strokeStyle = '#2b0718';
    // The spot of the typical new player, where everyone starts.
    c.lineWidth = unit * 0.7;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(x(home), y(home), unit * 1.5, 0, 7);
    c.fill();
    c.stroke();
    for (const surprises of [false, true]) {
      for (const print of prints) {
        if (print.index > index) break;
        if (print.surprise !== surprises) continue;
        const r = unit * (surprises ? 1.35 : 0.62);
        c.beginPath();
        c.roundRect(x(print) - r, y(print) - r, r * 2, r * 2, r * (surprises ? 0.55 : 1));
        c.fillStyle = surprises && print.success ? '#7fe0c3' : '#ffffff';
        c.fill();
        c.lineWidth = unit * (surprises ? 0.6 : 0.4);
        c.stroke();
      }
    }
    // A surprise sends out a ring.
    const beat = beats[index];
    if (beat?.surprise && now.current.share < 1) {
      const { share } = now.current;
      const place = placeOf(frame, beat.from);
      c.globalAlpha = 1 - share;
      c.strokeStyle = '#ffffff';
      c.lineWidth = unit * 1.6 * (1 - share);
      c.beginPath();
      c.arc(x(place), y(place), unit * (4 + 11 * share), 0, 7);
      c.stroke();
      c.globalAlpha = 1;
    }
    paintDoku(c, x(here), y(here), unit * DOKU_SIZE, here.lift * unit * 8);
  };

  const goTo = (game: number) => {
    setPlaying(null);
    setShown({ upTo: game });
    now.current = { time: 0, index: lastOf(game), share: 1, wait: 0 };
    look();
  };
  const play = () => {
    now.current = { time: 0, index: lastOf(before), share: 1, wait: 0 };
    setShown({ upTo: before });
    setPlaying('all');
    look();
    // On a phone the button lies below the map.
    const { top, bottom } = head.current!.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight)
      head.current!.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const speed = playing === 'last' ? Math.max(0.4, (end - since) / SHORT) : 1;
  useFrames(playing !== null && inView, (seconds) => {
    const state = now.current;
    state.wait -= seconds;
    if (state.wait > 0) return;
    state.time += seconds * speed;
    while (state.index < beats.length - 1 && beats[state.index + 1]!.start <= state.time)
      state.index += 1;
    const beat = beats[state.index];
    // Before the first step.
    if (!beat) return;
    state.share = beat.seconds > 0 ? Math.min(1, (state.time - beat.start) / beat.seconds) : 1;
    const isOver = state.index === beats.length - 1 && state.share === 1;
    const inAir = beat.surprise && state.share < 0.7;
    if (isOver) {
      setPlaying(null);
      setShown({ upTo: count });
    } else if (beat.game !== upTo || inAir !== !!startled || (inAir && beat !== surprise)) {
      const latest = inAir ? beat : beat.game === surprise?.game ? surprise : undefined;
      setShown({ upTo: beat.game, surprise: latest, startled: inAir });
    }
    look();
    map.current?.repaint();
    return !isOver;
  });

  const them = example ? 'them' : 'you';
  const seen = beats.filter((beat) => beat.game <= upTo);
  const startling = (success: boolean) =>
    seen.filter((beat) => beat.surprise && beat.success === success).length;
  const [misses, successes] = [startling(false), startling(true)];
  const spots = {
    doku: seen.at(-1)?.to ?? journey.from,
    flag: ground.land.best,
  };
  const rows = [
    ['Doku’s guess', spots.doku],
    ['Best fit', spots.flag],
  ] as const;

  return (
    <div className={styles.journey}>
      {title}
      <div className={styles.head} ref={head}>
        <Doku lead brow mood={startled ? 'wow' : 'calm'} look={gaze} className={styles.brow} />
        <div className={styles.frame}>
          <LandMap
            ref={map}
            ground={ground}
            paint={paint}
            flag={upTo === 0 ? 'Anyone' : example ? 'Them' : 'You'}
            doku={placeOf(ground, spots.doku)}
            label={`Layers of paper with a hole. Doku has walked from the typical new player to the spot that fits ${them} best.`}
          >
            {playing && (
              <p className={styles.caption} aria-hidden="true">
                <b>{playing === 'last' ? 'Your last game' : `Game ${Math.max(1, upTo)}`}</b>
                {surprise && (
                  <span>
                    {MOVES[surprise.technique].name.toLowerCase()},{' '}
                    {surprise.success ? 'right!' : 'missed!'}
                  </span>
                )}
              </p>
            )}
          </LandMap>
          <span className={styles.across} aria-hidden="true">
            better at quick moves
          </span>
          <span className={styles.up} aria-hidden="true">
            better at tricky moves
          </span>
        </div>
      </div>

      {children}

      <section className={`paper ${styles.desk}`} aria-label={`How it got to know ${them}`}>
        {!isStill() && (
          <button
            type="button"
            className="primary big"
            onClick={playing === 'all' ? () => goTo(count) : play}
          >
            {playing === 'all' ? 'Skip to the end' : `Watch it get to know ${them}`}
          </button>
        )}
        <label className={styles.slider}>
          <span>{gameText(upTo)}</span>
          <input
            type="range"
            min={before}
            max={count}
            value={upTo}
            aria-label="Games in its head"
            aria-valuetext={gameText(upTo)}
            onChange={(event) => goTo(Number(event.target.value))}
          />
        </label>
        <table className={styles.spots}>
          <caption>How often {example ? 'they' : 'you'} get it right</caption>
          <thead>
            <tr>
              <td />
              <th scope="col">Quick moves</th>
              <th scope="col">Tricky moves</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, spot], i) => (
              <tr key={name}>
                <th scope="row">
                  <span>
                    {i === 0 ? (
                      <Doku look={{ x: 0, y: 0 }} />
                    ) : (
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M5 22V3h15l-4 5 4 5H7.5v9z" fill="currentColor" />
                      </svg>
                    )}
                    {name}
                  </span>
                </th>
                {sharesAt(whole, spot).map((share, axis) => (
                  <td key={axis}>{share === null ? 'none yet' : formatPercent(share)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <ul className={styles.tally}>
          <li>
            <i className={styles.step} />
            <Count of={seen.length - misses - successes} one="move" /> went as expected. Each is a
            small step.
          </li>
          <li>
            <i />
            <Count of={misses} one="miss" many="misses" /> surprised it. Each one makes it jump.
          </li>
          {beats.some((beat) => beat.surprise && beat.success) && (
            <li>
              <i className={styles.hit} />
              <Count of={successes} one="right move" /> surprised it too.
            </li>
          )}
        </ul>
        <p className="soft">Quick moves are only spots and only digits. Tricky ones need notes.</p>
      </section>
    </div>
  );
}
