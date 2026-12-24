"""What does the network gain by thinking again and again?

    uv run python -m sudoku_ml.solver.ablation train full 1 out/full-1
    uv run python -m sudoku_ml.solver.ablation report out reports/solver-ablation.json

The network repeats itself in two ways (see model.py). Inside a step it updates its scratchpad and
its draft several times. And it takes up to 16 steps, each starting from the draft of the last one.
This trains the network of the app with one, the other or both kinds of repetition removed. The
weights are as many as before; only how often they are used changes.

A network that repeats less learns faster per update, so all designs get the same training time, not
the same number of updates. The number of updates that fit was measured once and is fixed below, so
that a slower or busier machine does not change the result. `train` measures the speed again on its
own machine, and the report says how equal the times were.

`train` handles one design and one seed and continues from state.pt if it was interrupted. `report`
reads the folders of all runs and compares them. With `--longer 8`, both work on trainings that are
eight times as long, and `--designs` picks some of the designs.
"""

import argparse
import hashlib
import json
import platform
import statistics
import time
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass, replace
from importlib.metadata import version
from pathlib import Path
from typing import Any

import numpy as np
import torch
from numpy.typing import NDArray

from sudoku_ml.solver.model import MAX_STEPS, Config
from sudoku_ml.solver.probe import fill_singles
from sudoku_ml.solver.puzzles import Grids, generate, solved
from sudoku_ml.solver.train import Recipe, Trainer, answers_by_step

ROOT = Path(__file__).parents[4]
FINAL_PUZZLES, FINAL_SEED = 2_000, 5_000_011
"""The final test. No network has seen these puzzles, and nothing was chosen by looking at them."""
FINAL_STEPS = 64
"""More than in training: after 64 steps the design without cycles has worked as much as the full
one after 16."""
APP_UPDATES, APP_SCHEDULE = 1_250, 6_000
"""The network in the app stopped after 1,250 updates of a plan for 6,000 (solver-early.json)."""


@dataclass(frozen=True)
class Design:
    h_cycles: int
    l_cycles: int
    thinking_steps: int
    updates: int
    """As many as take the time of 1,250 updates of the full design."""
    test_every: int = 250

    def longer(self, times: int) -> "Design":
        return replace(self, updates=times * self.updates, test_every=times * self.test_every)

    def config(self) -> Config:
        return Config(width=128, layers=2, h_cycles=self.h_cycles, l_cycles=self.l_cycles)

    def recipe(self, seed: int) -> Recipe:
        """That of the network in the app. The learning rate falls at the same pace in time."""
        return Recipe(
            puzzles=300_000,
            batch=128,
            steps=self.updates * APP_SCHEDULE // APP_UPDATES,
            warmup=100,
            average=0.99,
            test_puzzles=400,
            test_every=self.test_every,
            seed=seed,
            thinking_steps=self.thinking_steps,
        )


DESIGNS = {
    "full": Design(h_cycles=2, l_cycles=3, thinking_steps=MAX_STEPS, updates=1_250),
    "steps only": Design(h_cycles=1, l_cycles=1, thinking_steps=MAX_STEPS, updates=3_300),
    "cycles only": Design(h_cycles=2, l_cycles=3, thinking_steps=1, updates=1_250),
    "single pass": Design(h_cycles=1, l_cycles=1, thinking_steps=1, updates=3_300),
}
"""Speed on a 4-core Xeon at 2.1 GHz: 0.91, 0.33, 0.90 and 0.36 seconds per update."""

Flags = NDArray[np.bool_]


def milliseconds_per_update(rounds: int = 12) -> dict[str, float]:
    """The median time of one update of each design, measured in turns on this machine."""
    device = torch.device("cpu")
    trainers = {
        name: Trainer(design.config(), Recipe(puzzles=2_000, batch=128), device)
        for name, design in DESIGNS.items()
    }
    times: dict[str, list[float]] = {name: [] for name in DESIGNS}
    for _ in range(rounds):
        for name, trainer in trainers.items():
            began = time.perf_counter()
            trainer.train_step()
            times[name].append(1000 * (time.perf_counter() - began))
    # The first rounds are slower, because memory is still being set aside.
    return {name: round(statistics.median(values[2:]), 1) for name, values in times.items()}


def singles_are_enough(puzzles: Grids, solutions: Grids) -> Flags:
    """Can the puzzle be solved by filling in singles and nothing else?"""
    while True:
        filled = fill_singles(puzzles, solutions)
        if (filled == puzzles).all():
            full: Flags = (puzzles != 0).all(1)
            return full
        puzzles = filled


def train(design: Design, seed: int, folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    speed = folder / "speed.json"
    if not speed.exists():
        speed.write_text(json.dumps(milliseconds_per_update()) + "\n", encoding="utf-8")

    trainer = Trainer(design.config(), design.recipe(seed), torch.device("cpu"))
    if (folder / "state.pt").exists():
        trainer.resume(folder / "state.pt")
    trainer.run(folder, hours=float("inf"), updates=design.updates)

    puzzles, _ = generate(FINAL_PUZZLES, FINAL_SEED)
    answers = answers_by_step(trainer.average, puzzles, steps=FINAL_STEPS)
    by_step = [solved(puzzles, after_step) for after_step in answers]
    np.save(folder / "solved.npy", np.stack(by_step))


def share(flags: Flags) -> float:
    return round(float(flags.mean()), 4)


def summarize(name: str, seed: int, folder: Path, easy: Flags, longer: int = 1) -> dict[str, Any]:
    """The results of one run. `easy`: the puzzles of the final test that need singles only."""
    design = DESIGNS[name].longer(longer)
    log = json.loads((folder / "log.json").read_text(encoding="utf-8"))
    expected = (asdict(design.config()), asdict(design.recipe(seed)), design.updates)
    if (log["config"], log["recipe"], log["steps_done"]) != expected:
        raise ValueError(f"{folder} does not hold a finished run of {name!r} with seed {seed}.")
    by_step: Flags = np.load(folder / "solved.npy")
    # What the network answers when it thinks for as long as it did in training.
    final = by_step[design.thinking_steps - 1]
    return {
        "design": name,
        "seed": seed,
        "solved": share(final),
        "solved_singles_enough": share(final[easy]),
        "solved_singles_not_enough": share(final[~easy]),
        "solved_after_step": [share(flags) for flags in by_step],
        "hours": log["hours"],
        "ms_per_update": json.loads((folder / "speed.json").read_text(encoding="utf-8")),
        "torch": log["torch"],
        "history": log["history"],
    }


def compare(runs: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """One row per design: the mean over the seeds, the lowest and the highest."""
    rows = []
    for name, design in DESIGNS.items():
        mine = [run for run in runs if run["design"] == name]
        if not mine:
            continue
        updates = mine[0]["history"][-1]["step"]
        row: dict[str, Any] = {"design": name, "updates": updates, "runs": len(mine)}
        for key in ("solved", "solved_singles_enough", "solved_singles_not_enough"):
            values = [run[key] for run in mine]
            row[key] = {
                "mean": round(statistics.mean(values), 4),
                "low": min(values),
                "high": max(values),
            }
        # Compared with the full design on the machine that did the run.
        row["training_time"] = round(
            statistics.mean(
                design.updates
                * run["ms_per_update"][name]
                / (DESIGNS["full"].updates * run["ms_per_update"]["full"])
                for run in runs
            ),
            3,
        )
        rows.append(row)
    return rows


def tool_stamp() -> dict[str, Any]:
    digest = hashlib.md5(usedforsecurity=False)
    for name in ("ablation.py", "model.py", "probe.py", "puzzles.py", "train.py"):
        digest.update(name.encode())
        digest.update(Path(__file__).with_name(name).read_bytes())
    return {
        "tool": "sudoku_ml.solver.ablation",
        "version": version("sudoku-ml"),
        "source_md5": digest.hexdigest(),
        "python": platform.python_version(),
        "settings": {
            "final_puzzles": FINAL_PUZZLES,
            "final_seed": FINAL_SEED,
            "final_steps": FINAL_STEPS,
        },
    }


def folder_name(design: str, seed: int) -> str:
    return f"{design.replace(' ', '-')}-{seed}"


def report(
    folder: Path, seeds: Sequence[int], designs: Sequence[str], longer: int = 1
) -> dict[str, Any]:
    easy = singles_are_enough(*generate(FINAL_PUZZLES, FINAL_SEED))
    runs = [
        summarize(name, seed, folder / folder_name(name, seed), easy, longer)
        for name in designs
        for seed in seeds
    ]
    return {
        "stamp": tool_stamp(),
        "designs": {name: asdict(DESIGNS[name].longer(longer)) for name in designs},
        "final_puzzles_singles_enough": int(easy.sum()),
        "comparison": compare(runs),
        "runs": runs,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Trains the solver with parts of it removed.")
    commands = parser.add_subparsers(required=True)

    one = commands.add_parser("train", help="one design with one seed")
    one.add_argument("design", choices=DESIGNS)
    one.add_argument("seed", type=int)
    one.add_argument("folder", type=Path)

    def run_train(args: argparse.Namespace) -> None:
        train(DESIGNS[args.design].longer(args.longer), args.seed, args.folder)

    one.set_defaults(run=run_train)

    all_runs = commands.add_parser("report", help="compares the finished runs")
    all_runs.add_argument("folder", type=Path, help="holds full-1, steps-only-1 and so on")
    all_runs.add_argument("--seeds", type=int, nargs="+", default=[1, 2, 3])
    all_runs.add_argument("output", type=Path)
    all_runs.add_argument("--designs", nargs="+", choices=DESIGNS, default=list(DESIGNS))

    def run_report(args: argparse.Namespace) -> None:
        result = report(args.folder, args.seeds, args.designs, args.longer)
        text = json.dumps(result, indent=1)
        args.output.write_text(text + "\n", encoding="utf-8")

    all_runs.set_defaults(run=run_report)

    for command in (one, all_runs):
        command.add_argument("--longer", type=int, default=1, help="how many times as long")

    args = parser.parse_args()
    chosen: Callable[[argparse.Namespace], None] = args.run
    chosen(args)


if __name__ == "__main__":
    main()
