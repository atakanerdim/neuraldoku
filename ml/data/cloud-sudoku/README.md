# Cloud Sudoku: human solving times

`puzzles.csv` holds 1,533 puzzles and how long people needed for them. It is the only human data in this repo.

- Source: https://github.com/synnwang/sudoku_dataset_difficulty, commit `22d77ccd10ae54db75c3226f7a7eb8acb83b5317`.
- License: CC0 1.0, so it may be copied, changed and used commercially. Citing the paper is good manners, not a condition.
- Paper: S.-W. Wang, "A Dataset of Sudoku Puzzles With Difficulty Metrics Experienced by Human Players", IEEE Access 12, 2024, https://doi.org/10.1109/ACCESS.2024.3434632.
- Made by `convert.py` from `sudoku_records_20250407.xls` (md5 `08f2bd7d2262864b6f7450e5ae8ddfc2`) and `20240415.csv` (md5 `d3878d1ba2f8e63f35a53a25fa47433b`).

| Column | Meaning |
|---|---|
| `game` | Puzzle number in the app |
| `puzzle` | 81 cells, row by row, `.` = empty |
| `solvers` | Players who completed it, 10 to 43 |
| `mean_seconds` | Their mean solving time |
| `d_to` | Time divided by the player's own average time, averaged over players. Only for 344 puzzles |
| `d_tr` | `d_to` divided by the completion rate. Only for the same 344 puzzles |

There are no records of single players or single moves.

How the times came about, from the paper:

- An Android app. The player picks a digit, then a cell; the app refuses a digit that is already in the row, column or box.
- A record with a pause of more than a minute between two actions is left out, and so are a player's first 20 records.
- The times are of completed puzzles only.
- For the 344 puzzles: 63 players with at least 50 valid records each. So these are practiced players.
- The puzzles are dug until no clue can be removed, 23 to 33 clues. Easy puzzles in our game have 36 or more.
