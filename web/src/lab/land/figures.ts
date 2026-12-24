/** The figures that walk over the paper. */

const DARK = '#2b0718';

/** Half as wide as Doku, in hundredths of the map. */
export const DOKU_SIZE = 4.2;

/** The shadow under a figure; it shrinks while the figure is in the air. */
function shadow(c: CanvasRenderingContext2D, x: number, y: number, r: number, lift: number) {
  c.fillStyle = 'rgb(43 7 24 / 0.4)';
  c.beginPath();
  c.ellipse(x + lift * 0.25, y + r * 0.9, r * Math.max(0.4, 1 - lift / (r * 9)), r * 0.42, 0, 0, 7);
  c.fill();
}

function tile(
  c: CanvasRenderingContext2D,
  [x, y, w, h]: readonly [number, number, number, number],
  corner: number,
  color: string,
) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, corner);
  c.fill();
}

/** How a racer looks. */
export type Look = { fill: string; eyes: string; rim: string };

/** So many steps behind a racer are easy to see; its footprints get smaller along them. */
export const TAIL = 9;

/**
 * The way of a racer, step by step: a thin line, and a strong one with footprints from step `since`
 * on. `unit`: a hundredth of the map.
 */
export function paintWay(
  c: CanvasRenderingContext2D,
  steps: readonly (readonly [x: number, y: number])[],
  since: number,
  unit: number,
  { fill, rim }: Look,
) {
  const draw = (from: number, width: number, inside: number) => {
    const line = new Path2D();
    for (const [x, y] of steps.slice(from)) line.lineTo(x, y);
    for (const [share, color] of [
      [1, rim],
      [inside, fill],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = unit * width * share;
      c.stroke(line);
    }
  };
  c.lineJoin = c.lineCap = 'round';
  c.globalAlpha = 0.6;
  draw(0, 0.85, 0.7);
  c.globalAlpha = 1;
  if (since >= steps.length - 1) return;
  draw(since, 1.15, 0.52);
  steps.forEach(([x, y], k) => {
    if (k < since) return;
    const r = unit * (1.15 - 0.55 * Math.min(1, (steps.length - 1 - k) / TAIL));
    tile(c, [x - r, y - r, r * 2, r * 2], r * 0.5, rim);
    const inner = r * 0.64;
    tile(c, [x - inner, y - inner, inner * 2, inner * 2], inner * 0.5, fill);
  });
}

/** One of the four racers: a tile with two eyes. */
export function paintWalker(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  lift: number,
  { fill, eyes, rim }: Look,
) {
  shadow(c, x, y, r, lift);
  const [left, top] = [x - r, y - lift - r * 1.35];
  tile(c, [left - r * 0.17, top - r * 0.17, r * 2.34, r * 2.34], r * 0.62, rim);
  tile(c, [left, top, r * 2, r * 2], r * 0.5, fill);
  c.fillStyle = eyes;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.arc(x + side * r * 0.42, top + r * 0.95, r * 0.2, 0, 7);
    c.fill();
  }
}

/** Doku itself: nine tiles, two eyes and a mouth. */
export function paintDoku(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  lift: number,
) {
  shadow(c, x, y, r, lift);
  const [left, top] = [x - r, y - lift - r * 1.35];
  tile(c, [left - r * 0.2, top - r * 0.2, r * 2.4, r * 2.4], r * 0.5, DARK);
  const third = (r * 2) / 3;
  for (let i = 0; i < 9; i++) {
    const [column, row] = [i % 3, Math.floor(i / 3)];
    const inset = r * 0.035;
    tile(
      c,
      [
        left + column * third + inset,
        top + row * third + inset,
        third - 2 * inset,
        third - 2 * inset,
      ],
      r * 0.16,
      '#ffb27a',
    );
  }
  for (const side of [-1, 1]) {
    const [ex, ey] = [x + side * third, top + third * 0.55];
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(ex, ey, r * 0.27, 0, 7);
    c.fill();
    c.fillStyle = DARK;
    c.beginPath();
    c.arc(ex, ey + r * 0.05, r * 0.14, 0, 7);
    c.fill();
  }
  c.strokeStyle = DARK;
  c.lineWidth = r * 0.12;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x - r * 0.45, top + r * 1.6);
  c.quadraticCurveTo(x, top + r * 1.88, x + r * 0.45, top + r * 1.6);
  c.stroke();
}
