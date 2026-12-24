from typing import Any

import pytest

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import predict_player
from sudoku_ml.long_run_study import (
    ALL_REMEDIES,
    CHANGE_AFTER,
    KINDS,
    REMEDIES,
    TODAY,
    Remedy,
    choose_remedy,
    elo_of_the_game,
    hold_vote,
    players_of,
    vote_with,
)
from sudoku_ml.models.vote import Vote
from sudoku_ml.parameters import starting_models

SMALL = {"players": 3, "games": 45}


@pytest.mark.parametrize("name", [TODAY, "smallest step 0.02"])
def test_same_vote_as_in_the_game(name: str) -> None:
    models = starting_models()
    # The game uses this remedy since the study.
    assert models.elo.smallest_step == ALL_REMEDIES["smallest step 0.02"].smallest_step
    models.elo.smallest_step = ALL_REMEDIES[name].smallest_step
    vote = Vote(models[1:])
    for ours, player in zip(
        vote_with(name, "mixed", SMALL, 5), players_of("mixed", SMALL, 5), strict=True
    ):
        assert ours == pytest.approx(predict_player(vote, player.history))


def test_steps_with_each_remedy() -> None:
    today, smallest, fading = (
        elo_of_the_game(remedy)
        for remedy in (Remedy(), Remedy(smallest_step=0.06), Remedy(fading=0.01))
    )
    assert today.step_size(0) == smallest.step_size(0) == fading.step_size(0) == today.step
    assert today.step_size(4000) < 0.003
    assert smallest.step_size(4000) == 0.06
    # The memory levels off at 1 / 1% = 100 moves.
    assert fading.step_size(4000) == pytest.approx(today.step_size(100))


def test_weights_that_recover_never_reach_zero() -> None:
    history = History("p", tuple(Attempt(Question("t"), True) for _ in range(500)))
    members = [[0.9] * 500, [0.1] * 500]
    stuck, recovering = (hold_vote(members, (0.5, 0.5), history, r) for r in (0.0, 0.1))
    assert stuck[-1] == pytest.approx(0.9)
    assert stuck[-1] - recovering[-1] > 0.003


def test_notices_a_change_and_rarely_a_steady_player() -> None:
    model = elo_of_the_game(Remedy(alarm=4, window=300))
    for kind, most in (("elo", 0.35), ("better", 1.0)):
        restarted = 0
        players = players_of(kind, {"players": 20, "games": 60}, 6)
        for player in players:
            tracker = model.start_player()
            alarms = 0
            for move, attempt in enumerate(player.history.attempts):
                before = tracker.seen
                tracker.observe(attempt)
                alarms += move > CHANGE_AFTER and tracker.seen < before
            restarted += alarms > 0
        assert restarted / len(players) <= most
        if kind == "better":
            assert restarted / len(players) >= 0.6


def test_the_change_comes_at_once_and_stays() -> None:
    for kind, higher in (("better", True), ("rusty", False)):
        for player in players_of(kind, SMALL, 5):
            before: dict[str, float] = {}
            for move, (chance, attempt) in enumerate(
                zip(player.true_chances, player.history.attempts, strict=True)
            ):
                technique = attempt.question.technique
                if move < CHANGE_AFTER:
                    assert before.setdefault(technique, chance) == chance
                elif technique in before:
                    assert (chance > before[technique]) is higher


def result(loss: float, high: float = 0.0) -> dict[str, Any]:
    window = {"loss_vs_today": {"value": loss}}
    windows = {"first 1,000 after": window, "next 1,000": window}
    return {kind: {"loss_vs_today": {"high": high}, "windows": windows} for kind in KINDS}


def test_the_choice_follows_the_rule() -> None:
    results = {
        "today": result(0.0),
        "simple": result(-0.0049),
        "best": result(-0.005),
        "harmful": result(-0.02, high=0.002),
    }
    assert choose_remedy(results) == "simple"
    results["simple"] = result(-0.0047)
    assert choose_remedy(results) == "best"
    assert next(iter(REMEDIES)) == TODAY
