/** The part of the land worth looking at, and its height between 0 (the lowest spot) and 1. */
import { lossAlong, lossAt } from './land';
import type { Land, Spot } from './land';

/** A place in the frame; both numbers go from -1 to 1. */
export type Place = { u: number; v: number };

export type Frame = { center: Spot; half: number };

export type Ground = Frame & {
  land: Land;
  height: (place: Place) => number;
};

export const placeOf = ({ center, half }: Frame, [quick, tricky]: Spot): Place => ({
  u: (quick - center[0]) / half,
  v: (tricky - center[1]) / half,
});

export const spotAt = ({ center, half }: Frame, { u, v }: Place): Spot => [
  center[0] + u * half,
  center[1] + v * half,
];

/** The middle of the smallest upright box that holds all `spots`. */
export function middleOf(spots: readonly Spot[]): Spot {
  const middle = (axis: 0 | 1) => {
    const values = spots.map((spot) => spot[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  return [middle(0), middle(1)];
}

/** A square around `middle` that holds all `spots`, with a `margin` around the outermost one. */
export function frameAround(middle: Spot, spots: readonly Spot[], margin: number): Frame {
  const reach = spots.map(([x, y]) => Math.max(Math.abs(x - middle[0]), Math.abs(y - middle[1])));
  return { center: middle, half: Math.max(0, ...reach) + margin };
}

/** Nobody asks for a height farther from the lowest spot than this. */
export const FARTHEST = 3.2;
/** A painting asks for tens of thousands of heights. They are read off between so many known ones. */
const KNOWN = 512;

function readOff(value: (at: number) => number, from: number, to: number) {
  const step = (to - from) / (KNOWN - 1);
  const known = Float64Array.from({ length: KNOWN }, (_, i) => value(from + i * step));
  return (at: number) => {
    const place = Math.max(0, Math.min(KNOWN - 1, (at - from) / step));
    const i = Math.min(KNOWN - 2, Math.floor(place));
    return known[i]! + (place - i) * (known[i + 1]! - known[i]!);
  };
}

export function groundOf(land: Land, frame: Frame): Ground {
  // The highest spot on a circle that fills the frame.
  const rim = Array.from({ length: 48 }, (_, i) => {
    const angle = (i / 48) * 2 * Math.PI;
    return lossAt(land, spotAt(frame, { u: Math.cos(angle), v: Math.sin(angle) }));
  });
  const depth = Math.max(...rim) - land.floor;
  const [quick, tricky] = ([0, 1] as const).map((axis) => {
    const [middle, reach] = [frame.center[axis], (1 + FARTHEST) * frame.half];
    return readOff((at) => lossAlong(land, axis, at), middle - reach, middle + reach);
  });
  return {
    ...frame,
    land,
    height: (place) => {
      const spot = spotAt(frame, place);
      const above = Math.max(0, quick!(spot[0]) + tricky!(spot[1]) - land.floor);
      // The root lifts the bottom of the hole, which would otherwise look flat.
      return Math.min(1.15, (above / depth) ** 0.7);
    },
  };
}
