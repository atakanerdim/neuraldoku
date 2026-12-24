"""Are the puzzles that are hard for the network also hard for people, and for the same reasons?

    uv run python -m sudoku_ml.solver.difficulty

confidence.py asks the network each puzzle once and gets a yes or a no. That says little about one
puzzle: the network may solve it and fail on the same puzzle with its digits renamed. So here every
puzzle is asked in several versions (see versions.py), and its difficulty for the network is the
share of versions that it fails on. Three questions follow:

- the same puzzles? The network's difficulty against the solving times of people
  (data/cloud-sudoku/), and against what can be counted on a puzzle, such as its rounds of singles
  (see confidence.py). Then once more among puzzles with the same number of rounds.
- the same moves? human_times.py estimates how long people need for each kind of single. The network
  answers all cells at once, so for the singles on the untouched board its first answer is enough.
- is it the rounds? Puzzles with many rounds differ from others in more than that. So one clue is
  added to a new puzzle in two ways: one saves at least SAVED rounds, the other saves none. Both
  clues stand in cells whose turn comes in the same round, and leave about as many possible digits.

The rating comes from the game's engine, so `npm ci` must have run in web/ first. Writes
reports/solver-difficulty.json.
"""

import argparse
import hashlib
import json
import platform
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from importlib.metadata import version
from itertools import islice
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from sudoku_ml.human_times import (
    DATA,
    RatedPuzzle,
    bootstrap,
    load_human_times,
    rank_correlation,
    ranks,
    rate_puzzles,
)
from sudoku_ml.human_times import tool_stamp as engine_stamp
from sudoku_ml.solver.confidence import STUCK, rounded, solve, waits
from sudoku_ml.solver.model import CELLS, MAX_STEPS
from sudoku_ml.solver.probe import NETWORK, RESAMPLES, ROOT, UNITS, Flags, Puzzles
from sudoku_ml.solver.puzzles import Grids, generate
from sudoku_ml.solver.versions import ORIGINAL, Network, Thinker, draw_version

VERSIONS = 8
"""The first one is the puzzle as it was given."""
SEED = 0
NEW_PUZZLES, NEW_SEED = 3_000, 8_000_009
"""For the added clues. Not used for training or for trying out this measurement."""
PAIRS, PAIR_VERSIONS = 400, 4
LONG = 9
"""Clues are added to puzzles with at least this many rounds."""
SAVED = 3
CLUES = ("none", "saves no round", "saves rounds")
SINGLES = ("box single", "line single", "naked single")

Numbers = NDArray[np.float64]


def right_cells(
    network: Thinker, puzzles: Puzzles, versions: int, seed: int, same_for: int = 1
) -> Flags:
    """(puzzle, version, 2, 81): is the cell right after the first and after the last step?

    `same_for`: so many puzzles in a row are shown in the same versions.
    """

    def ask(n: int) -> Flags:
        rng = np.random.default_rng((seed, n // same_for))
        flags = np.empty((versions, 2, CELLS), dtype=np.bool_)
        for at, form in enumerate([ORIGINAL, *(draw_version(rng) for _ in range(versions - 1))]):
            answers = list(islice(network.think(form.write(puzzles.grids[n])), MAX_STEPS))
            for step in (0, -1):
                flags[at, step] = form.undo(answers[step]) == puzzles.solutions[n]
        return flags

    with ThreadPoolExecutor() as pool:
        return np.stack(list(pool.map(ask, range(len(puzzles.grids)))))


def correlation(a: Numbers, b: Numbers) -> dict[str, float]:
    """Rank correlation with a 95% interval."""
    [result] = bootstrap(
        lambda drawn: np.array([rank_correlation(a[drawn], b[drawn])]), len(a), SEED, RESAMPLES
    )
    return asdict(result)


def within(groups: NDArray[Any], values: Numbers) -> Numbers:
    """Ranks, as the distance from the average rank of the group."""
    _, group, counts = np.unique(groups, return_inverse=True, return_counts=True)
    rank = ranks(values)
    distance: Numbers = rank - (np.bincount(group, rank) / counts)[group]
    return distance


def same_puzzles(
    puzzles: Puzzles, solved: Flags, seconds: Numbers, rated: Sequence[RatedPuzzle]
) -> dict[str, Any]:
    """`solved`: (puzzle, version)."""
    fails: Numbers = 1.0 - solved.mean(1, dtype=np.float64)
    rounds = waits(puzzles).max(1)
    one, other = (solved[:, start::2].mean(1, dtype=np.float64) for start in (0, 1))
    halves = rank_correlation(one, other)
    quarter = np.digitize(seconds, np.quantile(seconds, [0.25, 0.5, 0.75]))

    known = np.array([p.solved for p in rated])
    counts: dict[str, Callable[[RatedPuzzle], float]] = {
        "few places to go on": lambda p: p.tightness,
        "line singles": lambda p: p.count("line single"),
        "naked singles": lambda p: p.count("naked single"),
        "advanced moves": lambda p: p.count("advanced"),
    }
    measures: dict[str, NDArray[Any]] = {
        "rounds of singles": rounds,
        "empty cells": puzzles.empty.sum(1),
        **{name: np.array([count(p) for p in rated]) for name, count in counts.items()},
    }

    def with_both(values: NDArray[Any]) -> dict[str, Any]:
        """Only puzzles that the engine can solve, because it counts the moves."""
        values = values[known].astype(np.float64)
        groups = rounds[known]
        both = {"network": fails[known], "people": seconds[known]}
        row: dict[str, Any] = {who: correlation(values, hard) for who, hard in both.items()}
        if np.ptp(within(groups, values)) > 0:
            row["same_rounds"] = {
                who: correlation(within(groups, values), within(groups, hard))
                for who, hard in both.items()
            }
        return row

    return {
        "solved_first_version": float(solved[:, 0].mean()),
        "solved": float(solved.mean()),
        "puzzles_by_versions_solved": np.bincount(
            solved.sum(1), minlength=solved.shape[1] + 1
        ).tolist(),
        "agreement_of_half_the_versions_with_the_rest": halves,
        # Above 0 if the network minds something else as well, always on the same puzzles.
        "the_same_at_equal_rounds": rank_correlation(within(rounds, one), within(rounds, other)),
        # Spearman-Brown: how well this many versions would agree with as many others.
        "agreement_of_all_versions_with_as_many_more": 2 * halves / (1 + halves),
        "network_and_people": {
            "one_version": correlation((~solved[:, 0]).astype(np.float64), seconds),
            "all_versions": correlation(fails, seconds),
            "all_versions_same_rounds": correlation(within(rounds, fails), within(rounds, seconds)),
        },
        "solved_by_quarter_of_human_time": [
            float(solved[quarter == index].mean()) for index in range(4)
        ],
        "measures": {
            "puzzles": int(known.sum()),
            **{name: with_both(values) for name, values in measures.items()},
        },
        "versions_solved": " ".join(map(str, solved.sum(1))),
    }


def kinds_of_singles(puzzles: Puzzles) -> dict[str, Flags]:
    """(puzzle, 81) for each kind; a cell counts for the easiest kind that fills it."""
    possible = puzzles.possible & puzzles.empty[..., None]

    def only_place(units: Sequence[NDArray[np.bool_]]) -> Flags:
        cells = np.zeros_like(puzzles.empty)
        for unit in units:
            one = possible[:, unit].sum(1, keepdims=True) == 1
            cells[:, unit] |= (possible[:, unit] & one).any(2)
        return cells

    box, line, naked = only_place(UNITS[18:]), only_place(UNITS[:18]), possible.sum(2) == 1
    return dict(zip(SINGLES, (box, line & ~box, naked & ~box & ~line), strict=True))


def same_moves(puzzles: Puzzles, right: Flags) -> list[dict[str, Any]]:
    """`right`: as from right_cells."""
    kinds = kinds_of_singles(puzzles)
    kinds["no single yet"] = puzzles.empty & ~np.any(list(kinds.values()), axis=0)
    rows = []
    for name, cells in kinds.items():
        count = cells.sum(1)
        hits = (right[:, :, 0].mean(1) * cells).sum(1)

        def share(
            drawn: NDArray[np.int64], hits: Numbers = hits, count: NDArray[np.int64] = count
        ) -> Numbers:
            return np.array([hits[drawn].sum() / count[drawn].sum().clip(1)])

        row: dict[str, Any] = {"kind": name, "cells": int(count.sum())}
        if count.any():
            [first] = bootstrap(share, len(count), SEED, RESAMPLES)
            row["right_after_first_step"] = asdict(first)
        rows.append(row)
    return rows


@dataclass(frozen=True)
class Pair:
    """Two cells of a puzzle that could each become a clue."""

    saves: int
    saves_none: int
    rounds_left: int
    more_possible_digits: int
    """Left on the board after `saves` than after `saves_none`."""


def find_pair(grid: Grids, solution: Grids, wait: NDArray[np.int64]) -> Pair | None:
    """The pair that saves the most rounds; `wait` as from waits()."""
    cells = np.nonzero(grid == 0)[0]
    boards = np.repeat(grid[None], len(cells), axis=0)
    boards[np.arange(len(cells)), cells] = solution[cells]
    after = Puzzles(boards, np.repeat(solution[None], len(cells), axis=0))
    rounds = waits(after).max(1)
    digits = (after.possible & after.empty[..., None]).sum((1, 2))
    best: Pair | None = None
    for a in np.nonzero(rounds <= wait.max() - SAVED)[0]:
        for b in np.nonzero(rounds == wait.max())[0]:
            more = int(digits[a] - digits[b])
            if wait[cells[a]] != wait[cells[b]] or abs(more) > 1:
                continue
            pair = Pair(int(cells[a]), int(cells[b]), int(rounds[a]), more)
            if best is None or (pair.rounds_left, abs(more)) < (
                best.rounds_left,
                abs(best.more_possible_digits),
            ):
                best = pair
    return best


def is_it_the_rounds(network: Thinker, puzzles: Puzzles, most: int = PAIRS) -> dict[str, Any]:
    wait = waits(puzzles)
    rounds = wait.max(1)
    pairs: list[tuple[int, Pair]] = []
    for n in np.nonzero((rounds >= LONG) & (rounds < STUCK))[0]:
        if len(pairs) == most:
            break
        if pair := find_pair(puzzles.grids[n], puzzles.solutions[n], wait[n]):
            pairs.append((int(n), pair))
    chosen = [n for n, _ in pairs]
    boards = np.repeat(puzzles.grids[chosen], len(CLUES), axis=0)
    solutions = np.repeat(puzzles.solutions[chosen], len(CLUES), axis=0)
    for at, (_, pair) in enumerate(pairs):
        for clue, cell in ((1, pair.saves_none), (2, pair.saves)):
            row = at * len(CLUES) + clue
            boards[row, cell] = solutions[row, cell]
    asked = Puzzles(boards, solutions)
    # The three boards of a puzzle are shown in the same versions, so only the clue differs.
    right = right_cells(network, asked, PAIR_VERSIONS, SEED + 1, same_for=len(CLUES))
    solved = right[:, :, -1].all(-1).mean(1).reshape(-1, len(CLUES))

    def shares(drawn: NDArray[np.int64]) -> Numbers:
        none, saves_none, saves = solved[drawn].mean(0)
        return np.array([none, saves_none, saves, saves - saves_none])

    names = [f"clue: {name}" for name in CLUES] + ["difference of the two clues"]
    after = bootstrap(shares, len(solved), SEED, RESAMPLES)
    return {
        "puzzles": len(pairs),
        "rounds_before": float(rounds[chosen].mean()),
        "rounds_left": float(np.mean([pair.rounds_left for _, pair in pairs])),
        "more_possible_digits": float(np.mean([p.more_possible_digits for _, p in pairs])),
        "solved": {name: asdict(share) for name, share in zip(names, after, strict=True)},
    }


def tool_stamp(network: Path) -> dict[str, Any]:
    package = Path(__file__).parents[1]
    digest = hashlib.md5(usedforsecurity=False)
    files = ("difficulty.py", "confidence.py", "probe.py", "puzzles.py", "versions.py")
    for name in ("human_times.py", *(f"solver/{file}" for file in files)):
        digest.update(name.encode())
        digest.update((package / name).read_bytes())
    return {
        "tool": "sudoku_ml.solver.difficulty",
        "version": version("sudoku-ml"),
        "source_md5": digest.hexdigest(),
        "engine_md5": engine_stamp(ROOT / "web", {})["engine_md5"],
        "data_md5": hashlib.md5(DATA.read_bytes(), usedforsecurity=False).hexdigest(),
        "network_sha256": hashlib.sha256(network.read_bytes()).hexdigest(),
        "python": platform.python_version(),
        "onnxruntime": version("onnxruntime"),
        "settings": {
            "versions": VERSIONS,
            "steps": MAX_STEPS,
            "seed": SEED,
            "resamples": RESAMPLES,
            "new_puzzles": NEW_PUZZLES,
            "new_seed": NEW_SEED,
            "pairs_at_most": PAIRS,
            "pair_versions": PAIR_VERSIONS,
            "rounds_at_least": LONG,
            "rounds_saved_at_least": SAVED,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Is the same hard for the network and for people?")
    parser.add_argument("--network", type=Path, default=NETWORK)
    parser.add_argument("--report", type=Path, default=ROOT / "ml/reports/solver-difficulty.json")
    args = parser.parse_args()

    times = load_human_times()
    grids = np.array([[int(c) for c in t.puzzle.replace(".", "0")] for t in times], dtype=np.int8)
    timed = Puzzles(grids, solve(grids))
    rated = rate_puzzles(ROOT / "web", [time.puzzle for time in times])
    network = Network(args.network)
    right = right_cells(network, timed, VERSIONS, SEED)
    solved: Flags = right[:, :, -1].all(-1)
    seconds = np.array([time.mean_seconds for time in times])
    results = {
        "puzzles": len(times),
        "same_puzzles": same_puzzles(timed, solved, seconds, rated),
        "same_moves": same_moves(timed, right),
        "is_it_the_rounds": is_it_the_rounds(network, Puzzles(*generate(NEW_PUZZLES, NEW_SEED))),
    }
    text = json.dumps({"stamp": tool_stamp(args.network), **rounded(results)}, indent=1)
    print(text)
    args.report.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
