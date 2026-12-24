# The lab

What the game's AI does while someone plays, taken apart and made to move. Every room works on the player's own games; whoever has not played yet sees the made-up player, and the page says so. No extra dependencies.

`Rooms.tsx` lists all rooms and links them. Three of them live here, the other three in `solver/`, `break/` and `arena/`.

| Address     | Page                            | What it shows                                                                                                                                                                           |
| ----------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#lab`      | `LabPage.tsx`, `land/`          | The land of possible players. Its height is the loss of the player's own moves, and the decision model walks on it, one step per move. Below it, four optimizers race on the same land. |
| `#models`   | `ModelsPage.tsx`, `models/`     | The four player models as characters: which one has predicted this player best, what each of them expected, and what changes their minds.                                               |
| `#training` | `TrainingPage.tsx`, `training/` | A small network studies the player's moves and takes an exam on moves it never saw.                                                                                                     |

Behind the pages:

- `land/land.ts`: the loss as a function of two numbers, success with quick moves and with tricky ones. `journey.ts` gives the steps of the game's own model, `walk.ts` those of the four optimizers, `ground.ts` the part worth looking at, `paper.ts` and `figures.ts` draw.
- `playerModels.ts`: the game's own player models (`predict/`) with settings the visitor can change, and the ready-made cases for them.
- `ml/`: pure functions, independent of the interface. Network and backpropagation (`network.ts`), optimizers (`optimizers.ts`), training loop and grades (`training.ts`), generated data (`data.ts`), the player's own moves (`gameData.ts`).
- `experiments.ts`: ready-made pairs of networks that differ in one setting.

## Which data the network studies

Both sources fill the same `Dataset` interface, and the page always names the one on screen.

- **The player's own moves** (`source: 'game'`), whenever there are enough: 50 moves, and for the guess about mistakes at least 5 mistakes and 5 clean moves. The latest 200 are used. What counts as a move is written in `gameData.ts`; it builds on `predict/attempts.ts`. A move, not a whole puzzle, is the example: a puzzle would give one example per game.
  - How long: empty cells, and whether the move was tricky → time for the digit. With the empty cells alone there was next to nothing to learn in the logs of made-up players: whether a move is tricky decides most of its time.
  - Mistakes: technique difficulty and pace → wrong digit.
- **Generated data** (`source: 'synthetic'`) otherwise, on request, and always for the ready-made experiments, whose claims are tested only there.

## The exam

The points are 100 × (1 − loss / loss of the constant answer) on moves kept out of the training: R² for times, McFadden's pseudo-R² for mistakes. Someone who ignores the inputs gets 0. Mistakes are rare, so counting right answers would reward a network that never expects one.

## What the tests hold on to

- Backpropagation is compared with the numerical derivative, the optimizers with the output of optax 0.2.9, the linear model with the least squares solution.
- The land's lowest spot is compared with a fine grid, its slope and curvature with the loss, and the plain walker must fail beyond the theoretical limit of its step size.
- The journey on the land must be the way of the game's own Elo model. When a puzzle is picked, two other models have a say, but Elo starts with most of it.
- From the log of a made-up player with a known rule the network finds the rule; with no rule it does not beat the constant answer (`ml/gameData.test.ts`).
- `experiments.test.ts` and `playerModels.test.ts` measure what each ready-made experiment and case claims, the experiments on five seeds. Whoever changes a setting must run them.
