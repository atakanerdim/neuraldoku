import { describe, expect, test } from 'vitest';
import type { Technique } from '../../engine/techniques';
import { MODELS } from '../../predict';
import { STARTING_PARAMETERS } from '../../predict/parameters';
import type { Attempt } from '../../predict/types';
import { playGames } from '../ml/testGames';
import { DOKU_SIZE } from './figures';
import { FILMED, filmOf } from './film';
import { flagAt } from './flag';
import { frameAround, groundOf, middleOf, placeOf, spotAt } from './ground';
import type { Place } from './ground';
import type { Journey } from './journey';
import { journeyOf } from './journey';
import { curvatures, isQuick, landOf, lossAt, sharesAt, slopeAt } from './land';
import type { Spot } from './land';
import { MOST_STEPS, walkDown, WALKERS } from './walk';

/** `right` successes and `missed` misses with one technique. */
const tries = (technique: Technique, right: number, missed: number): Attempt[] => [
  ...Array.from({ length: right }, () => ({ technique, success: true })),
  ...Array.from({ length: missed }, () => ({ technique, success: false })),
];
const mixed = [
  ...tries('hidden-single', 90, 6),
  ...tries('naked-single', 30, 9),
  ...tries('naked-pair', 7, 9),
  ...tries('hidden-pair', 2, 8),
];

describe('the land', () => {
  test('without moves, the typical new player lies lowest', () => {
    const land = landOf([]);
    expect(land.best).toEqual([0, 0]);
    expect(sharesAt(land, land.best)).toEqual([null, null]);
  });

  test('its lowest spot is found: no other spot on a fine grid lies lower', () => {
    const land = landOf(mixed);
    for (let x = -4; x <= 4; x += 0.05)
      for (let y = -4; y <= 4; y += 0.05)
        expect(lossAt(land, [x, y])).toBeGreaterThanOrEqual(land.floor);
  });

  test('the lowest spot explains the moves: it expects about as many successes as there were', () => {
    const [quick, tricky] = sharesAt(landOf(mixed), landOf(mixed).best);
    expect(quick).toBeCloseTo(120 / 135, 1);
    expect(tricky).toBeCloseTo(9 / 26, 1);
    // The pull towards the new player keeps a few lucky moves from deciding it all.
    const lucky = landOf(tries('x-wing', 2, 0));
    expect(sharesAt(lucky, lucky.best)[1]).toBeLessThan(0.8);
  });

  test('each kind of move decides only its own axis', () => {
    const quick = landOf(tries('hidden-single', 20, 10));
    expect(quick.best[0]).toBeLessThan(0);
    expect(quick.best[1]).toBe(0);
  });

  test('slope and curvature are those of the loss', () => {
    const land = landOf(mixed);
    const spot: Spot = [0.4, -0.9];
    const h = 1e-4;
    const at = (dx: number, dy: number, from = spot) => lossAt(land, [from[0] + dx, from[1] + dy]);
    expect(slopeAt(land, spot)[0]).toBeCloseTo((at(h, 0) - at(-h, 0)) / (2 * h), 6);
    expect(slopeAt(land, spot)[1]).toBeCloseTo((at(0, h) - at(0, -h)) / (2 * h), 6);
    const bend = (dx: number, dy: number) =>
      (at(dx, dy, land.best) - 2 * land.floor + at(-dx, -dy, land.best)) / (h * h);
    expect(curvatures(land)[0]).toBeCloseTo(bend(h, 0), 4);
    expect(curvatures(land)[1]).toBeCloseTo(bend(0, h), 4);
  });
});

describe('the flag', () => {
  /** What the words cover, from the upper left corner of the map (px). */
  const wordsOf = (goal: Place, doku: Place | undefined, width: number) => {
    const { side, up, top } = flagAt(goal, doku, width);
    const pole = (goal.u / 2 + 0.5) * width;
    const [left, right] = side === 'right' ? [pole, pole + 73] : [pole - 73, pole];
    return { side, up, left, right, top, bottom: (0.5 - goal.v / 2) * width - up };
  };
  const SHARES = [-0.88, -0.6, -0.3, 0, 0.3, 0.6, 0.88];
  const PLACES = SHARES.flatMap((u) => SHARES.map((v): Place => ({ u, v })));
  /** The map on a phone 240 and 320 px wide, and on a computer. */
  const WIDTHS = [161, 241, 420];

  test('its words fly beside the pole, and on the other side if there is no room', () => {
    expect(wordsOf({ u: 0, v: 0 }, undefined, 420)).toMatchObject({ side: 'right', up: 44 });
    expect(wordsOf({ u: 0.88, v: 0 }, undefined, 420)).toMatchObject({ side: 'left', up: 44 });
  });

  test('its words stay on the map, or at most touch its frame, wherever it stands', () => {
    for (const width of WIDTHS)
      for (const goal of PLACES) {
        const { left, right, top, bottom } = wordsOf(goal, undefined, width);
        expect(Math.min(left, top)).toBeGreaterThanOrEqual(-6);
        expect(Math.max(right, bottom)).toBeLessThanOrEqual(width + 6);
      }
  });

  test('its words never cover Doku, not even where both stand right below the edge', () => {
    for (const width of WIDTHS)
      for (const goal of PLACES)
        for (const doku of [...PLACES, { u: goal.u + 0.02, v: goal.v + 0.02 }]) {
          const { left, right, top, bottom } = wordsOf(goal, doku, width);
          const r = (DOKU_SIZE / 100) * width;
          const [x, y] = [(doku.u / 2 + 0.5) * width, (0.5 - doku.v / 2) * width];
          const covers = x + r > left && x - r < right && y + 0.7 * r > top && y - 1.4 * r < bottom;
          expect(covers).toBe(false);
        }
  });

  test('above Doku’s head the words fly higher', () => {
    expect(wordsOf({ u: 0, v: 0 }, { u: 0, v: 0.25 }, 420)).toMatchObject({ up: 84 });
  });
});

describe('the ground', () => {
  test('a frame holds every spot, and places turn back into spots', () => {
    const spots: Spot[] = [
      [0, 0],
      [2, -1],
      [1, 3],
    ];
    const frame = frameAround(middleOf(spots), spots, 0.5);
    for (const spot of spots) {
      const place = placeOf(frame, spot);
      expect(Math.max(Math.abs(place.u), Math.abs(place.v))).toBeLessThan(1);
      const back = spotAt(frame, place);
      expect(back[0]).toBeCloseTo(spot[0]);
      expect(back[1]).toBeCloseTo(spot[1]);
    }
  });

  test('it is 0 at the lowest spot and rises to about 1 at the edge', () => {
    const land = landOf(mixed);
    const ground = groundOf(land, frameAround(land.best, [], 2));
    expect(ground.height({ u: 0, v: 0 })).toBeCloseTo(0);
    const rim = [0, 1, 2, 3].map((i) =>
      ground.height({ u: Math.cos((i * Math.PI) / 2), v: Math.sin((i * Math.PI) / 2) }),
    );
    expect(Math.max(...rim)).toBeCloseTo(1);
    expect(Math.min(...rim)).toBeGreaterThan(0.2);
  });

  test('the heights it reads off are those of the land', () => {
    const land = landOf(mixed);
    const ground = groundOf(land, frameAround(land.best, [[0, 0]], 0.34));
    const above = (place: Place) => lossAt(land, spotAt(ground, place)) - land.floor;
    const side = { u: 0.9, v: 0 };
    const depth = above(side) / ground.height(side) ** (1 / 0.7);
    for (let u = -1.5; u <= 1.5; u += 0.05)
      for (let v = -1.5; v <= 1.5; v += 0.05) {
        const exact = Math.min(1.15, (Math.max(0, above({ u, v })) / depth) ** 0.7);
        expect(Math.abs(ground.height({ u, v }) - exact)).toBeLessThan(0.01);
      }
  });
});

describe('the journey', () => {
  test('it is the way of the game’s own Elo model', () => {
    const games = playGames(3, { mistakeEvery: 5 });
    const journey = journeyOf(games);
    expect(journey.from).toEqual([0, 0]);
    expect(journey.games).toHaveLength(3);

    // Replaying the same moves gives the same surprises.
    const tracker = MODELS.elo.startPlayer();
    for (const { attempts, hops } of journey.games) {
      attempts.forEach(({ technique, success }, i) => {
        const surprised = tracker.predict({ technique }) > 0.5 !== success;
        expect(hops[i]).toMatchObject({ technique, success, surprise: surprised });
        tracker.observe({ technique, success });
      });
    }
    expect(journey.games.flatMap(({ hops }) => hops).some(({ surprise }) => surprise)).toBe(true);
  });

  test('it ends at the ratings behind what the model expects, weighted by the moves', () => {
    const journey = journeyOf(playGames(2, { mistakeEvery: 5 }));
    const attempts = journey.games.flatMap((game) => game.attempts);
    const tracker = MODELS.elo.startPlayer();
    for (const attempt of attempts) tracker.observe(attempt);

    const { difficulty, usualDifficulty } = STARTING_PARAMETERS.elo;
    const quickMoves = attempts.filter(({ technique }) => isQuick(technique));
    const ratings = quickMoves.map(({ technique }) => {
      const chance = tracker.predict({ technique });
      return Math.log(chance / (1 - chance)) + (difficulty[technique] ?? usualDifficulty);
    });
    const [quick] = journey.games.at(-1)!.hops.at(-1)!.to;
    expect(quick).toBeCloseTo(ratings.reduce((sum, r) => sum + r, 0) / ratings.length, 10);
  });

  test('games without a move are left out', () => {
    const [game] = playGames(1);
    expect(journeyOf([{ ...game!, events: [] }]).games).toHaveLength(0);
  });
});

describe('the film', () => {
  const journey = (games: number, moves: number): Journey => ({
    from: [0, 0],
    games: Array.from({ length: games }, () => ({
      attempts: [],
      hops: Array.from({ length: moves }, (_, i) => ({
        technique: 'hidden-single' as const,
        success: i % 9 !== 0,
        surprise: i % 9 === 0,
        to: [i / 100, 0] as const,
      })),
    })),
  });

  test('every step starts where and when the one before it ends', () => {
    const { beats, before } = filmOf(journey(2, 20));
    expect(before).toBe(0);
    expect(beats).toHaveLength(40);
    expect(beats[0]).toMatchObject({ game: 1, from: [0, 0], start: 0 });
    beats.slice(1).forEach((beat, i) => {
      const last = beats[i]!;
      expect(beat.from).toEqual(last.to);
      expect(beat.start).toBeCloseTo(last.start + last.seconds);
    });
  });

  test('a surprise gets more time than a step it expected', () => {
    const { beats } = filmOf(journey(1, 20));
    const [surprise, plain] = beats;
    expect(surprise!.seconds).toBeGreaterThan(5 * plain!.seconds);
  });

  test('a long history does not make a long film: old games are in its head from the start', () => {
    const { beats, before } = filmOf(journey(FILMED + 8, 60));
    expect(before).toBe(8);
    expect(beats.find((beat) => beat.seconds > 0)!.game).toBe(9);
    const { start, seconds } = beats.at(-1)!;
    expect(start + seconds).toBeLessThanOrEqual(16.001);
  });
});

describe('the walkers', () => {
  const land = landOf(mixed);
  const frame = frameAround(land.best, [[0, 0]], 0.75);
  const start = spotAt(frame, { u: -0.6, v: 0.7 });
  const run = (rate: number) =>
    Object.fromEntries(walkDown(land, frame, start, rate).map((walk) => [walk.id, walk]));

  test('all four start on the same spot and stay on the paper', () => {
    const walks = walkDown(land, frame, start, 1.9);
    expect(walks.map(({ id }) => id)).toEqual(WALKERS);
    for (const { path } of walks) {
      expect(path).toHaveLength(MOST_STEPS + 1);
      expect(path[0]).toEqual(start);
      for (const spot of path) {
        const { u, v } = placeOf(frame, spot);
        expect(Math.max(Math.abs(u), Math.abs(v))).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  test('good steps bring the plain walker to the lowest spot, and it stays there', () => {
    const { sgd } = run(0.3);
    expect(sgd!.arrived).toBeGreaterThan(3);
    expect(sgd!.arrived).toBeLessThan(MOST_STEPS / 2);
    expect(lossAt(land, sgd!.path.at(-1)!)).toBeCloseTo(land.floor, 4);
  });

  test('tiny steps are slow for the plain walker, and momentum makes up for it', () => {
    const { sgd, momentum } = run(0.03);
    expect(momentum!.arrived).not.toBeNull();
    expect(sgd!.arrived ?? Infinity).toBeGreaterThan(momentum!.arrived!);
  });

  test('beyond the limit of 2 the plain walker never settles', () => {
    expect(run(2.4).sgd!.arrived).toBeNull();
  });
});
