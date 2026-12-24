import json
from pathlib import Path

import pytest

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.event_log import TECHNIQUES
from sudoku_ml.parameters import starting_models, to_browser
from sudoku_ml.simulation import elo_world, markov_world, simulate
from sudoku_ml.starting_values import PULL, decide, make_harder, pull_towards

REPORT = Path(__file__).parents[1] / "reports" / "starting-values.json"
CURRENT = starting_models()


def test_values_move_by_the_number_of_people_not_of_attempts() -> None:
    # Two people who always fail, one of them fifty times.
    failures = [Attempt(Question("x-wing"), success=False)] * 50
    histories = [History("a", tuple(failures)), History("b", tuple(failures[:1]))]
    pulled = pull_towards(CURRENT, histories)
    learned, current = 1 / 53, CURRENT.baseline.rates["x-wing"]
    expected = (2 * learned + PULL * current) / (2 + PULL)
    assert pulled.baseline.rates["x-wing"] == pytest.approx(expected)
    assert pulled.elo.difficulty["x-wing"] > CURRENT.elo.difficulty["x-wing"]
    # Only one of them had a second attempt.
    after_failure = pulled.markov.rates["x-wing", "failure"]
    assert after_failure >= CURRENT.markov.rates["x-wing", "failure"] * PULL / (1 + PULL)


def test_techniques_nobody_met_and_the_format_stay() -> None:
    history = History("a", (Attempt(Question("x-wing"), success=True),))
    pulled, current = to_browser(pull_towards(CURRENT, [history])), to_browser(CURRENT)
    for model in ("baseline", "markov", "bkt"):
        assert pulled[model]["techniques"].keys() == current[model]["techniques"].keys()
        assert pulled[model]["techniques"]["swordfish"] == current[model]["techniques"]["swordfish"]
    assert {**pulled["elo"], "difficulty": None} == {**current["elo"], "difficulty": None}


def test_right_values_are_kept_and_very_wrong_ones_are_not() -> None:
    right = [p.history for p in simulate(elo_world, 12, 8, seed=1)]
    assert not decide(right, CURRENT).adopt

    truth = make_harder(CURRENT, dict.fromkeys(TECHNIQUES, 2.0))
    wrong = [p.history for p in simulate(lambda rng: markov_world(rng, truth), 12, 8, seed=1)]
    decision = decide(wrong, CURRENT)
    assert decision.adopt
    assert decision.difference.high < 0


def test_the_rule_passes_on_the_simulated_trials() -> None:
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    repeats = report["stamp"]["settings"]["repeats"]
    assert report["stamp"]["settings"]["pull"] == PULL
    for row in report["trials"]:
        # It may rarely adopt values that are worse, and never at a real price.
        assert row["adopted_but_worse"] <= (0.05 if row["people"] == 12 else 0.1) * repeats
        assert row["rule_mean"] < 0.0001
