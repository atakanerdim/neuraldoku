/** Draws the share card. The preview on the page and the shared image are the same canvas. */
import { paintDoku } from '../doku/face';
import type { Mood } from '../doku/face';
import type { Ending } from '../predict/rounds';
import { formatMinutes, formatTime } from '../ui/labels';
import { headline } from './summary';
import type { Outcome, Summary } from './summary';

export const CARD = { width: 1080, height: 1350 };

/** The colors of the day (base.css): an image cannot follow the viewer's theme. */
const TABLE = '#8e1b4c';
const WELL = '#641038';
const BUTTER = '#ffe9a8';
const WHITE = '#ffffff';
const SOFT = '#f8d6e2';
const DARK = '#2b0718';
const MINT = '#7fe0c3';
const APRICOT = '#ffb27a';
const FILL: Record<Outcome, string> = {
  given: '#fbe7ee',
  unaided: MINT,
  hint: '#ffcb52',
  mistake: '#c8202f',
};
const LEGEND: readonly [Outcome, string][] = [
  ['unaided', 'right at once'],
  ['hint', 'with a hint'],
  ['mistake', 'wrong at first'],
  ['given', 'given'],
];
const MOODS: Record<Ending['verdict'], Mood> = {
  won: 'sore',
  lost: 'glad',
  known: 'smug',
  even: 'wow',
};

const TEXT = '"Instrument Sans Variable", "Trebuchet MS", sans-serif';
const TITLE = '"Dela Gothic One", "Arial Black", sans-serif';
/** A canvas does not wait for fonts by itself. */
export const FONTS = [`400 80px ${TITLE}`, `600 34px ${TEXT}`];

const MARGIN = 72;
const RIGHT = CARD.width - MARGIN;

export function drawCard(context: CanvasRenderingContext2D, summary: Summary) {
  const { round } = summary;
  const fill = (color: string, x: number, y: number, w: number, h: number, radius = 0) => {
    context.beginPath();
    context.roundRect(x, y, w, h, radius);
    context.fillStyle = color;
    context.fill();
  };
  const text = (value: string, x: number, y: number, color = WHITE, font = FONTS[1]!) => {
    context.font = font;
    context.fillStyle = color;
    context.fillText(value, x, y);
  };
  /** Paper that lies on the table. */
  const paper = (x: number, y: number, w: number, h: number) => {
    context.save();
    context.shadowColor = 'rgb(43 7 24 / 0.45)';
    context.shadowBlur = 40;
    context.shadowOffsetY = 14;
    fill(WHITE, x, y, w, h, 40);
    context.restore();
  };

  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  fill(TABLE, 0, 0, CARD.width, CARD.height);

  // Who won, and how Doku takes it.
  paintDoku(context, round ? MOODS[round.verdict] : 'calm', {
    x: 748,
    y: 74,
    width: 262,
    look: { x: -0.8, y: 0.3 },
  });
  const lines = headline(summary);
  context.font = `400 100px ${TITLE}`;
  const widest = Math.max(...lines.map((line) => context.measureText(line).width));
  const size = Math.floor(Math.min(86, (100 * 640) / widest));
  lines.forEach((line, i) => {
    text(line, MARGIN - 3, 150 + i * size * 1.12, BUTTER, `400 ${size}px ${TITLE}`);
  });
  text('Doku is an AI that studies how I play.', MARGIN, 326, WHITE);

  drawBoard(MARGIN, 382, 610);
  LEGEND.forEach(([outcome, label], i) => {
    const count = summary.outcomes.filter((o) => o === outcome).length;
    const y = 404 + i * 151;
    fill(FILL[outcome], 728, y, 58, 58, 14);
    text(String(count), 808, y + 50, WHITE, `400 58px ${TITLE}`);
    text(label, 728, y + 104, SOFT);
  });

  if (round) drawTimes(round, summary.time);

  text('Neuraldoku', MARGIN, 1298, BUTTER, `400 38px ${TITLE}`);
  context.textAlign = 'right';
  text(`${summary.day}, ${summary.level.toLowerCase()}`, RIGHT, 1296, SOFT);
  context.textAlign = 'left';

  function drawBoard(left: number, top: number, side: number) {
    paper(left, top, side, side);
    const [edge, between, around] = [24, 5, 13];
    const tile = (side - 2 * edge - 6 * between - 2 * around) / 9;
    const start = (i: number) =>
      edge + i * (tile + between) + Math.floor(i / 3) * (around - between);
    summary.outcomes.forEach((outcome, c) => {
      const [x, y] = [left + start(c % 9), top + start(Math.floor(c / 9))];
      fill(FILL[outcome], x, y, tile, tile, 12);
    });
  }

  /** The same picture as on the player's page: its range as a bar, its guess as a face. */
  function drawTimes({ forecast }: NonNullable<Summary['round']>, time: number) {
    const end = Math.max(time, forecast.high) * 1.06;
    const x = (ms: number) => MARGIN + 16 + (ms / end) * (RIGHT - MARGIN - 32);
    const y = 1138;
    fill(WELL, MARGIN, y - 5, RIGHT - MARGIN, 10, 5);
    fill('#e8874b', x(forecast.low), y - 22, x(forecast.high) - x(forecast.low), 44, 14);
    paintDoku(context, forecast.expected > time ? 'sore' : 'glad', {
      x: x(forecast.expected) - 42,
      y: y - 43,
      width: 84,
      look: { x: forecast.expected > time ? -1 : 1, y: 0.1 },
    });
    fill(DARK, x(time) - 26, y - 26, 52, 52, 16);
    fill(MINT, x(time) - 20, y - 20, 40, 40, 11);

    /** Centered on its mark, but never beyond the edge of the card. */
    const label = (value: string, ms: number, baseline: number, color: string) => {
      const half = context.measureText(value).width / 2;
      const center = Math.min(RIGHT - half, Math.max(MARGIN + half, x(ms)));
      text(value, center - half, baseline, color);
    };
    context.font = FONTS[1]!;
    label(`I took ${formatTime(time)}`, time, y - 58, MINT);
    label(`Doku guessed ${formatMinutes(forecast.expected)}`, forecast.expected, y + 88, APRICOT);
  }
}
