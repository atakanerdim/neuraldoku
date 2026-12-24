import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import torch

from sudoku_ml.solver import ablation
from sudoku_ml.solver.ablation import DESIGNS, Design, compare, singles_are_enough, summarize
from sudoku_ml.solver.model import MAX_STEPS, Config, Solver
from sudoku_ml.solver.puzzles import parse
from sudoku_ml.solver.train import Recipe, Trainer, learning_rate

CPU = torch.device("cpu")
HARD = ".9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4"
HARD_ANSWER = "598461273731528496264397581879632145426159738153874962615943827342785619987216354"


def test_designs_differ_only_in_how_often_the_weights_are_used() -> None:
    sizes = {sum(p.numel() for p in Solver(d.config()).parameters()) for d in DESIGNS.values()}
    assert len(sizes) == 1
    app = json.loads((ablation.ROOT / "ml/reports/solver-early.json").read_text(encoding="utf-8"))
    full = DESIGNS["full"]
    assert asdict(full.config()) == app["config"]
    assert asdict(full.recipe(seed=0)) == app["recipe"] | {"thinking_steps": MAX_STEPS}
    assert full.updates == app["steps_done"]


def test_a_longer_training_follows_the_same_plan_more_slowly() -> None:
    design = DESIGNS["steps only"]
    longer = design.longer(8)
    assert (longer.updates, longer.config()) == (8 * design.updates, design.config())
    for share in (0.25, 1.0):
        rates = [learning_rate(d.recipe(1), int(share * d.updates)) for d in (design, longer)]
        assert rates[0] == pytest.approx(rates[1], rel=0.01)


def test_a_single_step_puts_a_new_puzzle_on_the_table_after_every_update() -> None:
    config = Config(width=16, layers=1, h_cycles=1, l_cycles=1)
    trainer = Trainer(config, Recipe(puzzles=50, batch=8, thinking_steps=1), CPU)
    trainer.train_step()
    assert trainer.finished.all()


def test_training_can_stop_before_the_end_of_the_recipe(tmp_path: Path) -> None:
    config = Config(width=16, layers=1, h_cycles=1, l_cycles=1)
    recipe = Recipe(puzzles=50, batch=8, steps=10, test_puzzles=5, test_every=2)
    Trainer(config, recipe, CPU).run(tmp_path, hours=1, updates=3)
    log = json.loads((tmp_path / "log.json").read_text(encoding="utf-8"))
    assert log["steps_done"] == 3
    assert [entry["step"] for entry in log["history"]] == [2, 3]


def test_singles_are_told_from_harder_puzzles() -> None:
    answer = parse(HARD_ANSWER)
    easy = answer.copy()
    easy[0, ::9] = 0  # one empty cell in every row
    puzzles = np.concatenate([easy, parse(HARD)])
    solutions = np.concatenate([answer, answer])
    assert singles_are_enough(puzzles, solutions).tolist() == [True, False]


def write_run(folder: Path, name: str, first: int, last: int) -> None:
    """A finished run whose network solves `first` puzzles at once and `last` after 16 steps."""
    design = DESIGNS[name]
    folder.mkdir()
    log = {
        "config": asdict(design.config()),
        "recipe": asdict(design.recipe(1)),
        "steps_done": design.updates,
        "hours": 0.5,
        "torch": "",
        "history": [{"step": design.updates}],
    }
    (folder / "log.json").write_text(json.dumps(log), encoding="utf-8")
    speed = {name: 1000 * DESIGNS["full"].updates / d.updates for name, d in DESIGNS.items()}
    (folder / "speed.json").write_text(json.dumps(speed), encoding="utf-8")
    flags = np.zeros((MAX_STEPS, 100), dtype=np.bool_)
    flags[:, :first] = True
    flags[-1] = np.arange(100) < last
    np.save(folder / "solved.npy", flags)


def test_known_results_come_out_as_they_went_in(tmp_path: Path) -> None:
    easy = np.arange(100) < 40
    runs = []
    for name in DESIGNS:
        write_run(tmp_path / name, name, first=20, last=70)
        runs.append(summarize(name, 1, tmp_path / name, easy))
    # A network trained to answer at once is judged by its first answer.
    assert [run["solved"] for run in runs] == [0.7, 0.7, 0.2, 0.2]
    assert [run["solved_singles_enough"] for run in runs] == [1.0, 1.0, 0.5, 0.5]
    assert [run["solved_singles_not_enough"] for run in runs] == [0.5, 0.5, 0.0, 0.0]

    second: list[dict[str, Any]] = [run | {"solved": round(run["solved"] + 0.1, 4)} for run in runs]
    rows = compare(runs + second)
    assert rows[0]["solved"] == {"mean": 0.75, "low": 0.7, "high": 0.8}
    assert [row["training_time"] for row in rows] == [1.0] * 4


def test_unfinished_runs_are_refused(tmp_path: Path) -> None:
    write_run(tmp_path / "run", "full", first=20, last=70)
    with pytest.raises(ValueError, match="finished run"):
        summarize("full", 2, tmp_path / "run", np.ones(100, dtype=np.bool_))


def test_a_run_can_be_repeated_from_start_to_report(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    class Tiny(Design):
        def config(self) -> Config:
            return Config(16, 1, self.h_cycles, self.l_cycles)

        def recipe(self, seed: int) -> Recipe:
            return Recipe(puzzles=50, batch=8, test_puzzles=5, test_every=2, seed=seed)

    monkeypatch.setattr(ablation, "DESIGNS", {"full": Tiny(2, 1, 16, 2), "other": Tiny(1, 1, 1, 3)})
    monkeypatch.setattr(ablation, "FINAL_PUZZLES", 20)
    for name, design in ablation.DESIGNS.items():
        ablation.train(design, 1, tmp_path / ablation.folder_name(name, 1))
    result = ablation.report(tmp_path, [1], list(ablation.DESIGNS))
    assert [row["runs"] for row in result["comparison"]] == [1, 1]
    assert len(result["runs"][0]["solved_after_step"]) == ablation.FINAL_STEPS
