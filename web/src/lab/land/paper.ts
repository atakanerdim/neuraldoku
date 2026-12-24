/**
 * The land as layers of cut paper, seen from above. Every sheet has a hole, and through it one sees
 * the sheet below: the edges are contour lines, and the lightest sheet is the deepest.
 */
import { FARTHEST, placeOf } from './ground';
import type { Ground, Place } from './ground';

/** From the top sheet to the lowest one. */
const SHEETS = [
  '#4a0a29',
  '#6d123c',
  '#94204f',
  '#bd3358',
  '#e0525c',
  '#f67a62',
  '#ffa26e',
  '#ffc688',
  '#ffe3a3',
  '#fff6d6',
] as const;
/** How high the edge of each hole lies. */
const HEIGHTS = [0.98, 0.8, 0.64, 0.5, 0.375, 0.265, 0.17, 0.095, 0.036];
const TURNS = 144;

/** The edge of the hole at this height, going around the lowest spot. The land is convex, so there
 *  is one crossing in every direction, and halving the distance finds it. */
function edge(ground: Ground, level: number): Place[] {
  const middle = placeOf(ground, ground.land.best);
  return Array.from({ length: TURNS }, (_, i) => {
    const angle = (i / TURNS) * 2 * Math.PI;
    const [du, dv] = [Math.cos(angle), Math.sin(angle)];
    const along = (distance: number): Place => ({
      u: middle.u + du * distance,
      v: middle.v + dv * distance,
    });
    let [near, far] = [0, FARTHEST];
    for (let k = 0; k < 18; k++) {
      const distance = (near + far) / 2;
      if (ground.height(along(distance)) < level) near = distance;
      else far = distance;
    }
    // Cut by hand: the edge is never perfectly smooth.
    const wobble =
      1 + 0.012 * Math.sin(angle * 5 + level * 40) + 0.008 * Math.sin(angle * 9 + level * 17);
    return along(near * wobble);
  });
}

/** Paints all sheets into a square of `size` pixels. */
export function paintPaper(context: CanvasRenderingContext2D, ground: Ground, size: number) {
  context.fillStyle = SHEETS[0];
  context.fillRect(0, 0, size, size);
  HEIGHTS.forEach((level, i) => {
    const hole = new Path2D();
    for (const { u, v } of edge(ground, level))
      hole.lineTo((u / 2 + 0.5) * size, (0.5 - v / 2) * size);
    hole.closePath();

    context.save();
    context.clip(hole);
    context.fillStyle = SHEETS[i + 1]!;
    context.fillRect(0, 0, size, size);
    // The sheet above throws its shadow into the hole.
    const above = new Path2D();
    above.rect(-size, -size, size * 3, size * 3);
    above.addPath(hole);
    context.shadowColor = 'rgb(43 7 24 / 0.62)';
    context.shadowBlur = size * 0.022;
    context.shadowOffsetX = size * 0.006;
    context.shadowOffsetY = size * 0.013;
    context.fillStyle = SHEETS[i]!;
    context.fill(above, 'evenodd');
    context.restore();

    // A thin lit edge, as thick paper has.
    context.strokeStyle = 'rgb(255 255 255 / 0.2)';
    context.lineWidth = Math.max(1, size * 0.0022);
    context.stroke(hole);
  });
}
