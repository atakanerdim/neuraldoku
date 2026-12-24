"""Converts the trained network to one ONNX file for the browser and checks that it agrees.

uv run python -m sudoku_ml.solver.export out ../web/src/solver/network.onnx

The file computes one step: (puzzle, y, z, first) → (next_y, next_z, logits). When `first` is true
the network's initial state replaces the given y and z, so the caller does not need to know it.
"""

import argparse
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch
from safetensors.torch import load_file
from torch import Tensor, nn

from sudoku_ml.solver.model import CELLS, Config, Solver
from sudoku_ml.solver.puzzles import generate

TOLERANCE = 1e-2
"""Largest allowed difference in scores; the two libraries round in a different order."""


class BrowserStep(nn.Module):
    def __init__(self, solver: Solver) -> None:
        super().__init__()
        self.solver = solver

    def forward(
        self, puzzle: Tensor, y: Tensor, z: Tensor, first: Tensor
    ) -> tuple[Tensor, Tensor, Tensor]:
        y = torch.where(first, self.solver.y_start, y)
        z = torch.where(first, self.solver.z_start, z)
        result: tuple[Tensor, Tensor, Tensor] = self.solver(puzzle, y, z)
        return result


def load(folder: Path) -> Solver:
    """Opens the trained network from an output folder of train.py."""
    log = json.loads((folder / "log.json").read_text(encoding="utf-8"))
    solver = Solver(Config(**log["config"]))
    solver.load_state_dict(load_file(folder / "model.safetensors"))
    return solver.eval().requires_grad_(False)


def export(solver: Solver, output: Path) -> None:
    step = BrowserStep(solver).eval()
    state = torch.zeros(1, CELLS, solver.config.width)
    torch.onnx.export(
        step,
        (torch.ones(1, CELLS, dtype=torch.long), state, state, torch.tensor(True)),
        output,
        input_names=["puzzle", "y", "z", "first"],
        output_names=["next_y", "next_z", "logits"],
        opset_version=18,
        dynamo=False,
    )


def start_state(exported: Path) -> dict[str, list[float]]:
    """What every cell's draft and scratchpad hold before the first step, for a try from another
    draft: the browser cannot read it from the file."""
    weights = {weight.name: weight for weight in onnx.load(exported).graph.initializer}
    return {
        name: [
            round(float(x), 6) for x in onnx.numpy_helper.to_array(weights[f"solver.{name}_start"])
        ]
        for name in ("y", "z")
    }


def largest_difference(solver: Solver, exported: Path) -> float:
    """Largest gap between PyTorch and ONNX scores over two steps on one puzzle."""
    session = ort.InferenceSession(exported)
    puzzle = generate(1, seed=7)[0].astype(np.int64)
    y, z = solver.start(1)
    state = np.zeros((1, CELLS, solver.config.width), dtype=np.float32)
    carried = {"y": state, "z": state}
    worst = 0.0
    for first in (True, False):
        y, z, logits = solver(torch.from_numpy(puzzle), y, z)
        next_y, next_z, scores = session.run(
            None, {"puzzle": puzzle, **carried, "first": np.array(first)}
        )
        carried = {"y": next_y, "z": next_z}
        worst = max(worst, float(np.abs(logits.numpy() - scores).max()))
    return worst


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trained", type=Path, help="output folder of train.py")
    parser.add_argument("output", type=Path)
    parser.add_argument("--start", type=Path, help="also write the start state here, as JSON")
    args = parser.parse_args()
    solver = load(args.trained)
    export(solver, args.output)
    difference = largest_difference(solver, args.output)
    if difference > TOLERANCE:
        args.output.unlink()
        raise SystemExit(f"ONNX differs from PyTorch by {difference:.2g}; file not written")
    if args.start:
        args.start.write_text(json.dumps(start_state(args.output)) + "\n", encoding="utf-8")
    print(f"{args.output}: {args.output.stat().st_size / 1e6:.1f} MB, difference {difference:.2g}")


if __name__ == "__main__":
    main()
