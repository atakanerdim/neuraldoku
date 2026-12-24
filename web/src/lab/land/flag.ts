/** Where the words on the flag fly: beside its pole, on the map and clear of Doku. */
import { DOKU_SIZE } from './figures';
import type { Place } from './ground';

/** The longest words, with the cloth around them (px). */
const WORDS = { width: 73, height: 28 };
/** So far above the foot of the pole they fly, and so far if Doku stands in the way (px). */
const [USUAL, HIGH] = [44, 84];
/** So far they may reach over the edge of the map, onto its frame (px). */
const BRIM = 6;

const SIDES = ['right', 'left'] as const;

export type Flag = {
  side: (typeof SIDES)[number];
  /** From the foot of the pole up to the words (px). */
  up: number;
  /** From the upper edge of the map down to the words (px). */
  top: number;
};

/** For a map `width` pixels wide, whose lowest spot is `goal`. */
export function flagAt(goal: Place, doku: Place | undefined, width: number): Flag {
  const pixels = ({ u, v }: Place) => [(u / 2 + 0.5) * width, (0.5 - v / 2) * width] as const;
  const [pole, foot] = pixels(goal);
  const flying = (side: Flag['side'], up: number) => ({ side, up, top: foot - up - WORDS.height });
  const sides = SIDES.filter((side) =>
    side === 'right' ? pole + WORDS.width <= width + BRIM : pole - WORDS.width >= -BRIM,
  );
  const highest = foot + BRIM - WORDS.height;
  const usual = Math.min(USUAL, highest);
  if (!doku) return flying(sides[0] ?? 'right', usual);

  const r = DOKU_SIZE * (width / 100);
  const [x, y] = pixels(doku);
  const isClear = ({ side, up, top }: Flag) => {
    const along = side === 'right' ? x - pole : pole - x;
    return (
      along + 1.2 * r < 0 || along - 1.2 * r > WORDS.width || y - 1.6 * r > foot - up || y + r < top
    );
  };
  return (
    [usual, Math.min(HIGH, highest)]
      .flatMap((up) => sides.map((side) => flying(side, up)))
      .find(isClear) ??
    // Both stand right below the edge: rather off the map than over Doku's face.
    flying(sides[0] ?? 'right', Math.max(usual, foot - y + 1.6 * r))
  );
}
