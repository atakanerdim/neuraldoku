/** Finished games by a made-up player whose rule is known; for tests only. */
import { generate } from '../../engine/generator';
import type { GameRecord } from '../../game/events';
import { apply, eventsFor, newRecord, replay } from '../../game/state';

/** Hidden rule: seconds for a digit, from the number of empty cells before it. */
export const ruleSeconds = (empty: number) => Math.exp(1 + 0.04 * empty);

/** With `mistakeEvery` 6, every sixth cell gets a wrong digit first and is then corrected. */
export function playGames(count: number, { mistakeEvery = Infinity } = {}): GameRecord[] {
  return Array.from({ length: count }, (_, g) => {
    const puzzle = generate('easy', g + 1);
    const record = newRecord(puzzle, {
      id: `game-${g}`,
      player: 'player',
      startedAt: new Date(g * 86_400_000),
    });
    const open = puzzle.givens.flatMap((digit, cell) => (digit === 0 ? [cell] : []));
    let state = replay(record);
    let t = 0;
    const place = (cell: number, digit: number) => {
      t += 1000 * ruleSeconds(state.values.filter((d) => d === 0).length);
      const events = eventsFor(state, { type: 'digit', cell, digit }, t);
      record.events.push(...events);
      state = events.reduce(apply, state);
    };
    open.forEach((cell, i) => {
      const right = puzzle.solution[cell]!;
      if (i % mistakeEvery === mistakeEvery - 1) place(cell, (right % 9) + 1);
      place(cell, right);
    });
    return record;
  });
}
