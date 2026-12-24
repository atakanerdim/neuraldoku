/**
 * The game's loop with a simulated player: play, event log, prediction, next puzzle, play.
 * The log, the model and the picking rule are the game's own.
 */
import { CANDIDATES_PER_LEVEL, choosePuzzle, closestToTarget, demandsOf } from '../engine/choose';
import type { Chances } from '../engine/choose';
import { LEVELS } from '../engine/difficulty';
import type { Level } from '../engine/difficulty';
import { generate, generateRare, isRare } from '../engine/generator';
import type { Puzzle } from '../engine/generator';
import { seededRandom } from '../engine/random';
import { TECHNIQUES } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { newRecord } from '../game/state';
import { MODELS } from '../predict';
import { attemptsInGame } from '../predict/attempts';
import { chancesFor, DECISION_MODEL, untriedFor } from '../predict/decision';
import { playGhost } from '../predict/ghost';
import { NEW_PLAYER } from '../predict/stuck';
import { ENDLESS_SHRINKING_VOTE } from './endlessShrinking';
import { InformedTracker } from './informed';
import { perTechnique, PLAYER_KINDS } from './players';
import type { PlayerKind } from './players';

/** Puzzles per level that the candidates are drawn from: seeds 1 to this. */
export const PUZZLES_PER_LEVEL = 40;

/** Puzzles per rare technique, likewise. */
const PUZZLES_PER_RARE = 10;

type Candidate = { puzzle: Puzzle; demands: Set<Technique> };
const made = new Map<string, Candidate>();
function once(key: string, make: () => Puzzle): Candidate {
  if (!made.has(key)) {
    const puzzle = make();
    made.set(key, { puzzle, demands: demandsOf(puzzle.givens) });
  }
  return made.get(key)!;
}
const candidate = (level: Level, seed: number) =>
  once(`${level} ${seed}`, () => generate(level, seed));

/**
 * What the picker believes about the player. `game` is the game itself: its model reads the log,
 * and every fifth puzzle tries a new technique. The others always take the puzzle closest to the
 * target. `nothing`: every player gets the average player's chances. `closest`: the game's model.
 * `elo`: one of the models that vote in the game, alone.
 * `endless-shrinking`: the game's model without a smallest step for Elo (endlessShrinking.ts).
 * `informed`: the yardstick in informed.ts reads the same log.
 */
export const PICKERS = {
  game: () => chancesFor,
  nothing: () => () => chancesFor([]),
  closest: () => chancesFor,
  elo: () => (games: readonly GameRecord[]) => chancesFor(games, MODELS.elo),
  'endless-shrinking': () => (games: readonly GameRecord[]) =>
    chancesFor(games, ENDLESS_SHRINKING_VOTE),
  informed: () => {
    const tracker = new InformedTracker();
    let read = 0;
    return (games: readonly GameRecord[]): Chances => {
      for (const attempt of games.slice(read).flatMap(attemptsInGame)) tracker.observe(attempt);
      read = games.length;
      return perTechnique((technique) => tracker.predict({ technique }));
    };
  },
};
export type Picker = keyof typeof PICKERS;

/** One pick. All chances are of success with a single technique. */
export type Round = {
  level: Level;
  /** Was the puzzle picked to try a technique the player had not met? */
  trying: boolean;
  /** The technique the picker expects to be the player's weakest in this puzzle. */
  named: { technique: Technique; expected: number; actual: number };
  /** The player's true chance with the technique that really is their weakest in this puzzle. */
  weakest: number;
  /** The pick from the same candidates if the player's true chances were known. */
  best: { level: Level; weakest: number };
  /** Techniques the player has attempted before this pick. */
  met: number;
  /** Mean distance of the picker's chances from the true ones; null without such a technique. */
  error: { met: number | null; unmet: number | null };
  /** First attempts with the named technique in this game, and how many were right. */
  attempts: { total: number; right: number };
};

const meanOrNull = (values: readonly number[]) =>
  values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;

export type Trial = { kind: PlayerKind; picker: Picker; games: number; target: number };

/** The same seed gives the same player and the same candidates to every picker. */
export function playThrough({ kind, picker, games, target }: Trial, seed: number) {
  const player = PLAYER_KINDS[kind](seededRandom(2 * seed));
  const random = seededRandom(2 * seed + 1);
  // Apart, so that all pickers still get the same candidates otherwise.
  const rareRandom = seededRandom(2 ** 31 + seed);
  const guess = PICKERS[picker]();
  const records: GameRecord[] = [];
  const met = new Set<Technique>();

  const rounds = Array.from({ length: games }, (_, number): Round => {
    const chances = guess(records);
    const truth = player.chances();
    const candidates = LEVELS.flatMap((level) =>
      Array.from({ length: CANDIDATES_PER_LEVEL }, () =>
        candidate(level, 1 + Math.floor(random() * PUZZLES_PER_LEVEL)),
      ),
    );
    const untried = picker === 'game' ? untriedFor(records) : [];
    const rare = untried.filter(isRare).map((technique) => {
      const number = 1 + Math.floor(rareRandom() * PUZZLES_PER_RARE);
      return once(`${technique} ${number}`, () => generateRare(technique, number));
    });
    const { candidate: picked, weakest: named } = choosePuzzle([...candidates, ...rare], {
      chances,
      target,
      untried,
    });
    const best = closestToTarget(candidates, truth, target);
    const errorOver = (wanted: boolean) =>
      meanOrNull(
        TECHNIQUES.filter(({ id }) => met.has(id) === wanted).map(({ id }) =>
          Math.abs(chances[id] - truth[id]),
        ),
      );
    const before = { met: met.size, error: { met: errorOver(true), unmet: errorOver(false) } };

    const record = newRecord(picked.puzzle, {
      id: `${number}`,
      player: `simulated-${seed}`,
      startedAt: new Date(Date.UTC(2026, 0, 1 + number)),
      choice: { model: DECISION_MODEL.id, target, ...named },
    });
    const ghost = { pace: NEW_PLAYER, chances: truth };
    record.events = playGhost(record, ghost, Math.floor(random() * 2 ** 32));
    records.push(record);
    const attempts = attemptsInGame(record);
    for (const { technique } of attempts) {
      met.add(technique);
      player.practice(technique);
    }
    const withNamed = attempts.filter(({ technique }) => technique === named.technique);

    return {
      ...before,
      level: picked.puzzle.rating.level,
      trying: untried.some((technique) => picked.demands.has(technique)),
      named: {
        technique: named.technique,
        expected: named.chance,
        actual: truth[named.technique],
      },
      weakest: Math.min(...[...picked.demands].map((technique) => truth[technique])),
      best: { level: best.candidate.puzzle.rating.level, weakest: best.weakest.chance },
      attempts: {
        total: withNamed.length,
        right: withNamed.filter(({ success }) => success).length,
      },
    };
  });
  return { ability: player.ability, rounds };
}
