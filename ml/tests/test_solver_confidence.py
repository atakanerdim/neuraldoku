"""The measurement is tried on made-up networks whose answer is known."""

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from sudoku_ml.solver.confidence import (
    STUCK,
    confidence,
    extreme_puzzles,
    measure,
    slowest,
    solve,
    waits,
)
from sudoku_ml.solver.probe import NETWORK, STEPS, Floats, Puzzles
from sudoku_ml.solver.puzzles import BOX, COLUMN, ROW, generate, solved

REPORTS = Path(__file__).parents[1] / "reports"
PUZZLES = Puzzles(*generate(200, seed=31))


def scores_of(sure: Floats, right: np.ndarray) -> Floats:
    """Scores of a network that is this sure of its answers, which are right or off by one.

    The other eight digits share the rest, so `sure` must be above 1/9.
    """
    answers = np.where(right, PUZZLES.solutions, PUZZLES.solutions % 9 + 1)
    chances = np.repeat(((1 - sure) / 8)[..., None], 9, axis=-1)
    np.put_along_axis(chances, answers[..., None] - 1, sure[..., None], axis=-1)
    scores: Floats = np.log(np.repeat(chances[None], len(STEPS), axis=0)).astype(np.float32)
    return scores


def test_waits_equal_a_count_by_hand() -> None:
    """Written without the tool's own helpers."""
    units = [
        [cell for cell in range(81) if unit[cell] == index]
        for unit in (ROW, COLUMN, BOX)
        for index in range(9)
    ]
    for n in range(10):
        board, solution = PUZZLES.grids[n].tolist(), PUZZLES.solutions[n].tolist()
        expected = [0 if digit else STUCK for digit in board]
        for current in range(1, 81):
            left = {
                cell: set(range(1, 10)) - {board[c] for unit in units if cell in unit for c in unit}
                for cell in range(81)
                if not board[cell]
            }
            new = [
                cell
                for cell, digits in left.items()
                if len(digits) == 1
                or any(
                    sum(solution[cell] in left.get(c, set()) for c in unit) == 1
                    for unit in units
                    if cell in unit
                )
            ]
            for cell in new:
                board[cell], expected[cell] = solution[cell], current
        assert waits(PUZZLES)[n].tolist() == expected


def test_solve_finds_the_solution_and_keeps_the_puzzle() -> None:
    before = PUZZLES.grids.copy()
    assert (solve(PUZZLES.grids) == PUZZLES.solutions).all()
    assert (PUZZLES.grids == before).all()


def test_confidence_is_the_chance_of_the_answer() -> None:
    sure = np.random.default_rng(0).uniform(0.2, 0.99, PUZZLES.grids.shape).astype(np.float32)
    scores = scores_of(sure, np.ones_like(sure, dtype=np.bool_))
    assert confidence(scores)[0] == pytest.approx(sure, abs=1e-4)


@pytest.mark.parametrize("too_sure", [0.0, 0.2])
def test_finds_out_how_much_a_network_overstates(too_sure: float) -> None:
    rng = np.random.default_rng(1)
    chance = rng.uniform(0.2, 0.79, PUZZLES.grids.shape)
    right = rng.random(chance.shape) < chance
    known = measure(PUZZLES, scores_of((chance + too_sure).astype(np.float32), right))["knows"]
    for row in (*known["by_step"], *known["by_confidence"]):
        assert row["says"] - row["right"] == pytest.approx(too_sure, abs=0.05)


def network_that_fails(doubts: str) -> dict[str, Any]:
    """Every second board has one wrong cell, and the network doubts `doubts`."""
    rng = np.random.default_rng(2)
    sure = rng.uniform(0.6, 0.95, PUZZLES.grids.shape).astype(np.float32)
    right = np.ones(sure.shape, dtype=np.bool_)
    for n in range(0, len(sure), 2):
        wrong, other = rng.choice(np.nonzero(PUZZLES.empty[n])[0], 2, replace=False)
        right[n, wrong] = False
        if doubts != "nothing":
            sure[n, wrong if doubts == "the wrong cell" else other] = 0.3
    known: dict[str, Any] = measure(PUZZLES, scores_of(sure, right))["knows"]
    return known


def test_tells_a_network_that_knows_from_one_that_does_not() -> None:
    boards, cells = (
        "lowest_confidence_points_to_wrong_boards",
        "confidence_points_to_right_cells_of_a_wrong_board",
    )
    knows = network_that_fails("the wrong cell")
    assert knows[boards]["value"] == knows[cells]["value"] == 1
    first = knows["every_cell_above"][0]
    assert (first["boards"], first["wrong"]) == (0.5, 0)
    # It knows that the board is wrong, but looks for the mistake in the wrong place.
    misled = network_that_fails("another cell")
    assert misled[boards]["value"] == 1
    assert misled[cells]["value"] < 0.6
    blind = network_that_fails("nothing")
    assert blind[boards]["value"] == pytest.approx(0.5, abs=0.1)
    assert blind[cells]["value"] == pytest.approx(0.5, abs=0.1)
    assert blind["every_cell_above"][0]["wrong"] == len(PUZZLES.grids) / 2


def test_finds_what_a_network_fails_on() -> None:
    rounds = waits(PUZZLES).max(1)
    right = np.ones(PUZZLES.grids.shape, dtype=np.bool_)
    right[rounds > 8] = False
    sure = np.full(right.shape, 0.9, dtype=np.float32)
    # People who are slow on the boards with few empty cells, so on other ones than the network.
    seconds = -PUZZLES.empty.sum(1).astype(np.float64)
    hard = measure(PUZZLES, scores_of(sure, right), seconds)["hard"]
    assert hard["points_to_failure"]["rounds of singles"]["value"] == 1
    assert hard["points_to_failure"]["time of people"]["value"] < 0.5
    assert hard["points_to_slow_people"]["empty cells"]["value"] < 0.01
    solved = {row["rounds"]: row["solved"] for row in hard["by_rounds"] if row["puzzles"]}
    assert solved["up to 6"] == solved["7 or 8"] == 1
    assert solved["9 or 10"] == solved["11 or more"] == solved["singles are not enough"] == 0
    assert sum(row["puzzles"] for row in hard["by_rounds"]) == len(PUZZLES.grids)
    assert sum(row["cells"] for row in hard["by_wait_of_the_cell"]) == PUZZLES.empty.sum()


def test_slowest_takes_the_longest_times() -> None:
    assert slowest(np.array([3.0, 9.0, 1.0, 7.0]), 2).tolist() == [False, True, False, True]
    assert not slowest(np.array([3.0, 9.0]), 0).any()


def test_the_extreme_puzzles_come_with_their_solutions() -> None:
    puzzles = extreme_puzzles()
    assert len(puzzles.grids) == 100
    assert solved(puzzles.grids, puzzles.solutions).all()


@pytest.mark.parametrize(
    ("network", "report"),
    [
        ("network.onnx", "solver-confidence.json"),
        ("trained.onnx", "solver-confidence-trained.json"),
    ],
)
def test_the_report_belongs_to_the_network_in_the_app(network: str, report: str) -> None:
    stamp = json.loads((REPORTS / report).read_text(encoding="utf-8"))["stamp"]
    again = f"run sudoku_ml.solver.confidence again for {network}, see the solver's README"
    weights = NETWORK.with_name(network).read_bytes()
    assert stamp["network_sha256"] == hashlib.sha256(weights).hexdigest(), again
