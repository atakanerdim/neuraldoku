"""Compares the game's difficulty rating with how long people needed for the same puzzles.

    uv run python -m sudoku_ml.human_times --output reports/human-times.json

The puzzles and solving times are in data/cloud-sudoku/ (see its README). The rating comes from
the game's own engine through web/scripts/rate.mjs, so `npm ci` must have run in web/ first.

How a puzzle is described: the engine always places the easiest next digit and notes what that
digit needed. A "box single" is the only place for a digit in a box, a "line single" the only
place in a row or column when no box single is left, a "naked single" a cell with one possible
digit when no hidden single is left. An "advanced" move needs eliminations first.
"""

import argparse
import csv
import hashlib
import json
import platform
import subprocess
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass
from importlib.metadata import version
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt

from sudoku_ml.evaluation import Interval
from sudoku_ml.event_log import TECHNIQUES

ROOT = Path(__file__).parents[3]
DATA = ROOT / "ml/data/cloud-sudoku/puzzles.csv"
LEVELS = ("easy", "easy-plus", "medium", "hard", "expert")
KINDS = ("box single", "line single", "naked single", "advanced")
RESAMPLES = 2000
SMALLEST_GROUP = 10
"""Groups with fewer puzzles are listed but not compared."""

type Array = npt.NDArray[np.float64]


@dataclass(frozen=True)
class HumanTime:
    """`relative_time` (D_TO): time divided by the player's own average, averaged over players."""

    puzzle: str
    solvers: int
    mean_seconds: float
    relative_time: float | None
    completion_rate: float | None


@dataclass(frozen=True)
class Move:
    technique: str
    kind: str
    expected_seconds: float
    """What the game assumes in web/src/predict/stuck.ts."""
    places: int
    """How many cells a hidden single fills at this point: places where the player can go on."""


@dataclass(frozen=True)
class RatedPuzzle:
    puzzle: str
    technique_level: str | None
    level: str | None
    advanced: int | None
    """How often no single is left, as the game counts it for the level."""
    moves: tuple[Move, ...]

    @property
    def solved(self) -> bool:
        return self.technique_level is not None

    @property
    def hardest_kind(self) -> str:
        if not self.solved:
            return "beyond the engine"
        return max((move.kind for move in self.moves), key=KINDS.index)

    def count(self, kind: str) -> int:
        return sum(move.kind == kind for move in self.moves)

    @property
    def tightness(self) -> float:
        """High when, move after move, there are few places to go on."""
        return sum(1 / max(move.places, 0.5) for move in self.moves)


SCORES: dict[str, Callable[[RatedPuzzle], float]] = {
    "fewer clues": lambda p: -sum(cell != "." for cell in p.puzzle),
    "level of the hardest technique": lambda p: LEVELS.index(p.technique_level or ""),
    "hardest technique": lambda p: max(TECHNIQUES.index(m.technique) for m in p.moves),
    "how often no single is left": lambda p: p.advanced or 0,
    "expected time in the game": lambda p: sum(m.expected_seconds for m in p.moves),
    "hardest kind of move": lambda p: KINDS.index(p.hardest_kind),
    "few places to go on": lambda p: p.tightness,
}
FITTED = "fitted: places + line, naked, advanced moves"


def load_human_times(path: Path = DATA) -> list[HumanTime]:
    times = []
    with path.open(encoding="utf-8") as file:
        for row in csv.DictReader(file):
            relative = float(row["d_to"]) if row["d_to"] else None
            # D_TR = D_TO / completion rate, equation 3 of the dataset's paper.
            completion = relative / float(row["d_tr"]) if relative else None
            seconds = float(row["mean_seconds"])
            times.append(
                HumanTime(row["puzzle"], int(row["solvers"]), seconds, relative, completion)
            )
    return times


def rate_puzzles(web: Path, puzzles: Sequence[str] = (), generate: int = 0) -> list[RatedPuzzle]:
    """The given puzzles, or the game's own ones with seeds 1 to `generate` on each level."""
    command = ["node", str(web / "scripts/rate.mjs")]
    if generate:
        command += ["--generate", str(generate)]
    result = subprocess.run(
        command, input="\n".join(puzzles), stdout=subprocess.PIPE, text=True, check=True
    )
    return [parse_rating(json.loads(line)) for line in result.stdout.splitlines()]


def parse_rating(row: dict[str, Any]) -> RatedPuzzle:
    moves = tuple(
        Move(move["technique"], move["kind"].replace("-", " "), move["seconds"], move["places"])
        for move in row["moves"]
    )
    return RatedPuzzle(row["puzzle"], row["techniqueLevel"], row["level"], row["advanced"], moves)


def ranks(values: Array) -> Array:
    """Ties share the average of their ranks."""
    _, group, counts = np.unique(values, return_inverse=True, return_counts=True)
    return (np.cumsum(counts) - (counts - 1) / 2)[group]


def rank_correlation(a: Array, b: Array) -> float:
    """Spearman: 1 if both put the puzzles in the same order, 0 if unrelated, nan if undefined."""
    if len(a) < 2 or np.ptp(a) == 0 or np.ptp(b) == 0:
        return float("nan")
    a, b = ranks(a), ranks(b)
    return float(np.corrcoef(a, b)[0, 1])


def bootstrap(
    measure: Callable[[npt.NDArray[np.int64]], Array], size: int, seed: int, resamples: int
) -> list[Interval]:
    """95% intervals of the measured numbers when the puzzles are drawn again with replacement."""
    rng = np.random.default_rng(seed)
    samples = np.array([measure(rng.integers(size, size=size)) for _ in range(resamples)])
    lows, highs = np.nanpercentile(samples, [2.5, 97.5], axis=0)
    values = measure(np.arange(size))
    return [
        Interval(float(value), float(low), float(high))
        for value, low, high in zip(values, lows, highs, strict=True)
    ]


def kind_counts(puzzles: Sequence[RatedPuzzle]) -> Array:
    return np.array([[p.count(kind) for kind in KINDS] for p in puzzles], dtype=np.float64)


def seconds_per_move(counts: Array, seconds: Array) -> Array:
    """Least squares: total time = sum over the kinds of (moves of that kind x seconds each)."""
    return np.asarray(np.linalg.lstsq(counts, seconds)[0], dtype=np.float64)


def fitted_score(
    puzzles: Sequence[RatedPuzzle], seconds: Array, seed: int, folds: int = 10
) -> Array:
    """Each puzzle's score comes from a linear model of log time that never saw that puzzle."""
    features = np.column_stack(
        [np.ones(len(puzzles)), [p.tightness for p in puzzles], kind_counts(puzzles)[:, 1:]]
    )
    order = np.random.default_rng(seed).permutation(len(puzzles))
    scores = np.empty(len(puzzles))
    for fold in range(folds):
        tested = order[fold::folds]
        rest = np.setdiff1d(order, tested)
        weights = np.linalg.lstsq(features[rest], np.log(seconds[rest]))[0]
        scores[tested] = features[tested] @ weights
    return scores


def describe(name: str, times: Sequence[HumanTime]) -> dict[str, Any]:
    seconds = [t.mean_seconds for t in times]
    completion = [t.completion_rate for t in times if t.completion_rate is not None]
    return {
        "group": name,
        "puzzles": len(times),
        "seconds_quartiles": np.percentile(seconds, [25, 50, 75]).tolist() if seconds else None,
        "with_completion_rate": len(completion),
        "median_completion_rate": float(np.median(completion)) if completion else None,
    }


def share_longer(harder: Array, easier: Array) -> float:
    """How often a random value of `harder` is above one of `easier`; ties count as half."""
    n = len(harder)
    rank_sum = ranks(np.concatenate([harder, easier]))[:n].sum()
    return float((rank_sum - n * (n + 1) / 2) / (n * len(easier)))


def longer(
    harder: Sequence[HumanTime], easier: Sequence[HumanTime], seed: int, resamples: int
) -> Interval:
    """How often a puzzle of the harder group took people longer than one of the easier group."""
    a = np.array([t.mean_seconds for t in harder])
    b = np.array([t.mean_seconds for t in easier])
    rng = np.random.default_rng(seed)
    samples = [share_longer(rng.choice(a, len(a)), rng.choice(b, len(b))) for _ in range(resamples)]
    low, high = np.percentile(samples, [2.5, 97.5])
    return Interval(share_longer(a, b), float(low), float(high))


def compare_groups(
    times: Sequence[HumanTime],
    groups: Sequence[str],
    names: Sequence[str],
    seed: int,
    resamples: int,
) -> list[dict[str, Any]]:
    """One row per group, each compared with the closest easier group that is large enough."""
    rows = []
    previous: tuple[str, list[HumanTime]] | None = None
    for name in names:
        members = [t for t, group in zip(times, groups, strict=True) if group == name]
        row = describe(name, members)
        if len(members) >= SMALLEST_GROUP:
            if previous:
                easier, others = previous
                row["longer_than"] = {
                    "group": easier,
                    **asdict(longer(members, others, seed, resamples)),
                }
            previous = name, members
        rows.append(row)
    return rows


def compare_scores(
    puzzles: Sequence[RatedPuzzle], times: Sequence[HumanTime], seed: int, resamples: int
) -> list[dict[str, Any]]:
    """Rank correlation of every score with the two human measures. Needs solved puzzles."""
    seconds = np.array([t.mean_seconds for t in times])
    relative = np.array([t.relative_time or np.nan for t in times])
    scores = {
        name: np.array([score(p) for p in puzzles], dtype=np.float64)
        for name, score in SCORES.items()
    }
    scores[FITTED] = fitted_score(puzzles, seconds, seed)
    scores["relative time (the other human measure)"] = relative

    def correlation(score: Array, human: Array) -> dict[str, Any] | None:
        used = ~np.isnan(score) & ~np.isnan(human)
        x, y = score[used], human[used]
        if np.isnan(rank_correlation(x, y)):
            return None
        (interval,) = bootstrap(
            lambda drawn: np.array([rank_correlation(x[drawn], y[drawn])]), len(x), seed, resamples
        )
        return asdict(interval)

    return [
        {
            "score": name,
            "mean_seconds": correlation(score, seconds),
            "relative_time": correlation(score, relative),
        }
        for name, score in scores.items()
    ]


def estimate_seconds(
    puzzles: Sequence[RatedPuzzle], times: Sequence[HumanTime], seed: int, resamples: int
) -> list[dict[str, Any]]:
    """Seconds per move of each kind; also without the slowest 1% of puzzles, as a check."""
    counts = kind_counts(puzzles)
    seconds = np.array([t.mean_seconds for t in times])
    typical = seconds <= np.percentile(seconds, 99)
    without_slowest = seconds_per_move(counts[typical], seconds[typical])
    intervals = bootstrap(
        lambda drawn: seconds_per_move(counts[drawn], seconds[drawn]), len(puzzles), seed, resamples
    )
    rows = []
    for index, kind in enumerate(KINDS):
        assumed = [m.expected_seconds for p in puzzles for m in p.moves if m.kind == kind]
        rows.append(
            {
                "kind": kind,
                "moves": int(counts[:, index].sum()),
                "seconds": asdict(intervals[index]),
                "without_slowest_1_percent": float(without_slowest[index]),
                "assumed_in_game": float(np.mean(assumed)) if assumed else None,
            }
        )
    return rows


def predict_own_levels(
    generated: Sequence[RatedPuzzle], estimates: Sequence[dict[str, Any]]
) -> list[dict[str, Any]]:
    """What the human seconds per move say about the game's own puzzles. An extrapolation."""
    each = np.array([row["seconds"]["value"] for row in estimates])
    rows = []
    for level in LEVELS:
        counts = kind_counts([p for p in generated if p.level == level])
        rows.append(
            {
                "level": level,
                "puzzles": len(counts),
                "median_moves": dict(zip(KINDS, np.median(counts, axis=0).tolist(), strict=True)),
                "share_needing_only_box_singles": float((counts[:, 1:].sum(axis=1) == 0).mean()),
                "predicted_seconds_quartiles": np.percentile(counts @ each, [25, 50, 75]).tolist(),
            }
        )
    return rows


def measure(
    puzzles: Sequence[RatedPuzzle],
    times: Sequence[HumanTime],
    seed: int,
    resamples: int = RESAMPLES,
) -> dict[str, Any]:
    solved = [i for i, p in enumerate(puzzles) if p.solved]
    solved_puzzles, solved_times = [puzzles[i] for i in solved], [times[i] for i in solved]
    advanced = [i for i in solved if puzzles[i].count("advanced")]
    beyond = "beyond the engine"
    return {
        "technique_levels": compare_groups(
            times,
            [p.technique_level or beyond for p in puzzles],
            [*LEVELS, beyond],
            seed,
            resamples,
        ),
        "game_levels": compare_groups(
            times, [p.level or "no level" for p in puzzles], [*LEVELS, "no level"], seed, resamples
        ),
        "hardest_kind": compare_groups(
            times, [p.hardest_kind for p in puzzles], [*KINDS, beyond], seed, resamples
        ),
        "scores": compare_scores(solved_puzzles, solved_times, seed, resamples),
        "scores_among_advanced": compare_scores(
            [puzzles[i] for i in advanced], [times[i] for i in advanced], seed, resamples
        ),
        "seconds_per_move": estimate_seconds(solved_puzzles, solved_times, seed, resamples),
    }


def md5(paths: Sequence[Path]) -> str:
    digest = hashlib.md5(usedforsecurity=False)
    for path in paths:
        digest.update(path.name.encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()


def tool_stamp(web: Path, settings: dict[str, int]) -> dict[str, Any]:
    package = Path(__file__).parent
    engine = [p for p in sorted((web / "src/engine").iterdir()) if ".test." not in p.name]
    return {
        "tool": "sudoku_ml.human_times",
        "version": version("sudoku-ml"),
        "source_md5": md5([package / "human_times.py", package / "evaluation.py"]),
        "engine_md5": md5([*engine, web / "src/predict/stuck.ts", web / "scripts/rate.mjs"]),
        "data_md5": md5([DATA]),
        "python": platform.python_version(),
        "numpy": np.__version__,
        "settings": settings,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Difficulty rating against human solving times.")
    parser.add_argument("--web", type=Path, default=ROOT / "web", help="engine to measure")
    parser.add_argument("--generated", type=int, default=100, help="own puzzles per level")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    times = load_human_times()
    puzzles = rate_puzzles(options.web, [t.puzzle for t in times])
    if [p.puzzle for p in puzzles] != [t.puzzle for t in times]:
        raise SystemExit("The engine did not return the puzzles it was given.")
    results = measure(puzzles, times, options.seed)
    generated = rate_puzzles(options.web, generate=options.generated)
    report = {
        "data": "human: Cloud Sudoku, mean solving times",
        "puzzles": len(times),
        "solves": sum(t.solvers for t in times),
        "stamp": tool_stamp(
            options.web,
            {"seed": options.seed, "resamples": RESAMPLES, "generated": options.generated},
        ),
        **results,
        "own_levels_predicted": predict_own_levels(generated, results["seconds_per_move"]),
    }
    text = json.dumps(report, indent=2)
    print(text)
    if options.output:
        options.output.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
