"""Compares all models on the same players and writes a stamped report.

Simulated players: uv run python -m sudoku_ml.compare --output reports/simulation.json
Game records     : uv run python -m sudoku_ml.compare --log records1.json records2.json
"""

import argparse
import hashlib
import json
import platform
from collections.abc import Callable, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from importlib.metadata import version
from itertools import repeat
from pathlib import Path
from typing import Any

import torch

from sudoku_ml.data import History
from sudoku_ml.evaluation import (
    PlayerPredictions,
    cross_validate,
    find_lead,
    loss_difference,
    loss_on_advanced_moves,
    score,
)
from sudoku_ml.event_log import load_histories
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.baseline import TechniqueRate
from sudoku_ml.models.bkt import BayesianKnowledgeTracing
from sudoku_ml.models.dkt import DeepKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain
from sudoku_ml.simulation import WORLDS, simulate

MODELS: tuple[Callable[[], Predictor], ...] = (
    TechniqueRate,
    MarkovChain,
    BayesianKnowledgeTracing,
    Elo,
    DeepKnowledgeTracing,
)
WARNING = "SIMULATED DATA: these numbers say nothing about real players."
TRUTH = "True probability (unreachable limit)"


def compare(
    histories: Sequence[History],
    folds: int,
    seed: int,
    truth: PlayerPredictions | None = None,
) -> list[dict[str, Any]]:
    """One row per model. The first model is the baseline that differences are measured against."""
    predictions = {
        make_model().name: cross_validate(make_model, histories, folds, seed)
        for make_model in MODELS
    }
    behind = find_lead(predictions, histories, seed).behind
    if truth is not None:
        predictions[TRUTH] = truth
    baseline = next(iter(predictions.values()))
    return [
        {
            "model": name,
            **asdict(score(of_model, histories)),
            "log_loss_advanced_moves": loss_on_advanced_moves(of_model, histories),
            "log_loss_vs_baseline": asdict(loss_difference(of_model, baseline, histories, seed)),
            # Only for models that are not the best one.
            "log_loss_vs_best": asdict(behind[name]) if name in behind else None,
        }
        for name, of_model in predictions.items()
    ]


def tool_stamp(tool: str, settings: dict[str, int]) -> dict[str, Any]:
    """Which code and settings produced the result. If the code changes, so does `source_md5`."""
    package = Path(__file__).parent
    digest = hashlib.md5(usedforsecurity=False)
    for path in sorted(package.rglob("*.py")):
        digest.update(path.relative_to(package).as_posix().encode())
        digest.update(path.read_bytes())
    return {
        "tool": f"sudoku_ml.{tool}",
        "version": version("sudoku-ml"),
        "source_md5": digest.hexdigest(),
        "python": platform.python_version(),
        "torch": version("torch"),
        "settings": settings,
    }


def format_table(rows: Sequence[dict[str, Any]]) -> str:
    lines = [
        "| Model | Log loss | Gap to baseline (95% interval) | Brier | AUC | Calibration error |",
        "|---|---|---|---|---|---|",
    ]
    for row in rows:
        gap = row["log_loss_vs_baseline"]
        lines.append(
            f"| {row['model']} | {row['log_loss']:.4f} "
            f"| {gap['value']:+.4f} ({gap['low']:+.4f}, {gap['high']:+.4f}) "
            f"| {row['brier']:.4f} | {row['auc']:.3f} | {row['calibration_error']:.3f} |"
        )
    return "\n".join(lines)


def compare_world(name: str, settings: dict[str, int]) -> list[dict[str, Any]]:
    folds, seed = settings["folds"], settings["seed"]
    simulated = simulate(WORLDS[name], settings["players"], settings["games"], seed)
    histories = [player.history for player in simulated]
    truth = [player.true_chances for player in simulated]
    return compare(histories, folds, seed, truth)


def compare_simulated(players: int, games: int, folds: int, seed: int) -> dict[str, Any]:
    settings = {"players": players, "games": games, "folds": folds, "seed": seed}
    # One process per world, each with one thread: DKT is too small to gain from more.
    with ProcessPoolExecutor(initializer=torch.set_num_threads, initargs=(1,)) as pool:
        tables = dict(zip(WORLDS, pool.map(compare_world, WORLDS, repeat(settings)), strict=True))
    return {
        "data": "simulated",
        "warning": WARNING,
        "stamp": tool_stamp("compare", settings),
        "tables": tables,
    }


def compare_logs(paths: Sequence[Path], folds: int, seed: int) -> dict[str, Any]:
    histories = load_histories(paths)
    if len(histories) < folds:
        raise SystemExit(
            f"The records hold {len(histories)} players, at least {folds} are needed: each player "
            "is predicted by a model that learned only from other players."
        )
    return {
        "data": "event-log",
        "files_md5": {
            path.name: hashlib.md5(path.read_bytes(), usedforsecurity=False).hexdigest()
            for path in paths
        },
        "players": len(histories),
        "attempts": sum(len(history.attempts) for history in histories),
        "stamp": tool_stamp("compare", {"folds": folds, "seed": seed}),
        "tables": {"records": compare(histories, folds, seed)},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Compares the player prediction models.")
    parser.add_argument("--log", type=Path, nargs="+", help="record files downloaded from the game")
    parser.add_argument("--players", type=int, default=300, help="number of simulated players")
    parser.add_argument("--games", type=int, default=10, help="games per simulated player")
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    if options.log:
        report = compare_logs(options.log, options.folds, options.seed)
    else:
        report = compare_simulated(options.players, options.games, options.folds, options.seed)
        print(WARNING)
    for name, rows in report["tables"].items():
        print(f"\n{name}\n{format_table(rows)}")
    print(f"\nTool stamp: {json.dumps(report['stamp'])}")

    if options.output:
        options.output.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps(report, ensure_ascii=False, indent=2)
        options.output.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
