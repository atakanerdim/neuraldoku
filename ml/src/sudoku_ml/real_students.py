"""Tests the player models on real people: school pupils who answered maths questions.

    uv run python data/xes3g5m/download.py
    uv run python -m sudoku_ml.real_students --output reports/real-students.json

MATHS IS NOT SUDOKU. There are no records of people playing the game yet, so this asks a narrower
question: do the same models, unchanged, predict real people who practice skills in another
subject? Which of them is best may be different for sudoku.

A maths question takes the place of a move, and what it is about takes the place of the technique.
There are two ways to say what a question is about:
- "skills": the skills the authors of the dataset attached to it. A question with several counts
  as a skill of its own. There are over a thousand, and a pupil meets most of them once or twice.
- "areas": the part of maths, such as geometry or counting. Seven large ones hold nine in ten
  questions. That is closer to the game, where ten techniques come up again and again.

As in the game, only the first answer to a question counts.
"""

import argparse
import csv
import json
import math
import random
import sys
from collections import Counter, defaultdict
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict, dataclass
from itertools import product
from pathlib import Path
from statistics import median
from typing import Any, Literal

import torch

from sudoku_ml.compare import MODELS, describe_models, format_table, tool_stamp
from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import (
    PlayerPredictions,
    cross_validate,
    find_lead,
    log_loss,
    loss_difference,
    predict_fold,
    score,
)
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.dkt import DeepKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.vote import PlainAverage, Vote
from sudoku_ml.parameters import starting_models
from sudoku_ml.study_size import MODELS as CLASSICAL_MODELS
from sudoku_ml.study_size import PLAYERS as GROUP_SIZES

DATA = Path(__file__).parents[2] / "data" / "xes3g5m"
ANSWERS = ("train_valid_sequences_quelevel.csv", "test_quelevel.csv")
WARNING = "REAL PEOPLE, BUT SCHOOL MATHS: these numbers say nothing certain about sudoku."
PADDING = "-1"
MAIN_ROOT = "拓展思维"
"""The skill tree has several roots that repeat each other; most questions are under this one."""
STAGES = ((1, 50), (51, 200), (201, None))
"""Attempts of a pupil, first and last. A game of sudoku has about 50."""

type View = Literal["skills", "areas"]
VIEWS: tuple[View, ...] = ("skills", "areas")


@dataclass(frozen=True)
class Answer:
    skills: str
    area: str
    success: bool
    question: str


type Pupils = Mapping[str, Sequence[Answer]]


class EloOfTheGame(Elo):
    """Elo with the step sizes picked by hand for the game; only the difficulties are learned.

    The game's smallest step is left out: on these pupils it changes nothing (long_run_study.py).
    """

    name = "Elo, step sizes of the game"

    def fit(self, histories: Sequence[History]) -> None:
        chosen = starting_models().elo
        self.learn_difficulty(histories, chosen.step, chosen.decay)


ALL_MODELS: tuple[Callable[[], Predictor], ...] = (
    *MODELS,
    PlainAverage,
    Vote,
    EloOfTheGame,
)

FEWER_PUPILS = (10, 40, 160, 640)
"""To see how much each model gains from more people, it also learns from only this many."""
FEWER_PUPILS_MODELS: tuple[Callable[[], Predictor], ...] = (Elo, Vote, DeepKnowledgeTracing)


def read_areas(path: Path) -> dict[str, str]:
    """The area of each question: the second level of its place in the tree of skills."""
    questions = json.loads(path.read_text(encoding="utf-8"))
    areas = {}
    for number, question in questions.items():
        routes = [route.split("----") for route in question["kc_routes"]]
        route = next((route for route in routes if route[0] == MAIN_ROOT), routes[0])
        areas[number] = route[min(1, len(route) - 1)]
    return areas


def read_answers(folder: Path) -> dict[str, list[Answer]]:
    """The first answer of each pupil to each question, oldest first."""
    areas = read_areas(folder / "questions.json")
    csv.field_size_limit(sys.maxsize)
    answers: defaultdict[str, list[Answer]] = defaultdict(list)
    answered: defaultdict[str, set[str]] = defaultdict(set)
    for name in ANSWERS:
        with (folder / name).open(encoding="utf-8", newline="") as file:
            # Long histories are cut into rows of 200 that follow each other.
            for row in csv.DictReader(file):
                pupil = row["uid"]
                columns = (row[c].split(",") for c in ("questions", "concepts", "responses"))
                for question, skills, response in zip(*columns, strict=True):
                    if question == PADDING or question in answered[pupil]:
                        continue
                    answered[pupil].add(question)
                    answers[pupil].append(
                        Answer(skills, areas[question], response == "1", question)
                    )
    return answers


def choose(pupils: Pupils, count: int, seed: int) -> dict[str, Sequence[Answer]]:
    """The same pupils for the same seed, whatever the order of the files."""
    return {p: pupils[p] for p in random.Random(seed).sample(sorted(pupils), count)}


def histories_of(pupils: Pupils, view: View) -> list[History]:
    return [
        History(
            pupil,
            tuple(
                Attempt(Question(a.skills if view == "skills" else a.area), a.success)
                for a in answers
            ),
        )
        for pupil, answers in pupils.items()
    ]


# Each process keeps the pupils here, so that they need not be sent along with every task.
shared: dict[str, Pupils] = {}


def prepare_process(pupils: Pupils) -> None:
    shared["pupils"] = pupils
    torch.set_num_threads(1)  # DKT is too small to gain from more.


type Run = tuple[View, Callable[[], Predictor], int | None]
"""How questions are grouped, the model, and how many pupils it learns from (None: all)."""


def predict(run: Run, fold: int, folds: int, seed: int) -> dict[int, list[float]]:
    view, make_model, training_pupils = run
    histories = histories_of(shared["pupils"], view)
    return predict_fold(make_model, histories, folds, seed, fold, training_pupils)


def study(size: int, folds: int, seed: int) -> str | None:
    """The model that wins clearly on a small group of pupils, or None."""
    histories = histories_of(choose(shared["pupils"], size, seed), "areas")
    predictions = {
        model.name: cross_validate(model, histories, folds, seed) for model in CLASSICAL_MODELS
    }
    lead = find_lead(predictions, histories, seed)
    return lead.best if lead.is_clear else None


def describe_view(
    predictions: Mapping[str, PlayerPredictions], histories: Sequence[History], seed: int
) -> dict[str, Any]:
    per_pupil = [Counter(a.question.technique for a in h.attempts) for h in histories]
    elo = Elo()
    elo.fit(histories)
    models = describe_models(predictions, histories, seed)
    for row in models:
        del row["log_loss_advanced_moves"]  # There are no singles in maths.
    return {
        "groups": len(set().union(*per_pupil)),
        "median_attempts_per_pupil_and_group": median(
            count for counts in per_pupil for count in counts.values()
        ),
        "models": models,
        "stages": [
            {
                "first_attempt": first,
                "last_attempt": last,
                "log_loss": {
                    name: loss_between(of_model, histories, first, last)
                    for name, of_model in predictions.items()
                },
            }
            for first, last in STAGES
        ],
        "vote_vs_elo": asdict(
            loss_difference(predictions[Vote.name], predictions[Elo.name], histories, seed)
        ),
        "elo_step_sizes": {"step": elo.step, "decay": elo.decay},
    }


def loss_between(
    predictions: PlayerPredictions, histories: Sequence[History], first: int, last: int | None
) -> float | None:
    """Log loss on attempts number `first` to `last` of each pupil. None if nobody has any."""
    losses = [
        log_loss(chance, attempt.success)
        for player, history in zip(predictions, histories, strict=True)
        for chance, attempt in zip(
            player[first - 1 : last], history.attempts[first - 1 : last], strict=True
        )
    ]
    return sum(losses) / len(losses) if losses else None


def build_report(pupils: Pupils, folds: int, seed: int, repeats: int) -> dict[str, Any]:
    training = len(pupils) - math.ceil(len(pupils) / folds)
    fewer = [size for size in FEWER_PUPILS if size < training]
    runs: list[Run] = [(view, make, None) for view, make in product(VIEWS, ALL_MODELS)]
    runs += [("areas", make, size) for make, size in product(FEWER_PUPILS_MODELS, fewer)]
    sizes = [size for size in GROUP_SIZES if size <= len(pupils)]
    with ProcessPoolExecutor(initializer=prepare_process, initargs=(pupils,)) as pool:
        # The neural network takes longest, so it starts first.
        slowest_first = sorted(runs, key=lambda run: run[1] is not DeepKnowledgeTracing)
        running = {
            run: [pool.submit(predict, run, fold, folds, seed) for fold in range(folds)]
            for run in slowest_first
        }
        groups = {
            size: [pool.submit(study, size, folds, s) for s in range(repeats)] for size in sizes
        }

        def predictions_of(run: Run) -> PlayerPredictions:
            by_pupil = {k: chances for part in running[run] for k, chances in part.result().items()}
            return [by_pupil[k] for k in range(len(pupils))]

        views = {}
        for view in VIEWS:
            of_models = {make().name: predictions_of((view, make, None)) for make in ALL_MODELS}
            views[view] = describe_view(of_models, histories_of(pupils, view), seed)
        by_size = {
            size: {
                make().name: predictions_of(("areas", make, size)) for make in FEWER_PUPILS_MODELS
            }
            for size in [*fewer, None]
        }
        winners = {size: Counter(task.result() for task in groups[size]) for size in sizes}

    classical = {model.name for model in CLASSICAL_MODELS}
    best = min(
        (row for row in views["areas"]["models"] if row["model"] in classical),
        key=lambda row: row["log_loss"],
    )["model"]
    answers = [answer for of_pupil in pupils.values() for answer in of_pupil]
    histories = histories_of(pupils, "areas")
    return {
        "data": "real people, school maths (XES3G5M)",
        "warning": WARNING,
        "pupils": len(pupils),
        "attempts": len(answers),
        "median_attempts_per_pupil": median(len(of_pupil) for of_pupil in pupils.values()),
        "success_rate": sum(answer.success for answer in answers) / len(answers),
        "views": views,
        "by_training_pupils": [
            {
                "training_pupils": size or training,
                "log_loss": {
                    name: score(of_model, histories).log_loss for name, of_model in of_size.items()
                },
                "network_vs_elo": asdict(
                    loss_difference(
                        of_size[DeepKnowledgeTracing.name], of_size[Elo.name], histories, seed
                    )
                ),
            }
            for size, of_size in by_size.items()
        ],
        "small_groups": {
            "view": "areas",
            "right_model": best,
            "sizes": [
                {
                    "pupils": size,
                    "right": of_size[best],
                    "wrong": sum(of_size.values()) - of_size[best] - of_size[None],
                    "open": of_size[None],
                }
                for size, of_size in winners.items()
            ],
        },
        "stamp": tool_stamp(
            "real_students",
            {"pupils": len(pupils), "folds": folds, "seed": seed, "repeats": repeats},
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Tests the player models on real pupils.")
    parser.add_argument("--data", type=Path, default=DATA)
    parser.add_argument("--pupils", type=int, default=2000, help="how many, chosen at random")
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--repeats", type=int, default=100, help="small groups per size")
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    pupils = choose(read_answers(options.data), options.pupils, options.seed)
    report = build_report(pupils, options.folds, options.seed, options.repeats)
    print(WARNING)
    for view, result in report["views"].items():
        print(f"\n{view}: {result['groups']}\n{format_table(result['models'])}")
        print(json.dumps(result["stages"]), json.dumps(result["elo_step_sizes"]))
    print(f"\nLearning from fewer pupils: {json.dumps(report['by_training_pupils'])}")
    print(f"\nSmall groups: {json.dumps(report['small_groups'])}")
    if options.output:
        options.output.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )


if __name__ == "__main__":
    main()
