"""Measures a trained network on a file of puzzles.

    uv run python -m sudoku_ml.solver.measure out test.csv --first 300 --output report.json

`out` is the output folder of train.py. The file is the CSV of Sudoku-Extreme (its `question` column
is read) or plain text with one puzzle per line. Before the network is measured, the check itself is
tested on answers that are known to be right and wrong.
"""

import argparse
import csv
import hashlib
import json
from importlib.metadata import version
from pathlib import Path

import numpy as np

from sudoku_ml.solver.export import load
from sudoku_ml.solver.puzzles import Grids, generate, parse, solved
from sudoku_ml.solver.train import score


def read_puzzles(path: Path, first: int | None = None) -> Grids:
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".csv":
        text = "\n".join(row["question"] for row in csv.DictReader(text.splitlines()))
    return parse(text)[:first]


def check_the_check(count: int = 100) -> None:
    """The right answers must all pass; with two digits swapped, or for other puzzles, none may."""
    puzzles, answers = generate(count, seed=11)
    swapped = answers.copy()
    for puzzle, answer in zip(puzzles, swapped, strict=True):
        a = int(np.flatnonzero(puzzle == 0)[0])
        b = int(np.flatnonzero((puzzle == 0) & (answer != answer[a]))[0])
        answer[[a, b]] = answer[[b, a]]
    if not solved(puzzles, answers).all():
        raise RuntimeError("The check rejects right answers")
    if solved(puzzles, swapped).any() or solved(puzzles, np.roll(answers, 1, axis=0)).any():
        raise RuntimeError("The check accepts wrong answers")


def main() -> None:
    parser = argparse.ArgumentParser(description="Measures a trained network on a puzzle file.")
    parser.add_argument("trained", type=Path, help="output folder of train.py")
    parser.add_argument("puzzles", type=Path)
    parser.add_argument("--first", type=int, help="only the first puzzles of the file")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    check_the_check()
    puzzles = read_puzzles(args.puzzles, args.first)
    weights = (args.trained / "model.safetensors").read_bytes()
    log = json.loads((args.trained / "log.json").read_text(encoding="utf-8"))
    report = {
        "stamp": {
            "tool": "sudoku_ml.solver.measure",
            "version": version("sudoku-ml"),
            "torch": version("torch"),
            "weights_sha256": hashlib.sha256(weights).hexdigest(),
            "training_steps": log["steps_done"],
            "puzzle_file": args.puzzles.name,
            "puzzles_sha256": hashlib.sha256(puzzles.tobytes()).hexdigest(),
        },
        "puzzles": len(puzzles),
        "solved": score(load(args.trained), puzzles),
    }
    text = json.dumps(report, indent=1)
    if args.output:
        args.output.write_text(text + "\n", encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
