/**
 * What the simulated players in ml/ are built from: the game's starting parameters and the
 * techniques its puzzles ask for. If a test here fails, the game has changed: refresh the files
 * with `npx vitest run src/predict/simulation.test.ts -u`, then the reports in ml/reports.
 */
import { expect, test } from 'vitest';
import { LEVELS, movesOf } from '../engine/difficulty';
import { generate } from '../engine/generator';
import { TECHNIQUES } from '../engine/techniques';
import { STARTING_PARAMETERS } from './parameters';

const PUZZLES_PER_LEVEL = 40;

test('the starting parameters file is up to date', async () => {
  const text = JSON.stringify(STARTING_PARAMETERS, null, 1) + '\n';
  await expect(text).toMatchFileSnapshot('../../../shared/starting-parameters.json');
});

/** One text per puzzle, one digit per move: the position in TECHNIQUES of what the move needs. */
test('the file with the moves of the game puzzles is up to date', async () => {
  const order = TECHNIQUES.map(({ id }) => id);
  const moves = LEVELS.map((level) => [
    level,
    Array.from({ length: PUZZLES_PER_LEVEL }, (_, seed) =>
      movesOf(generate(level, seed + 1).givens)!
        .map((technique) => order.indexOf(technique))
        .join(''),
    ),
  ]);
  const text = JSON.stringify(Object.fromEntries(moves), null, 1) + '\n';
  await expect(text).toMatchFileSnapshot('../../../shared/game-moves.json');
}, 30_000);
