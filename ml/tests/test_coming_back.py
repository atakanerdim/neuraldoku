"""Checks of the part of the report on coming back: by hand, and on a rehearsed trial."""

from pathlib import Path
from typing import Any

import pytest

from sudoku_ml.coming_back import count_returns, outcome_of, to_markdown
from sudoku_ml.event_log import load_exports, merge_games
from sudoku_ml.pace import WEB
from sudoku_ml.rehearsal import TESTERS, found_counts, play_the_trial


def game(player: str, day: int, *events: str, **extra: Any) -> dict[str, Any]:
    return {
        "id": f"{player} {day}",
        "player": player,
        "startedAt": f"2026-01-{day:02}T18:00:00.000Z",
        "puzzle": {"level": "easy"},
        "events": [{"type": event} for event in events or ("place", "complete")],
        **extra,
    }


def sent(day: int, *games: dict[str, Any]) -> dict[str, Any]:
    return {"exportedAt": f"2026-01-{day:02}T20:00:00.000Z", "games": list(games)}


def count(*exports: dict[str, Any], **options: Any) -> dict[str, Any]:
    return count_returns(exports, merge_games(exports), **options)


def test_week_two_starts_on_the_eighth_day_of_each_person() -> None:
    result = count(
        sent(14, game("day 7", 1), game("day 7", 7)),
        sent(15, game("day 8", 2), game("day 8", 9)),
        invited=2,
    )
    assert result["week_two"] == {"played": 1, "stopped": 1, "unknown": 0}
    assert result["days_played"] == [2, 2]


def test_nobody_counts_as_stopped_before_their_two_weeks_are_over() -> None:
    early, late = sent(13, game("p", 1)), sent(14, game("p", 1))
    assert count(early, invited=1)["week_two"] == {"played": 0, "stopped": 0, "unknown": 1}
    assert count(late, invited=1)["week_two"] == {"played": 0, "stopped": 1, "unknown": 0}
    # The latest file decides, although both hold the same game.
    assert count(early, late, invited=1)["week_two"]["stopped"] == 1


def test_people_who_send_nothing_stay_in_the_count() -> None:
    export = sent(14, game("p", 1), game("p", 10))
    result = count(export, invited=12)
    assert result["week_two"] == {"played": 1, "stopped": 0, "unknown": 11}
    assert "1 of 12 people played" in "\n".join(to_markdown(result))
    assert "looks better than it is" in "\n".join(to_markdown(count(export)))
    with pytest.raises(SystemExit, match="only 1 people were invited"):
        count(sent(14, game("p", 1), game("q", 1)), invited=1)


def test_games_from_before_the_trial_do_not_move_the_first_day() -> None:
    export = sent(24, game("p", 1), game("p", 10), game("p", 12))
    assert count(export, invited=1)["week_two"]["played"] == 1
    result = count(export, invited=1, start="2026-01-10")
    assert result["week_two"] == {"played": 0, "stopped": 1, "unknown": 0}
    assert result["by_level"][0]["games"] == 2


def test_outcomes_of_games() -> None:
    assert outcome_of(game("p", 1, "place", "complete")) == "solved"
    assert outcome_of(game("p", 1, "place", "abandon")) == "given_up"
    assert outcome_of(game("p", 1, "place", "pause")) == "left_open"
    assert outcome_of(game("p", 1, "note", "abandon")) == "no_digit"


def test_builds_of_one_version_are_counted_together() -> None:
    result = count(
        sent(
            14,
            game("p", 1),
            game("p", 2, version="0.1.0+aaaaaaa"),
            game("q", 3, "place", "abandon", version="0.1.0+bbbbbbb"),
            game("q", 4, version="0.2.0+ccccccc"),
        )
    )
    rows = {row["version"]: row for row in result["by_version"]}
    assert list(rows) == ["not recorded", "0.1.0", "0.2.0"]
    assert rows["0.1.0"]["builds"] == rows["0.1.0"]["people"] == rows["0.1.0"]["games"] == 2
    assert (rows["0.1.0"]["solved"], rows["0.1.0"]["given_up"]) == (1, 1)


@pytest.mark.skipif(not (WEB / "node_modules").exists(), reason="needs npm ci in web/")
def test_the_rehearsed_trial_is_counted_as_planned(tmp_path: Path) -> None:
    files, expected = play_the_trial(tmp_path)
    exports = load_exports(files, by_folder=True)
    result = count_returns(exports, merge_games(exports), invited=len(TESTERS))
    assert found_counts(result) == expected
    names = [tester.name for tester in TESTERS]
    assert not any(name in "\n".join(to_markdown(result)) for name in names)
