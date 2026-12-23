import json
import re
from pathlib import Path
from typing import Any

import pytest

from sudoku_ml.compare import compare_logs
from sudoku_ml.data import Attempt, Question
from sudoku_ml.event_log import TECHNIQUES, attempts_in_game, load_histories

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
    histories = load_histories([SAMPLE])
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


def export(path: Path, schema: int, *games: tuple[str, str, bool]) -> Path:
    records = [
        {
            "schema": schema,
            "id": i,
            "player": "p",
            "startedAt": start,
            "events": [{"type": "place", "cell": 0, "correct": correct, "technique": "naked-pair"}],
        }
        for i, start, correct in games
    ]
    path.write_text(json.dumps({"schema": schema, "games": records}), encoding="utf-8")
    return path


def test_games_are_merged_once_and_in_time_order(tmp_path: Path) -> None:
    late, early = ("b", "2026-02-01", True), ("a", "2026-01-01", False)
    first = export(tmp_path / "1.json", 1, late)
    second = export(tmp_path / "2.json", 1, late, early)
    (history,) = load_histories([first, second])
    assert [attempt.success for attempt in history.attempts] == [False, True]


def test_unknown_schema_is_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="schema 2"):
        load_histories([export(tmp_path / "1.json", 2, ("a", "2026-01-01", True))])


def test_compare_refuses_too_few_players() -> None:
    with pytest.raises(SystemExit, match="1 players"):
        compare_logs([SAMPLE], folds=5, seed=0)
