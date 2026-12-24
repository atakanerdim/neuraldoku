"""Does the network use its list of possible digits to find the answer?

    uv run python -m sudoku_ml.solver.intervene reports/solver-early.json

probe.py shows that such a list can be read from the network's inner state. That does not say that
the network does anything with it. So this tool changes the list on purpose and watches the answer.
If the network used its list the way people use pencil marks, a digit that is crossed out would lose
its chance to be the answer, and a digit that is written in would gain some.

In every empty cell one digit is changed, again after every update of the state, so that the network
never works on with the list it wrote itself. The answer is read after the last update, which is
left alone. Four changes, all of the same size in the same cell:

- the list: the reading of the digit moves by the usual distance between a possible and an
  impossible digit. All other readings stay as they are, and so do the scores of the draft answer.
- the draft: the score of the digit moves, and all readings stay. This shows what a change of this
  size does where the network does look.
- neither: a random direction that moves no reading and no score. This shows what a change of this
  size does by itself.
- the list, draft not held: the smallest change that moves the reading, wherever it takes the draft.

Needs the probe of the same network (web/src/solver/probe.json). Writes
reports/solver-intervention.json.

A network that is already certain cannot show an effect of any change. For one that solves every new
puzzle, `--puzzles extreme` takes the much harder ones of Sudoku-Extreme that the arena in the app
uses. There are only 100 of them, so `--draws 5` changes them five times, each time other digits.
"""

import argparse
import hashlib
import json
import math
import platform
from collections.abc import Callable
from dataclasses import asdict, dataclass
from importlib.metadata import version
from pathlib import Path
from typing import Any

import numpy as np
import onnx
import torch
import torch.nn.functional as F
from onnx import numpy_helper
from torch import Tensor

from sudoku_ml.evaluation import Interval
from sudoku_ml.solver.confidence import extreme_puzzles
from sudoku_ml.solver.export import TOLERANCE, largest_difference
from sudoku_ml.solver.model import Config, Solver
from sudoku_ml.solver.probe import DIGITS, NETWORK, RESAMPLES, ROOT, Flags, Floats, Probe, Puzzles
from sudoku_ml.solver.puzzles import Grids, generate

STEPS = 4
"""Most puzzles that the network solves are solved by then."""
PUZZLES, SEED = 500, 5_000_011
"""Not used for training, for fitting the probe or for trying out this experiment."""
CHANGES = ("list", "draft", "neither", "list, draft not held")


def read_back(network: Path, config: Config) -> Solver:
    """The network in PyTorch again, from the file that the browser opens."""
    solver = Solver(config)
    names = list(solver.state_dict())
    stored = [numpy_helper.to_array(part) for part in onnx.load(network).graph.initializer]
    # The file keeps the weights of a layer turned on their side.
    turned = [name.startswith(("blocks", "head")) for name in names]
    solver.load_state_dict(
        {
            name: torch.from_numpy(values.T.copy() if turn else values.copy())
            for name, values, turn in zip(names, stored, turned, strict=True)
        }
    )
    solver = solver.eval().requires_grad_(False)
    difference = largest_difference(solver, network)
    if difference > TOLERANCE:
        raise SystemExit(f"The network read from {network} differs by {difference:.2g}")
    return solver


def think(solver: Solver, grids: Grids, change: Tensor | None = None) -> tuple[Tensor, Tensor]:
    """The chance of every digit after STEPS steps, and the state before the last update.

    Follows Solver.forward. `change`: (puzzle, 81, numbers of the state), added to what every update
    writes. y and z only get their own part of it, and the last update of y gets none.
    """
    puzzles = torch.from_numpy(grids).long()
    x = solver.embed(puzzles) * math.sqrt(solver.config.width)
    y, z = solver.start(len(grids))
    for_y, for_z = (0, 0) if change is None else change.chunk(2, dim=-1)
    rounds = STEPS * solver.config.h_cycles
    for current in range(rounds):
        for _ in range(solver.config.l_cycles):
            z = solver.think(z, x + y) + for_z
        before = torch.cat([y, z], dim=-1)
        y = solver.think(y, z)
        if current < rounds - 1:
            y = y + for_y
    return solver.head(y).softmax(-1), before


def smallest_moves(columns: Tensor) -> Tensor:
    """For every column the smallest change that moves its product by 1 and no other product."""
    moves: Tensor = columns @ torch.linalg.inv(columns.T @ columns)
    return moves


@dataclass(frozen=True)
class Changer:
    """Makes the four changes. `marks` and `scores`: (numbers of the state, digit)."""

    marks: Tensor
    scores: Tensor

    def make(self, kind: str, moves: Tensor, seed: int = 0) -> Tensor:
        """`moves`: (puzzle, 81, digit), how far each reading should move."""
        both = torch.cat([self.marks, self.scores], dim=1)
        other: Tensor
        on_list, on_draft = smallest_moves(both).chunk(2, dim=1)
        listed: Tensor = moves @ on_list.T
        if kind == "list":
            return listed
        if kind == "list, draft not held":
            not_held: Tensor = moves @ smallest_moves(self.marks).T
            return not_held
        if kind == "draft":
            other = moves @ on_draft.T
        else:
            draws = torch.Generator().manual_seed(seed)
            other = torch.randn(listed.shape, generator=draws)
            other = other - other @ both @ smallest_moves(both).T
        size = listed.norm(dim=-1, keepdim=True)  # 0 in the cells where nothing should move
        sized: Tensor = F.normalize(other, dim=-1) * size
        return sized


def one_each(flags: Flags, seed: int) -> Flags:
    """Keeps one digit at random in every cell that has any."""
    order = np.random.default_rng(seed).random(flags.shape) * flags
    chosen: Flags = flags & (order == order.max(-1, keepdims=True))
    return chosen


def targets(puzzles: Puzzles, draw: int = 0) -> dict[str, tuple[Flags, int]]:
    """Which digit is changed in every empty cell, and whether it is written in or crossed out."""
    empty = puzzles.empty[..., None]
    right = puzzles.solutions[..., None] == DIGITS
    return {
        "cross out a wrong digit that is possible": (
            one_each(empty & puzzles.possible & ~right, seed=1 + 10 * draw),
            -1,
        ),
        "cross out the right digit": (empty & right, -1),
        "write in an impossible digit": (
            one_each(empty & ~puzzles.possible, seed=2 + 10 * draw),
            1,
        ),
    }


def average(values: Floats, target: Flags, seed: int = 0) -> Interval:
    """Mean over the target digits; the 95% interval comes from drawing the puzzles again."""
    sums = np.where(target, values, 0).sum((1, 2), dtype=np.float64)
    counts = target.sum((1, 2))
    puzzles = len(target)
    draws = np.random.default_rng(seed).multinomial(
        puzzles, np.full(puzzles, 1 / puzzles), size=RESAMPLES
    )
    low, high = np.quantile(draws @ sums / (draws @ counts), [0.025, 0.975])
    return Interval(float(sums.sum() / counts.sum()), float(low), float(high))


def measure(
    solver: Solver,
    probe: Probe,
    puzzles: Puzzles,
    draws: int = 1,
    report: Callable[[str], None] = print,
) -> dict[str, Any]:
    """`draws`: how often every puzzle is changed, each time at other digits."""
    chances, state = think(solver, puzzles.grids)
    readings = probe.read(state).numpy()
    empty, possible = puzzles.empty, puzzles.possible
    gap = float(readings[empty][possible[empty]].mean() - readings[empty][~possible[empty]].mean())
    scores = torch.cat([solver.head.weight.T, torch.zeros_like(solver.head.weight.T)])
    changer = Changer(probe.weights[0], scores)

    def solved(chances: Tensor) -> float:
        answers = chances.argmax(-1).numpy() + 1
        return float(((answers == puzzles.solutions) | ~empty).all(1).mean())

    def one_draw(target: Flags, sign: int, kind: str, seed: int) -> tuple[dict[str, Floats], float]:
        """For every digit what happened to it, and the share of puzzles solved."""
        change = changer.make(kind, torch.from_numpy(target).float() * sign * gap, seed)
        after, seen = think(solver, puzzles.grids, change)
        values = {
            "size": change.norm(dim=-1, keepdim=True).expand(after.shape),
            "reading_moved": change @ changer.marks,
            "score_moved": change @ changer.scores,
            "read_as_possible": (probe.read(seen) > 0).float(),
            "chance": after,
            "chance_moved": after - chances,
        }
        return {name: value.numpy() for name, value in values.items()}, solved(after)

    aims = [targets(puzzles, draw) for draw in range(draws)]
    rows = []
    for name, (_, sign) in aims[0].items():
        # The draws of a puzzle stand side by side, so that the intervals still draw whole puzzles.
        target = np.concatenate([aim[name][0] for aim in aims], axis=1)
        before = {
            "read_as_possible_before": np.tile(readings > 0, (1, draws, 1)),
            "chance_before": np.tile(chances.numpy(), (1, draws, 1)),
        }
        for kind in CHANGES:
            parts = [one_draw(aim[name][0], sign, kind, seed) for seed, aim in enumerate(aims)]
            values = before | {
                key: np.concatenate([part[key] for part, _ in parts], axis=1) for key in parts[0][0]
            }
            moved = values.pop("chance_moved")
            row: dict[str, Any] = {"aim": name, "changed": kind}
            row |= {key: float(value[target].mean()) for key, value in values.items()}
            row["chance_moved"] = asdict(average(moved, target))
            row["solved"] = float(np.mean([share for _, share in parts]))
            rows.append(row)
            report(f"{name}, {kind}: {row['chance_before']:.3f} -> {row['chance']:.3f}")
    return {
        "untouched": {
            "solved": solved(chances),
            "state_size": float(np.linalg.norm(state.numpy()[empty], axis=-1).mean()),
        },
        "changes": rows,
    }


def load_probe(path: Path, network: Path) -> Probe:
    stored = json.loads(path.read_text(encoding="utf-8"))
    if stored["networkSha256"] != hashlib.sha256(network.read_bytes()).hexdigest():
        raise SystemExit("The probe belongs to another network. Run sudoku_ml.solver.probe first.")
    return Probe(torch.tensor(stored["weights"])[None], torch.tensor(stored["bias"]))


def tool_stamp(network: Path, weights: Path, log: Path, settings: dict[str, Any]) -> dict[str, Any]:
    folder = Path(__file__).parent
    digest = hashlib.md5(usedforsecurity=False)
    for name in ("intervene.py", "model.py", "probe.py", "puzzles.py"):
        digest.update(name.encode())
        digest.update((folder / name).read_bytes())
    return {
        "tool": "sudoku_ml.solver.intervene",
        "version": version("sudoku-ml"),
        "source_md5": digest.hexdigest(),
        "network_sha256": hashlib.sha256(network.read_bytes()).hexdigest(),
        "probe_sha256": hashlib.sha256(weights.read_bytes()).hexdigest(),
        "network_log": log.name,
        "python": platform.python_version(),
        "torch": version("torch"),
        "settings": settings,
    }


def rounded(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: rounded(part) for key, part in value.items()}
    if isinstance(value, list):
        return [rounded(part) for part in value]
    return round(value, 5) if isinstance(value, float) else value


def main() -> None:
    parser = argparse.ArgumentParser(description="Changes the network's list, watches its answer.")
    parser.add_argument("log", type=Path, help="log.json of the network's training")
    parser.add_argument("--network", type=Path, default=NETWORK)
    parser.add_argument("--weights", type=Path, default=NETWORK.with_name("probe.json"))
    parser.add_argument("--report", type=Path, default=ROOT / "ml/reports/solver-intervention.json")
    parser.add_argument("--puzzles", choices=("new", "extreme"), default="new")
    parser.add_argument("--draws", type=int, default=1, help="changes of every puzzle")
    args = parser.parse_args()

    config = Config(**json.loads(args.log.read_text(encoding="utf-8"))["config"])
    new = args.puzzles == "new"
    puzzles = Puzzles(*generate(PUZZLES, SEED)) if new else extreme_puzzles()
    results = measure(
        read_back(args.network, config),
        load_probe(args.weights, args.network),
        puzzles,
        args.draws,
    )
    settings = {
        "puzzles": len(puzzles.grids),
        "from": f"generator, seed {SEED}" if new else "Sudoku-Extreme, as in the arena",
        "draws": args.draws,
        "steps": STEPS,
        "resamples": RESAMPLES,
    }
    stamp = tool_stamp(args.network, args.weights, args.log, settings)
    report = json.dumps({"stamp": stamp, **rounded(results)}, indent=1)
    args.report.write_text(report + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
