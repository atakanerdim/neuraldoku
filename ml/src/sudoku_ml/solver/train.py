"""Trains the solver network.

    uv run python -m sudoku_ml.solver.train --output out --hours 11

Output folder: model.safetensors (weights), log.json (settings and measurements), state.pt
(training state). When time runs out it saves the state and stops; the same command continues from
state.pt if it exists.
"""

import argparse
import json
import math
import time
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from safetensors.torch import save_file
from torch import Tensor

from sudoku_ml.solver.model import MAX_STEPS, Config, Solver
from sudoku_ml.solver.puzzles import Grids, generate, solved

TEST_SEED = 1_000_003
"""Seed of the test puzzles, separate from the training seed."""


@dataclass(frozen=True)
class Recipe:
    puzzles: int = 1_000_000
    batch: int = 768
    steps: int = 60_000
    learning_rate: float = 1e-3
    warmup: int = 1_000
    weight_decay: float = 0.1
    average: float = 0.999
    """Moving average of the weights; this average is what gets tested and saved."""
    test_puzzles: int = 2_000
    test_every: int = 2_000
    seed: int = 0
    thinking_steps: int = MAX_STEPS
    """Steps after which a puzzle leaves the table, solved or not."""


def learning_rate(recipe: Recipe, step: int) -> float:
    """Rises linearly during warmup, then follows a cosine down to a tenth of the peak."""
    if step < recipe.warmup:
        return recipe.learning_rate * (step + 1) / recipe.warmup
    done = (step - recipe.warmup) / max(1, recipe.steps - recipe.warmup)
    return recipe.learning_rate * (0.1 + 0.9 * (1 + math.cos(math.pi * done)) / 2)


def relabel(puzzle: Tensor, solution: Tensor) -> tuple[Tensor, Tensor]:
    """Randomly renames the digits in each puzzle; the puzzle's structure stays the same."""
    names = torch.rand(len(puzzle), 9, device=puzzle.device).argsort(1) + 1
    names = F.pad(names, (1, 0))  # an empty cell (0) stays empty
    return names.gather(1, puzzle), names.gather(1, solution)


@torch.no_grad()
def answers_by_step(
    model: Solver, puzzles: Grids, batch: int = 500, steps: int = MAX_STEPS
) -> list[Grids]:
    """The network's answers to all puzzles after every step."""
    device = model.y_start.device
    parts: list[list[Grids]] = [[] for _ in range(steps)]
    for chunk in torch.from_numpy(puzzles).long().split(batch):  # type: ignore[no-untyped-call]
        puzzle = chunk.to(device)
        y, z = model.start(len(puzzle))
        for step in range(steps):
            with torch.autocast(device.type, torch.float16, enabled=device.type == "cuda"):
                y, z, logits = model(puzzle, y, z)
            parts[step].append((logits.argmax(-1) + 1).to(torch.int8).cpu().numpy())
    return [np.concatenate(part) for part in parts]


def score(model: Solver, puzzles: Grids) -> dict[str, float]:
    """Share of fully solved puzzles. Answers are checked against the rules, not a key."""
    by_step = np.stack([solved(puzzles, answers) for answers in answers_by_step(model, puzzles)])
    return {
        "first_step": round(float(by_step[0].mean()), 4),
        "last_step": round(float(by_step[-1].mean()), 4),
        "any_step": round(float(by_step.any(0).mean()), 4),
    }


class Trainer:
    def __init__(self, config: Config, recipe: Recipe, device: torch.device) -> None:
        torch.manual_seed(recipe.seed)
        self.recipe = recipe
        self.device = device
        self.model = Solver(config).to(device)
        self.average = Solver(config).to(device).requires_grad_(False)
        self.average.load_state_dict(self.model.state_dict())
        self.optimizer = torch.optim.AdamW(
            self.model.parameters(),
            lr=recipe.learning_rate,
            betas=(0.9, 0.95),
            weight_decay=recipe.weight_decay,
        )
        self.scaler = torch.GradScaler(device.type, enabled=device.type == "cuda")
        self.step = 0
        self.hours = 0.0
        self.history: list[dict[str, float]] = []

        puzzles, solutions = generate(recipe.puzzles, recipe.seed)
        self.puzzles = torch.from_numpy(puzzles).to(device)
        self.solutions = torch.from_numpy(solutions).to(device)
        # Puzzles on the table: a row stays until it is solved or has used its steps.
        self.y, self.z = (state.clone() for state in self.model.start(recipe.batch))
        self.puzzle = torch.zeros(recipe.batch, 81, dtype=torch.long, device=device)
        self.solution = torch.zeros_like(self.puzzle)
        self.age = torch.zeros(recipe.batch, dtype=torch.long, device=device)
        self.finished = torch.ones(recipe.batch, dtype=torch.bool, device=device)

    def deal(self) -> None:
        """Gives finished rows a new puzzle, the initial draft and a clean scratchpad."""
        pick = torch.randint(len(self.puzzles), (self.recipe.batch,), device=self.device)
        puzzle, solution = relabel(self.puzzles[pick].long(), self.solutions[pick].long())
        y, z = self.model.start(self.recipe.batch)
        new = self.finished[:, None]
        self.puzzle = torch.where(new, puzzle, self.puzzle)
        self.solution = torch.where(new, solution, self.solution)
        self.y = torch.where(new[..., None], y, self.y)
        self.z = torch.where(new[..., None], z, self.z)
        self.age = torch.where(self.finished, 0, self.age)

    def train_step(self) -> Tensor:
        self.deal()
        with torch.autocast(self.device.type, torch.float16, enabled=self.device.type == "cuda"):
            y, z, logits = self.model(self.puzzle, self.y, self.z)
        loss = F.cross_entropy(logits.float().flatten(0, 1), self.solution.flatten() - 1)

        for group in self.optimizer.param_groups:
            group["lr"] = learning_rate(self.recipe, self.step)
        self.scaler.scale(loss).backward()  # type: ignore[no-untyped-call]
        self.scaler.step(self.optimizer)
        self.scaler.update()
        self.optimizer.zero_grad()
        with torch.no_grad():
            for slow, fast in zip(self.average.parameters(), self.model.parameters(), strict=True):
                slow.lerp_(fast, 1 - self.recipe.average)

        # Gradients do not cross steps: each step takes the previous draft as plain data.
        self.y, self.z = y.detach().float(), z.detach().float()
        self.age += 1
        right = (logits.argmax(-1) + 1 == self.solution).all(1)
        self.finished = right | (self.age >= self.recipe.thinking_steps)
        self.step += 1
        return loss.detach()

    def save(self, folder: Path) -> None:
        folder.mkdir(parents=True, exist_ok=True)
        save_file(self.average.state_dict(), folder / "model.safetensors")
        log = {
            "config": asdict(self.model.config),
            "recipe": asdict(self.recipe),
            "torch": str(torch.__version__),
            "device": torch.cuda.get_device_name() if self.device.type == "cuda" else "cpu",
            "hours": round(self.hours, 3),
            "steps_done": self.step,
            "history": self.history,
        }
        (folder / "log.json").write_text(json.dumps(log, indent=1) + "\n", encoding="utf-8")
        state = {
            "model": self.model.state_dict(),
            "average": self.average.state_dict(),
            "optimizer": self.optimizer.state_dict(),
            "scaler": self.scaler.state_dict(),
            "log": log,
        }
        # An interrupted write must not damage the previous state.
        torch.save(state, folder / "state.tmp")
        (folder / "state.tmp").replace(folder / "state.pt")

    def resume(self, path: Path) -> None:
        """Continues from the saved step; only the puzzles on the table are dealt again."""
        state = torch.load(path, map_location=self.device, weights_only=True)
        self.model.load_state_dict(state["model"])
        self.average.load_state_dict(state["average"])
        self.optimizer.load_state_dict(state["optimizer"])
        self.scaler.load_state_dict(state["scaler"])
        self.step = state["log"]["steps_done"]
        self.hours = state["log"]["hours"]
        self.history = state["log"]["history"]
        torch.manual_seed(self.recipe.seed + self.step)

    def run(self, folder: Path, hours: float, updates: int | None = None) -> None:
        """Trains to the end of the recipe, or stops earlier: after `hours`, or at `updates`."""
        end = self.recipe.steps if updates is None else min(updates, self.recipe.steps)
        test, _ = generate(self.recipe.test_puzzles, TEST_SEED)
        began, before = time.monotonic(), self.hours
        losses: list[Tensor] = []
        out_of_time = False
        while self.step < end and not out_of_time:
            losses.append(self.train_step())
            out_of_time = (time.monotonic() - began) / 3600 >= hours
            last = out_of_time or self.step == end
            if last or self.step % self.recipe.test_every == 0:
                self.hours = before + (time.monotonic() - began) / 3600
                loss = round(float(torch.stack(losses).mean()), 4)
                losses.clear()
                self.history.append({"step": self.step, "loss": loss, **score(self.average, test)})
                self.save(folder)
                print(f"{self.hours:.2f} h", json.dumps(self.history[-1]), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--resume", type=Path, help="Earlier output folder (default: --output)")
    parser.add_argument("--hours", type=float, default=11.0)
    for settings in (Config(), Recipe()):
        for name, default in asdict(settings).items():
            parser.add_argument(f"--{name.replace('_', '-')}", type=type(default), default=default)
    args = vars(parser.parse_args())

    config = Config(**{name: args[name] for name in asdict(Config())})
    recipe = Recipe(**{name: args[name] for name in asdict(Recipe())})
    trainer = Trainer(config, recipe, torch.device("cuda" if torch.cuda.is_available() else "cpu"))
    state = (args["resume"] or args["output"]) / "state.pt"
    if state.exists():
        trainer.resume(state)
        print(f"Continuing from step {trainer.step}", flush=True)
    trainer.run(args["output"], args["hours"])


if __name__ == "__main__":
    main()
