import { useEffect, useRef, useState } from 'react';
import { demandsOf, weakestDemand } from '../engine/choose';
import type { Puzzle } from '../engine/generator';
import { formatGrid } from '../engine/grid';
import { randomSeed } from '../engine/random';
import type { GameRecord } from '../game/events';
import { newPuzzle } from '../game/newPuzzle';
import { loadStock } from '../game/stock';
import { chancesFor, DECISION_MODEL, untriedFor } from '../predict/decision';
import { forecastTime } from '../predict/forecast';
import type { Forecast } from '../predict/forecast';

/** A puzzle the decision model picked, and what the models say about the player with it. */
export type NextRound = {
  puzzle: Puzzle;
  choice: NonNullable<GameRecord['choice']>;
  forecast: Forecast | null;
};

/** The next round, as a page offers it. */
export type Offer = {
  /** Null while the model is still picking. */
  round: NextRound | null;
  /** How often the player should get the trickiest move of a puzzle right. */
  target: number;
  onTarget: (target: number) => void;
  /** The game is about to open. */
  starting: boolean;
  onPlay: () => void;
};

/** `past`: all of the player's records. A race never tries a technique. */
export async function pickRound(
  past: readonly GameRecord[],
  target: number,
  race = false,
): Promise<NextRound> {
  const chances = chancesFor(past);
  const untried = race ? [] : untriedFor(past);
  const request = { chances, target, untried, seed: randomSeed(), fresh: loadStock() };
  const puzzle = await newPuzzle(request);
  const demands = demandsOf(puzzle.givens);
  const trying = untried.filter((technique) => demands.has(technique));
  return {
    puzzle,
    choice: {
      model: DECISION_MODEL.id,
      target,
      ...weakestDemand(puzzle.givens, chances),
      ...(trying.length > 0 && { trying }),
    },
    forecast: forecastTime({ givens: formatGrid(puzzle.givens), level: puzzle.rating.level }, past),
  };
}

/**
 * Picks the next round ahead of time, so that the player sees what the model expects of them before
 * they start. The pick holds until there is a new move to learn from or the target changes.
 */
export function useNextRound(past: readonly GameRecord[], target: number, wanted: boolean) {
  const moves = past.reduce((sum, { events }) => sum + events.length, 0);
  const key = `${past.length} ${moves} ${target}`;
  const picking = useRef<{ key: string; round: Promise<NextRound> } | null>(null);
  const [ready, setReady] = useState<{ key: string; round: NextRound } | null>(null);

  const pick = (): Promise<NextRound> => {
    if (picking.current?.key !== key) {
      const round = pickRound(past, target);
      picking.current = { key, round };
      round.then(
        (found) => {
          if (picking.current?.round === round) setReady({ key, round: found });
        },
        // The next visit to a page that needs it tries again.
        () => (picking.current = null),
      );
    }
    return picking.current.round;
  };
  useEffect(() => {
    if (wanted) void pick();
  });

  return { round: ready?.key === key ? ready.round : null, pick };
}
