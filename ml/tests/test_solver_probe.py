"""The probe is a measuring tool, so it is tried on inputs whose answer is known."""

import hashlib
import json
from pathlib import Path

import numpy as np
import pytest
import torch

from sudoku_ml.evaluation import auc
from sudoku_ml.solver.probe import (
    NETWORK,
    Puzzles,
    compare,
    fill_singles,
    fit,
    fit_per_cell,
    fit_shared,
    possible_digits,
    told_apart,
)
from sudoku_ml.solver.puzzles import BOX, COLUMN, ROW, generate, parse

PUZZLE = parse(".9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4")
ANSWER = parse("598461273731528496264397581879632145426159738153874962615943827342785619987216354")
REPORT = Path(__file__).parents[1] / "reports" / "solver-probe.json"

FITTING, TEST = Puzzles(*generate(120, seed=11)), Puzzles(*generate(60, seed=12))


def options(grid: list[int], cell: int) -> set[int]:
    """Written without the tool's own helpers."""
    others = (
        grid[other]
        for other in range(81)
        if other != cell
        and (ROW[other] == ROW[cell] or COLUMN[other] == COLUMN[cell] or BOX[other] == BOX[cell])
    )
    return set(range(1, 10)) - set(others)


def test_possible_digits_follow_the_rules() -> None:
    grid = PUZZLE[0].tolist()
    for cell, flags in enumerate(possible_digits(PUZZLE)[0]):
        assert {digit for digit in range(1, 10) if flags[digit - 1]} == options(grid, cell)


def test_singles_are_the_cells_with_one_way_to_fill_them() -> None:
    grid, answer = PUZZLE[0].tolist(), ANSWER[0].tolist()
    left = {cell: options(grid, cell) for cell in range(81) if grid[cell] == 0}
    expected = list(grid)
    for cell, digits in left.items():
        only_place = any(
            all(answer[cell] not in left[c] for c in left if c != cell and unit[c] == unit[cell])
            for unit in (ROW, COLUMN, BOX)
        )
        if len(digits) == 1 or only_place:
            expected[cell] = answer[cell]
    assert expected != grid
    assert fill_singles(PUZZLE, ANSWER)[0].tolist() == expected


def test_score_equals_a_plain_count_of_pairs() -> None:
    rng = np.random.default_rng(0)
    possible = rng.random(300) < 0.4
    readings = (rng.integers(0, 6, 300) + 2 * possible).astype(np.float32)  # with many ties
    result = told_apart(readings, possible, np.arange(300) // 10)
    assert result.value == pytest.approx(auc(readings.tolist(), possible.tolist()))
    assert result.low < result.value < result.high


def hidden_lists(puzzles: Puzzles, signal: float) -> np.ndarray:
    """A made-up state: the list of possible digits mixed into 40 numbers, under noise."""
    mix = np.random.default_rng(1).normal(size=(9, 40))
    noise = np.random.default_rng(len(puzzles.grids)).normal(size=(*puzzles.grids.shape, 40))
    states: np.ndarray = (signal * puzzles.possible @ mix + noise).astype(np.float32)
    return states


@pytest.mark.parametrize(("signal", "low", "high"), [(3, 0.99, 1), (0, 0.47, 0.53)])
def test_finds_a_list_that_is_there_and_none_that_is_not(
    signal: float, low: float, high: float
) -> None:
    probe = fit_shared(hidden_lists(FITTING, signal)[None], FITTING)
    readings = probe.read(torch.from_numpy(hidden_lists(TEST, signal))).numpy()
    assert low <= compare(readings, TEST).value <= high


def test_lists_of_other_puzzles_teach_it_nothing() -> None:
    probe = fit_shared(hidden_lists(FITTING, 3)[None], FITTING, FITTING.shuffled(seed=0))
    readings = probe.read(torch.from_numpy(hidden_lists(TEST, 3))).numpy()
    assert compare(readings, TEST).value == pytest.approx(0.5, abs=0.1)


def test_a_probe_per_cell_reads_what_each_cell_writes_in_its_own_way() -> None:
    flip = np.where(np.arange(81) % 2, 1, -1)[:, None].astype(np.float32)
    probe = fit_per_cell(hidden_lists(FITTING, 3) * flip, FITTING)
    states = torch.from_numpy(hidden_lists(TEST, 3) * flip).transpose(0, 1)
    assert compare(probe.read(states).transpose(0, 1).numpy(), TEST).value > 0.95


def test_unused_examples_do_not_count() -> None:
    torch.manual_seed(0)
    states, possible = torch.randn(1, 60, 5), (torch.rand(1, 60, 9) < 0.5).float()
    used = (torch.arange(60) < 40).float()[None]
    spoiled = states.clone()
    spoiled[:, 40:] = 1000
    for probe in (
        fit(spoiled, possible, used),
        fit(states[:, :40], possible[:, :40], used[:, :40]),
    ):
        assert probe.read(states[:, :1]).flatten().tolist() == pytest.approx(
            fit(states, possible, used).read(states[:, :1]).flatten().tolist(), abs=1e-3
        )


@pytest.mark.parametrize(
    ("model", "probe", "saved"),
    [
        ("network.onnx", "probe.json", "solver-probe.json"),
        ("trained.onnx", "probe-trained.json", "solver-probe-trained.json"),
    ],
)
def test_each_probe_belongs_to_its_network(model: str, probe: str, saved: str) -> None:
    again = "fit the probe again, see src/sudoku_ml/solver/README.md"
    network = hashlib.sha256(NETWORK.with_name(model).read_bytes()).hexdigest()
    weights = json.loads(NETWORK.with_name(probe).read_text(encoding="utf-8"))
    report = json.loads(REPORT.with_name(saved).read_text(encoding="utf-8"))
    assert weights["networkSha256"] == network, again
    assert report["stamp"]["network_sha256"] == network, again
