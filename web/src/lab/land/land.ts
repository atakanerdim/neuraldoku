/**
 * The land of possible players. Every spot is a player described by two numbers: how good they are
 * at quick moves and at tricky ones, as log-odds on top of what a new player is expected to manage.
 * The height is how badly that player would explain the moves really played: their mean log loss,
 * plus a small pull towards the typical new player, so that one lucky game does not decide it all.
 *
 * The decision model (elo.ts) asks the same question with more numbers: one rating per technique
 * and one they share. Two are as many as can be drawn.
 */
import type { Technique } from '../../engine/techniques';
import { sigmoid } from '../../predict/elo';
import { STARTING_PARAMETERS } from '../../predict/parameters';
import type { Attempt } from '../../predict/types';

export type Spot = readonly [quick: number, tricky: number];

/** The moves that need no notes. */
export const isQuick = (technique: Technique) =>
  technique === 'hidden-single' || technique === 'naked-single';

const { difficulty, usualDifficulty } = STARTING_PARAMETERS.elo;
const difficultyOf = (technique: Technique) => difficulty[technique] ?? usualDifficulty;

/** The typical new player counts as this many moves of each kind. */
const PRIOR = 3;

/** The moves of one technique; they share a difficulty, so counting them is enough. */
type Group = { difficulty: number; right: number; missed: number };

export type Land = {
  /** What decides the height along each axis. */
  axes: readonly [quick: readonly Group[], tricky: readonly Group[]];
  attempts: readonly Attempt[];
  /** The lowest spot: the player who explains the moves best. */
  best: Spot;
  /** The mean log loss there. */
  floor: number;
};

function groupsOf(attempts: readonly Attempt[], quick: boolean): Group[] {
  const groups = new Map<Technique, Group>();
  for (const { technique, success } of attempts) {
    if (isQuick(technique) !== quick) continue;
    const group = groups.get(technique) ?? {
      difficulty: difficultyOf(technique),
      right: 0,
      missed: 0,
    };
    if (success) group.right += 1;
    else group.missed += 1;
    groups.set(technique, group);
  }
  return [...groups.values()];
}

/** Loss, slope and curvature along one axis, summed over the moves. */
function along(groups: readonly Group[], z: number) {
  let loss = (PRIOR * z * z) / 8;
  let slope = (PRIOR * z) / 4;
  let curvature = PRIOR / 4;
  for (const { difficulty, right, missed } of groups) {
    const p = sigmoid(z - difficulty);
    loss -= right * Math.log(p) + missed * Math.log(1 - p);
    slope += (right + missed) * p - right;
    curvature += (right + missed) * p * (1 - p);
  }
  return { loss, slope, curvature };
}

/** Newton's method; the loss is convex, so there is one lowest point. */
function lowest(groups: readonly Group[]): number {
  let z = 0;
  for (let i = 0; i < 40; i++) {
    const { slope, curvature } = along(groups, z);
    z -= Math.max(-0.8, Math.min(0.8, slope / curvature));
  }
  return z;
}

const countOf = (attempts: readonly Attempt[]) => Math.max(1, attempts.length);

export function landOf(attempts: readonly Attempt[]): Land {
  const axes = [groupsOf(attempts, true), groupsOf(attempts, false)] as const;
  const best: Spot = [lowest(axes[0]), lowest(axes[1])];
  const land = { axes, attempts, best, floor: 0 };
  return { ...land, floor: lossAt(land, best) };
}

/** What one axis adds to the loss. */
export const lossAlong = ({ axes, attempts }: Land, axis: 0 | 1, at: number): number =>
  along(axes[axis], at).loss / countOf(attempts);

export const lossAt = (land: Land, [quick, tricky]: Spot): number =>
  lossAlong(land, 0, quick) + lossAlong(land, 1, tricky);

/** The gradient of the loss. */
export const slopeAt = ({ axes, attempts }: Land, spot: Spot): Spot => {
  const slope = (axis: 0 | 1) => along(axes[axis], spot[axis]).slope / countOf(attempts);
  return [slope(0), slope(1)];
};

/** How sharply the land bends at its lowest spot. The axes do not mix, so these are the
 *  eigenvalues of the Hessian. */
export const curvatures = ({ axes, attempts, best }: Land): Spot => {
  const curvature = (axis: 0 | 1) => along(axes[axis], best[axis]).curvature / countOf(attempts);
  return [curvature(0), curvature(1)];
};

/** How many of the player's quick and tricky moves such a player would get right. Null if there
 *  were none. */
export function sharesAt({ axes }: Land, spot: Spot): [number | null, number | null] {
  const share = (axis: 0 | 1) => {
    const groups = axes[axis];
    const moves = groups.reduce((sum, { right, missed }) => sum + right + missed, 0);
    if (moves === 0) return null;
    const expected = groups.reduce(
      (sum, { difficulty, right, missed }) =>
        sum + (right + missed) * sigmoid(spot[axis] - difficulty),
      0,
    );
    return expected / moves;
  };
  return [share(0), share(1)];
}
