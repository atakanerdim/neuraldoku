"""Why the neural network predicts real pupils better than Elo.

    uv run python data/xes3g5m/download.py
    uv run python -m sudoku_ml.network_lead --output reports/network-lead.json

MATHS IS NOT SUDOKU: see real_students.py, whose pupils, folds and areas are used here.

A network does not say what it knows. So Elo is given one kind of information after another, each
with a weight that people can read (models/elo_plus.py), until it predicts as well as the network.
What closes the gap is what the network knew and Elo did not.

Two kinds of information are not about the pupil's answers:
- "order of the exercises" is what a network of the same kind learns when it is never told whether
  an answer was right. It sees only which areas came up so far, and can tell from that which
  exercises probably come next, and how hard those are.
- "the question itself": how many other pupils got this very question right. Neither Elo nor the
  network is told that. It shows how much both leave open, and whether the rest still helps then.

Every number about a pupil comes from models that never saw that pupil. The weight of a network's
prediction is learned on training pupils which that network had not seen either: otherwise it
would look better than it is, and get too much weight.
"""

import argparse
import json
import math
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from pathlib import Path
from typing import Any

import numpy as np

from sudoku_ml.compare import tool_stamp
from sudoku_ml.data import Attempt
from sudoku_ml.evaluation import (
    PlayerPredictions,
    loss_difference,
    players_of_fold,
    predict_fold,
    score,
)
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.dkt import DeepKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.elo_plus import (
    CLUES,
    NAMES,
    EloPlus,
    Numbers,
    chances_from,
    columns_of,
    fit_weights,
    outcomes_of,
    read_clues,
)
from sudoku_ml.real_students import (
    DATA,
    FEWER_PUPILS,
    STAGES,
    WARNING,
    Pupils,
    choose,
    histories_of,
    loss_between,
    prepare_process,
    read_answers,
    shared,
)


class OrderOnly(DeepKnowledgeTracing):
    """The same network, but it never learns whether an answer was right."""

    name = "Order of the exercises alone"

    def column(self, attempt: Attempt) -> int:
        return 2 * self.index[attempt.question.technique]


NETWORKS: dict[str, Callable[[], Predictor]] = {
    "order": OrderOnly,
    "network": DeepKnowledgeTracing,
}
QUESTION = "question"
COLUMNS = (*NAMES, *NETWORKS, QUESTION)

ELO = "Elo"
NETWORK = "Network"
ALONE = {"order": "Order alone", "network": NETWORK}
SHORT = "Short formula"
SHORT_GROUPS = ("Elo", "recent form")
LADDER = {
    "Elo, own weights": ("Elo",),
    "+ last answer": ("Elo", "last answer"),
    "+ recent form": ("Elo", "last answer", "recent form"),
    "+ counts": ("Elo", "last answer", "recent form", "counts"),
    "+ order of the exercises": (*CLUES, "order"),
    "+ the network itself": (*CLUES, "order", "network"),
}
"""Each step keeps everything from the step before it."""
WITH_QUESTION = {
    "Elo, own weights, and the question": ("Elo", QUESTION),
    "Question, + last answer, form, counts": (*CLUES, QUESTION),
    "Question, + order of the exercises": (*CLUES, "order", QUESTION),
    "Question, + the network itself": (*CLUES, "order", "network", QUESTION),
}
STEPS: dict[str, Sequence[str]] = {SHORT: SHORT_GROUPS, **LADDER, **WITH_QUESTION}


def difficulty_of_questions(pupils: Pupils) -> dict[str, float]:
    """The log odds of a right answer to each question. Rare questions are pulled to the average."""
    answers = Counter((a.question, a.success) for of_pupil in pupils.values() for a in of_pupil)
    right = sum(count for (_, success), count in answers.items() if success)
    average = (right + 1) / (answers.total() + 2)
    odds = {}
    for question in {question for question, _ in answers}:
        wins = answers[question, True] + 4 * average
        losses = answers[question, False] + 4 * (1 - average)
        odds[question] = math.log(wins / losses)
    return odds


def pick(groups: Sequence[str]) -> list[int]:
    """The columns of these groups of clues in the table that `clue_table` makes."""
    own = columns_of([group for group in groups if group in CLUES])
    return own + [COLUMNS.index(group) for group in groups if group not in CLUES]


type ByPupil = dict[int, list[float]]
"""Chances for each answer of a pupil, by the pupil's position."""


def ask_network(network: str, folds: int, seed: int, fold: int, half: int | None) -> ByPupil:
    """What a network says about the tested pupils of a fold, or about half of the others.

    It learns from the other pupils, or from the other half of them.
    """
    histories = histories_of(shared["pupils"], "areas")
    if half is None:
        return predict_fold(NETWORKS[network], histories, folds, seed, fold)
    tested = players_of_fold(len(histories), folds, seed, fold)
    training = [i for i in range(len(histories)) if i not in tested]
    found = predict_fold(NETWORKS[network], [histories[i] for i in training], 2, seed, half)
    return {training[position]: chances for position, chances in found.items()}


def ask_networks(pupils: Pupils, folds: int, seed: int) -> list[dict[str, ByPupil]]:
    """For each fold, what each network says about every pupil. This takes nearly all the time."""
    with ProcessPoolExecutor(initializer=prepare_process, initargs=(pupils,)) as pool:
        running = {
            (fold, network, half): pool.submit(ask_network, network, folds, seed, fold, half)
            for half in (None, 0, 1)
            for fold in range(folds)
            for network in NETWORKS
        }
        said: list[dict[str, ByPupil]] = [{name: {} for name in NETWORKS} for _ in range(folds)]
        for (fold, network, _), task in running.items():
            said[fold][network] |= task.result()
    return said


def climb(
    said: Mapping[str, ByPupil], difficulty: Mapping[str, float], folds: int, seed: int, fold: int
) -> tuple[dict[str, ByPupil], list[float]]:
    """Every step for the tested pupils of one fold, and the weights of the short formula."""
    pupils = list(shared["pupils"].values())
    histories = histories_of(shared["pupils"], "areas")
    tested = sorted(players_of_fold(len(histories), folds, seed, fold))
    training = [i for i in range(len(histories)) if i not in set(tested)]
    elo = Elo()
    elo.fit([histories[i] for i in training])

    def clue_table(i: int) -> Numbers:
        log_odds = [[math.log(p / (1 - p)) for p in said[name][i]] for name in NETWORKS]
        # A question that no other pupil answered counts as average: log odds of about 0.
        of_question = [difficulty.get(answer.question, 0.0) for answer in pupils[i]]
        return np.column_stack([read_clues(elo, histories[i]), *log_odds, of_question])

    to_learn = np.concatenate([clue_table(i) for i in training])
    outcomes = outcomes_of([histories[i] for i in training])
    to_predict = {i: clue_table(i) for i in tested}
    steps = {}
    for name, groups in STEPS.items():
        columns = pick(groups)
        weights = fit_weights(to_learn[:, columns], outcomes)
        steps[name] = {
            i: chances_from(weights, table[:, columns]).tolist() for i, table in to_predict.items()
        }
        if name == SHORT:
            of_short = weights.tolist()
    return steps, of_short


def learn_from_fewer(size: int | None, folds: int, seed: int, fold: int, plus: bool) -> ByPupil:
    make_model: Callable[[], Predictor] = EloPlus if plus else Elo
    histories = histories_of(shared["pupils"], "areas")
    return predict_fold(make_model, histories, folds, seed, fold, size)


def in_order(parts: Sequence[ByPupil]) -> PlayerPredictions:
    by_pupil = {i: chances for part in parts for i, chances in part.items()}
    return [by_pupil[i] for i in range(len(by_pupil))]


def build_report(
    pupils: Pupils,
    difficulty: Mapping[str, float],
    said: Sequence[Mapping[str, ByPupil]],
    folds: int,
    seed: int,
) -> dict[str, Any]:
    histories = histories_of(pupils, "areas")
    training = len(pupils) - math.ceil(len(pupils) / folds)
    sizes = [size for size in FEWER_PUPILS if size < training]
    with ProcessPoolExecutor(initializer=prepare_process, initargs=(pupils,)) as pool:
        climbing = [
            pool.submit(climb, said[fold], difficulty, folds, seed, fold) for fold in range(folds)
        ]
        fewer = {
            (size, plus): [
                pool.submit(learn_from_fewer, size, folds, seed, fold, plus)
                for fold in range(folds)
            ]
            for size in (*sizes, None)
            for plus in (False, True)
        }
        climbed = [task.result() for task in climbing]
        by_size = {run: in_order([t.result() for t in tasks]) for run, tasks in fewer.items()}

    predictions = {name: in_order([steps[name] for steps, _ in climbed]) for name in STEPS}
    predictions[ELO] = by_size[None, False]
    for name in NETWORKS:
        tested = [players_of_fold(len(pupils), folds, seed, fold) for fold in range(folds)]
        alone = [{i: said[fold][name][i] for i in tested[fold]} for fold in range(folds)]
        predictions[ALONE[name]] = in_order(alone)

    losses = {name: score(of, histories).log_loss for name, of in predictions.items()}
    lead = losses[ELO] - losses[NETWORK]

    def describe(names: Sequence[str]) -> list[dict[str, Any]]:
        """Each compared with the one before it, and with the way from Elo to the network."""
        return [
            {
                "step": name,
                "log_loss": losses[name],
                "share_of_lead": (losses[ELO] - losses[name]) / lead,
                "vs_previous": asdict(
                    loss_difference(predictions[name], predictions[previous], histories, seed)
                )
                if previous
                else None,
            }
            for previous, name in zip([None, *names], names, strict=False)
        ]

    staged = (ELO, SHORT, *LADDER, NETWORK)
    weights = np.array([of_fold for _, of_fold in climbed])
    return {
        "data": "real people, school maths (XES3G5M), by area",
        "warning": WARNING,
        "pupils": len(pupils),
        "attempts": len(outcomes_of(histories)),
        "network_vs_elo": asdict(
            loss_difference(predictions[NETWORK], predictions[ELO], histories, seed)
        ),
        "alone": {name: losses[name] for name in (ELO, *ALONE.values())},
        "steps": describe([ELO, *LADDER]),
        "short_formula": {
            **describe([ELO, SHORT])[1],
            "weights": [
                {
                    "clue": name,
                    "mean": float(column.mean()),
                    "low": float(column.min()),
                    "high": float(column.max()),
                }
                for name, column in zip(
                    ("start", *(NAMES[i] for i in columns_of(SHORT_GROUPS))), weights.T, strict=True
                )
            ],
        },
        "with_the_question": describe(list(WITH_QUESTION)),
        "stages": [
            {
                "first_attempt": first,
                "last_attempt": last,
                "log_loss": {
                    name: loss_between(predictions[name], histories, first, last) for name in staged
                },
            }
            for first, last in STAGES
        ],
        "by_training_pupils": [
            {
                "training_pupils": size or training,
                "log_loss": {
                    ELO: score(by_size[size, False], histories).log_loss,
                    SHORT: score(by_size[size, True], histories).log_loss,
                },
                "short_vs_elo": asdict(
                    loss_difference(by_size[size, True], by_size[size, False], histories, seed)
                ),
            }
            for size in (*sizes, None)
        ],
        "stamp": tool_stamp("network_lead", {"pupils": len(pupils), "folds": folds, "seed": seed}),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Explains the network's lead over Elo.")
    parser.add_argument("--data", type=Path, default=DATA)
    parser.add_argument("--pupils", type=int, default=2000, help="how many, chosen at random")
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    everyone = read_answers(options.data)
    pupils = choose(everyone, options.pupils, options.seed)
    others = {name: answers for name, answers in everyone.items() if name not in pupils}
    said = ask_networks(pupils, options.folds, options.seed)
    difficulty = difficulty_of_questions(others)
    report = build_report(pupils, difficulty, said, options.folds, options.seed)
    print(WARNING)
    for part in ("steps", "with_the_question"):
        print(f"\n{part}")
        for row in report[part]:
            print(f"{row['step']:<40} {row['log_loss']:.4f} {100 * row['share_of_lead']:5.0f}%")
    for part in ("alone", "short_formula", "stages", "by_training_pupils"):
        print(f"\n{part}: {json.dumps(report[part])}")
    if options.output:
        options.output.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )


if __name__ == "__main__":
    main()
