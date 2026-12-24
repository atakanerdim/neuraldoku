"""How much does the gain from several versions of a puzzle depend on which versions are drawn?

    uv run python -m sudoku_ml.solver.version_draws reports/solver-early.json

`solver.versions` draws the versions of each puzzle once, and its intervals cover the choice of the
puzzles, not that draw. This repeats the draw with other random numbers, on the same puzzles of the
arena and with the same number of steps, and does the same for the random draft answers. An attempt
stops as soon as an answer obeys the rules, which changes no count and saves most of the time.

`npm ci` must have run in web/ first. Writes reports/solver-version-draws.json. For another network:
--network and the log of its training.
"""

import argparse
import hashlib
import json
from collections.abc import Iterator, Mapping
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from itertools import islice
from pathlib import Path
from statistics import mean
from typing import Any

import numpy as np

from sudoku_ml.solver.model import MAX_STEPS
from sudoku_ml.solver.probe import NETWORK, ROOT
from sudoku_ml.solver.puzzles import Grids, solved
from sudoku_ml.solver.versions import (
    ATTEMPTS,
    Network,
    Thinker,
    arena_puzzles,
    draw_version,
    tool_stamp,
)

DRAWS = 10


def gets_there(puzzle: Grids, thoughts: Iterator[Grids]) -> bool:
    """Does one of the first answers obey the rules?"""
    last = None
    for answer in islice(thoughts, MAX_STEPS):
        # The network often repeats itself, and the check takes as long as a step.
        if last is None or (answer != last).any():
            if solved(puzzle[None], answer[None]).all():
                return True
            last = answer
    return False


def attempt(network: Thinker, draws: int, puzzle: Grids, key: tuple[int, int]) -> list[list[bool]]:
    """Is the puzzle solved at once, with new drafts, and with new versions? One row per draw."""
    if gets_there(puzzle, network.think(puzzle)):
        return [[True, True, True]] * draws
    results = []
    for draw in range(1, draws + 1):
        rng = np.random.default_rng((draw, *key))
        written = [draw_version(rng).write(puzzle) for _ in range(ATTEMPTS - 1)]
        results.append(
            [
                False,
                any(gets_there(puzzle, network.think(puzzle, rng)) for _ in written),
                any(gets_there(version, network.think(version)) for version in written),
            ]
        )
    return results


def measure(network: Thinker, sets: Mapping[str, Grids], draws: int = DRAWS) -> dict[str, Any]:
    results = {}
    for number, (name, puzzles) in enumerate(sets.items()):
        keys = [(number, n) for n in range(len(puzzles))]
        with ThreadPoolExecutor() as pool:
            done = np.array(
                list(pool.map(partial(attempt, network, draws), puzzles, keys)), dtype=np.bool_
            )
        first, drafts, versions = (done[:, :, way].sum(0).tolist() for way in range(3))
        results[name] = {
            "puzzles": len(puzzles),
            "solved_at_once": first[0],
            "solved_by_draw": {"new drafts": drafts, "versions": versions},
            "mean": {"new drafts": round(mean(drafts), 1), "versions": round(mean(versions), 1)},
        }
        print(name, results[name], flush=True)
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Draws the versions of the puzzles again.")
    parser.add_argument("log", type=Path, help="log.json of the network's training")
    parser.add_argument("--network", type=Path, default=NETWORK)
    parser.add_argument(
        "--report", type=Path, default=ROOT / "ml/reports/solver-version-draws.json"
    )
    args = parser.parse_args()

    sets = arena_puzzles()
    results = measure(Network(args.network), sets)
    stamp = tool_stamp(args.network, args.log, sets) | {"tool": "sudoku_ml.solver.version_draws"}
    stamp["source_md5_of_draws"] = hashlib.md5(
        Path(__file__).read_bytes(), usedforsecurity=False
    ).hexdigest()
    stamp["settings"] = {
        "attempts": ATTEMPTS,
        "steps_per_attempt": MAX_STEPS,
        "seeds": list(range(1, DRAWS + 1)),
    }
    report = json.dumps({"stamp": stamp, "sets": results}, indent=1)
    args.report.write_text(report + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
