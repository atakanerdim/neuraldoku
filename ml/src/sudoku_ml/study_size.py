"""How many people, and how many games each, does it take to tell the player models apart?

    uv run python -m sudoku_ml.study_size --output reports/study-size.json

The whole comparison is repeated on many groups of simulated players. Each group follows the rule
of one model, so the right answer is known. For every size of group we count how often the
comparison ends with
- the right answer, clearly: the model with that rule is best, and beats each of the others by
  more than chance would explain (95% intervals);
- a wrong answer, clearly: another model does.
Otherwise it stays open.

DKT is left out: it has no rule that players could follow, and training it takes too long to
repeat thousands of times.
"""

import argparse
import json
from collections import Counter
from collections.abc import Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from itertools import product
from pathlib import Path
from typing import Any

from sudoku_ml.compare import WARNING, tool_stamp
from sudoku_ml.evaluation import cross_validate, find_lead
from sudoku_ml.models.baseline import TechniqueRate
from sudoku_ml.models.bkt import BayesianKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain
from sudoku_ml.simulation import WORLDS, simulate

PLAYERS = (5, 10, 20, 40, 80)
GAMES = (1, 3, 10)
FOLDS = 5
MODELS = (TechniqueRate, MarkovChain, BayesianKnowledgeTracing, Elo)
RIGHT_MODEL = {
    "markov": MarkovChain.name,
    "bkt": BayesianKnowledgeTracing.name,
    "elo": Elo.name,
}


@dataclass(frozen=True)
class Study:
    world: str
    players: int
    games: int
    seed: int


def run(study: Study) -> str:
    simulated = simulate(WORLDS[study.world], study.players, study.games, study.seed)
    histories = [player.history for player in simulated]
    predictions = {
        model.name: cross_validate(model, histories, FOLDS, study.seed) for model in MODELS
    }
    lead = find_lead(predictions, histories, study.seed)
    if not lead.is_clear:
        return "open"
    return "right" if lead.best == RIGHT_MODEL[study.world] else "wrong"


def count_answers(
    players: Sequence[int], games: Sequence[int], repeats: int, workers: int | None = None
) -> list[dict[str, Any]]:
    """One row per world and size, with the number of studies that ended in each answer."""
    sizes = list(product(WORLDS, games, players))
    studies = [Study(world, n, g, seed) for world, g, n in sizes for seed in range(repeats)]
    # The largest studies first, so that no processor is left with a long one at the end.
    studies.sort(key=lambda study: -study.players * study.games)
    with ProcessPoolExecutor(workers) as pool:
        answers = Counter(
            (study.world, study.games, study.players, answer)
            for study, answer in zip(studies, pool.map(run, studies), strict=True)
        )
    return [
        {
            "world": world,
            "games": g,
            "players": n,
            **{answer: answers[world, g, n, answer] for answer in ("right", "wrong", "open")},
        }
        for world, g, n in sizes
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="How many players tell the models apart?")
    parser.add_argument("--repeats", type=int, default=100, help="studies per world and size")
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    report: dict[str, Any] = {
        "data": "simulated",
        "warning": WARNING,
        "stamp": tool_stamp("study_size", {"repeats": options.repeats, "folds": FOLDS}),
        "sizes": count_answers(PLAYERS, GAMES, options.repeats),
    }
    print(WARNING)
    for row in report["sizes"]:
        print(
            f"{row['world']:7} {row['players']:3} players, {row['games']:2} games each: "
            f"{row['right']} right, {row['wrong']} wrong, {row['open']} open"
        )
    if options.output:
        options.output.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
