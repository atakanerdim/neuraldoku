/** The part of the land worth looking at, and its height between 0 (the lowest spot) and 1. */
import { lossAt } from './land';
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

export function groundOf(land: Land, frame: Frame): Ground {
  // The highest spot on a circle that fills the frame.
  const rim = Array.from({ length: 48 }, (_, i) => {
    const angle = (i / 48) * 2 * Math.PI;
    return lossAt(land, spotAt(frame, { u: Math.cos(angle), v: Math.sin(angle) }));
  });
  const depth = Math.max(...rim) - land.floor;
  return {
    ...frame,
    land,
    // The root lifts the bottom of the hole, which would otherwise look flat.
    height: (place) =>
      Math.min(1.15, (Math.max(0, lossAt(land, spotAt(frame, place)) - land.floor) / depth) ** 0.7),
  };
}
