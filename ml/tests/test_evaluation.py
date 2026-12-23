"""Checks of the measuring tool: inputs whose answer is known or can be computed by hand."""

import math
import random
from collections.abc import Sequence

import pytest

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import (
    auc,
    calibration_error,
    cross_validate,
    find_lead,
    loss_difference,
    loss_on_advanced_moves,
    score,
)
from sudoku_ml.models.baseline import TechniqueRate
from sudoku_ml.simulation import WORLDS, simulate


def history(outcomes: Sequence[bool], player: str = "p") -> History:
    return History(player, tuple(Attempt(Question("t"), outcome) for outcome in outcomes))


def test_scores_match_hand_calculation() -> None:
    result = score([[0.8, 0.4]], [history([True, False])])
    assert result.log_loss == pytest.approx(-(math.log(0.8) + math.log(0.6)) / 2)
    assert result.brier == pytest.approx((0.2**2 + 0.4**2) / 2)
    assert result.auc == 1.0
    assert result.calibration_error == pytest.approx((0.2 + 0.4) / 2)


def test_fair_coin_has_known_scores() -> None:
    result = score([[0.5] * 4], [history([True, False, True, False])])
    assert result.log_loss == pytest.approx(math.log(2))
    assert result.brier == 0.25
    assert result.auc == 0.5
    assert result.calibration_error == 0


def test_certain_and_wrong_is_infinitely_bad() -> None:
    assert score([[1.0]], [history([False])]).log_loss == math.inf


def test_auc_matches_counting_every_pair() -> None:
    rng = random.Random(1)
    chances = [rng.choice([0.1, 0.3, 0.5, 0.7]) for _ in range(60)]
    outcomes = [rng.random() < 0.5 for _ in chances]
    wins = [
        1.0 if p > q else 0.5 if p == q else 0.0
        for p, success in zip(chances, outcomes, strict=True)
        for q, other in zip(chances, outcomes, strict=True)
        if success and not other
    ]
    assert auc(chances, outcomes) == pytest.approx(sum(wins) / len(wins))
    assert math.isnan(auc([0.5], [True]))


def test_calibration_error_catches_overconfidence() -> None:
    outcomes = [True] * 6 + [False] * 4
    assert calibration_error([0.6] * 10, outcomes) == pytest.approx(0)
    assert calibration_error([0.9] * 10, outcomes) == pytest.approx(0.3)


@pytest.mark.parametrize("world", WORLDS.values(), ids=WORLDS)
def test_true_probabilities_reach_their_own_entropy(world) -> None:  # type: ignore[no-untyped-def]
    """Positive control: the expected loss of the true probabilities is their entropy."""
    players = simulate(world, players=200, games=2, seed=3)
    result = score([p.true_chances for p in players], [p.history for p in players])
    chances = [chance for p in players for chance in p.true_chances]
    entropy = sum(-c * math.log(c) - (1 - c) * math.log(1 - c) for c in chances) / len(chances)
    assert result.log_loss == pytest.approx(entropy, abs=0.01)
    assert result.calibration_error < 0.01


def test_coin_flips_cannot_be_predicted() -> None:
    """Negative control: data without a pattern must show no skill."""
    rng = random.Random(4)
    histories = [history([rng.random() < 0.5 for _ in range(50)], f"p{i}") for i in range(100)]
    result = score(cross_validate(TechniqueRate, histories, folds=5, seed=0), histories)
    assert result.log_loss == pytest.approx(math.log(2), abs=0.002)
    assert result.auc == pytest.approx(0.5, abs=0.03)


class Spy:
    """A fake model that checks what it sees and when."""

    name = "Spy"

    def __init__(self) -> None:
        self.trained_on: set[str] = set()
        self.log: list[str] = []

    def fit(self, histories: Sequence[History]) -> None:
        self.trained_on = {h.player for h in histories}

    def start_player(self) -> "Spy":
        self.log = []
        return self

    def predict(self, question: Question) -> float:
        # The player's number is hidden in the technique name; it must not appear in training.
        assert question.technique not in self.trained_on
        self.log.append("predict")
        return 0.5

    def observe(self, attempt: Attempt) -> None:
        assert self.log[-1] == "predict"
        self.log.append("observe")


def test_model_never_sees_the_test_player_or_the_answer_early() -> None:
    histories = [
        History(str(i), tuple(Attempt(Question(str(i)), True) for _ in range(3))) for i in range(7)
    ]
    predictions = cross_validate(Spy, histories, folds=3, seed=0)
    assert [len(p) for p in predictions] == [3] * 7


def test_split_player_is_rejected() -> None:
    with pytest.raises(ValueError, match="single History"):
        cross_validate(TechniqueRate, [history([True]), history([False])], folds=2, seed=0)


def test_loss_difference_known_answer() -> None:
    histories = [history([True, True], f"p{i}") for i in range(5)]
    good, bad = [[0.8, 0.8]] * 5, [[0.4, 0.4]] * 5
    interval = loss_difference(good, bad, histories, seed=0, resamples=100)
    assert interval.value == pytest.approx(-math.log(2))
    assert interval.low == pytest.approx(interval.high)


def test_lead_is_clear_only_if_every_player_agrees_enough() -> None:
    histories = [history([True, True], f"p{i}") for i in range(6)]
    good, bad = [[0.8, 0.8]] * 6, [[0.4, 0.4]] * 6
    # Better than `good` for one player, much worse for the next: on average behind, but by chance?
    uneven = [[0.99, 0.99], [0.6, 0.6]] * 3
    lead = find_lead({"bad": bad, "good": good}, histories, seed=0)
    assert lead.best == "good"
    assert lead.is_clear
    assert lead.behind["bad"].value == pytest.approx(math.log(2))
    assert not find_lead({"uneven": uneven, "good": good}, histories, seed=0).is_clear


def test_advanced_moves_are_scored_apart() -> None:
    questions = [Question("hidden-single"), Question("x-wing"), Question("naked-single")]
    mixed = [History("p", tuple(Attempt(question, True) for question in questions))]
    assert loss_on_advanced_moves([[0.9, 0.5, 0.9]], mixed) == pytest.approx(math.log(2))
    singles = [History("p", (Attempt(Question("naked-single"), True),))]
    assert loss_on_advanced_moves([[0.9]], singles) is None
