"""Checks of the test on real pupils, on a few made-up ones: the real data is not in the repo."""

import csv
import json
import random
from pathlib import Path

import pytest

from sudoku_ml import real_students
from sudoku_ml.models.baseline import TechniqueRate
from sudoku_ml.models.dkt import DeepKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain
from sudoku_ml.models.vote import Vote
from sudoku_ml.real_students import Answer, build_report, choose, histories_of, read_answers

COLUMNS = ("uid", "questions", "concepts", "responses")
ROUTES = {
    "1": ["other----Plane shapes", "拓展思维----Geometry----Triangles"],
    "2": ["other----Sums"],
    "3": ["拓展思维----Counting----Trees", "拓展思维----Geometry----Angles"],
}


def write_data(folder: Path, rows: list[tuple[str, str, str, str]]) -> None:
    routes = {number: {"kc_routes": of_question} for number, of_question in ROUTES.items()}
    (folder / "questions.json").write_text(json.dumps(routes), encoding="utf-8")
    for name, part in zip(real_students.ANSWERS, (rows[:-1], rows[-1:]), strict=True):
        with (folder / name).open("w", encoding="utf-8", newline="") as file:
            csv.writer(file).writerows([COLUMNS, *part])


def test_reads_the_first_answer_to_each_question(tmp_path: Path) -> None:
    write_data(
        tmp_path,
        [
            # The history of pupil 7 goes on in a second row, and question 1 comes back in it.
            ("7", "1,2", "10,11_12", "0,1"),
            ("7", "1,3,-1", "10,13,-1", "1,1,-1"),
            ("8", "3", "13", "0"),
        ],
    )
    pupils = read_answers(tmp_path)
    assert pupils == {
        "7": [
            Answer("10", "Geometry", False, "1"),
            Answer("11_12", "Sums", True, "2"),
            Answer("13", "Counting", True, "3"),
        ],
        "8": [Answer("13", "Counting", False, "3")],
    }
    [first, _] = histories_of(pupils, "skills")
    assert [a.question.technique for a in first.attempts] == ["10", "11_12", "13"]
    [first, _] = histories_of(pupils, "areas")
    assert [a.question.technique for a in first.attempts] == ["Geometry", "Sums", "Counting"]
    assert [a.success for a in first.attempts] == [False, True, True]


def made_up_pupils(count: int) -> dict[str, list[Answer]]:
    """Every other pupil is strong in everything, so a model that follows ability should win."""
    rng = random.Random(1)
    pupils = {}
    for number in range(count):
        chance = 0.9 if number % 2 else 0.3
        answers = [
            Answer(str(i % 6), "ab"[i % 2], rng.random() < chance, str(i)) for i in range(60)
        ]
        pupils[str(number)] = answers
    return pupils


def test_choice_does_not_depend_on_the_order() -> None:
    pupils = made_up_pupils(20)
    turned = dict(reversed(pupils.items()))
    assert choose(pupils, 5, 3) == choose(turned, 5, 3)
    assert choose(pupils, 5, 3) != choose(pupils, 5, 4)


def test_report_finds_the_model_that_follows_ability(monkeypatch: pytest.MonkeyPatch) -> None:
    # Without the plain Elo of the game, and learning from only one smaller group, to be quick.
    models = (TechniqueRate, MarkovChain, Elo, Vote, DeepKnowledgeTracing)
    monkeypatch.setattr(real_students, "ALL_MODELS", models)
    monkeypatch.setattr(real_students, "FEWER_PUPILS", (8, 640))
    report = build_report(made_up_pupils(24), folds=3, seed=0, repeats=2)

    assert (report["pupils"], report["attempts"]) == (24, 24 * 60)
    assert report["views"]["skills"]["groups"] == 6
    assert report["views"]["areas"]["groups"] == 2
    assert report["views"]["areas"]["median_attempts_per_pupil_and_group"] == 30
    for view in report["views"].values():
        losses = {row["model"]: row["log_loss"] for row in view["models"]}
        assert losses[Elo.name] < min(losses[TechniqueRate.name], losses[MarkovChain.name])
        # Only the first two stages have attempts.
        of_elo = [stage["log_loss"][Elo.name] for stage in view["stages"]]
        assert [loss is None for loss in of_elo] == [False, False, True]
    # Of the 24 pupils, 16 are left to learn from in each of the three folds.
    assert [row["training_pupils"] for row in report["by_training_pupils"]] == [8, 16]
    with_all = report["by_training_pupils"][-1]["log_loss"][Elo.name]
    assert with_all == pytest.approx(losses[Elo.name])
    assert report["small_groups"]["right_model"] == Elo.name
    for size in report["small_groups"]["sizes"]:
        assert size["right"] + size["wrong"] + size["open"] == 2
    json.dumps(report)
