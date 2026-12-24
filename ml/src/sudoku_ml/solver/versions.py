"""Does the network solve more puzzles when it sees the same puzzle in several versions?

    uv run python -m sudoku_ml.solver.versions reports/solver-early.json

Renaming the digits of a sudoku, reordering its rows and columns within the rules or swapping rows
with columns gives a puzzle that is equally hard: its solution is the old one, rewritten the same
way. To the network it is a new puzzle, and it may solve one version and fail on another. An answer
counts if it obeys the rules of sudoku, which can be checked without knowing the solution.

More attempts cost more computing, and that alone could help. So three ways to spend the same number
of steps are compared. All start with the same 16 steps on the original puzzle:

- longer: the network keeps thinking about the original puzzle;
- new drafts: every 16 steps it starts over on the original puzzle, from a random draft answer;
- versions: every 16 steps it starts over on another version of the puzzle.

The puzzles are those of the arena in the app, so `npm ci` must have run in web/ first. Writes
reports/solver-versions.json. For another network: --network and the log of its training.
"""

import argparse
import hashlib
import json
import platform
from collections.abc import Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from functools import partial
from importlib.metadata import version
from itertools import islice
from pathlib import Path
from typing import Any, Protocol

import numpy as np
import onnx
import onnxruntime as ort
from numpy.typing import NDArray

from sudoku_ml.evaluation import Interval
from sudoku_ml.human_times import rate_puzzles
from sudoku_ml.solver.model import CELLS, MAX_STEPS
from sudoku_ml.solver.probe import NETWORK, ROOT
from sudoku_ml.solver.puzzles import Grids, parse, solved

LEVELS = ("easy", "easy-plus", "medium", "hard", "expert")
PUZZLES = 100
"""Per set: seeds 1 to 100 of the game's generator, and the Sudoku-Extreme puzzles of the arena."""
ATTEMPTS = 8
BUDGETS = (1, 2, 4, 8)
"""In attempts of MAX_STEPS steps."""
WAYS = ("longer", "new drafts", "versions")
SEED = 0
RESAMPLES = 10_000

Floats = NDArray[np.float32]
Numbers = NDArray[np.int64]
Flags = NDArray[np.bool_]


@dataclass(frozen=True)
class Version:
    """A way to rewrite a puzzle that keeps it the same puzzle."""

    names: Grids
    """names[d] is the new name of digit d; an empty cell (0) stays empty."""
    cells: Numbers
    """cells[i] is the cell of the original that moves to place i."""

    def write(self, grid: Grids) -> Grids:
        return self.names[grid[self.cells]]

    def undo(self, grid: Grids) -> Grids:
        original = np.empty_like(grid)
        original[self.cells] = np.argsort(self.names)[grid]
        return original


def draw_version(rng: np.random.Generator) -> Version:
    def lines() -> Numbers:
        """Rows stay with the two others of their band, and columns likewise."""
        order: Numbers = np.concatenate(
            [3 * band + rng.permutation(3) for band in rng.permutation(3)]
        )
        return order

    cells = 9 * lines()[:, None] + lines()
    if rng.random() < 0.5:
        cells = cells.T
    names = np.append(0, 1 + rng.permutation(9)).astype(np.int8)
    return Version(names, cells.ravel())


ORIGINAL = Version(np.arange(10, dtype=np.int8), np.arange(CELLS))


class Thinker(Protocol):
    def think(self, puzzle: Grids, rng: np.random.Generator | None = None) -> Iterator[Grids]:
        """The answer after every step, without end. `rng`: start from a random draft."""


class Network:
    def __init__(self, path: Path) -> None:
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        self.session = ort.InferenceSession(path, options)
        weights = {w.name: w for w in onnx.load(path).graph.initializer}
        self.y_start, self.z_start = (
            onnx.numpy_helper.to_array(weights[f"solver.{name}_start"]) for name in "yz"
        )

    def think(self, puzzle: Grids, rng: np.random.Generator | None = None) -> Iterator[Grids]:
        y, z = (np.tile(start, (1, CELLS, 1)) for start in (self.y_start, self.z_start))
        if rng is not None:
            # Empty cells start from a random direction of the same length, as in arXiv:2610.16427.
            random = rng.normal(size=y.shape).astype(np.float32)
            random *= np.linalg.norm(self.y_start) / np.linalg.norm(random, axis=-1, keepdims=True)
            y = np.where((puzzle == 0)[:, None], random, y)
        while True:
            given = {"puzzle": puzzle[None].astype(np.int64), "y": y, "z": z}
            y, z, scores = self.session.run(None, given | {"first": np.array(False)})
            yield (scores[0].argmax(-1) + 1).astype(np.int8)


def attempts(network: Thinker, puzzle: Grids, seed: Sequence[int]) -> Grids:
    """(way, attempt, step, 81): every answer, always for the puzzle as it was given."""
    rng = np.random.default_rng(seed)

    def think(steps: int, version: Version = ORIGINAL, new_draft: bool = False) -> list[Grids]:
        thoughts = network.think(version.write(puzzle), rng if new_draft else None)
        return [version.undo(answer) for answer in islice(thoughts, steps)]

    longer = think(ATTEMPTS * MAX_STEPS)
    drafts = [think(MAX_STEPS, new_draft=attempt > 0) for attempt in range(ATTEMPTS)]
    others = [draw_version(rng) for _ in range(ATTEMPTS - 1)]
    versions = [think(MAX_STEPS, version) for version in (ORIGINAL, *others)]
    shape = (ATTEMPTS, MAX_STEPS, CELLS)
    return np.stack([np.reshape(answers, shape) for answers in (longer, drafts, versions)])


def share(per_puzzle: NDArray[Any]) -> dict[str, float]:
    """The mean, with a 95% interval from drawing the puzzles again and again."""
    count = len(per_puzzle)
    draws = np.random.default_rng(SEED).integers(count, size=(RESAMPLES, count))
    low, high = np.quantile(per_puzzle[draws].mean(1), [0.025, 0.975])
    return asdict(Interval(*(round(float(x), 4) for x in (per_puzzle.mean(), low, high))))


def right(puzzles: Grids, answers: Grids) -> Flags:
    """Do the answers obey the rules? Answers: (puzzle, ..., 81)."""
    many = answers.reshape(len(puzzles), -1, CELLS)
    flags = [solved(puzzles, many[:, n]) for n in range(many.shape[1])]
    return np.stack(flags, axis=1).reshape(answers.shape[:-1])


def vote(answers: Grids) -> Grids:
    """For every puzzle the answer that most versions gave; the earliest of them on a tie."""
    same = (answers[:, :, None] == answers[:, None]).all(-1)
    winner: Grids = answers[np.arange(len(answers)), same.sum(2).argmax(1)]
    return winner


def agreement(puzzles: Grids, answers: Grids) -> dict[str, Any]:
    """How often the versions of a puzzle agree. Answers: (puzzle, version, 81)."""
    correct = right(puzzles, answers)
    same = (answers[:, :, None] == answers[:, None]).all(-1)
    pair = np.triu(np.ones((ATTEMPTS, ATTEMPTS), dtype=np.bool_), 1)
    both_wrong = pair & ~correct[:, :, None] & ~correct[:, None]
    return {
        "right_per_version": round(float(correct.mean()), 4),
        "puzzles_by_versions_right": np.bincount(correct.sum(1), minlength=ATTEMPTS + 1).tolist(),
        "pairs_that_differ": round(float(1 - same[:, pair].mean()), 4),
        "wrong_pairs": int(both_wrong.sum()),
        "wrong_pairs_with_the_same_answer": int((both_wrong & same).sum()),
        "right_by_vote": share(right(puzzles, vote(answers)[:, None])[:, 0]),
    }


def summary(puzzles: Grids, answers: Grids) -> dict[str, Any]:
    """Answers: (puzzle, way, attempt, step, 81)."""
    most = ATTEMPTS * MAX_STEPS
    correct = right(puzzles, answers).reshape(len(puzzles), len(WAYS), most)
    # The step whose answer was the first to obey the rules; one too many if none did.
    first = np.where(correct.any(2), correct.argmax(2) + 1, most + 1)
    done = {way: first[:, n] <= most for n, way in enumerate(WAYS)}

    last = answers[:, :, :, -1]
    failed = ~right(puzzles, last[:, 0, 0][:, None])[:, 0]
    again = (last[failed, :, 1:] == last[failed, :, :1]).all(-1)
    return {
        "puzzles": len(puzzles),
        "solved": {
            way: {n * MAX_STEPS: share(first[:, i] <= n * MAX_STEPS) for n in BUDGETS}
            for i, way in enumerate(WAYS)
        },
        "versions_ahead_of": {
            way: share(done["versions"].astype(float) - done[way]) for way in WAYS[:2]
        },
        "steps_used_on_average": {
            way: round(float(first[:, i].clip(max=most).mean()), 1) for i, way in enumerate(WAYS)
        },
        "first_attempt_wrong": {
            "puzzles": int(failed.sum()),
            "later_attempts": int(again[:, 0].size),
            "with_the_same_answer": {way: int(again[:, i].sum()) for i, way in enumerate(WAYS)},
        },
        "agreement": agreement(puzzles, last[:, WAYS.index("versions")]),
        # One number per puzzle; 0 if no answer was right.
        "first_right_step": {
            way: " ".join(map(str, np.where(done[way], first[:, i], 0)))
            for i, way in enumerate(WAYS)
        },
    }


def measure(network: Thinker, sets: dict[str, Grids]) -> dict[str, Any]:
    results = {}
    for number, (name, puzzles) in enumerate(sets.items()):
        seeds = [(SEED, number, n) for n in range(len(puzzles))]
        with ThreadPoolExecutor() as pool:
            answers = np.stack(list(pool.map(partial(attempts, network), puzzles, seeds)))
        results[name] = summary(puzzles, answers)
        shares = {way: at[ATTEMPTS * MAX_STEPS] for way, at in results[name]["solved"].items()}
        print(name, {way: at["value"] for way, at in shares.items()}, flush=True)
    return results


def arena_puzzles() -> dict[str, Grids]:
    web = ROOT / "web"
    games = parse("\n".join(row.puzzle for row in rate_puzzles(web, generate=PUZZLES)))
    extreme = json.loads((web / "src/arena/extreme.json").read_text(encoding="utf-8"))["puzzles"]
    return dict(zip(LEVELS, np.split(games, len(LEVELS)), strict=True)) | {
        "extreme": parse("\n".join(extreme))[:PUZZLES]
    }


def tool_stamp(network: Path, log: Path, sets: dict[str, Grids]) -> dict[str, Any]:
    folder = Path(__file__).parent
    digest = hashlib.md5(usedforsecurity=False)
    for name in ("puzzles.py", "versions.py"):
        digest.update(name.encode())
        digest.update((folder / name).read_bytes())
    return {
        "tool": "sudoku_ml.solver.versions",
        "version": version("sudoku-ml"),
        "source_md5": digest.hexdigest(),
        "network_sha256": hashlib.sha256(network.read_bytes()).hexdigest(),
        "network_log": log.name,
        "puzzles_sha256": hashlib.sha256(b"".join(p.tobytes() for p in sets.values())).hexdigest(),
        "python": platform.python_version(),
        "onnxruntime": version("onnxruntime"),
        "settings": {
            "attempts": ATTEMPTS,
            "steps_per_attempt": MAX_STEPS,
            "seed": SEED,
            "resamples": RESAMPLES,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Asks the network the same puzzle several times.")
    parser.add_argument("log", type=Path, help="log.json of the network's training")
    parser.add_argument("--network", type=Path, default=NETWORK)
    parser.add_argument("--report", type=Path, default=ROOT / "ml/reports/solver-versions.json")
    args = parser.parse_args()

    sets = arena_puzzles()
    results = measure(Network(args.network), sets)
    stamp = tool_stamp(args.network, args.log, sets)
    report = json.dumps({"stamp": stamp, "sets": results}, indent=1)
    args.report.write_text(report + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
