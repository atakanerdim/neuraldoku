"""The measurement is tried on made-up networks whose answer is known."""

import hashlib
import json
from collections.abc import Callable, Iterator
from pathlib import Path

import numpy as np
import pytest

from sudoku_ml.human_times import KINDS, Move, RatedPuzzle
from sudoku_ml.solver.confidence import STUCK, solve, waits
from sudoku_ml.solver.difficulty import (
    find_pair,
    is_it_the_rounds,
    kinds_of_singles,
    right_cells,
    same_moves,
    same_puzzles,
    within,
)
from sudoku_ml.solver.probe import NETWORK, Puzzles, fill_singles
from sudoku_ml.solver.puzzles import Grids, generate

REPORT = Path(__file__).parents[1] / "reports" / "solver-difficulty.json"
PUZZLES = Puzzles(*generate(300, seed=41))
ROUNDS = waits(PUZZLES).max(1)
RATED = [
    RatedPuzzle(
        "." * 81,
        "easy",
        "easy",
        0,
        tuple(Move("hidden-single", str(kind), 1, places) for places, kind in enumerate(kinds)),
    )
    for kinds in np.random.default_rng(3).choice(KINDS, (len(PUZZLES.grids), 20))
]
"""Made up: the moves have nothing to do with the puzzle."""


class Pretender:
    """Fills in the right digits where `knows` says so, and wrong ones in the other empty cells."""

    def __init__(self, knows: Callable[[Puzzles], np.ndarray | np.bool | bool]) -> None:
        self.knows = knows

    def think(self, puzzle: Grids, rng: np.random.Generator | None = None) -> Iterator[Grids]:
        board = Puzzles(puzzle[None], solve(puzzle[None]))
        wrong = board.solutions % 9 + 1
        answer = np.where(~board.empty | self.knows(board), board.solutions, wrong)
        while True:
            yield answer[0].astype(np.int8)


def rounds_of(board: Puzzles) -> int:
    return int(waits(board).max())


def coin(board: Puzzles) -> float:
    """Different for every version, and the same whenever that version comes again."""
    return int.from_bytes(hashlib.sha256(board.grids.tobytes()).digest()[:4]) / 2**32


def test_right_cells_belong_to_the_puzzle_as_it_was_given() -> None:
    few = Puzzles(PUZZLES.grids[:5], PUZZLES.solutions[:5])
    first_round = fill_singles(few.grids, few.solutions) != 0
    right = right_cells(Pretender(lambda board: waits(board) <= 1), few, versions=4, seed=0)
    assert (right == first_round[:, None, None]).all()


def test_network_and_people_who_mind_the_same_thing_only_agree_on_that() -> None:
    rng = np.random.default_rng(0)
    solved = rng.random((len(ROUNDS), 8)) > np.minimum(ROUNDS, 20)[:, None] / 20
    seconds = np.minimum(ROUNDS, 20) + rng.random(len(ROUNDS))
    result = same_puzzles(PUZZLES, solved, seconds, RATED)
    assert result["the_same_at_equal_rounds"] == pytest.approx(0, abs=0.15)
    both = result["network_and_people"]
    assert both["all_versions"]["value"] > both["one_version"]["value"] > 0.3
    assert both["all_versions"]["value"] > 0.75
    same_rounds = both["all_versions_same_rounds"]
    assert same_rounds["low"] < 0 < same_rounds["high"]
    assert result["measures"]["rounds of singles"]["network"]["value"] > 0.75
    assert "same_rounds" not in result["measures"]["rounds of singles"]


def test_finds_what_both_mind_besides_the_rounds() -> None:
    clues = -PUZZLES.empty.sum(1).astype(float)
    solved = np.random.default_rng(1).random((len(clues), 8)) < (clues[:, None] + 60) / 40
    result = same_puzzles(PUZZLES, solved, -clues, RATED)
    assert result["network_and_people"]["all_versions_same_rounds"]["low"] > 0.3
    empty = result["measures"]["empty cells"]["same_rounds"]
    assert empty["people"]["value"] == pytest.approx(1)
    assert empty["network"]["value"] > 0.3


def test_agreement_shows_whether_the_versions_say_something_about_the_puzzle() -> None:
    seconds = np.arange(len(ROUNDS), dtype=float)
    rng = np.random.default_rng(2)
    luck = rng.random((len(ROUNDS), 8)) < 0.5
    always = np.repeat(rng.random((len(ROUNDS), 1)) < 0.5, 8, axis=1)
    by_luck, by_puzzle = (same_puzzles(PUZZLES, by, seconds, RATED) for by in (luck, always))
    for key in ("agreement_of_half_the_versions_with_the_rest", "the_same_at_equal_rounds"):
        assert by_luck[key] == pytest.approx(0, abs=0.15)
        assert by_puzzle[key] == pytest.approx(1)


def test_within_removes_the_difference_between_groups_only() -> None:
    values = np.array([1.0, 2.0, 11.0, 12.0])
    assert within(np.array([0, 0, 1, 1]), values).tolist() == [-0.5, 0.5, -0.5, 0.5]


def test_singles_are_the_cells_that_fall_first() -> None:
    kinds = kinds_of_singles(PUZZLES)
    assert (np.sum(list(kinds.values()), axis=0) == (waits(PUZZLES) == 1)).all()
    # Row 1 lacks only the 9, and so does no box or column.
    grid = np.zeros((1, 81), dtype=np.int8)
    grid[0, :8] = range(1, 9)
    solution = solve(grid)
    kind = {
        name: np.nonzero(cells[0])[0].tolist()
        for name, cells in kinds_of_singles(Puzzles(grid, solution)).items()
    }
    assert kind == {"box single": [], "line single": [8], "naked single": []}


@pytest.mark.parametrize("weak", ["box single", "line single", "naked single"])
def test_finds_the_kind_of_single_that_a_network_misses(weak: str) -> None:
    right = right_cells(
        Pretender(lambda board: ~kinds_of_singles(board)[weak]), PUZZLES, versions=2, seed=0
    )
    for row in same_moves(PUZZLES, right):
        assert row["cells"] > 50
        assert row["right_after_first_step"]["value"] == (row["kind"] != weak)


def test_a_pair_differs_in_the_rounds_only() -> None:
    found = 0
    for n in np.nonzero((ROUNDS >= 9) & (ROUNDS < STUCK))[0]:
        grid, solution = PUZZLES.grids[n], PUZZLES.solutions[n]
        wait = waits(PUZZLES)[n]
        if not (pair := find_pair(grid, solution, wait)):
            continue
        found += 1
        assert wait[pair.saves] == wait[pair.saves_none]
        for cell, left in ((pair.saves, pair.rounds_left), (pair.saves_none, ROUNDS[n])):
            board = grid.copy()
            board[cell] = solution[cell]
            assert rounds_of(Puzzles(board[None], solution[None])) == left
    assert found > 20


def test_added_clues_tell_a_network_that_minds_rounds_from_one_that_does_not() -> None:
    minds_rounds = is_it_the_rounds(Pretender(lambda board: rounds_of(board) < 9), PUZZLES, 30)
    assert minds_rounds["puzzles"] == 30
    assert minds_rounds["solved"]["clue: none"]["value"] == 0
    assert minds_rounds["solved"]["clue: saves no round"]["value"] == 0
    assert minds_rounds["solved"]["clue: saves rounds"]["value"] > 0.4

    counts_clues = Pretender(lambda board: coin(board) > (board.empty.sum() - 50) / 10)
    solved = is_it_the_rounds(counts_clues, PUZZLES, 30)["solved"]
    difference = solved["difference of the two clues"]
    assert difference["low"] < 0 < difference["high"]


def test_the_report_belongs_to_the_network_in_the_app() -> None:
    stamp = json.loads(REPORT.read_text(encoding="utf-8"))["stamp"]
    again = "uv run python -m sudoku_ml.solver.difficulty"
    assert stamp["network_sha256"] == hashlib.sha256(NETWORK.read_bytes()).hexdigest(), again
