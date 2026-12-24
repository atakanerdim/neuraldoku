"""Checks of the tool that compares the rating with human times, on inputs with a known answer."""

from collections.abc import Sequence
from typing import Any

import numpy as np
import pytest

from sudoku_ml.human_times import (
    FITTED,
    KINDS,
    HumanTime,
    Move,
    RatedPuzzle,
    load_human_times,
    measure,
    parse_rating,
    rank_correlation,
    share_longer,
)

TRUE_SECONDS = {"box single": 5.0, "line single": 20.0, "naked single": 60.0, "advanced": 150.0}
TECHNIQUE = {"naked single": "naked-single", "advanced": "xy-wing"}


def simulate(seed: int, puzzles: int = 300) -> tuple[list[RatedPuzzle], list[HumanTime]]:
    """Puzzles whose solving time is exactly the sum of known seconds per move."""
    rng = np.random.default_rng(seed)
    rated, times = [], []
    for _ in range(puzzles):
        counts = [int(rng.integers(30, 50)), *(int(n) for n in rng.integers(0, 4, size=3))]
        kinds = [kind for kind, n in zip(KINDS, counts, strict=True) for _ in range(n)]
        moves = tuple(Move(TECHNIQUE.get(k, "hidden-single"), k, 10.0, 5) for k in kinds)
        level = "expert" if "advanced" in kinds else "easy"
        rated.append(RatedPuzzle("." * 81, level, level, counts[3], moves))
        times.append(HumanTime("." * 81, 10, sum(TRUE_SECONDS[k] for k in kinds), None, None))
    return rated, times


def scores_of(rows: Sequence[dict[str, Any]]) -> dict[str, dict[str, float]]:
    return {row["score"]: row["mean_seconds"] for row in rows if row["mean_seconds"]}


def test_rank_correlation_matches_known_values() -> None:
    assert rank_correlation(np.array([1.0, 2, 3]), np.array([10.0, 20, 300])) == pytest.approx(1)
    assert rank_correlation(np.array([1.0, 2, 3]), np.array([3.0, 2, 1])) == pytest.approx(-1)
    # Ranks 1, 2.5, 2.5, 4 against 1, 2, 3, 4: 4.5 / sqrt(4.5 * 5).
    tied = rank_correlation(np.array([1.0, 2, 2, 3]), np.array([1.0, 2, 3, 4]))
    assert tied == pytest.approx(4.5 / (4.5 * 5) ** 0.5)


def test_share_longer_counts_every_pair() -> None:
    # Of the four pairs, 3 > 1 and 3 > 2 win, 2 > 1 wins, 2 = 2 is a tie.
    assert share_longer(np.array([2.0, 3]), np.array([1.0, 2])) == pytest.approx(3.5 / 4)


def test_known_seconds_per_move_are_recovered() -> None:
    """Positive control."""
    puzzles, times = simulate(seed=1)
    result = measure(puzzles, times, seed=0, resamples=200)
    for row in result["seconds_per_move"]:
        assert row["seconds"]["value"] == pytest.approx(TRUE_SECONDS[row["kind"]])
    scores = scores_of(result["scores"])
    assert scores[FITTED]["value"] > 0.95
    assert scores["how often no single is left"]["low"] > 0.5
    easy, *_, expert, _ = result["technique_levels"]
    assert easy["puzzles"] + expert["puzzles"] == len(puzzles)
    assert expert["longer_than"]["low"] > 0.9


def test_shuffled_times_show_no_agreement() -> None:
    """Negative control: the same times handed to the wrong puzzles."""
    puzzles, times = simulate(seed=2)
    np.random.default_rng(3).shuffle(times)
    result = measure(puzzles, times, seed=0, resamples=200)
    for name, interval in scores_of(result["scores"]).items():
        assert interval["low"] < 0 < interval["high"], name
    *_, expert, _ = result["technique_levels"]
    assert expert["longer_than"]["low"] < 0.5 < expert["longer_than"]["high"]


def test_kinds_are_the_ones_the_game_uses() -> None:
    kinds = ("box-single", "line-single", "naked-single", "advanced")
    moves = [{"technique": "naked-pair", "kind": k, "seconds": 12, "places": 3} for k in kinds]
    row = {"puzzle": "." * 81, "techniqueLevel": "medium", "level": None, "advanced": 1}
    rated = parse_rating({**row, "moves": moves})
    assert tuple(m.kind for m in rated.moves) == KINDS
    assert rated.hardest_kind == "advanced"


def test_data_is_complete() -> None:
    times = load_human_times()
    assert len(times) == len({t.puzzle for t in times}) == 1533
    assert all(len(t.puzzle) == 81 and t.solvers >= 10 for t in times)
    rates = [t.completion_rate for t in times if t.completion_rate is not None]
    assert len(rates) == 344
    assert all(0 < rate <= 1 for rate in rates)
