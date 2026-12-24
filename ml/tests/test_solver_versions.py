"""The comparison is a measuring tool, so it is tried on networks whose behavior is known."""

import hashlib
import json
from collections.abc import Callable, Iterator
from itertools import islice
from pathlib import Path

import numpy as np
import pytest

from sudoku_ml.solver.probe import NETWORK, inner_states
from sudoku_ml.solver.puzzles import Grids, _search, _used, generate, solved
from sudoku_ml.solver.versions import (
    ATTEMPTS,
    ORIGINAL,
    WAYS,
    Network,
    draw_version,
    measure,
    vote,
)

ROOT = Path(__file__).parents[2]
REPORT = ROOT / "ml/reports/solver-versions.json"
PUZZLES, SOLUTIONS = generate(12, seed=21)


def test_a_version_is_the_same_puzzle_rewritten() -> None:
    rng = np.random.default_rng(0)
    for puzzle, solution in zip(PUZZLES, SOLUTIONS, strict=True):
        version = draw_version(rng)
        written, answer = version.write(puzzle), version.write(solution)
        assert solved(written[None], answer[None]).all()
        assert (written != puzzle).any()
        assert (version.undo(written) == puzzle).all()
        assert (version.undo(answer) == solution).all()


def test_versions_reach_every_cell_and_every_name() -> None:
    rng = np.random.default_rng(1)
    versions = [draw_version(rng) for _ in range(2000)]
    assert {int(version.cells[0]) for version in versions} == set(range(81))
    assert {int(version.names[1]) for version in versions} == set(range(1, 10))
    # Two cells of a row end up in a column when rows and columns are swapped.
    swapped = [abs(np.subtract(*np.argsort(v.cells)[:2])) >= 9 for v in versions]
    assert np.mean(swapped) == pytest.approx(0.5, abs=0.05)


class Pretender:
    """Gives the right answer only when `knows` says so, and a full but wrong grid otherwise."""

    def __init__(self, knows: Callable[[Grids, bool, int], bool]) -> None:
        self.knows = knows

    def think(self, puzzle: Grids, rng: np.random.Generator | None = None) -> Iterator[Grids]:
        solution = puzzle.copy()
        _search(solution, _used(solution), 1, True)
        wrong = np.where(puzzle == 0, 1, puzzle).astype(np.int8)
        step = 0
        while True:
            step += 1
            yield solution if self.knows(puzzle, rng is not None, step) else wrong


@pytest.mark.parametrize(
    ("knows", "expected"),
    [
        (lambda _puzzle, _new_draft, step: step >= 3, {way: 1 for way in WAYS}),
        (lambda _puzzle, _new_draft, step: step >= 40, {"longer": 1}),
        (lambda _puzzle, new_draft, _step: new_draft, {"new drafts": 1}),
        (lambda puzzle, _new_draft, _step: not (puzzle == PUZZLES).all(1).any(), {"versions": 1}),
        (lambda _puzzle, _new_draft, _step: False, {}),
    ],
    ids=["always", "after long thought", "from a new draft", "in another version", "never"],
)
def test_each_way_wins_when_it_should(
    knows: Callable[[Grids, bool, int], bool], expected: dict[str, int]
) -> None:
    result = measure(Pretender(knows), {"test": PUZZLES})["test"]
    shares = {way: at[128]["value"] for way, at in result["solved"].items()}
    assert shares == {way: expected.get(way, 0) for way in WAYS}
    for way, steps in result["first_right_step"].items():
        assert np.mean([step != "0" for step in steps.split()]) == shares[way]


def test_agreement_of_a_network_that_knows_half_of_the_versions() -> None:
    def knows(puzzle: Grids, _new_draft: bool, _step: int) -> bool:
        return hashlib.sha256(puzzle.tobytes()).digest()[0] % 2 == 0

    puzzles, _ = generate(60, seed=22)
    result = measure(Pretender(knows), {"test": puzzles})["test"]
    known = np.array([knows(puzzle, False, 1) for puzzle in puzzles])
    solved_by = {way: at[128]["value"] for way, at in result["solved"].items()}
    assert solved_by["longer"] == solved_by["new drafts"] == pytest.approx(known.mean(), abs=1e-4)
    assert solved_by["versions"] > 0.95

    wrong_first = result["first_attempt_wrong"]
    assert wrong_first["puzzles"] == (~known).sum()
    assert wrong_first["with_the_same_answer"]["longer"] == wrong_first["later_attempts"]
    agreement = result["agreement"]
    assert agreement["right_per_version"] == pytest.approx(0.5, abs=0.07)
    counts = agreement["puzzles_by_versions_right"]
    assert sum(counts) == 60
    assert np.dot(counts, range(ATTEMPTS + 1)) / 480 == pytest.approx(
        agreement["right_per_version"], abs=1e-4
    )


def test_vote_takes_the_most_common_answer_and_the_earliest_on_a_tie() -> None:
    a, b, c, d = (np.full(81, digit, dtype=np.int8) for digit in (1, 2, 3, 4))
    assert (vote(np.stack([[a, b, c, b], [a, b, c, d]])) == np.stack([b, a])).all()


def test_network_starts_as_in_the_app_unless_told_otherwise() -> None:
    network = Network(NETWORK)
    _, scores = inner_states(NETWORK, PUZZLES[:2])
    for n, puzzle in enumerate(PUZZLES[:2]):
        answers = list(islice(network.think(ORIGINAL.write(puzzle)), 16))
        for at, step in enumerate((1, 2, 4, 8, 16)):
            assert (answers[step - 1] == scores[at, n].argmax(-1) + 1).all()
        other = next(network.think(puzzle, np.random.default_rng(0)))
        assert (other != answers[0]).any()


def test_the_report_belongs_to_the_network_in_the_app() -> None:
    again = "uv run python -m sudoku_ml.solver.versions reports/<log of the network>.json"
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    network = hashlib.sha256(NETWORK.read_bytes()).hexdigest()
    assert report["stamp"]["network_sha256"] == network, again


def test_the_first_attempt_solves_as_many_puzzles_as_in_the_arena() -> None:
    """The arena runs the same network on the same puzzles, but in the browser's own code."""
    report = json.loads(REPORT.read_text(encoding="utf-8"))["sets"]
    arena = json.loads((ROOT / "web/src/arena/results.json").read_text(encoding="utf-8"))
    for name, solvers in arena["results"].items():
        for way in WAYS:
            share = report[name]["solved"][way]["16"]["value"]
            assert round(share * arena["puzzlesPerSet"]) == solvers["network"]["solved"]
