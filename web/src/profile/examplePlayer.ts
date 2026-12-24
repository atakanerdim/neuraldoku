/**
 * The example player: a simulated player for visitors who have no games yet, and for the README's
 * pictures. Every number here is made up. It plays through the game's own session, so the records
 * have exactly the form that a real game leaves behind. They are never put in the visitor's store.
 */
import { LEVELS } from '../engine/difficulty';
import { generate } from '../engine/generator';
import type { Puzzle } from '../engine/generator';
import { candidatesOf } from '../engine/grid';
import { seededRandom } from '../engine/random';
import { deduceNext, hardestOf } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { GameSession, isFinished } from '../game/session';
import { correctPart, newRecord } from '../game/state';
import { forecastTime } from '../predict/forecast';
import { learnPace, mayOffer, OFFER_THRESHOLD, STUCK_MODEL, StuckTracker } from '../predict/stuck';
import type { Pace } from '../predict/stuck';

/** Chance of being right on the first try: a good player with a blind spot for hidden pairs. */
const SKILL: Record<Technique, number> = {
  'hidden-single': 0.97,
  'naked-single': 0.93,
  'locked-candidates': 0.88,
  'naked-pair': 0.85,
  'hidden-pair': 0.05,
  'naked-triple': 0.7,
  'hidden-triple': 0.4,
  'x-wing': 0.6,
  'xy-wing': 0.45,
  swordfish: 0.3,
};
/** Typical seconds before a digit. */
export const SECONDS: Record<Technique, number> = {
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

export function record(puzzle: Puzzle, number: number): GameRecord {
  return newRecord(puzzle, {
    id: `example-${number}`,
    player: 'example',
    startedAt: new Date(Date.UTC(2026, 0, 1 + number)),
  });
}

/** Plays to the end, or until the next digit needs the technique `stopBefore`. */
export function play(
  start: GameRecord,
  pace: Pace,
  seed: number,
  stopBefore?: Technique,
): GameRecord {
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

/** How often it plays through all the levels. */
const ROUNDS = 3;

/** The example player's records, hardest level last. The same ones every time. */
export function exampleGames(): GameRecord[] {
  const games: GameRecord[] = [];
  for (let i = 0; i < ROUNDS * LEVELS.length; i++) {
    const start = record(generate(LEVELS[i % LEVELS.length]!, i), i);
    const forecast = forecastTime(start.puzzle, games) ?? undefined;
    games.push(play({ ...start, forecast }, learnPace(games), i));
  }
  return games;
}
