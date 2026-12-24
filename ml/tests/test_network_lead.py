"""Checks of the explanation of the network's lead, on made-up pupils with a known answer."""

import json
import random

import pytest

from sudoku_ml import network_lead
from sudoku_ml.data import Attempt, History
from sudoku_ml.network_lead import (
    OrderOnly,
    ask_networks,
    build_report,
    difficulty_of_questions,
)
from sudoku_ml.real_students import Answer, Pupils, histories_of


def pupils_in_a_known_world(count: int, moody: bool) -> Pupils:
    """Areas come in runs of four. Either the results come in runs too, or the last exercise of
    each run is the hard one, which can be known only from the order."""
    rng = random.Random(5)
    pupils = {}
    for number in range(count):
        answers: list[Answer] = []
        success = True
        for i in range(80):
            if moody:
                success = success if rng.random() < 0.9 else not success
            else:
                success = rng.random() < (0.1 if i % 4 == 3 else 0.9)
            answers.append(Answer("s", "ab"[i // 4 % 2], success, str(i % 4)))
        pupils[str(number)] = answers
    return pupils


@pytest.mark.parametrize("moody", [True, False])
def test_finds_what_the_network_knew(monkeypatch: pytest.MonkeyPatch, moody: bool) -> None:
    monkeypatch.setattr(network_lead, "FEWER_PUPILS", (8, 640))
    pupils = pupils_in_a_known_world(60, moody)
    difficulty = difficulty_of_questions(pupils)
    said = ask_networks(pupils, folds=2, seed=0)
    report = build_report(pupils, difficulty, said, folds=2, seed=0)
    json.dumps(report)

    assert report["network_vs_elo"]["high"] < 0
    share = {row["step"]: row["share_of_lead"] for row in report["steps"]}
    of_order = share["+ order of the exercises"] - share["+ counts"]
    of_answers = share["+ counts"] - share["Elo, own weights"]
    if moody:
        assert of_answers > 0.7 and of_order < 0.1
    else:
        assert of_order > 0.5 and of_order > 2 * of_answers
        # Whoever knows the question has nothing left to learn from the order.
        [_, _, order, _] = report["with_the_question"]
        assert abs(order["vs_previous"]["value"]) < 0.02
    assert [row["training_pupils"] for row in report["by_training_pupils"]] == [8, 30]


def test_order_only_cannot_see_the_answers() -> None:
    [history] = histories_of({"p": pupils_in_a_known_world(1, moody=True)["0"]}, "areas")
    turned = History("q", tuple(Attempt(a.question, not a.success) for a in history.attempts))
    model = OrderOnly()
    model.index = {"a": 0, "b": 1}
    assert model.encode_inputs(history).equal(model.encode_inputs(turned))


def test_difficulty_of_a_question() -> None:
    answers = [Answer("s", "a", success, "hard") for success in [False] * 90 + [True] * 10]
    answers += [Answer("s", "a", success, "easy") for success in [False] * 10 + [True] * 90]
    odds = difficulty_of_questions({"p": answers})
    assert odds["easy"] == pytest.approx(-odds["hard"])
    assert 1.9 < odds["easy"] < 2.2
