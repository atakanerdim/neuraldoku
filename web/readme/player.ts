/**
 * A simulated player for the pictures: every number here is made up. It plays through the game's
 * own session, so the records have exactly the form that a real game leaves behind.
 */
import { LEVELS } from '../src/engine/difficulty';
import { generate } from '../src/engine/generator';
import type { Puzzle } from '../src/engine/generator';
import { candidatesOf } from '../src/engine/grid';
import { seededRandom } from '../src/engine/random';
import { deduceNext, hardestOf } from '../src/engine/techniques';
import type { Technique } from '../src/engine/techniques';
import type { GameRecord } from '../src/game/events';
import { GameSession, isFinished } from '../src/game/session';
import { correctPart, newRecord, replay } from '../src/game/state';
import {
  learnPace,
  mayOffer,
  NEW_PLAYER,
  OFFER_THRESHOLD,
  STUCK_MODEL,
  StuckTracker,
} from '../src/predict/stuck';
import type { Pace } from '../src/predict/stuck';

/** Chance of being right on the first try: a good player with a blind spot for hidden pairs. */
const SKILL: Record<Technique, number> = {
  'hidden-single': 0.97,
  'naked-single': 0.93,
  'locked-candidates': 0.88,
  'naked-pair': 0.85,
  'hidden-pair': 0.15,
  'naked-triple': 0.7,
  'hidden-triple': 0.4,
  'x-wing': 0.6,
  'xy-wing': 0.45,
  swordfish: 0.3,
};
/** Typical seconds before a digit. */
const SECONDS: Record<Technique, number> = {
  'hidden-single': 9,
  'naked-single': 12,
  'locked-candidates': 25,
  'naked-pair': 30,
  'hidden-pair': 60,
  'naked-triple': 55,
  'hidden-triple': 80,
  'x-wing': 75,
  'xy-wing': 100,
  swordfish: 120,
};

function record(puzzle: Puzzle, number: number): GameRecord {
  return newRecord(puzzle, {
    id: `simulated-${number}`,
    player: 'simulated',
    startedAt: new Date(Date.UTC(2026, 0, 1 + number)),
  });
}

/** Plays to the end, or until the next digit needs the technique `stopBefore`. */
function play(start: GameRecord, pace: Pace, seed: number, stopBefore?: Technique): GameRecord {
  const random = seededRandom(seed);
  let now = 0;
  const session = new GameSession(
    start,
    () => {},
    () => now,
  );
  const tracker = new StuckTracker(start, pace);

  /** Lets time pass; true if the game offered a hint meanwhile and the player took it. */
  const think = (seconds: number): boolean => {
    for (let s = 0; s < seconds; s++) {
      now += 1000;
      tracker.update(session.record.events, session.elapsed());
      const stuck = tracker.settled && tracker.stuck >= OFFER_THRESHOLD;
      if (!stuck || !mayOffer(session.record.events)) continue;
      session.offer(tracker.stuck, STUCK_MODEL);
      if (random() < 0.5) return true;
    }
    return false;
  };

  while (!isFinished(session.record)) {
    const steps = deduceNext(candidatesOf(correctPart(session.state)))!;
    const technique = hardestOf(steps.map((step) => step.technique));
    if (technique === stopBefore) break;
    const { cell, digit } = steps.at(-1)!.placement!;

    const right = random() < SKILL[technique];
    const pause = SECONDS[technique] * (0.4 + 1.2 * random()) * (right ? 1 : 5);
    if (think(pause) || (!right && random() < 0.5)) {
      session.help();
      think(8);
    } else if (!right) {
      session.act({ type: 'digit', cell, digit: (digit % 9) + 1 });
      think(15);
    }
    session.act({ type: 'digit', cell, digit });
  }
  return session.record;
}

/** The records of a player who works through all the levels again and again, hardest level last. */
export function pastGames(rounds: number): GameRecord[] {
  const games: GameRecord[] = [];
  for (let i = 0; i < rounds * LEVELS.length; i++) {
    const puzzle = generate(LEVELS[i % LEVELS.length]!, i);
    games.push(play(record(puzzle, i), learnPace(games), i));
  }
  return games;
}

/** An unfinished game in which the next digit takes just two steps: an X-wing, then a single. */
export function gameBeforeXWing(): GameRecord {
  for (let seed = 0; ; seed++) {
    const game = play(record(generate('hard', seed), 0), NEW_PLAYER, seed, 'x-wing');
    const steps = deduceNext(candidatesOf(correctPart(replay(game))));
    if (steps?.length === 2 && steps[0]!.technique === 'x-wing') return game;
  }
}
