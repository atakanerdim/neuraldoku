"""Checks of the report on real records, on records of made-up players."""

import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from sudoku_ml.event_log import load_games
from sudoku_ml.pace import WEB, Assumptions, DigitTime, Stretch, StuckRates, read_pace
from sudoku_ml.player_report import (
    build_report,
    check_promises,
    models_to_markdown,
    similar_studies,
)
from sudoku_ml.simulation import WORLDS, simulate

ROOT = Path(__file__).parents[2]
ASSUMED = Assumptions(
    spread=0.6,
    slowness=2.0,
    rates=StuckRates(np.array([[1, 0.05, 0.5], [0.15, 0.2, 0.25]]), np.array([0.05, 0.1]), 0.1),
)
TIMES = [DigitTime(f"player-{i % 6}", "box-single", 5.0 + i % 4, 6.0) for i in range(60)]
STRETCHES = [Stretch(np.array([-1, 0, -1, 2, 0]), np.full(5, 0.1))] * 6


def record(number: int, player: str, outcomes: list[tuple[str, bool]], **extra: Any) -> Any:
    events = [
        {"type": "place", "t": 1000 * cell, "cell": cell, "correct": success, "technique": t}
        for cell, (t, success) in enumerate(outcomes)
    ]
    events.append({"type": "complete", "t": 90_000})
    start = f"2026-01-{number + 1:02}"
    return {"id": str(number), "player": player, "startedAt": start, "events": events, **extra}


def simulated_games(players: int) -> list[Any]:
    simulated = simulate(WORLDS["elo"], players, games=1, seed=1)
    return [
        record(i, f"player-{i}", [(a.question.technique, a.success) for a in p.history.attempts])
        for i, p in enumerate(simulated)
    ]


def test_report_covers_every_question_and_names_nobody() -> None:
    games = simulated_games(6)
    report = build_report(games, (ASSUMED, TIMES, STRETCHES), folds=5, seed=0)
    text = models_to_markdown(report)
    assert report["players"] == report["games"] == report["finished_games"] == 6
    assert "Elo, starting parameters" in text
    assert "Weighted vote, starting parameters" in text
    assert "player-" not in text + json.dumps(report)
    # What is learned must have the form that the game's own parameters have.
    fitted, starting = report["parameters"]["fitted"], report["parameters"]["starting"]
    assert fitted.keys() == starting.keys()
    assert fitted["bkt"]["techniques"].keys() <= starting["bkt"]["techniques"].keys()


def test_too_few_players_are_refused() -> None:
    with pytest.raises(SystemExit, match="4 players"):
        build_report(simulated_games(4), (ASSUMED, TIMES, STRETCHES), folds=5, seed=0)


def test_promises_match_hand_calculation() -> None:
    choice = {"technique": "x-wing", "chance": 0.75}
    singles = [("hidden-single", True)] * 3
    in_range, too_short = {"low": 80_000, "high": 90_000}, {"low": 0, "high": 60_000}
    result = check_promises(
        [
            record(0, "p", [*singles, ("x-wing", True)], choice=choice, forecast=in_range),
            record(1, "p", [*singles, ("x-wing", False)], choice=choice, forecast=too_short),
            record(2, "p", [("x-wing", True)]),
        ]
    )
    assert result["hardest_technique_attempts"] == 2
    assert result["hardest_technique_chance_expected"] == 0.75
    assert result["hardest_technique_success"] == 0.5
    assert (result["forecasts"], result["forecasts_in_range"]) == (2, 0.5)


def test_studies_are_compared_with_the_next_smaller_size() -> None:
    rows = similar_studies(players=25, games=7)
    assert {row["world"] for row in rows} == set(WORLDS)
    assert {(row["players"], row["games"]) for row in rows} == {(20, 3)}
    assert similar_studies(players=3, games=1) == []


def test_git_ignores_records() -> None:
    for path in ("ml/records/anyone.json", "ml/records/report/report.md"):
        subprocess.run(["git", "check-ignore", "-q", path], cwd=ROOT, check=True)


@pytest.mark.skipif(not (WEB / "node_modules").exists(), reason="needs npm ci in web/")
def test_the_game_reads_the_times_of_the_sample() -> None:
    games = load_games([ROOT / "shared/event-log-sample.json"])
    assumed, times, stretches = read_pace(games)
    assert assumed.spread == ASSUMED.spread
    assert assumed.slowness == ASSUMED.slowness
    assert assumed.rates.actions == pytest.approx(ASSUMED.rates.actions)
    assert all(time.seconds > 0 and time.expected > 0 for time in times)
    # Help ends a stretch, and the next one begins when the player goes on.
    helped = sum(event["type"] in ("hint", "check") for game in games for event in game["events"])
    assert len(stretches) == len(games) + helped
    assert all(len(stretch.seen) == len(stretch.moves) for stretch in stretches)
