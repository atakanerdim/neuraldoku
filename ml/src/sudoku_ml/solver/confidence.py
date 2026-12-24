"""What is hard for the network, and does it know when it is wrong?

    uv run python -m sudoku_ml.solver.confidence

Three sets of puzzles: the ones that people were timed on (data/cloud-sudoku/), new ones from the
generator that made the training puzzles, and the much harder ones of Sudoku-Extreme that the arena
in the app uses. A well-trained network fails only on the last.

What is hard: a "single" is a cell with one possible digit, or the only place for a digit in a row,
column or box. In one round all singles on the board are filled in at once; that opens new ones for
the next round. A cell's wait is the round in which its digit falls. The question is whether the
network fails on the boards with long waits, and whether people are slow on the same ones.

Does it know: for every empty cell the network gives each digit a chance. The highest one is its
confidence in its answer. The question is whether it is right as often as it says, and whether low
confidence points to the wrong boards and to the wrong cells on them.

A puzzle has one solution, so checking the rules finds every wrong board without any of this. The
confidence is measured to learn about the network, not because the app would need it.

Writes reports/solver-confidence.json. For another network: --network and --report.
"""

import argparse
import hashlib
import json
import platform
from dataclasses import asdict
from importlib.metadata import version
from itertools import pairwise
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from sudoku_ml.human_times import DATA, bootstrap, load_human_times, share_longer
from sudoku_ml.solver.probe import (
    NETWORK,
    RESAMPLES,
    ROOT,
    STEPS,
    Flags,
    Floats,
    Puzzles,
    fill_singles,
    inner_states,
    told_apart,
)
from sudoku_ml.solver.puzzles import Grids, _search, _used, generate, parse

PUZZLES, SEED = 1_000, 6_000_011
"""Not used for training or for trying out this measurement."""
STUCK = 99
"""The wait of a cell that singles alone never reach."""
ROUNDS = {
    "up to 6": (0, 6),
    "7 or 8": (7, 8),
    "9 or 10": (9, 10),
    "11 or more": (11, STUCK - 1),
    "singles are not enough": (STUCK, STUCK),
}
BANDS = np.linspace(0, 1, 11)
SURE = (0.5, 0.8, 0.9)
"""A board counts as sure if the confidence is above this in every empty cell."""
AT_ONCE = 500
"""Puzzles per call, because the inner states take much memory."""

Counts = NDArray[np.int64]


def solve(puzzles: Grids) -> Grids:
    solutions = puzzles.copy()
    for grid in solutions:
        _search(grid, _used(grid), 1, True)
    return solutions


def extreme_puzzles() -> Puzzles:
    stored = json.loads((ROOT / "web/src/arena/extreme.json").read_text(encoding="utf-8"))
    grids = parse("\n".join(stored["puzzles"]))
    return Puzzles(grids, solve(grids))


def waits(puzzles: Puzzles) -> Counts:
    """(puzzle, 81): the round of singles in which each cell is filled; 0 for a clue."""
    board = puzzles.grids
    result = np.where(puzzles.empty, STUCK, 0)
    for current in range(1, STUCK):
        filled = fill_singles(board, puzzles.solutions)
        new = filled != board
        if not new.any():
            break
        result[new] = current
        board = filled
    return result


def answer_scores(network: Path, grids: Grids) -> Floats:
    """(step, puzzle, 81, digit): the scores after each of STEPS."""
    parts = [
        inner_states(network, grids[start : start + AT_ONCE])[1]
        for start in range(0, len(grids), AT_ONCE)
    ]
    return np.concatenate(parts, axis=1)


def confidence(scores: Floats) -> Floats:
    """The chance that the network gives to its own answer."""
    chances = np.exp(scores - scores.max(-1, keepdims=True))
    highest: Floats = 1 / chances.sum(-1)
    return highest


def points_to(warning: NDArray[Any], trouble: Flags) -> dict[str, float] | None:
    """How often a board in trouble gets the higher warning of two; guessing gives 0.5."""
    if trouble.all() or not trouble.any():
        return None
    return asdict(told_apart(warning.astype(np.float32), trouble, np.arange(len(warning))))


def mean(values: NDArray[Any]) -> dict[str, float] | None:
    if not len(values):
        return None
    [result] = bootstrap(lambda drawn: np.array([values[drawn].mean()]), len(values), 0, RESAMPLES)
    return asdict(result)


def slowest(seconds: NDArray[np.float64], count: int) -> Flags:
    slow: Flags = np.zeros(len(seconds), dtype=np.bool_)
    slow[np.argsort(seconds, kind="stable")[len(seconds) - count :]] = True
    return slow


def what_is_hard(
    puzzles: Puzzles, right: Flags, seconds: NDArray[np.float64] | None
) -> dict[str, Any]:
    """`right`: (step, puzzle, 81), for the first and the last step."""
    wait, empty = waits(puzzles), puzzles.empty
    solved = (right[-1] | ~empty).all(1)
    rounds = wait.max(1)
    by_rounds = []
    for name, (least, most) in ROUNDS.items():
        group = (rounds >= least) & (rounds <= most)
        row: dict[str, Any] = {"rounds": name, "puzzles": int(group.sum())}
        if group.any():
            row["solved"] = float(solved[group].mean())
            if seconds is not None:
                row["median_seconds"] = float(np.median(seconds[group]))
        by_rounds.append(row)

    measures: dict[str, NDArray[Any]] = {
        "rounds of singles": rounds,
        "empty cells": empty.sum(1),
        "possible digits per empty cell": (puzzles.possible.sum(2) * empty).sum(1) / empty.sum(1),
    }
    result: dict[str, Any] = {
        "solved": mean(solved),
        "by_rounds": by_rounds,
        "points_to_failure": {name: points_to(m, ~solved) for name, m in measures.items()},
        "by_wait_of_the_cell": [
            {
                "wait": int(current),
                "cells": int((wait == current).sum()),
                "right_first_step": float(right[0][wait == current].mean()),
                "right_last_step": float(right[-1][wait == current].mean()),
            }
            for current in np.unique(wait[empty])
        ],
    }
    if seconds is not None:
        # As many puzzles as the network fails on, so that both columns ask the same of a measure.
        slow = slowest(seconds, int((~solved).sum()))
        quarter = np.digitize(seconds, np.quantile(seconds, [0.25, 0.5, 0.75]))
        result["points_to_failure"]["time of people"] = points_to(seconds, ~solved)
        result["points_to_slow_people"] = {n: points_to(m, slow) for n, m in measures.items()}
        result["solved_by_quarter_of_human_time"] = [
            float(solved[quarter == index].mean()) for index in range(4)
        ]
        result["failed_and_slow"] = {
            "puzzles": int((slow & ~solved).sum()),
            "if_unrelated": float(slow.mean() * (~solved).sum()),
        }
    return result


def does_it_know(puzzles: Puzzles, right: Flags, sure: Floats) -> dict[str, Any]:
    """`right` and `sure` (the confidence): (step, puzzle, 81), for each of STEPS."""
    empty = puzzles.empty
    solved = (right[-1] | ~empty).all(1)
    last_right, last_sure = right[-1], sure[-1]
    lowest = np.where(empty, last_sure, 1).min(1)

    def says_and_right(cells: Flags, at: int = -1) -> dict[str, float]:
        if not cells.any():
            return {}
        return {"says": float(sure[at][cells].mean()), "right": float(right[at][cells].mean())}

    band = np.digitize(last_sure, BANDS[1:-1])
    bands = []
    for index, (low, high) in enumerate(pairwise(BANDS)):
        cells = empty & (band == index)
        if cells.any():
            place = {"from": round(float(low), 1), "to": round(float(high), 1)}
            bands.append({**place, "cells": int(cells.sum()), **says_and_right(cells)})

    # One number for each wrong board: does a right cell on it get more confidence than a wrong one?
    within = []
    for n in np.nonzero(~solved)[0]:
        good, bad = empty[n] & last_right[n], empty[n] & ~last_right[n]
        if good.any():
            within.append(share_longer(last_sure[n][good], last_sure[n][bad]))

    boards = []
    for limit in SURE:
        above = lowest > limit
        row: dict[str, Any] = {"above": limit, "boards": float(above.mean())}
        row["wrong"] = int((above & ~solved).sum())
        if above.any():
            row["right"] = float(solved[above].mean())
        boards.append(row)
    return {
        "by_step": [{"step": step, **says_and_right(empty, at)} for at, step in enumerate(STEPS)],
        "by_confidence": bands,
        "on_solved_boards": says_and_right(empty & solved[:, None]),
        "on_wrong_boards": says_and_right(empty & ~solved[:, None]),
        "lowest_confidence_points_to_wrong_boards": points_to(-lowest, ~solved),
        "confidence_points_to_right_cells_of_a_wrong_board": mean(np.array(within)),
        "every_cell_above": boards,
    }


def measure(
    puzzles: Puzzles, scores: Floats, seconds: NDArray[np.float64] | None = None
) -> dict[str, Any]:
    """Scores: (step, puzzle, 81, digit), for each of STEPS."""
    right: Flags = scores.argmax(-1) + 1 == puzzles.solutions
    return {
        "puzzles": len(puzzles.grids),
        "hard": what_is_hard(puzzles, right, seconds),
        "knows": does_it_know(puzzles, right, confidence(scores)),
    }


def tool_stamp(network: Path) -> dict[str, Any]:
    package = Path(__file__).parents[1]
    digest = hashlib.md5(usedforsecurity=False)
    for name in ("solver/confidence.py", "solver/probe.py", "solver/puzzles.py", "human_times.py"):
        digest.update(name.encode())
        digest.update((package / name).read_bytes())
    return {
        "tool": "sudoku_ml.solver.confidence",
        "version": version("sudoku-ml"),
        "source_md5": digest.hexdigest(),
        "data_md5": hashlib.md5(DATA.read_bytes(), usedforsecurity=False).hexdigest(),
        "network_sha256": hashlib.sha256(network.read_bytes()).hexdigest(),
        "python": platform.python_version(),
        "onnxruntime": version("onnxruntime"),
        "settings": {"puzzles": PUZZLES, "seed": SEED, "steps": STEPS, "resamples": RESAMPLES},
    }


def rounded(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: rounded(part) for key, part in value.items()}
    if isinstance(value, list):
        return [rounded(part) for part in value]
    return round(value, 5) if isinstance(value, float) else value


def main() -> None:
    parser = argparse.ArgumentParser(description="What is hard for the network; does it know?")
    parser.add_argument("--network", type=Path, default=NETWORK)
    parser.add_argument("--report", type=Path, default=ROOT / "ml/reports/solver-confidence.json")
    args = parser.parse_args()

    times = load_human_times()
    timed = parse("\n".join(time.puzzle for time in times))
    sets = {
        "timed on people": Puzzles(timed, solve(timed)),
        "generated": Puzzles(*generate(PUZZLES, SEED)),
        "extreme": extreme_puzzles(),
    }
    seconds = {"timed on people": np.array([time.mean_seconds for time in times])}
    results = {
        name: measure(puzzles, answer_scores(args.network, puzzles.grids), seconds.get(name))
        for name, puzzles in sets.items()
    }
    text = json.dumps({"stamp": tool_stamp(args.network), "sets": rounded(results)}, indent=1)
    print(text)
    args.report.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
