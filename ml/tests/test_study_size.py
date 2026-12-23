"""Checks of the tool that says how many players are needed, where the answer is known."""

import random

import pytest

from sudoku_ml.simulation import STARTING, WORLDS, Play
from sudoku_ml.study_size import Study, count_answers, run


@pytest.mark.parametrize("world", WORLDS)
def test_a_large_study_finds_the_right_model(world: str) -> None:
    """Positive control, on puzzles of the game."""
    assert run(Study(world, players=80, games=10, seed=7)) == "right"


def test_players_without_a_pattern_give_no_clear_answer(monkeypatch: pytest.MonkeyPatch) -> None:
    """Negative control: with players who are all alike there is nothing for a model to find."""

    def alike(rng: random.Random) -> Play:
        return lambda technique: (STARTING.baseline.rates[technique], lambda success: None)

    monkeypatch.setitem(WORLDS, "markov", alike)
    answers = [run(Study("markov", players=20, games=3, seed=seed)) for seed in range(20)]
    assert "right" not in answers


def test_answers_are_counted_per_size() -> None:
    rows = count_answers(players=(5,), games=(1,), repeats=2, workers=1)
    assert [(row["world"], row["games"], row["players"]) for row in rows] == [
        (world, 1, 5) for world in WORLDS
    ]
    assert all(row["right"] + row["wrong"] + row["open"] == 2 for row in rows)
