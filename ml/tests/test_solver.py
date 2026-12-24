import json
import re
from pathlib import Path

import numpy as np
import pytest
import torch

from sudoku_ml.solver import notebook
from sudoku_ml.solver.export import TOLERANCE, export, largest_difference, load
from sudoku_ml.solver.measure import check_the_check, read_puzzles
from sudoku_ml.solver.model import MAX_STEPS, Config, Solver
from sudoku_ml.solver.puzzles import BOX, COLUMN, ROW, generate, parse, solved
from sudoku_ml.solver.train import Recipe, Trainer, learning_rate, relabel

PUZZLE = ".9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4"
ANSWER = "598461273731528496264397581879632145426159738153874962615943827342785619987216354"
SMALL = Config(width=32, h_cycles=2, l_cycles=1)
CPU = torch.device("cpu")
REPO = Path(__file__).parents[2]


PEERS = [
    [b for b in range(81) if ROW[a] == ROW[b] or COLUMN[a] == COLUMN[b] or BOX[a] == BOX[b]]
    for a in range(81)
]


def count_solutions(grid: list[int]) -> int:
    """Plain backtracking, independent of the generator."""
    options = {
        cell: set(range(1, 10)) - {grid[peer] for peer in PEERS[cell]}
        for cell in range(81)
        if grid[cell] == 0
    }
    if not options:
        return 1
    cell = min(options, key=lambda c: len(options[c]))
    total = 0
    for digit in options[cell]:
        grid[cell] = digit
        total += count_solutions(grid)
        grid[cell] = 0
    return total


def small_trainer(**changes: int) -> Trainer:
    settings = {"puzzles": 50, "batch": 8, "test_puzzles": 5, "test_every": 2, "steps": 4}
    return Trainer(SMALL, Recipe(**settings | changes), CPU)


def test_generated_puzzles_have_exactly_the_given_solution() -> None:
    puzzles, solutions = generate(5, seed=1)
    assert solved(puzzles, solutions).all()
    assert [count_solutions(puzzle.tolist()) for puzzle in puzzles] == [1] * 5


def test_same_seed_gives_the_same_puzzles() -> None:
    first, again, other = (generate(3, seed)[0] for seed in (5, 5, 6))
    assert (first == again).all()
    assert (first != other).any()


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        (ANSWER, True),
        (
            ANSWER.translate(str.maketrans("12", "21")),
            False,
        ),  # follows the rules but changes a clue
        (ANSWER[1] + ANSWER[0] + ANSWER[2:], False),
        (PUZZLE, False),
    ],
)
def test_rule_check_on_known_answers(answer: str, expected: bool) -> None:
    assert solved(parse(PUZZLE), parse(answer)).tolist() == [expected]


def test_relabel_keeps_puzzles_valid() -> None:
    puzzles, solutions = generate(20, seed=2)
    new = relabel(torch.from_numpy(puzzles).long(), torch.from_numpy(solutions).long())
    new_puzzles, new_solutions = (grid.numpy().astype(np.int8) for grid in new)
    assert ((new_puzzles == 0) == (puzzles == 0)).all()
    assert (new_solutions != solutions).any()
    assert solved(new_puzzles, new_solutions).all()


def test_solved_row_gets_a_new_puzzle_and_others_keep_theirs() -> None:
    trainer = small_trainer()
    trainer.deal()
    before = trainer.puzzle.clone()
    trainer.age += 3
    trainer.finished[:] = False
    trainer.finished[0] = True
    trainer.deal()
    assert (trainer.puzzle[0] != before[0]).any()
    assert (trainer.puzzle[1:] == before[1:]).all()
    assert trainer.age.tolist() == [0] + [3] * 7


def test_learning_rate_rises_then_falls() -> None:
    recipe = Recipe(learning_rate=1.0, warmup=10, steps=110)
    assert learning_rate(recipe, 4) == pytest.approx(0.5)
    assert learning_rate(recipe, 10) == pytest.approx(1.0)
    assert learning_rate(recipe, 60) == pytest.approx(0.55)
    assert learning_rate(recipe, 110) == pytest.approx(0.1)


def test_training_lowers_the_loss() -> None:
    trainer = Trainer(SMALL, Recipe(puzzles=8, batch=8, learning_rate=3e-3, warmup=1), CPU)
    losses = [float(trainer.train_step()) for _ in range(40)]
    assert np.mean(losses[-5:]) < 0.9 * np.mean(losses[:5])


def test_resume_continues_where_it_stopped(tmp_path: Path) -> None:
    small_trainer(steps=2).run(tmp_path, hours=1)
    resumed = small_trainer()
    resumed.resume(tmp_path / "state.pt")
    assert resumed.step == 2
    resumed.run(tmp_path, hours=1)
    log = json.loads((tmp_path / "log.json").read_text())
    assert [entry["step"] for entry in log["history"]] == [2, 4]


def test_exported_network_gives_the_same_scores(tmp_path: Path) -> None:
    small_trainer(steps=2).run(tmp_path, hours=1)
    solver = load(tmp_path)
    export(solver, tmp_path / "network.onnx")
    assert largest_difference(solver, tmp_path / "network.onnx") < TOLERANCE
    # The check itself: can it tell a different network apart?
    other = Solver(SMALL).requires_grad_(False)
    assert largest_difference(other, tmp_path / "network.onnx") > TOLERANCE


def test_the_browser_runs_as_many_steps_as_the_training() -> None:
    source = (REPO / "web/src/solver/thought.ts").read_text(encoding="utf-8")
    assert re.findall(r"MAX_STEPS = (\d+);", source) == [str(MAX_STEPS)]


def test_notebook_carries_the_current_code() -> None:
    cells = notebook.build()["cells"]
    assert isinstance(cells, list)
    for name in notebook.MODULES:
        source = Path(notebook.__file__).with_name(f"{name}.py").read_text()
        assert any(cell["source"].endswith(source) for cell in cells)


def test_measurement_checks_itself_first(monkeypatch: pytest.MonkeyPatch) -> None:
    check_the_check()
    monkeypatch.setattr("sudoku_ml.solver.measure.solved", lambda p, _: np.ones(len(p), bool))
    with pytest.raises(RuntimeError, match="accepts wrong answers"):
        check_the_check()


def test_puzzles_are_read_from_csv_and_plain_text(tmp_path: Path) -> None:
    (tmp_path / "a.csv").write_text(f"source,question,answer\nx,{PUZZLE},{ANSWER}\n")
    (tmp_path / "a.txt").write_text(f"{PUZZLE}\n{PUZZLE}\n")
    assert (read_puzzles(tmp_path / "a.csv") == parse(PUZZLE)).all()
    assert len(read_puzzles(tmp_path / "a.txt", first=1)) == 1
