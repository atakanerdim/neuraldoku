"""Builds the single-file notebook that runs the training on Kaggle.

    uv run python -m sudoku_ml.solver.notebook solver-training.ipynb

The files are embedded, so the notebook needs neither internet access nor a copy of the repo.
"""

import argparse
import json
from pathlib import Path

MODULES = ("__init__", "puzzles", "model", "train")

INTRO = """\
# Training the sudoku solver network

1. Choose **Settings > Accelerator > GPU T4 x2** in the menu. **Internet** can stay off.
2. Click **Save Version** at the top right, choose **Save & Run All (Commit)** and save. You can
   close the browser.
3. When it finishes, download `model.safetensors`, `log.json` and `state.pt` from the version's
   **Output**. The last one is needed only to continue.

The run stops after the number of hours set in the last cell; making the puzzles adds a few minutes.
To continue an earlier run, first add its output with **Add Input**, so that `state.pt` is found.
"""

RUN = """\
HOURS = 5  # at most 11; keep it below the GPU quota you have left
STEPS = 60_000  # where training ends; the learning rate falls towards it
NETWORK = "--h-cycles 3 --l-cycles 6"  # rounds inside a step; the same when continuing a run

import sys
from pathlib import Path

import torch

assert torch.cuda.is_available(), "No GPU selected: Settings > Accelerator > GPU T4 x2"
earlier = sorted(Path("/kaggle/input").rglob("state.pt"))
resume = f"--resume {earlier[-1].parent}" if earlier else ""
limits = f"--hours {HOURS} --steps {STEPS} {NETWORK}"
!{sys.executable} -m sudoku_ml.solver.train --output /kaggle/working {limits} {resume}
"""


def cell(kind: str, source: str) -> dict[str, object]:
    base: dict[str, object] = {"cell_type": kind, "metadata": {}, "source": source}
    return base if kind == "markdown" else base | {"execution_count": None, "outputs": []}


def build() -> dict[str, object]:
    here = Path(__file__).parent
    files = [
        cell("code", f"%%writefile sudoku_ml/solver/{name}.py\n{(here / f'{name}.py').read_text()}")
        for name in MODULES
    ]
    return {
        "cells": [
            cell("markdown", INTRO),
            cell("code", "!mkdir -p sudoku_ml/solver && touch sudoku_ml/__init__.py"),
            *files,
            cell("code", RUN),
        ],
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}
        },
        "nbformat": 4,
        "nbformat_minor": 4,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(build(), ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
