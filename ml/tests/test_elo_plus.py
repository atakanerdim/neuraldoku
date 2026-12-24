import random

import numpy as np
import pytest

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import cross_validate, predict_player, score
from sudoku_ml.models.elo import Elo, sigmoid
from sudoku_ml.models.elo_plus import (
    NAMES,
    EloPlus,
    chances_from,
    columns_of,
    fit_weights,
    outcomes_of,
    read_clues,
)


def moody_player(name: str, rng: random.Random) -> History:
    """Nine times in ten the result is the same as the last one, whatever the technique."""
    attempts, success = [], rng.random() < 0.5
    for _ in range(100):
        success = success if rng.random() < 0.9 else not success
        attempts.append(Attempt(Question(rng.choice("ab")), success))
    return History(name, tuple(attempts))


def steady_player(name: str, rng: random.Random) -> History:
    """Elo's own rule: an ability that never changes, and an easy and a hard technique."""
    ability, attempts = rng.gauss(0, 1), []
    for _ in range(100):
        technique = rng.choice(("easy", "hard"))
        chance = sigmoid(ability + (1 if technique == "easy" else -1))
        attempts.append(Attempt(Question(technique), rng.random() < chance))
    return History(name, tuple(attempts))


def losses(histories: list[History]) -> tuple[float, float]:
    elo, plus = (
        score(cross_validate(model, histories, 2, seed=0), histories).log_loss
        for model in (Elo, EloPlus)
    )
    return elo, plus


def test_recent_form_helps_where_it_matters() -> None:
    """Positive control. The best possible loss is that of a coin that lands heads 9 in 10 times."""
    rng = random.Random(1)
    elo, plus = losses([moody_player(f"p{i}", rng) for i in range(100)])
    best = -(0.9 * np.log(0.9) + 0.1 * np.log(0.1))
    assert best - 0.01 < plus < best + 0.03
    assert elo > plus + 0.02


def test_recent_form_adds_nothing_where_players_are_steady() -> None:
    """Negative control: here form is only chance."""
    rng = random.Random(2)
    histories = [steady_player(f"p{i}", rng) for i in range(200)]
    model, without = EloPlus(), EloPlus(("Elo",))
    with_form = score(cross_validate(lambda: model, histories, 2, seed=0), histories).log_loss
    elo_alone = score(cross_validate(lambda: without, histories, 2, seed=0), histories).log_loss
    assert with_form == pytest.approx(elo_alone, abs=0.002)


def test_clues_hold_only_what_came_before() -> None:
    results = (("a", True), ("b", False), ("a", True), ("a", False))
    history = History("p", tuple(Attempt(Question(t), success) for t, success in results))
    clues = read_clues(Elo(), history)
    names = ["last answer", "recent form", "recent form, same technique", "wrong"]
    seen = clues[:, [NAMES.index(name) for name in names]]
    assert seen.tolist() == [
        [0, 0, 0, 0],
        [1, 0.5, 0, 0],
        [-1, -0.25, 0.5, np.log(2)],
        [1, 0.375, 0.75, np.log(2)],
    ]


def test_finds_the_weights_that_made_the_data() -> None:
    rng = np.random.default_rng(0)
    clues = rng.normal(size=(100_000, 2)) * [1, 10]
    true_weights = np.array([0.5, 1.0, -0.2])
    outcomes = (rng.random(len(clues)) < chances_from(true_weights, clues)).astype(float)
    assert fit_weights(clues, outcomes) == pytest.approx(true_weights, abs=0.03)


def test_one_by_one_and_in_bulk_give_the_same() -> None:
    rng = random.Random(3)
    histories = [moody_player(f"p{i}", rng) for i in range(10)]
    model = EloPlus(("Elo", "last answer", "counts"))
    model.fit(histories)
    clues = read_clues(model.elo, histories[0])[:, columns_of(model.groups)]
    in_bulk = chances_from(model.weights, clues)
    assert predict_player(model, histories[0]) == pytest.approx(in_bulk.tolist())
    assert outcomes_of(histories).shape == (1000,)
