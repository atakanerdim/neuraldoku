/** What the network says for every possible move, on top of the moves it learns from. */
import { memo, useMemo, useState } from 'react';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { Doku } from '../../doku/Doku';
import { TECHNIQUES } from '../../engine/techniques';
import { Glyph } from '../../ui/Glyph';
import { useSize } from '../../ui/motion';
import { formatCount, MOVES } from '../../ui/words';
import { formatChance } from '../format';
import { scaled, unscaled } from '../ml/data';
import type { Dataset } from '../ml/data';
import { predict, sigmoid } from '../ml/network';
import type { Network } from '../ml/network';
import { constantGuess, toTime } from '../ml/training';
import type { TrainingRun } from '../ml/training';
import { spell } from './text';
import styles from './Training.module.css';

const LEFT = 52;
const RIGHT = 34;
/** The pile of exam moves lies above the plot. */
const TOP = 38;
const BOTTOM = 30;
const USUAL_WIDTH = 640;

type Tick = readonly [value: number, text: string];
/** From where it starts, at the left or at the bottom, to where it ends. */
type Axis = { range: readonly [start: number, end: number]; ticks: readonly Tick[] };

const place = ({ range: [start, end] }: Axis, value: number) => (value - start) / (end - start);

/** Seconds, on an axis of logarithms that has room for the quickest move and for the slowest. */
const TIME_TICKS = [1, 5, 20, 60, 300, 1200].map((s): Tick => [Math.log(s), spell(s)]);
const timeAxis = (seconds: readonly number[]): Axis => {
  const range = [
    Math.log(Math.min(0.8, Math.min(...seconds) / 1.3)),
    Math.log(Math.max(120, Math.max(...seconds) * 1.3)),
  ] as const;
  return { range, ticks: TIME_TICKS.filter(([value]) => value > range[0] && value < range[1]) };
};

type Props = {
  run: TrainingRun;
  /** The network it is compared with; its lines are drawn too. */
  twin: TrainingRun | null;
  /** The moves kept for the exam are turned over. */
  exam: boolean;
  /** What came out of it. */
  result: string;
  /** What the picture shows, for screen readers. */
  label: string;
};

export function GuessPlot(props: Props) {
  return props.run.dataset.task === 'regression' ? <Lines {...props} /> : <Field {...props} />;
}

/** Both plots: the axes, the tiles and what lies below and above them. */
function Plot({
  dataset,
  axes: [xAxis, yAxis],
  at,
  ends,
  exam,
  result,
  label,
  below,
  above,
  heads,
  onAsk,
}: {
  dataset: Dataset;
  axes: readonly [x: Axis, y: Axis];
  /** Where an example lies, in the units of the axes. */
  at: (n: number) => readonly [x: number, y: number];
  /** Words at the two ends of the horizontal axis. */
  ends?: readonly [start: string, end: string];
  exam: boolean;
  result: string;
  label: string;
  below?: (frame: Frame) => ReactNode;
  above?: (frame: Frame) => ReactNode;
  heads?: (frame: Frame) => ReactNode;
  onAsk?: (spot: readonly [x: number, y: number] | null) => void;
}) {
  const [box, size] = useSize<HTMLDivElement>();
  const outer = size.width || USUAL_WIDTH;
  const width = outer - LEFT - RIGHT;
  // On a phone lying on its side the whole plot should fit the screen.
  const roomy = outer < 480 ? 260 : outer < 660 ? 330 : 410;
  const height = Math.min(roomy, Math.max(200, window.innerHeight - 180));
  const frame: Frame = {
    width,
    height,
    x: (value) => place(xAxis, value) * width,
    y: (value) => height - place(yAxis, value) * height,
  };
  /** The words at the ends of the axis come first; a number too close to them is left out. */
  const xTicks = xAxis.ticks.filter(([value]) => {
    const x = frame.x(value);
    return !ends || (x > 95 && x < width - 50);
  });
  const ask = (event: PointerEvent<SVGSVGElement>) => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    onAsk?.([(event.clientX - left - LEFT) / width, 1 - (event.clientY - top - TOP) / height]);
  };
  return (
    <div ref={box} className={styles.plot}>
      <svg
        width={outer}
        height={height + TOP + BOTTOM}
        role="img"
        aria-label={label}
        {...(onAsk && {
          onPointerMove: ask,
          onPointerDown: ask,
          onPointerLeave: () => onAsk(null),
        })}
      >
        <g transform={`translate(${LEFT} ${TOP})`}>
          <clipPath id="plot-clip">
            <rect x={-6} y={-TOP} width={width + 6 + RIGHT} height={height + TOP + 3} />
          </clipPath>
          {below?.(frame)}
          {yAxis.ticks.map(([value, text]) => (
            <g key={text}>
              {!below && (
                <line x2={width} y1={frame.y(value)} y2={frame.y(value)} className={styles.grid} />
              )}
              <text x={-10} y={frame.y(value) + 5} textAnchor="end">
                {text}
              </text>
            </g>
          ))}
          {xTicks.map(([value, text]) => (
            <text key={text} x={frame.x(value)} y={height + 23} textAnchor="middle">
              {text}
            </text>
          ))}
          {ends && (
            <>
              <text y={height + 23}>{ends[0]}</text>
              <text x={width} y={height + 23} textAnchor="end">
                {ends[1]}
              </text>
            </>
          )}
          <Tiles
            dataset={dataset}
            at={at}
            width={width}
            height={height}
            exam={exam}
            axes={[xAxis, yAxis]}
          />
          <g clipPath="url(#plot-clip)">{above?.(frame)}</g>
          <text x={exam ? width : width - 31} y={-17} textAnchor="end" className={styles.pile}>
            {exam
              ? result
              : `${formatCount(dataset.validation.length)}${width < 210 ? '' : dataset.source === 'synthetic' && dataset.task === 'regression' ? ' puzzles' : ' moves'} for the exam`}
          </text>
        </g>
      </svg>
      {heads?.(frame)}
    </div>
  );
}

type Frame = {
  width: number;
  height: number;
  x: (value: number) => number;
  y: (value: number) => number;
};

const SIDE = 10;
/** The cards of the pile do not lie exactly on top of each other. */
const PILE = [0, 1, -1, 0.5, -0.5];

/**
 * One tile for every move. Those kept for the exam lie in a pile, face down, and fly to their places
 * when it starts. Drawn once: only the lines above change with every step.
 */
const Tiles = memo(
  function Tiles({
    dataset,
    axes,
    at,
    width,
    height,
    exam,
  }: {
    dataset: Dataset;
    axes: readonly [x: Axis, y: Axis];
    at: (n: number) => readonly [x: number, y: number];
    width: number;
    height: number;
    exam: boolean;
  }) {
    const missed = (n: number) => dataset.task === 'classification' && dataset.targets[n] === 1;
    const spot = (n: number) => {
      const [x, y] = at(n);
      return [place(axes[0], x) * width, height - place(axes[1], y) * height] as const;
    };
    const tile = (n: number, className: string | undefined, style?: CSSProperties) => {
      const [x, y] = spot(n);
      return (
        <g
          key={n}
          className={className}
          style={style ?? { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` }}
        >
          <rect x={-SIDE / 2} y={-SIDE / 2} width={SIDE} height={SIDE} rx={3} />
          {missed(n) && <path d="M-2.3-2.3L2.3 2.3M2.3-2.3L-2.3 2.3" />}
        </g>
      );
    };
    const { validation } = dataset;
    return (
      <g className={styles.tiles}>
        {dataset.train.map((n) => tile(n, missed(n) ? styles.missed : styles.studied))}
        {validation.map((n, i) =>
          tile(
            n,
            styles.exam,
            exam
              ? { transform: moveTo(spot(n)), transitionDelay: `${i * 7}ms` }
              : {
                  transform: `translate(${width - 11 + PILE[i % PILE.length]!}px, ${-19 - Math.floor((3 * i) / validation.length) * 3}px) scale(2)`,
                },
          ),
        )}
      </g>
    );
  },
  (a, b) =>
    a.dataset === b.dataset && a.width === b.width && a.height === b.height && a.exam === b.exam,
);

const moveTo = ([x, y]: readonly [number, number]) =>
  `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;

const POINTS = 56;

/** One line of a network: for which moves, and from where to where. */
type Kind = { tricky: number | null; from: number; to: number };

/** The time as a line over the whole game: one for quick moves and one for tricky ones. */
function Lines({ run, twin, exam, result, label }: Props) {
  const { dataset } = run;
  const isGame = dataset.source === 'game';
  const raw = (n: number, i: number) => unscaled(dataset.inputScales[i]!, dataset.inputs[n]![i]!);
  const times = dataset.targets.map((target) => toTime(dataset, target));
  const most = Math.max(...dataset.inputs.map((_, n) => raw(n, 0)));
  const axes: readonly [Axis, Axis] = isGame
    ? [
        {
          // A game goes from left to right: the cells run out.
          range: [Math.ceil(most / 5) * 5, 0],
          ticks: [40, 20].filter((n) => n < most - 6).map((n) => [n, String(n)]),
        },
        timeAxis(times),
      ]
    : [
        { range: [0, 10], ticks: [] },
        { range: [0, 32], ticks: [10, 20, 30].map((m) => [m, `${m} min`]) },
      ];
  const [start, end] = axes[0].range;
  // Where the player made no such move, the network can only make things up, so its line ends there.
  const kinds: readonly Kind[] = isGame
    ? [0, 1].flatMap((tricky) => {
        const own = dataset.inputs.flatMap((_, n) =>
          Math.round(raw(n, 1)) === tricky ? [raw(n, 0)] : [],
        );
        if (own.length === 0) return [];
        return [
          {
            tricky,
            from: Math.min(start, Math.max(...own) + 2),
            to: Math.max(end, Math.min(...own) - 2),
          },
        ];
      })
    : [{ tricky: null, from: start, to: end }];

  /** The value on the vertical axis that a network gives to a place on the horizontal one. */
  const guess = (network: Network, value: number, tricky: number | null) => {
    const inputs = tricky === null ? [value] : [value, tricky];
    return unscaled(
      dataset.targetScale,
      predict(
        network,
        inputs.map((v, i) => scaled(dataset.inputScales[i]!, v)),
      ),
    );
  };
  const line = ({ x, y, height }: Frame, network: Network, { tricky, from, to }: Kind) =>
    Array.from({ length: POINTS + 1 }, (_, i) => from + (i / POINTS) * (to - from))
      .map((value) => [x(value), y(guess(network, value, tricky))] as const)
      .filter(([, py]) => Number.isFinite(py))
      // A line that blows up leaves the picture; numbers that large would not be drawn at all.
      .map(
        ([px, py]) => `${px.toFixed(1)},${Math.max(-4000, Math.min(4000 + height, py)).toFixed(1)}`,
      )
      .join(' ');
  const networks = [
    ...(twin ? [{ of: twin.network, className: styles.twinLine, isTwin: true }] : []),
    { of: run.network, className: styles.guessLine, isTwin: false },
  ];

  return (
    <Plot
      dataset={dataset}
      axes={axes}
      at={(n) => [raw(n, 0), unscaled(dataset.targetScale, dataset.targets[n]!)]}
      ends={isGame ? ['first digit', 'last'] : ['easy puzzle', 'hard puzzle']}
      exam={exam}
      result={result}
      label={label}
      above={(frame) => (
        <>
          {networks.map(({ of, className, isTwin }) =>
            kinds.map((kind) => {
              const points = line(frame, of, kind);
              return (
                <g key={`${isTwin}-${kind.tricky}`} className={className}>
                  <polyline points={points} />
                  <polyline points={points} />
                </g>
              );
            }),
          )}
        </>
      )}
      heads={(frame) => (
        <>
          {isGame && (
            <Names
              frame={frame}
              kinds={kinds}
              valueAt={(x) => start + (x / frame.width) * (end - start)}
              guess={(value, tricky) => guess(run.network, value, tricky)}
            />
          )}
          {networks.flatMap(({ of, isTwin }) =>
            kinds.map(({ tricky, to }) => {
              const y = frame.y(guess(of, to, tricky));
              if (!Number.isFinite(y)) return null;
              return (
                <span
                  key={`${isTwin}-${tricky}`}
                  className={`${styles.head} ${isTwin ? styles.twinHead : ''}`}
                  style={{
                    transform: `translate(${LEFT + frame.x(to)}px, ${TOP + Math.max(-4, Math.min(frame.height + 4, y))}px)`,
                  }}
                >
                  <Doku
                    mood={isTwin ? 'calm' : run.status === 'diverged' ? 'wow' : 'smug'}
                    look={{ x: -0.8, y: 0.2 }}
                  />
                </span>
              );
            }),
          )}
        </>
      )}
    />
  );
}

/** How far a flag on a short pole reaches from its line, and how wide it is (px). */
const FLAG = 38;
const FLAG_WIDTH = 96;

/** Each of the two lines starts with a flag that says its name: one flies above, one hangs below. */
function Names({
  frame,
  kinds,
  valueAt,
  guess,
}: {
  frame: Frame;
  kinds: readonly Kind[];
  /** The value on the horizontal axis at a place in the frame (px). */
  valueAt: (x: number) => number;
  guess: (value: number, tricky: number | null) => number;
}) {
  const names = kinds.map(({ tricky, from }) => ({
    tricky,
    x: frame.x(from),
    y: frame.y(guess(from, tricky)),
  }));
  return names.map(({ tricky, x, y }) => {
    if (!Number.isFinite(y)) return null;
    const upper = names.every((other) => y <= other.y);
    // The pole is as long as it takes to keep the words off both lines.
    const passing = [0, 0.25, 0.5, 0.75, 1].flatMap((share) =>
      kinds.map((kind) => frame.y(guess(valueAt(x + share * FLAG_WIDTH), kind.tricky))),
    );
    const extra = upper ? y - Math.min(...passing) : Math.max(...passing) - y;
    const foot = Math.max(FLAG - TOP, Math.min(upper ? frame.height : frame.height - FLAG, y));
    const room = upper ? foot + TOP - FLAG : frame.height - FLAG - foot;
    return (
      <span
        key={tricky}
        aria-hidden="true"
        className={upper ? styles.name : `${styles.name} ${styles.hanging}`}
        style={
          {
            transform: `translate(${LEFT + x}px, ${TOP + foot}px)`,
            '--extra': `${Math.max(0, Math.min(extra, room, 2 * FLAG))}px`,
          } as CSSProperties
        }
      >
        <b>{tricky ? 'Tricky moves' : 'Quick moves'}</b>
      </span>
    );
  });
}

const ROWS = 7;
/** Generated moves have no kinds, only a difficulty. */
const DIFFICULTIES = 10;

/** Moves of one kind share a column; without a shift the tiles would hide each other. */
const spread = (n: number) => 0.8 * (((n * 0.618034) % 1) - 0.5);

/** The chance of a mistake as a field of squares: the kinds of moves side by side, slow ones above. */
function Field({ run, exam, result, label }: Props) {
  const { dataset, network } = run;
  const [asked, setAsked] = useState<readonly [column: number, row: number] | null>(null);
  const { kinds, columns, axes, at, met } = useMemo(() => fieldOf(dataset), [dataset]);
  const [kindScale, paceScale] = dataset.inputScales;
  const middle = ({ range: [start, end] }: Axis, i: number, count: number) =>
    start + ((i + 0.5) / count) * (end - start);
  const chance = (column: number, row: number) =>
    sigmoid(
      predict(network, [
        scaled(kindScale!, kinds?.[column] ?? middle(axes[0], column, columns)),
        scaled(paceScale!, -middle(axes[1], row, ROWS)),
      ]),
    );
  const usual = constantGuess(dataset);
  const nameOf = (column: number) => MOVES[TECHNIQUES[kinds![column]!]!.id];
  const told =
    asked &&
    `${
      kinds
        ? `${nameOf(asked[0]).name}, after ${spell(Math.exp(middle(axes[1], asked[1], ROWS)))}`
        : 'A move like this'
    }: a mistake with a chance of ${formatChance(chance(...asked))}${met.has(asked.join()) ? '' : ', but it saw no such move'}.`;

  return (
    <>
      <Plot
        dataset={dataset}
        axes={axes}
        at={at}
        {...(!kinds && { ends: ['easy', 'tricky'] as const })}
        exam={exam}
        result={result}
        label={label}
        onAsk={(spot) => {
          const inside = spot?.every((share) => share >= 0 && share < 1);
          setAsked(
            spot && inside ? [Math.floor(spot[0] * columns), Math.floor(spot[1] * ROWS)] : null,
          );
        }}
        below={({ width, height }) =>
          Array.from({ length: ROWS * columns }, (_, i) => {
            const [column, row] = [i % columns, Math.floor(i / columns)];
            const p = chance(column, row);
            // Mistakes are rare, so the color compares with how often they happen anyway.
            const risk = Number.isFinite(p) ? p / (p + usual) : 0;
            return (
              <rect
                key={i}
                x={(column * width) / columns + 1.5}
                y={height - ((row + 1) * height) / ROWS + 1.5}
                width={width / columns - 3}
                height={height / ROWS - 3}
                rx={6}
                className={asked?.[0] === column && asked[1] === row ? styles.asked : undefined}
                style={{
                  fill: `color-mix(in oklab, var(--risky) ${Math.round(100 * risk)}%, var(--safe))`,
                }}
                // Without a move there, the color is only a guess about the unknown.
                opacity={met.has(`${column},${row}`) ? 1 : 0.32}
              />
            );
          })
        }
      />
      {kinds && (
        <ul className={styles.kinds} style={{ marginInline: `${LEFT}px ${RIGHT}px` }}>
          {kinds.map((difficulty, column) => (
            <li key={difficulty}>
              <Glyph technique={TECHNIQUES[difficulty]!.id} />
              <span>{nameOf(column).name}</span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.told}>
        {told ?? 'Point at a square to read its chance. Pale ones had no move to learn from.'}
      </p>
    </>
  );
}

/** Where the moves of a dataset lie in the field. */
function fieldOf(dataset: Dataset) {
  const { source, inputs, inputScales, train } = dataset;
  const kind = (n: number) => unscaled(inputScales[0]!, inputs[n]![0]!);
  // The network looks at the pace, which is higher for faster moves; the picture shows the time.
  const slowness = (n: number) => -unscaled(inputScales[1]!, inputs[n]![1]!);
  const kinds =
    source === 'game'
      ? [...new Set(inputs.map((_, n) => Math.round(kind(n))))].sort((a, b) => a - b)
      : null;
  const columns = kinds?.length ?? DIFFICULTIES;
  const axes: readonly [Axis, Axis] = kinds
    ? [
        { range: [-0.5, columns - 0.5], ticks: [] },
        timeAxis(inputs.map((_, n) => Math.exp(slowness(n)))),
      ]
    : [
        { range: [-1, 1], ticks: [] },
        {
          range: [-1, 1],
          ticks: [
            [-0.85, 'fast'],
            [0.85, 'slow'],
          ],
        },
      ];
  const at = (n: number) =>
    [kinds ? kinds.indexOf(Math.round(kind(n))) + spread(n) : kind(n), slowness(n)] as const;
  const inSquare = (n: number) => {
    const [x, y] = at(n);
    return [Math.floor(place(axes[0], x) * columns), Math.floor(place(axes[1], y) * ROWS)].join();
  };
  /** The squares with a move that the network studies. */
  const met = new Set(train.map(inSquare));
  return { kinds, columns, axes, at, met };
}
