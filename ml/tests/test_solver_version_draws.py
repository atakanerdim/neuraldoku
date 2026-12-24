"""The repeated draws are a measuring tool, so networks whose behavior is known test them."""

import hashlib
import json
from collections.abc import Callable, Iterator
from pathlib import Path

import numpy as np
import pytest

from sudoku_ml.solver.export import start_state
from sudoku_ml.solver.probe import NETWORK
from sudoku_ml.solver.puzzles import Grids, _search, _used, generate
from sudoku_ml.solver.version_draws import measure

REPORTS = Path(__file__).parents[1] / "reports"
PUZZLES, _ = generate(12, seed=21)


class Pretender:
    """Gives the right answer only when `knows` says so, and a full but wrong grid otherwise."""

    def __init__(self, knows: Callable[[Grids, bool, int], bool]) -> None:
        self.knows = knows

    def think(self, puzzle: Grids, rng: np.random.Generator | None = None) -> Iterator[Grids]:
        wrong = np.where(puzzle == 0, 1, puzzle).astype(np.int8)
        step = 0
        while True:
            step += 1
            if self.knows(puzzle, rng is not None, step):
                solution = puzzle.copy()
                _search(solution, _used(solution), 1, True)
                yield solution
            else:
                yield wrong


@pytest.mark.parametrize(
    ("knows", "at_once", "drafts", "versions"),
    [
        (lambda _puzzle, _draft, step: step == 16, 12, 12, 12),
        (lambda _puzzle, _draft, step: step == 17, 0, 0, 0),
        (lambda _puzzle, draft, _step: draft, 0, 12, 0),
        (lambda puzzle, _draft, _step: not (puzzle == PUZZLES).all(1).any(), 0, 0, 12),
    ],
    ids=["in the last step", "one step too late", "from a new draft", "in another version"],
)
def test_each_way_counts_when_it_should(
    knows: Callable[[Grids, bool, int], bool], at_once: int, drafts: int, versions: int
) -> None:
    result = measure(Pretender(knows), {"test": PUZZLES}, draws=2)["test"]
    assert result["solved_at_once"] == at_once
    assert result["solved_by_draw"] == {"new drafts": [drafts] * 2, "versions": [versions] * 2}


def test_every_draw_has_versions_of_its_own() -> None:
    def knows(puzzle: Grids, _draft: bool, _step: int) -> bool:
        return hashlib.sha256(puzzle.tobytes()).digest()[0] < 25  # About one version in ten.

    puzzles, _ = generate(50, seed=22)
    counts = measure(Pretender(knows), {"test": puzzles}, draws=4)["test"]["solved_by_draw"]
    assert len(set(counts["versions"])) > 1
    # 1 - 0.9 ** 8 of the puzzles have a version that it knows.
    assert np.mean(counts["versions"]) / 50 == pytest.approx(0.56, abs=0.1)


def test_the_report_belongs_to_the_network_in_the_app() -> None:
    again = "uv run python -m sudoku_ml.solver.version_draws reports/<log of the network>.json"
    report, once = (
        json.loads((REPORTS / name).read_text(encoding="utf-8"))
        for name in ("solver-version-draws.json", "solver-versions.json")
    )
    network = hashlib.sha256(NETWORK.read_bytes()).hexdigest()
    assert report["stamp"]["network_sha256"] == network, again
    assert report["stamp"]["puzzles_sha256"] == once["stamp"]["puzzles_sha256"], again
    for name, result in report["sets"].items():
        assert (
            result["solved_at_once"]
            == 100 * once["sets"][name]["solved"]["versions"]["16"]["value"]
        )


def test_the_second_report_belongs_to_the_trained_network() -> None:
    report = json.loads((REPORTS / "solver-version-draws-trained.json").read_text(encoding="utf-8"))
    network = hashlib.sha256(NETWORK.with_name("trained.onnx").read_bytes()).hexdigest()
    assert report["stamp"]["network_sha256"] == network


def test_the_browser_has_the_start_state_of_the_trained_network() -> None:
    again = "write it again with `sudoku_ml.solver.export --start`"
    network = NETWORK.with_name("trained.onnx")
    saved = json.loads(network.with_name("trained-start.json").read_text(encoding="utf-8"))
    assert saved == start_state(network), again
