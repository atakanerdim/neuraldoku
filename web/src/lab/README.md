# ML lab

Lets visitors train small models in the browser and see what each setting does. No extra dependencies.

- Entry: `LabPage.tsx` (default export, takes the game's record store). Address: `#lab`.
- `ml/`: pure functions, independent of the interface. Network and backpropagation (`network.ts`), optimizers (`optimizers.ts`), training loop (`training.ts`), two-parameter race (`race.ts`), generated data (`data.ts`), the player's own moves (`gameData.ts`).
- `playerModels.ts`: the game's own player models (`predict/`) with settings the visitor can change, and the ready-made cases for them. `playerModels.test.ts` measures what each case claims.
- `experiments.ts`: ready-made experiments. `experiments.test.ts` measures their claims on five data seeds.

Positive controls: backpropagation is compared with the numerical derivative, the optimizers with the output of optax 0.2.9, the linear model with the least squares solution, and the divergence limit of SGD with its theoretical value.

## Which data

Both sources fill the same `Dataset` interface, and the page always names the one on screen.

- **The player's own moves** (`source: 'game'`), whenever there are enough: 50 moves, and for the mistake task at least 5 mistakes and 5 clean moves. The latest 200 are used. What counts as a move is written in `gameData.ts`; it builds on `predict/attempts.ts`.
  - Regression: empty cells → time for the digit. A move, not a whole puzzle, is the example: a puzzle would give one example per game.
  - Classification: technique difficulty and pace → wrong digit.
- **Generated data** (`source: 'synthetic'`) otherwise, on request, and always for the race and the ready-made experiments, whose claims are tested only there.

The player models (part 3) read results, not moves. They open on the player's own latest 40 results with the technique they missed most. Without a single miss they start with made-up results, because nothing but successes makes a flat line.

Next to the model's score the page shows the score of a guess that ignores the inputs. Mistakes are rare, so accuracy alone would flatter any model.

`gameData.test.ts` holds the controls: from the log of a made-up player with a known rule the model finds the rule; with no rule it does not beat the guess.
