"""The experiment is a measuring tool, so it is tried on networks whose answer is known."""

import hashlib
import json
from pathlib import Path

import numpy as np
import pytest
import torch
from torch import Tensor

from sudoku_ml.solver.intervene import (
    CHANGES,
    STEPS,
    Changer,
    average,
    load_probe,
    measure,
    one_each,
    read_back,
    targets,
    think,
)
from sudoku_ml.solver.model import Config, Solver
from sudoku_ml.solver.probe import NETWORK, Probe, Puzzles
from sudoku_ml.solver.puzzles import generate

REPORTS = Path(__file__).parents[1] / "reports"
PUZZLES = Puzzles(*generate(20, seed=21))


class ListKeeper(Solver):
    """A made-up network: its scratchpad starts with the right list and it never forgets it.

    The first half of a cell's numbers is the list. The second half is the draft, which it takes
    from the list if `uses_list`, and from a copy that no change reaches otherwise.
    """

    def __init__(self, uses_list: bool) -> None:
        super().__init__(Config(width=18, layers=0, h_cycles=2, l_cycles=2))
        self.uses_list = uses_list
        self.list = torch.from_numpy(PUZZLES.possible).float() * 2 - 1
        self.embed.weight.data.zero_()
        self.head.weight.data = torch.cat([torch.zeros(9, 9), torch.eye(9)], dim=1)
        self.requires_grad_(False)

    def start(self, batch: int) -> tuple[Tensor, Tensor]:
        blank = torch.zeros_like(self.list)
        return torch.cat([blank, blank], dim=-1), torch.cat([self.list, blank], dim=-1)

    def think(self, state: Tensor, seen: Tensor) -> Tensor:
        source = seen[..., :9] if self.uses_list else self.list
        return torch.cat([state[..., :9].clamp(-1, 1), source], dim=-1)


def list_reader() -> Probe:
    weights = torch.zeros(1, 36, 9)
    weights[0, 18:27] = torch.eye(9)
    return Probe(weights, torch.zeros(1, 1, 9))


@pytest.mark.parametrize("uses_list", [True, False])
def test_tells_a_network_that_uses_its_list_from_one_that_does_not(uses_list: bool) -> None:
    results = measure(ListKeeper(uses_list), list_reader(), PUZZLES, report=lambda _: None)
    moved = {
        row["aim"]: row["chance_moved"]["value"]
        for row in results["changes"]
        if row["changed"] == "list"
    }
    for aim, change in moved.items():
        if not uses_list:
            assert change == 0
        elif aim.startswith("cross out"):
            assert change < -0.05
        else:
            assert change > 0.05


def test_each_change_moves_what_it_should_and_nothing_else() -> None:
    torch.manual_seed(0)
    marks, scores = torch.randn(40, 9), torch.randn(40, 9)
    changer = Changer(marks, scores)
    moves = torch.zeros(1, 3, 9)
    moves[0, 0, 4], moves[0, 1, 7] = -11, 11  # nothing is changed in the third cell
    changes = {kind: changer.make(kind, moves) for kind in CHANGES}
    still = pytest.approx(torch.zeros(27).tolist(), abs=1e-4)

    assert (changes["list"] @ marks - moves).flatten().tolist() == still
    assert (changes["list"] @ scores).flatten().tolist() == still
    assert (changes["draft"] @ marks).flatten().tolist() == still
    moved = changes["draft"] @ scores
    assert moved[0, 0, 4] < 0 < moved[0, 1, 7]
    assert (moved * (moves == 0)).flatten().tolist() == still
    assert (changes["neither"] @ marks).flatten().tolist() == still
    assert (changes["neither"] @ scores).flatten().tolist() == still
    assert (changes["list, draft not held"] @ marks - moves).flatten().tolist() == still

    sizes = changes["list"].norm(dim=-1)[0]
    assert sizes[0] > 0 < sizes[1]
    for kind in ("draft", "neither"):
        assert changes[kind].norm(dim=-1)[0].tolist() == pytest.approx(sizes.tolist())


def test_untouched_it_thinks_like_the_network_itself() -> None:
    torch.manual_seed(0)
    solver = Solver(Config(width=16, layers=1, h_cycles=2, l_cycles=3)).requires_grad_(False)
    y, z = solver.start(len(PUZZLES.grids))
    for _ in range(STEPS):
        y, z, scores = solver(torch.from_numpy(PUZZLES.grids).long(), y, z)
    chances, _ = think(solver, PUZZLES.grids)
    assert torch.allclose(chances, scores.softmax(-1), atol=1e-5)


def test_one_digit_is_changed_in_every_empty_cell() -> None:
    aims = targets(PUZZLES)
    right = PUZZLES.solutions[..., None] == np.arange(1, 10)
    wrong, _ = aims["cross out a wrong digit that is possible"]
    assert (wrong & ~(PUZZLES.possible & ~right)).sum() == 0
    several = PUZZLES.empty & (PUZZLES.possible.sum(-1) > 1)
    assert (wrong.sum(-1) == several).all()
    impossible, _ = aims["write in an impossible digit"]
    assert (impossible & PUZZLES.possible).sum() == 0
    assert (impossible.sum(-1) <= PUZZLES.empty).all()
    answers, _ = aims["cross out the right digit"]
    assert (answers == (right & PUZZLES.empty[..., None])).all()


def test_every_digit_can_be_the_chosen_one() -> None:
    chosen = one_each(np.ones((2000, 1, 9), dtype=np.bool_), seed=0)
    assert (chosen.sum(-1) == 1).all()
    assert chosen.mean((0, 1)) == pytest.approx(np.full(9, 1 / 9), abs=0.03)


def test_average_counts_only_the_target() -> None:
    values = np.array([[[1.0, 99.0]], [[3.0, 99.0]], [[99.0, 5.0]]], dtype=np.float32)
    target = values < 10
    result = average(values, target)
    assert result.value == pytest.approx(3)
    assert 1 <= result.low < 3 < result.high <= 5


def test_the_network_comes_back_from_its_file_and_the_report_belongs_to_it() -> None:
    again = "uv run python -m sudoku_ml.solver.intervene reports/<log of the network>.json"
    weights = NETWORK.with_name("probe.json")
    stamp = json.loads((REPORTS / "solver-intervention.json").read_text(encoding="utf-8"))["stamp"]
    assert stamp["network_sha256"] == hashlib.sha256(NETWORK.read_bytes()).hexdigest(), again
    assert stamp["probe_sha256"] == hashlib.sha256(weights.read_bytes()).hexdigest(), again
    log = json.loads((REPORTS / stamp["network_log"]).read_text(encoding="utf-8"))
    read_back(NETWORK, Config(**log["config"]))  # stops if it does not answer like the file
    load_probe(weights, NETWORK)
