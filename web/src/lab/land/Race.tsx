import { useMemo, useRef, useState } from 'react';
import type { OptimizerId } from '../ml/optimizers';
import { formatNumber } from '../format';
import { isStill, useFrames, useNear } from '../../ui/motion';
import { plural } from '../../ui/words';
import { paintWalker } from './figures';
import { frameAround, groundOf, placeOf, spotAt } from './ground';
import type { Place } from './ground';
import { curvatures } from './land';
import type { Land } from './land';
import styles from './Land.module.css';
import { LandMap } from './LandMap';
import type { MapHandle, View } from './LandMap';
import { MOST_STEPS, walkDown } from './walk';
import type { Walk } from './walk';

type Walker = {
  name: string;
  how: string;
  /** What it is doing if it never stands still at the bottom. */
  lost: string;
  fill: string;
  eyes: string;
  rim: string;
};

const DARK = '#2b0718';

const WALKERS: Record<OptimizerId, Walker> = {
  sgd: {
    name: 'SGD',
    how: 'Straight downhill, step by step. Doku walks like this.',
    lost: 'still on its way',
    fill: '#ffb27a',
    eyes: DARK,
    rim: DARK,
  },
  momentum: {
    name: 'Momentum',
    how: 'Picks up speed, so it can roll past the lowest spot.',
    lost: 'keeps rolling past',
    fill: '#2f5bff',
    eyes: '#ffffff',
    rim: DARK,
  },
  rmsprop: {
    name: 'RMSProp',
    how: 'Keeps its steps even, on steep and on flat ground.',
    lost: 'keeps stepping over it',
    fill: DARK,
    eyes: '#ffffff',
    rim: '#ffffff',
  },
  adam: {
    name: 'Adam',
    how: 'Picks up speed and keeps its steps even.',
    lost: 'still circling',
    fill: '#ffffff',
    eyes: DARK,
    rim: DARK,
  },
};

/** Learning rates behind the stops of the slider. */
const BOLDNESS = [
  { label: 'Tiny steps', rate: 0.03 },
  { label: 'Small steps', rate: 0.1 },
  { label: 'Good steps', rate: 0.3 },
  { label: 'Big steps', rate: 0.9 },
  { label: 'Wild jumps', rate: 1.9 },
] as const;

/** Room for walkers that overshoot, in units of the land. */
const MARGIN = 0.75;
const STEPS_PER_SECOND = 9;
/** So many steps stay on the paper as footprints. */
const PRINTS = 9;

/** What the winner's walk says about its way of walking. */
const LESSONS: Partial<Record<OptimizerId, string>> = {
  sgd: 'On a map this smooth, the simple way is enough.',
  momentum: 'When the steps are small, speed pays off.',
};

/** `walks`: the first to arrive comes first. */
function resultOf([first, second]: readonly Walk[]): string {
  if (!first || first.arrived === null) {
    return 'None of them settled at the flag. Try steps of another size.';
  }
  const { name } = WALKERS[first.id];
  return second?.arrived === first.arrived
    ? `${name} and ${WALKERS[second.id].name} got there first, in ${plural(first.arrived, 'step')}.`
    : `${name} got there first, in ${plural(first.arrived, 'step')}. ${LESSONS[first.id] ?? ''}`.trim();
}

/** Four optimizers on the player's own moves. */
export function Race({ land, example }: { land: Land; example: boolean }) {
  const ground = useMemo(() => groundOf(land, frameAround(land.best, [[0, 0]], MARGIN)), [land]);
  const [start, setStart] = useState<Place>({ u: -0.62, v: 0.66 });
  const [bold, setBold] = useState(2);
  const [running, setRunning] = useState(false);
  /** Whole steps taken; the position between two steps is in `time`. */
  const [step, setStep] = useState(0);
  const time = useRef(0);
  const map = useRef<MapHandle>(null);
  const arena = useRef<HTMLDivElement>(null);
  const near = useNear(arena);

  const { label, rate } = BOLDNESS[bold]!;
  const walks = useMemo(
    () => walkDown(land, ground, spotAt(ground, start), rate),
    [land, ground, start, rate],
  );
  // Those that never settle walk on a little longer than the last one that does.
  const last = Math.min(
    MOST_STEPS,
    Math.max(...walks.map(({ arrived }) => arrived ?? 0.6 * MOST_STEPS)) + 4,
  );
  const over = step >= last;
  const byArrival = [...walks].sort((a, b) => (a.arrived ?? Infinity) - (b.arrived ?? Infinity));
  /** Known as soon as the first one has arrived. */
  const result =
    over || (step > 0 && step >= (byArrival[0]?.arrived ?? Infinity)) ? resultOf(byArrival) : null;

  /** A walker hops from step to step, with a short rest on each. */
  const standing = ({ path }: Walk, i: number, at: number): Place & { lift: number } => {
    const from = placeOf(ground, path[Math.floor(at)]!);
    const to = placeOf(ground, path[Math.min(path.length - 1, Math.floor(at) + 1)]!);
    const share = Math.min(1, (at % 1) / 0.72);
    const way = share * share * (3 - 2 * share);
    // At the start they stand side by side.
    const apart = (i - 1.5) * 0.1 * Math.max(0, 1 - at / 3);
    const length = Math.hypot(to.u - from.u, to.v - from.v);
    return {
      u: from.u + (to.u - from.u) * way + apart,
      v: from.v + (to.v - from.v) * way,
      lift: Math.sin(Math.PI * share) * Math.min(1, length / 0.12),
    };
  };

  const paint = (c: CanvasRenderingContext2D, { x, y, unit }: View) => {
    const at = Math.min(time.current, last);
    c.lineJoin = c.lineCap = 'round';
    walks.forEach((walk, i) => {
      const { fill, rim } = WALKERS[walk.id];
      const prints = Array.from({ length: Math.floor(at) + 1 }, (_, k) => standing(walk, i, k));
      const line = new Path2D();
      for (const place of [...prints, standing(walk, i, at)]) line.lineTo(x(place), y(place));
      c.strokeStyle = rim;
      c.lineWidth = unit * 1.15;
      c.stroke(line);
      c.strokeStyle = fill;
      c.lineWidth = unit * 0.6;
      c.stroke(line);
      prints.forEach((place, k) => {
        const r = unit * (1.15 - 0.55 * Math.min(1, (prints.length - 1 - k) / PRINTS));
        for (const [size, color] of [
          [r, rim],
          [r * 0.64, fill],
        ] as const) {
          c.fillStyle = color;
          c.beginPath();
          c.roundRect(x(place) - size, y(place) - size, size * 2, size * 2, size * 0.5);
          c.fill();
        }
      });
    });
    // The one that walks like Doku on top.
    for (let i = walks.length - 1; i >= 0; i--) {
      const here = standing(walks[i]!, i, at);
      paintWalker(c, x(here), y(here), unit * 3.1, here.lift * unit * 5, WALKERS[walks[i]!.id]);
    }
  };

  const reset = () => {
    setRunning(false);
    setStep(0);
    time.current = 0;
  };
  const send = () => {
    time.current = isStill() ? last : 0;
    setStep(Math.floor(time.current));
    setRunning(!isStill());
    // On a phone the button lies below the map.
    const { top, bottom } = arena.current!.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight)
      arena.current!.scrollIntoView({ block: 'start', behavior: isStill() ? 'auto' : 'smooth' });
  };
  useFrames(running, (seconds) => {
    time.current = Math.min(last, time.current + seconds * STEPS_PER_SECOND);
    if (Math.floor(time.current) !== step) setStep(Math.floor(time.current));
    map.current?.repaint();
    if (time.current >= last) {
      setRunning(false);
      return false;
    }
  });

  const [quick, tricky] = curvatures(land);
  const [steep, flat] = [Math.max(quick, tricky), Math.min(quick, tricky)];

  return (
    <section className={styles.race} aria-labelledby="race">
      <div className={styles.lead}>
        <h2 id="race">Is there a faster way down?</h2>
        <p>
          Doku walks the simplest way there is. Here three others start with it. Before each step,
          all four look at every move {example ? 'they' : 'you'} made. In a game, Doku sees them one
          at a time.
        </p>
      </div>

      <div className={styles.arena} ref={arena}>
        <div className={`paper ${styles.plain}`}>
          {near ? (
            <LandMap
              ref={map}
              ground={ground}
              paint={paint}
              flag={example ? 'Them' : 'You'}
              label={`The same land from above, with four walkers. ${result ?? ''}`}
              onPick={(place) => {
                setStart(place);
                reset();
              }}
            />
          ) : (
            <div className={styles.window} />
          )}
        </div>
        <p className={styles.tip}>Tap the paper to start them somewhere else.</p>
      </div>

      <div className={`paper ${styles.desk} ${styles.controls}`}>
        <label className={styles.slider}>
          <span>
            How big are the steps? <b>{label}</b>
          </span>
          <input
            type="range"
            min={0}
            max={BOLDNESS.length - 1}
            value={bold}
            aria-label="How big are the steps?"
            aria-valuetext={label}
            onChange={(event) => {
              setBold(Number(event.target.value));
              reset();
            }}
          />
        </label>
        <button type="button" className="primary big" onClick={running ? reset : send}>
          {running ? `Step ${step}, start over` : over ? 'Send them again' : 'Send them down'}
        </button>
        <p className={styles.news} role="status">
          {result ?? (running ? 'Who gets to the flag first?' : 'All four start on the same spot.')}
        </p>
        <ol className={styles.walkers}>
          {(over ? byArrival : walks).map(({ id, arrived }) => {
            const { name, how, lost, fill, eyes, rim } = WALKERS[id];
            const there = step > 0 && arrived !== null && step >= arrived;
            return (
              <li key={id} className={there ? styles.there : undefined}>
                <svg viewBox="0 0 34 34" aria-hidden="true">
                  <rect
                    x="2"
                    y="2"
                    width="30"
                    height="30"
                    rx="8.5"
                    fill={fill}
                    stroke={rim === DARK ? DARK : '#8d4a6b'}
                    strokeWidth="2.5"
                  />
                  <circle cx="11.5" cy="16" r="2.9" fill={eyes} />
                  <circle cx="22.5" cy="16" r="2.9" fill={eyes} />
                </svg>
                <p>
                  <strong>{name}</strong>
                  <span>{how}</span>
                </p>
                <b>{there ? plural(arrived, 'step') : over ? lost : ''}</b>
              </li>
            );
          })}
        </ol>
        <details>
          <summary>The math</summary>
          <p>
            The height is the mean log loss of the moves, plus a pull towards the typical new player
            that counts as three moves of each kind. A move of difficulty d succeeds with the chance
            sigmoid(q − d) if it is a quick one, and sigmoid(t − d) if it is tricky. The land is
            convex, so every walk that settles ends at the same spot.
          </p>
          <p>
            At the bottom it bends with {formatNumber(steep)} in one direction and{' '}
            {formatNumber(flat)} in the other, a ratio of {formatNumber(steep / flat)}: that is why
            the hole is longer than it is wide. Plain gradient descent settles only while its
            learning rate is below 2 / {formatNumber(steep)} = {formatNumber(2 / steep)}. The stops
            of the slider are {BOLDNESS.map((stop) => stop.rate).join(', ')}, each divided by{' '}
            {formatNumber(steep)}.
          </p>
          <p>
            The map shows what Scout thinks, the adviser whom Doku trusts most at the start.{' '}
            <a href="#models">Two others</a> have a say, too. In the game, Scout has more numbers
            than a map can show: a rating for each of ten techniques, and one they share. Its place
            on the map above is their average, weighted by how often each technique came up. Its
            steps are 0.4 times the surprise at first and shrink as the moves add up, so it need not
            stand exactly at the flag.
          </p>
        </details>
      </div>
    </section>
  );
}
