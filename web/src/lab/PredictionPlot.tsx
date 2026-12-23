import { TECHNIQUES } from '../engine/techniques';
import styles from './Lab.module.css';
import { scaled, trueMinutes, unscaled, type Dataset } from './ml/data';
import { predict, sigmoid } from './ml/network';
import type { TrainingRun } from './ml/training';

const WIDTH = 360;
const HEIGHT = 260;
const LEFT = 36;
const BOTTOM = 32;
const VIEW_BOX = `${-LEFT} -6 ${WIDTH + LEFT + 10} ${HEIGHT + BOTTOM + 6}`;
const CELLS = 24;

const range = (count: number) => Array.from({ length: count }, (_, i) => i);

export function PredictionPlot({ run }: { run: TrainingRun }) {
  return run.dataset.task === 'regression' ? (
    <RegressionPlot run={run} />
  ) : (
    <ClassificationPlot run={run} />
  );
}

/** A tick: its place on the axis and its text. */
type Tick = readonly [value: number, text: string];
interface Axis {
  range: readonly [low: number, high: number];
  ticks: readonly Tick[];
  title: string;
}

const TIME_TICKS: readonly Tick[] = [
  [Math.log(1), '1 s'],
  [Math.log(5), '5 s'],
  [Math.log(20), '20 s'],
  [Math.log(60), '1 min'],
  [Math.log(300), '5 min'],
];

/** Axes in unscaled values; for the player's moves, the vertical one is the logarithm of time. */
function regressionAxes({ source, targets, targetScale }: Dataset): { x: Axis; y: Axis } {
  if (source === 'synthetic') {
    return {
      x: {
        range: [0, 10],
        ticks: [0, 5, 10].map((d) => [d, String(d)]),
        title: 'puzzle difficulty →',
      },
      y: {
        range: [0, 30],
        ticks: [0, 10, 20, 30].map((m) => [m, String(m)]),
        title: '↑ minutes',
      },
    };
  }
  const longest = Math.max(...targets.map((target) => unscaled(targetScale, target)));
  return {
    x: {
      range: [0, 64],
      ticks: [0, 20, 40, 60].map((n) => [n, String(n)]),
      title: 'empty cells on the board →',
    },
    y: {
      range: [Math.log(0.4), Math.max(Math.log(700), longest + 0.2)],
      ticks: TIME_TICKS,
      title: '↑ time for the move',
    },
  };
}

function RegressionPlot({ run: { dataset, network } }: { run: TrainingRun }) {
  const axes = regressionAxes(dataset);
  const [inputScale] = dataset.inputScales;
  const position = ({ range: [low, high] }: Axis, value: number) => (value - low) / (high - low);
  const x = (value: number) => position(axes.x, value) * WIDTH;
  const y = (value: number) => HEIGHT - position(axes.y, value) * HEIGHT;
  const curve = (f: (value: number) => number) =>
    range(61)
      .map((i) => axes.x.range[0] + (i / 60) * (axes.x.range[1] - axes.x.range[0]))
      .map((v) => [x(v), y(f(v))] as const)
      .filter(([, py]) => Number.isFinite(py))
      .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
      .join(' ');
  const validation = new Set(dataset.validation);

  return (
    <figure>
      <figcaption>
        <strong>The model’s prediction</strong>
        <span className={styles.keys}>
          <Key className={styles.prediction} dashed={false} /> prediction
          {dataset.source === 'synthetic' && (
            <>
              <Key className={styles.reference} dashed /> hidden true rule
            </>
          )}
        </span>
      </figcaption>
      <svg
        viewBox={VIEW_BOX}
        role="img"
        aria-label={
          dataset.source === 'game'
            ? 'Predicted time for a move by number of empty cells'
            : 'Predicted solving time by difficulty'
        }
      >
        <clipPath id="regression-clip">
          <rect width={WIDTH} height={HEIGHT} />
        </clipPath>
        {axes.y.ticks.map(([value, text]) => (
          <g key={text}>
            <line x2={WIDTH} y1={y(value)} y2={y(value)} className={styles.grid} />
            <text x={-4} y={y(value) + 4} textAnchor="end" className={styles.axisText}>
              {text}
            </text>
          </g>
        ))}
        <g clipPath="url(#regression-clip)">
          {dataset.inputs.map(([input], n) => (
            <circle
              key={n}
              cx={x(unscaled(inputScale!, input!))}
              cy={y(unscaled(dataset.targetScale, dataset.targets[n]!))}
              r={3}
              className={validation.has(n) ? styles.validationPoint : styles.trainPoint}
            />
          ))}
          {dataset.source === 'synthetic' && (
            <polyline
              points={curve(trueMinutes)}
              className={`${styles.referenceLine} ${styles.reference}`}
            />
          )}
          <polyline
            points={curve((value) =>
              unscaled(dataset.targetScale, predict(network, [scaled(inputScale!, value)])),
            )}
            className={`${styles.line} ${styles.prediction}`}
          />
        </g>
        {axes.x.ticks.map(([value, text]) => (
          <text
            key={text}
            x={x(value)}
            y={HEIGHT + 14}
            textAnchor="middle"
            className={styles.axisText}
          >
            {text}
          </text>
        ))}
        <text x={WIDTH} y={HEIGHT + 29} textAnchor="end" className={styles.axisText}>
          {axes.x.title}
        </text>
        <text x={6} y={12} className={styles.axisText}>
          {axes.y.title}
        </text>
      </svg>
      <small>
        Filled dots are training data; hollow dots are validation data the model never saw.
      </small>
    </figure>
  );
}

/** Unscaled ranges of difficulty and pace. */
function classificationRanges({ source, inputs, inputScales }: Dataset) {
  if (source === 'synthetic') return [[-1, 1] as const, [-1, 1] as const] as const;
  const slowest = Math.min(...inputs.map((input) => unscaled(inputScales[1]!, input[1]!)));
  return [
    [-0.5, TECHNIQUES.length - 0.5] as const,
    [Math.min(-Math.log(120), slowest - 0.2), -Math.log(0.4)] as const,
  ] as const;
}

/** The player's moves share ten difficulties; without a shift, the marks would hide each other. */
const spread = (n: number) => 0.7 * (((n * 0.618034) % 1) - 0.5);

function ClassificationPlot({ run: { dataset, network } }: { run: TrainingRun }) {
  const [xRange, yRange] = classificationRanges(dataset);
  const [xScale, yScale] = dataset.inputScales;
  const x = (value: number) => ((value - xRange[0]) / (xRange[1] - xRange[0])) * WIDTH;
  const y = (value: number) => HEIGHT - ((value - yRange[0]) / (yRange[1] - yRange[0])) * HEIGHT;
  const center = (cell: number, [low, high]: readonly [number, number]) =>
    low + ((cell + 0.5) / CELLS) * (high - low);
  const isGame = dataset.source === 'game';
  const validation = new Set(dataset.validation);

  return (
    <figure>
      <figcaption>
        <strong>The model’s prediction</strong>
        <span className={styles.keys}>
          <svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true">
            <ClassMark mistake={false} validation={false} />
          </svg>
          clean move
          <svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true">
            <ClassMark mistake validation={false} />
          </svg>
          mistake
        </span>
      </figcaption>
      <svg
        viewBox={VIEW_BOX}
        role="img"
        aria-label="Predicted mistakes by move difficulty and pace"
      >
        {range(CELLS).flatMap((row) =>
          range(CELLS).map((column) => {
            const probability = sigmoid(
              predict(network, [
                scaled(xScale!, center(column, xRange)),
                scaled(yScale!, center(row, yRange)),
              ]),
            );
            return (
              <rect
                key={`${row}-${column}`}
                x={(column * WIDTH) / CELLS}
                y={HEIGHT - ((row + 1) * HEIGHT) / CELLS}
                width={WIDTH / CELLS}
                height={HEIGHT / CELLS}
                className={styles.mistakeRegion}
                shapeRendering="crispEdges"
                fillOpacity={Number.isFinite(probability) ? 0.6 * probability : 0}
              />
            );
          }),
        )}
        {dataset.inputs.map(([difficulty, pace], n) => (
          <g
            key={n}
            transform={`translate(${x(unscaled(xScale!, difficulty!) + (isGame ? spread(n) : 0))} ${y(unscaled(yScale!, pace!))})`}
          >
            <ClassMark mistake={dataset.targets[n] === 1} validation={validation.has(n)} />
          </g>
        ))}
        <text x={0} y={HEIGHT + 14} className={styles.axisText}>
          easy
        </text>
        <text x={WIDTH} y={HEIGHT + 14} textAnchor="end" className={styles.axisText}>
          hard move
        </text>
        <text transform={`translate(-8 ${HEIGHT}) rotate(-90)`} className={styles.axisText}>
          slow
        </text>
        <text transform="translate(-8 0) rotate(-90)" textAnchor="end" className={styles.axisText}>
          fast pace
        </text>
      </svg>
      <small>
        The pinker the background, the likelier a mistake according to the model. The marks are the
        real outcomes. Hollow marks are validation data the model never saw.
        {isGame &&
          ' Each step to the right is a harder technique; marks are spread sideways so that they do not overlap.'}
      </small>
    </figure>
  );
}

function ClassMark({ mistake, validation }: { mistake: boolean; validation: boolean }) {
  const className = [
    styles.classMark,
    mistake ? styles.mistake : styles.clean,
    validation && styles.hollow,
  ]
    .filter(Boolean)
    .join(' ');
  return mistake ? (
    <path d="M0,-4.5L4.5,3.5H-4.5Z" className={className} />
  ) : (
    <circle r={3.5} className={className} />
  );
}

function Key({ className, dashed }: { className: string | undefined; dashed: boolean }) {
  return (
    <svg width="18" height="8" aria-hidden="true">
      <line
        x2="18"
        y1="4"
        y2="4"
        className={`${dashed ? styles.referenceLine : styles.line} ${className}`}
      />
    </svg>
  );
}
