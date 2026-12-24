/** Games for the pictures, played by the app's example player. */
import { generate } from '../src/engine/generator';
import { candidatesOf } from '../src/engine/grid';
import type { Grid } from '../src/engine/grid';
import { deduceNext, hardestOf } from '../src/engine/techniques';
import type { Technique } from '../src/engine/techniques';
import type { GameRecord } from '../src/game/events';
import { correctPart, replay } from '../src/game/state';
import { NEW_PLAYER } from '../src/predict/stuck';
import { play, record, SECONDS } from '../src/profile/examplePlayer';

/** An unfinished game in which the next digit takes just two steps: an X-wing, then a single. */
export function gameBeforeXWing(): GameRecord {
  for (let seed = 0; ; seed++) {
    const game = play(record(generate('hard', seed), 0), NEW_PLAYER, seed, 'x-wing');
    const steps = deduceNext(candidatesOf(correctPart(replay(game))));
    if (steps?.length === 2 && steps[0]!.technique === 'x-wing') return game;
  }
}

export type Move = { cell: number; digit: number; technique: Technique; seconds: number };

/** The easiest way through a puzzle, and how long the example player takes for each digit. */
export function movesFor(givens: Grid): Move[] {
  const grid = [...givens];
  const moves: Move[] = [];
  for (;;) {
    const steps = deduceNext(candidatesOf(grid));
    const placement = steps?.at(-1)?.placement;
    if (!steps || !placement) return moves;
    const technique = hardestOf(steps.map((step) => step.technique));
    moves.push({ ...placement, technique, seconds: SECONDS[technique] });
    grid[placement.cell] = placement.digit;
  }
}
