import json
import re
from pathlib import Path
from typing import Any

import pytest

from sudoku_ml.data import Attempt, Question
from sudoku_ml.event_log import (
    TECHNIQUES,
    attempts_in_game,
    histories_of,
    load_exports,
    load_games,
    merge_games,
)

REPO = Path(__file__).parents[2]
SAMPLE = REPO / "shared" / "event-log-sample.json"
# Written by hand; web/src/predict/attempts.test.ts reads the same cases.
COUNTING_RULES = json.loads(
    (REPO / "shared" / "counting-rules-sample.json").read_text(encoding="utf-8")
)


def test_technique_order_matches_the_web_engine() -> None:
    source = (REPO / "web/src/engine/techniques.ts").read_text(encoding="utf-8")
    listed = source.split("export const TECHNIQUES", 1)[1].split("];", 1)[0]
    assert tuple(re.findall(r"id: '([a-z-]+)'", listed)) == TECHNIQUES


def test_reads_the_shared_sample() -> None:
    histories = histories_of(load_games([SAMPLE]))
    games = json.loads(SAMPLE.read_text(encoding="utf-8"))["games"]
    assert {h.player for h in histories} == {game["player"] for game in games}
    attempts = [attempt for h in histories for attempt in h.attempts]
    assert {a.question.technique for a in attempts} <= set(TECHNIQUES)
    assert {a.success for a in attempts} == {True, False}


@pytest.mark.parametrize("case", COUNTING_RULES, ids=lambda case: case["name"])
def test_counting_rule(case: dict[str, Any]) -> None:
    assert attempts_in_game(case["events"]) == [
        Attempt(Question(attempt["technique"]), attempt["success"]) for attempt in case["attempts"]
    ]


def export(
    path: Path,
    schema: int,
    *games: tuple[str, str, bool],
    exported: str = "2026-03-01",
    player: str = "p",
) -> Path:
    records = [
        {
            "schema": schema,
            "id": i,
            "player": player,
            "startedAt": start,
            "events": [{"type": "place", "cell": 0, "correct": correct, "technique": "naked-pair"}],
        }
        for i, start, correct in games
    ]
    path.write_text(
        json.dumps({"schema": schema, "exportedAt": exported, "games": records}), encoding="utf-8"
    )
    return path


def test_games_are_merged_once_and_in_time_order(tmp_path: Path) -> None:
    late, early = ("b", "2026-02-01", True), ("a", "2026-01-01", False)
    first = export(tmp_path / "1.json", 1, late)
    second = export(tmp_path / "2.json", 1, late, early)
    (history,) = histories_of(load_games([first, second]))
    assert [attempt.success for attempt in history.attempts] == [False, True]


def test_a_game_sent_twice_is_taken_from_the_later_download(tmp_path: Path) -> None:
    # Browsers call the second download "records (1).json", which sorts before "records.json".
    new = export(tmp_path / "records (1).json", 1, ("a", "2026-01-01", True), exported="2026-01-14")
    old = export(tmp_path / "records.json", 1, ("a", "2026-01-01", False), exported="2026-01-07")
    for order in ([new, old], [old, new]):
        (history,) = histories_of(load_games(order))
        assert [attempt.success for attempt in history.attempts] == [True]


def test_a_folder_can_stand_for_one_person_with_two_phones(tmp_path: Path) -> None:
    (tmp_path / "one").mkdir()
    (tmp_path / "two").mkdir()
    game = ("a", "2026-01-01", True)
    files = [
        export(tmp_path / "one/1.json", 1, game, player="old phone"),
        export(tmp_path / "one/2.json", 1, ("b", *game[1:]), player="new phone"),
        export(tmp_path / "two/1.json", 1, ("c", *game[1:]), player="someone else"),
    ]
    assert len(histories_of(load_games(files))) == 3
    assert len(histories_of(merge_games(load_exports(files, by_folder=True)))) == 2

    misplaced = export(tmp_path / "two/2.json", 1, ("b", *game[1:]), player="new phone")
    with pytest.raises(ValueError, match="also in"):
        load_exports([*files, misplaced], by_folder=True)


def test_records_with_and_without_a_version_load_together() -> None:
    versions = [game.get("version") for game in load_games([SAMPLE])]
    assert versions == [None, "0.1.0+sample"]


def test_unknown_schema_is_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="schema 2"):
        load_games([export(tmp_path / "1.json", 2, ("a", "2026-01-01", True))])
