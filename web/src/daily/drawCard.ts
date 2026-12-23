/** Draws the share card. The preview on the page and the shared image are the same canvas. */
import { modelLine, playerLine, resultLine } from './summary';
import type { Outcome, Summary } from './summary';

export const CARD = { width: 1080, height: 1350 };

/** The light "Two inks" colors (index.css): an image cannot follow the viewer's theme. */
const INK = '#16204a';
const INK_SOFT = '#3a4472';
const LINE = '#b4c0e4';
const PLAYER = '#2746d8';
const MODEL = '#ff5fa8';
const MATCH = '#6b35b8';
const FILL: Record<Outcome, string> = {
  given: '#ffffff',
  unaided: PLAYER,
  hint: '#ffd02e',
  mistake: '#a62c06',
};
const LEGEND: readonly [Outcome, string][] = [
  ['unaided', 'unaided'],
  ['hint', 'with a hint'],
  ['mistake', 'wrong first'],
  ['given', 'given'],
];

const FONT = '"Familjen Grotesk Variable", "Trebuchet MS", sans-serif';
const MARGIN = 80;
const BOARD = { top: 290, size: 612 };

function drawLogo(context: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  // Same shapes as ui/logo.svg.
  const circle = (center: number, color: string) => {
    context.beginPath();
    context.arc(center, 10, 9, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
  };
  circle(11, PLAYER);
  circle(21, MODEL);
  context.fillStyle = MATCH;
  context.fill(new Path2D('M16 2.517a9 9 0 0 1 0 14.966a9 9 0 0 1 0-14.966'));
  context.restore();
}

function drawBoard(context: CanvasRenderingContext2D, outcomes: readonly Outcome[]) {
  const { top, size } = BOARD;
  const cell = size / 9;
  outcomes.forEach((outcome, c) => {
    context.fillStyle = FILL[outcome];
    context.fillRect(MARGIN + (c % 9) * cell, top + Math.floor(c / 9) * cell, cell, cell);
  });
  const lines = (indexes: readonly number[], color: string, lineWidth: number) => {
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.beginPath();
    for (const i of indexes) {
      context.moveTo(MARGIN + i * cell, top);
      context.lineTo(MARGIN + i * cell, top + size);
      context.moveTo(MARGIN, top + i * cell);
      context.lineTo(MARGIN + size, top + i * cell);
    }
    context.stroke();
  };
  lines([1, 2, 4, 5, 7, 8], LINE, 2);
  context.lineCap = 'square';
  lines([0, 3, 6, 9], INK, 6);
}

export function drawCard(context: CanvasRenderingContext2D, summary: Summary) {
  const { width, height } = CARD;
  const text = (value: string, x: number, y: number, size: number, weight = 700, color = INK) => {
    context.font = `${weight} ${size}px ${FONT}`;
    context.fillStyle = color;
    context.fillText(value, x, y);
  };
  context.fillStyle = '#e3e9f8';
  context.fillRect(0, 0, width, height);

  drawLogo(context, MARGIN - 5, 66, 2.6);
  text('Neuraldoku', MARGIN + 92, 106, 40);
  text(summary.day, MARGIN, 200, 76);
  text(`Daily puzzle, ${summary.level.toLowerCase()}`, MARGIN, 250, 36, 500, INK_SOFT);

  drawBoard(context, summary.outcomes);
  const legendX = MARGIN + BOARD.size + 40;
  LEGEND.forEach(([outcome, label], i) => {
    const y = BOARD.top + i * 62;
    context.fillStyle = FILL[outcome];
    context.fillRect(legendX, y, 40, 40);
    context.strokeStyle = INK;
    context.lineWidth = 3;
    context.strokeRect(legendX, y, 40, 40);
    text(label, legendX + 58, y + 32, 32, 500);
  });

  text(resultLine(summary), MARGIN, 985, 46);

  const { model } = summary;
  if (!model) return;
  text(playerLine(model), MARGIN, 1070, 40, 600, PLAYER);
  text(modelLine(model), MARGIN, 1122, 40, 600, '#a01255');
  // As on the profile page: the band is where the model expected the rate, the bar the actual rate.
  const track = width - 2 * MARGIN;
  const y = 1165;
  context.fillStyle = '#ffffff';
  context.fillRect(MARGIN, y, track, 60);
  context.fillStyle = MODEL;
  context.fillRect(MARGIN + model.low * track, y, (model.high - model.low) * track, 60);
  context.fillStyle = model.verdict === 'match' ? MATCH : PLAYER;
  context.fillRect(MARGIN, y + 20, model.actual * track, 20);
  text('Pink: the range the model expected. Bar: what I did.', MARGIN, 1270, 30, 500, INK_SOFT);
}
