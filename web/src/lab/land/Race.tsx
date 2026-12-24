import { useMemo, useRef, useState } from 'react';
import type { OptimizerId } from '../ml/optimizers';
import { formatNumber } from '../format';
import { isStill, useFrames, useNear } from '../../ui/motion';
import { plural } from '../../ui/words';
import { paintWalker, paintWay, TAIL } from './figures';
import type { Look } from './figures';
import { frameAround, groundOf, placeOf, spotAt } from './ground';
import type { Place } from './ground';
import { curvatures } from './land';
import type { Land } from './land';
import styles from './Land.module.css';
import { LandMap } from './LandMap';
import type { MapHandle, View } from './LandMap';
import { MOST_STEPS, walkDown } from './walk';
import type { Walk } from './walk';

type Walker = Look & {
  name: string;
  how: string;
  /** What it is doing if it never stands still at the bottom. */
  lost: string;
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
    lost: 'still rolling',
    fill: '#2f5bff',
    eyes: '#ffffff',
    rim: DARK,
  },
  rmsprop: {
    name: 'RMSProp',
    how: 'Keeps its steps even, on steep and on flat ground.',
    lost: 'still hopping',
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

/** The first start of the race, and the next ones for someone who does not point at a place. */
const STARTS: readonly Place[] = [
  { u: -0.62, v: 0.66 },
  { u: 0.7, v: 0.6 },
  { u: 0.55, v: -0.7 },
  { u: -0.7, v: -0.55 },
];
/** So close to the flag there is nothing left to walk. */
const TOO_CLOSE = 0.2;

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
/** How far apart they stand at the start and at the flag, where the first one stands in the middle. */
const APART = { start: 0.1, end: 0.15 };
const PODIUM = [0, -1, 1, -2] as const;
/** The menu at the bottom of a phone's screen covers so much of it (px). */
const MENU = 80;

/** Where on the map a place is, in words. */
function whereIs({ u, v }: Place): string {
  const side = u < -0.3 ? 'left' : u > 0.3 ? 'right' : '';
  const end = v > 0.3 ? 'top' : v < -0.3 ? 'bottom' : '';
  if (end) return `at the ${end}${side && ` ${side}`}`;
  return side ? `on the ${side}` : 'near the flag';
}

/** On its way from one place to another. `share`: how much of the way is done. */
function hop(from: Place, to: Place, share: number): Place & { lift: number } {
  const way = share * share * (3 - 2 * share);
  const length = Math.hypot(to.u - from.u, to.v - from.v);
  return {
    u: from.u + (to.u - from.u) * way,
    v: from.v + (to.v - from.v) * way,
    lift: Math.sin(Math.PI * share) * Math.min(1, length / 0.12),
  };
}

/** What the winner's walk says about its way of walking. */
const LESSONS: Record<OptimizerId, string> = {
  sgd: 'On a smooth map, simple is enough.',
  momentum: 'With small steps, speed pays off.',
  rmsprop: 'On flat ground, even steps help.',
  adam: 'Speed and even steps: a good pair.',
};

/** `walks`: the first to arrive comes first. */
function resultOf([first, second]: readonly Walk[]): string {
  if (!first || first.arrived === null) {
    return 'None of them settled at the flag. Try steps of another size.';
  }
  const { name } = WALKERS[first.id];
  return second?.arrived === first.arrived
    ? `${name} and ${WALKERS[second.id].name} got there first, in ${plural(first.arrived, 'step')}.`
    : `${name} got there first, in ${plural(first.arrived, 'step')}. ${LESSONS[first.id]}`;
}

/** Four optimizers on the player's own moves. */
export function Race({ land, example }: { land: Land; example: boolean }) {
  const ground = useMemo(() => groundOf(land, frameAround(land.best, [[0, 0]], MARGIN)), [land]);
  const [start, setStart] = useState(STARTS[0]!);
  const [bold, setBold] = useState(2);
  const [running, setRunning] = useState(false);
  /** Whose way is shown without the others. */
  const [alone, setAlone] = useState<OptimizerId | null>(null);
  /** Whole steps taken; the position between two steps is in `time`. */
  const [step, setStep] = useState(0);
  const time = useRef(0);
  const map = useRef<MapHandle>(null);
  const arena = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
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
  const onTheWay = ({ path }: Walk, i: number, at: number) => {
    const [from, to] = [
      path[Math.floor(at)]!,
      path[Math.min(path.length - 1, Math.floor(at) + 1)]!,
    ];
    const here = hop(placeOf(ground, from), placeOf(ground, to), Math.min(1, (at % 1) / 0.72));
    // At the start they stand side by side.
    const apart = (i - 1.5) * APART.start * Math.max(0, 1 - at / 3);
    return { ...here, u: here.u + (alone ? 0 : apart) };
  };
  /** Once there, it stops and takes its place beside the others. */
  const standing = (walk: Walk, i: number, at: number) => {
    const { arrived } = walk;
    if (arrived === null || at <= arrived) return onTheWay(walk, i, at);
    const goal = placeOf(ground, land.best);
    const beside = alone ? 0 : PODIUM[byArrival.indexOf(walk)]! * APART.end;
    return hop(
      onTheWay(walk, i, arrived),
      { u: goal.u + beside, v: goal.v },
      Math.min(1, (at - arrived) / 2),
    );
  };
  /** From which step on its way is drawn strongly. */
  const strongSince = (walk: Walk, at: number) => {
    if (alone) return 0;
    const { arrived } = walk;
    // The way of the first one lights up as soon as it is there, from the flag back to the start.
    return arrived !== null && arrived === byArrival[0]!.arrived && at > arrived
      ? Math.max(0, Math.round(arrived - TAIL - 6 * (at - arrived)))
      : Math.max(0, Math.floor(at) - TAIL);
  };

  const paint = (c: CanvasRenderingContext2D, { x, y, unit }: View) => {
    const at = Math.min(time.current, last);
    // The one that walks like Doku on top.
    const shown = walks.filter(({ id }) => !alone || id === alone).reverse();
    for (const walk of shown) {
      const i = walks.indexOf(walk);
      const until = Math.min(at, walk.arrived ?? at);
      const steps = Array.from({ length: Math.floor(until) + 1 }, (_, k) => onTheWay(walk, i, k));
      if (until % 1 > 0) steps.push(onTheWay(walk, i, until));
      paintWay(
        c,
        steps.map((place) => [x(place), y(place)] as const),
        strongSince(walk, at),
        unit,
        WALKERS[walk.id],
      );
    }
    for (const walk of shown) {
      const here = standing(walk, walks.indexOf(walk), at);
      paintWalker(c, x(here), y(here), unit * 3.1, here.lift * unit * 5, WALKERS[walk.id]);
    }
  };

  const reset = () => {
    setRunning(false);
    setStep(0);
    time.current = 0;
  };
  const startAt = (place: Place | null) => {
    const goal = placeOf(ground, land.best);
    const far = place && Math.hypot(place.u - goal.u, place.v - goal.v) > TOO_CLOSE;
    setStart(far ? place : STARTS[(STARTS.indexOf(start) + 1) % STARTS.length]!);
    reset();
  };
  const send = () => {
    time.current = isStill() ? last : 0;
    setStep(Math.floor(time.current));
    setRunning(!isStill());
    // On a phone the map lies above the button and their names below it: all of it fits.
    const { top } = arena.current!.getBoundingClientRect();
    if (top < 0 || list.current!.getBoundingClientRect().bottom > window.innerHeight - MENU)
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
              label={`The same land from above, with ${alone ? `the way of ${WALKERS[alone].name} alone` : 'four walkers'}. ${result ?? ''}`}
              pick={{ name: 'Start somewhere else', onPick: startAt }}
            />
          ) : (
            <div className={styles.window} />
          )}
        </div>
      </div>

      <div className={`paper ${styles.desk}`}>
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
          {running
            ? `Step ${step}, start over`
            : `Send ${alone ? 'it' : 'them'} ${over ? 'again' : 'down'}`}
        </button>
        <p className={styles.news} role="status">
          {result ??
            (running
              ? 'Who gets to the flag first?'
              : `${alone ? `${WALKERS[alone].name} starts` : 'All four start'} ${whereIs(start)}. Tap the paper to move ${alone ? 'it' : 'them'}.`)}
        </p>
        <div>
          <ol className={styles.walkers} ref={list}>
            {walks.map(({ id, arrived }) => {
              const { name, how, lost, fill, eyes, rim } = WALKERS[id];
              const there = step > 0 && arrived !== null && step >= arrived;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-pressed={alone === id}
                    className={there ? styles.there : undefined}
                    onClick={() => {
                      setAlone(alone === id ? null : id);
                      // There is no way to see yet.
                      if (step === 0 && !running) send();
                    }}
                  >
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
                    <strong>{name}</strong> <span className={styles.how}>{how}</span>{' '}
                    <b>{there ? plural(arrived, 'step') : over ? lost : ''}</b>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className={styles.hint}>
            {alone ? (
              <>
                <span>{WALKERS[alone].how} </span>Tap it again to see all four.
              </>
            ) : (
              'Tap one to see its way alone.'
            )}
          </p>
        </div>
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
            steps are 0.4 times the surprise at first and shrink to 0.02 times as the moves add up,
            so it need not stand exactly at the flag.
          </p>
        </details>
      </div>
    </section>
  );
}
