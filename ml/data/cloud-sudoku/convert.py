"""Joins the two files of the Cloud Sudoku dataset into puzzles.csv. Needed once.

git clone https://github.com/synnwang/sudoku_dataset_difficulty
uv run --no-project --with xlrd convert.py sudoku_dataset_difficulty
"""

import csv
import sys
from pathlib import Path

import xlrd  # type: ignore[import-not-found]

source = Path(sys.argv[1])
with (source / "20240415.csv").open(encoding="utf-8") as file:
    relative = {row["Game No."]: row for row in csv.DictReader(file)}
sheet = xlrd.open_workbook(source / "sudoku_records_20250407.xls").sheet_by_index(0)

with (Path(__file__).parent / "puzzles.csv").open("w", encoding="utf-8", newline="") as file:
    writer = csv.writer(file, lineterminator="\n")
    writer.writerow(["game", "puzzle", "solvers", "mean_seconds", "d_to", "d_tr"])
    for index in range(sheet.nrows):
        game, puzzle, solvers, seconds = sheet.row_values(index)
        extra = relative.get(str(int(game)), {})
        if extra and extra["Sudoku Puzzle"] != puzzle:
            raise SystemExit(f"Game {game:.0f} is a different puzzle in the two files.")
        human = (int(solvers), int(seconds), extra.get("D_TO", ""), extra.get("D_TR", ""))
        writer.writerow([int(game), puzzle, *human])
