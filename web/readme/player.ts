/** A game for the pictures, played by the app's example player. */
import { generate } from '../src/engine/generator';
import { candidatesOf } from '../src/engine/grid';
import { deduceNext } from '../src/engine/techniques';
import type { GameRecord } from '../src/game/events';
import { correctPart, replay } from '../src/game/state';
import { NEW_PLAYER } from '../src/predict/stuck';
import { play, record } from '../src/profile/examplePlayer';

/** An unfinished game in which the next digit takes just two steps: an X-wing, then a single. */
export function gameBeforeXWing(): GameRecord {
  for (let seed = 0; ; seed++) {
    const game = play(record(generate('hard', seed), 0), NEW_PLAYER, seed, 'x-wing');
    const steps = deduceNext(candidatesOf(correctPart(replay(game))));
    if (steps?.length === 2 && steps[0]!.technique === 'x-wing') return game;
  }
}
