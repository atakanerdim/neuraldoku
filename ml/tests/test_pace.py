"""Checks of the tool that measures times and pauses, on data with a known answer."""

from itertools import pairwise

import numpy as np
import pytest

from sudoku_ml.pace import (
    ACTIONS,
    SILENCE,
    DigitTime,
    Stretch,
    StuckRates,
    em_step,
    fit_stuck_rates,
    slowness_of_players,
    spread_of_times,
)

TRUTH = StuckRates(
    actions=np.array([[1.2, 0.05, 0.6], [0.1, 0.3, 0.2]]),
    switching=np.array([0.08, 0.15]),
    start=0.2,
)
ASSUMED = StuckRates(
    actions=np.array([[1, 0.05, 0.5], [0.15, 0.2, 0.25]]),
    switching=np.array([0.05, 0.1]),
    start=0.1,
)


def play(rates: StuckRates, stretches: int, seconds: int, seed: int) -> list[Stretch]:
    rng = np.random.default_rng(seed)
    result = []
    for _ in range(stretches):
        state = int(rng.random() < rates.start)
        seen = np.full(seconds, SILENCE)
        moves = rng.uniform(0.02, 0.2, seconds)
        for t in range(seconds):
            if rng.random() < 1 - np.exp(-rates.switching[state] * moves[t]):
                state = 1 - state
            total = rates.actions[state].sum()
            if rng.random() < 1 - np.exp(-total * moves[t]):
                seen[t] = rng.choice(len(ACTIONS), p=rates.actions[state] / total)
        result.append(Stretch(seen, moves))
    return result


def test_known_rates_are_recovered_from_other_starting_values() -> None:
    """Positive control: when they were stuck is not told, only what they did."""
    found = fit_stuck_rates(play(TRUTH, stretches=300, seconds=600, seed=1), ASSUMED)
    assert found.actions == pytest.approx(TRUTH.actions, rel=0.15)
    assert found.switching == pytest.approx(TRUTH.switching, rel=0.15)
    assert found.start == pytest.approx(TRUTH.start, abs=0.07)


def test_every_step_explains_the_data_better() -> None:
    (stretch,) = play(TRUTH, stretches=1, seconds=2000, seed=2)
    first = np.zeros(2000, dtype=np.bool_)
    first[0] = True
    rates, scores = ASSUMED, []
    for _ in range(30):
        rates, score = em_step(stretch.seen, stretch.moves, first, rates)
        scores.append(score)
    assert all(b >= a - 1e-9 for a, b in pairwise(scores))
    assert scores[-1] > scores[0]


def test_a_state_without_any_action_does_not_stop_the_measurement() -> None:
    """Games at machine speed: a digit in almost every second, and a few silent ones."""
    seconds = [0, 0, 0, 0, SILENCE, SILENCE, 0, 0, 0, 0]
    stretch = Stretch(np.array(seconds), np.full(len(seconds), 0.5))
    never = StuckRates(np.array([[2.0, 0, 0], [0, 0, 0]]), np.array([0.0, 0.0]), 0.0)
    rates, score = em_step(stretch.seen, stretch.moves, np.arange(len(seconds)) == 0, never)
    # Never stuck, so the measurement is that of a player who only makes progress.
    placed = 8 / (1 - np.exp(-1)) / (0.5 * len(seconds))
    assert rates.actions[0] == pytest.approx([placed, 0, 0])
    assert rates.actions[1] == pytest.approx([0, 0, 0])
    assert rates.switching == pytest.approx([0, 0])
    assert rates.start == 0
    assert score == pytest.approx(8 * np.log(1 - np.exp(-1)) - 2)
    found = fit_stuck_rates([stretch] * 5, ASSUMED)
    assert np.isfinite(found.actions).all() and np.isfinite(found.switching).all()


def test_slow_players_and_long_moves_do_not_count_as_spread() -> None:
    rng = np.random.default_rng(3)
    times = [
        DigitTime(player, kind, float(expected * slowness * np.exp(rng.normal(0, 0.6))), expected)
        for player, slowness in (("quick", 0.5), ("slow", 4.0))
        for kind, expected in (("box-single", 6.0), ("advanced", 161.0))
        for _ in range(2000)
    ]
    assert spread_of_times(times) == pytest.approx(0.6, abs=0.02)
    slowness = slowness_of_players(times)
    # The average of a log-normal factor lies above its middle.
    assert slowness["quick"] == pytest.approx(0.5 * np.exp(0.6**2 / 2), rel=0.05)
    assert slowness["slow"] == pytest.approx(4 * np.exp(0.6**2 / 2), rel=0.05)
    assert spread_of_times(times[:1]) is None
