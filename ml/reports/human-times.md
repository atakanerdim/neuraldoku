# Does our difficulty rating agree with people?

Partly. Puzzles we rate above Easy take people longer, but the rating misses most of what makes one puzzle slower than another. The largest differences lay among puzzles that all counted as Easy; since this measurement a new level, Easy+, separates them (section 5).

Data: 1,533 puzzles with the mean time of 10 to 43 real players, 22,162 solves ([source, license and how it was collected](../data/cloud-sudoku/README.md)). Numbers: [human-times.json](human-times.json), with the tool stamp. Square brackets are 95% intervals from drawing the puzzles again (2,000 times).

## 1. Singles are not all equally easy

The engine always places the easiest next digit. The table groups puzzles by the hardest kind of move that this needs.

| Hardest kind of move | Puzzles | Median time | Takes longer than a puzzle of the row above |
|---|---|---|---|
| Hidden single in a box | 354 | 4 min 40 s | |
| Hidden single only in a row or column | 904 | 5 min 54 s | 74% of the time [71, 77] |
| Naked single | 137 | 8 min 26 s | 79% [75, 82] |
| Advanced (needs eliminations first) | 83 | 9 min 24 s | 58% [49, 65] |
| The engine cannot solve it | 55 | 12 min 56 s | 68% [59, 77] |

50% would mean no difference. The step from hidden to naked singles is clear; the step from naked singles to advanced techniques is not certain. The first three rows were one level in the game, Easy; the naked singles are now a level of their own (section 5).

## 2. Seconds per move

A linear fit of the total time: moves of each kind times the seconds each takes.

| Kind of move | Measured | The game assumed until this measurement |
|---|---|---|
| Hidden single in a box | 6 s [6, 7] | 12 s |
| Hidden single only in a row or column | 24 s [19, 29] | 12 s |
| Naked single | 107 s [73, 150] | 15 s |
| Advanced | 161 s [105, 226] | 52 s on average over the same moves |

The players are practiced, so the ratios matter more than the seconds: the game learns each player's pace, but not that a naked single takes far longer than a hidden one.

**The game now uses the measured column** (`MOVE_SECONDS` in `web/src/predict/stuck.ts`), for three things:

- *Pace.* A player's times are compared with these. New players start at twice them, until their own pace is known.
- *Ghost.* Its times come from the same table.
- *Hint offer.* Here a move counts as at most 30 s. The measured games have no pause of over a minute, so on a hard move people are busy, not silent. Where the next digit is a naked single, a silent new player used to get an offer after about 80 s; now it takes about 5 minutes. Where a box single is open it is still about 1 minute.

## 3. Which score puts the puzzles in the order people do?

Rank correlation with human time over the 1,478 puzzles the engine solves: 1 is the same order, 0 is no relation. Relative time (time compared with the player's own average) exists for 335 of them.

| Score | Mean time | Relative time |
|---|---|---|
| Fewer clues | 0.22 [0.17, 0.27] | 0.28 [0.19, 0.38] |
| Level of the hardest technique, four levels | 0.25 [0.21, 0.29] | 0.30 [0.21, 0.38] |
| How often no single is left | 0.25 [0.21, 0.29] | 0.30 [0.21, 0.38] |
| Expected time in the game, old times | 0.32 [0.28, 0.37] | 0.40 [0.30, 0.48] |
| Level of the hardest technique, with Easy+ | 0.41 [0.37, 0.45] | 0.50 [0.43, 0.57] |
| Hardest technique | 0.41 [0.37, 0.45] | 0.50 [0.43, 0.57] |
| Hardest kind of move, as in section 1 | 0.52 [0.48, 0.56] | 0.66 [0.59, 0.72] |
| Expected time in the game, measured times | 0.59 [0.55, 0.63] | 0.73 [0.66, 0.78] |
| Few places to go on | 0.61 [0.58, 0.65] | 0.77 [0.72, 0.81] |
| Fitted: places and the three harder kinds of move | 0.63 [0.59, 0.66] | 0.78 [0.73, 0.82] |

"Few places to go on" adds up 1 / (cells a hidden single fills right now) over the moves. It needs no weights and no technique order. The two human measures agree with each other at 0.74 [0.68, 0.80]. That is not the limit for a score: both measures are noisy, and if their errors are unrelated and equally large, a perfect score would reach about √0.74 = 0.86. Pelánek found the same effect on other sites (https://arxiv.org/abs/1403.7373, "dependency").

The fitted score is predicted for puzzles its fit did not see (10 folds). The measured times come from these same puzzles; fitted on nine tenths and tried on the rest, they also reach 0.59. The rows with the old times and with four levels are from the version before those changes, commit `2eae305`.

## 4. Levels above Easy

- **Counting how often no single is left is supported.** Among the 83 solved puzzles where that happens at least once, the count correlates with time at 0.28 [0.08, 0.44], the hardest technique at -0.01 [-0.21, 0.21]. Until commit `9961485` the game counted every advanced move instead, 0.34 [0.15, 0.51]. That count changed when the puzzle was turned, so the game gave it up; the intervals overlap widely.
- **The order of the advanced techniques is not supported, and hardly tested.** XY-wing puzzles (23, "expert" by technique) took longer than locked candidates and naked pairs (58, "medium") 45% of the time [31, 58]. Hidden pair and X-wing occur in one puzzle each; triples and swordfish in none.
- **The bands 2–3, 4–6 and 7+ can hardly be tested.** Of the 1,478 solved puzzles, 13 have 2 such points, two have 3 or 4, and none has more.

## 5. The level between Easy and Medium

Easy used to include naked singles, but of 100 generated Easy puzzles 93 needed box singles only, and Medium started at three advanced moves. Puzzles in between had almost no place in the game. So a level was added for them.

**Easy+: at least one naked single, nothing advanced.** The human times support that line:

| Level by this rule | Human puzzles | Median time | Takes longer than a puzzle of the row above |
|---|---|---|---|
| Easy: hidden singles only | 1,258 | 5 min 30 s | |
| Easy+ | 137 | 8 min 26 s | 83% of the time [79, 85] |
| Medium by technique, any number of advanced moves | 58 | 9 min 36 s | 60% [50, 69] |

With the seconds of section 2, these players would need the following for a median puzzle from the game's own generator:

| Easy | Easy+ | Medium | Hard | Expert |
|---|---|---|---|---|
| 5 min | 10 min | 16 min | 23 min | 29 min |

This is an extrapolation, except for Easy+: the data have no puzzles with 36 or more clues, as on Easy, and none with more than four advanced moves. Puzzles that need row or column singles but no naked single still count as Easy, though people take longer on them than on box singles (section 1); the generator rarely makes them.

## What these data cannot answer

- **The player models (Elo, BKT, Markov, DKT) and the starting chances per technique remain unmeasured.** They need single players' moves, right and wrong. No open dataset with those was found.
- Long searches may be hidden: records with a pause of over a minute were left out, and unfinished puzzles have no time. Advanced techniques may be harder than the numbers say.
- The app asks for the digit first and then the cell, which suits hidden singles. In our game the cell comes first, so the gap to naked singles may be smaller.
- The kinds of move describe the engine's easiest path. What people really looked at is not recorded.

## Was the tool tested?

`tests/test_human_times.py`: with simulated times built from known seconds per move, the tool recovers those seconds and the order of the levels; with the same times shuffled, every interval includes "no relation".

To repeat: `cd web && npm ci`, then `cd ml && uv run python -m sudoku_ml.human_times --output reports/human-times.json`.
