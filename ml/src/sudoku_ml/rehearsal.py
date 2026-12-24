"""Rehearses the two-week trial: twelve made-up testers, their files, and the report on them.

    uv run python -m sudoku_ml.rehearsal

The testers do what real ones will do: some play almost every day, some stop, some never send a
file, one sends the same games twice and one changes phones. The app changes twice on the way,
from one that writes no version into its records to a new version in the second week. What the
report should say is known from the plan, so a mistake in counting shows here and not in the trial.

The games are played by the game's own code, so `npm ci` must have run in web/ first.
NOT real player data: nothing here says how people will behave.
"""

import argparse
import json
import random
import subprocess
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from sudoku_ml.coming_back import DAYS, LEVELS, NO_VERSION, OUTCOMES
from sudoku_ml.event_log import TECHNIQUES
from sudoku_ml.models.elo import sigmoid
from sudoku_ml.pace import WEB
from sudoku_ml.parameters import starting_models
from sudoku_ml.player_report import report_on, to_markdown

FIRST_DAY = datetime(2026, 1, 5, 17, tzinfo=UTC)
VERSIONS = ((8, "0.2.0+bbbbbbb"), (2, "0.1.0+aaaaaaa"), (0, None))
"""From which day of the trial on the app has which version, newest first."""


@dataclass(frozen=True)
class Tester:
    name: str
    days: tuple[int, ...]
    """Days of the trial with a game, 0 for the first."""
    sends: tuple[int, ...]
    week_two: str
    """What the report should find: "played", "stopped" or "unknown"."""
    new_phone: int | None = None
    """From this day on they play on another phone, which has a player id of its own."""


ALMOST_DAILY = (0, 1, 2, 4, 5, 6, 7, 9, 10, 12, 13)
TESTERS = (
    Tester("daily-1", ALMOST_DAILY, (13,), "played"),
    Tester("daily-2", ALMOST_DAILY[1:], (14,), "played"),
    Tester("daily-3", (0, 1, 3, 5, 6, 8, 9, 11, 12), (13,), "played"),
    Tester("sends twice", ALMOST_DAILY, (6, 13), "played"),
    Tester("two phones", (0, 1, 2, 3, 5, 6, 8, 11), (13,), "played", new_phone=5),
    Tester("now and then", (0, 3, 9), (13,), "played"),
    # Day 7 of the trial is only their sixth day, so it is not week two yet.
    Tester("starts late", (2, 4, 7, 10), (15,), "played"),
    Tester("stops, sends at the end", (0, 1, 2, 4), (13,), "stopped"),
    Tester("plays on day 7 and stops", (0, 2, 6), (13,), "stopped"),
    Tester("stops, sends early", (0, 1, 3), (5,), "unknown"),
    Tester("stops, sends nothing", (0, 1), (), "unknown"),
    Tester("plays once, sends nothing", (1,), (), "unknown"),
)


def plan_games(tester: Tester, rng: random.Random) -> list[dict[str, Any]]:
    ability = rng.gauss(0, 1)
    difficulty = starting_models().elo.difficulty
    chances = {technique: sigmoid(ability - difficulty[technique]) for technique in TECHNIQUES}
    slowness = rng.uniform(1.2, 3)
    games = []
    for day in tester.days:
        for number in range(rng.choice((1, 1, 2))):
            phone = 2 if tester.new_phone is not None and day >= tester.new_phone else 1
            start = FIRST_DAY + timedelta(days=day, hours=number)
            games.append(
                {
                    "id": f"{tester.name}, day {day}, game {number}",
                    "player": f"{tester.name}, phone {phone}",
                    "startedAt": as_the_game_writes(start),
                    "version": next(version for since, version in VERSIONS if day >= since),
                    "level": rng.choice(LEVELS),
                    "seed": rng.randint(1, 20),
                    "slowness": slowness,
                    "chances": chances,
                    "ending": rng.choices(("solved", "given_up", "no_digit"), (75, 20, 5))[0],
                }
            )
    if tester.week_two == "stopped":
        games[-1]["ending"] = "left_open"
    return [{key: value for key, value in game.items() if value is not None} for game in games]


def as_the_game_writes(time: datetime) -> str:
    return time.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def sending_time(day: int) -> str:
    return as_the_game_writes(FIRST_DAY + timedelta(days=day, hours=4))


def play(plan: Sequence[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """The records by the id of the game."""
    result = subprocess.run(
        ["node", str(WEB / "scripts/play-trial.mjs")],
        input=json.dumps(plan),
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    )
    records = [json.loads(line) for line in result.stdout.splitlines()]
    return {record["id"]: record for record in records}


def send_files(tester: Tester, records: Sequence[dict[str, Any]], folder: Path) -> list[Path]:
    """Writes the tester's files, named as a browser names them, and returns their paths."""
    paths: list[Path] = []
    for day in tester.sends:
        sent_at = sending_time(day)
        by_phone: dict[str, list[dict[str, Any]]] = {}
        for record in records:
            if record["startedAt"] < sent_at:
                by_phone.setdefault(record["player"], []).append(record)
        for games in by_phone.values():
            if day != tester.sends[-1]:
                # They were in the middle of the last game when they sent this file.
                games[-1] = {**games[-1], "events": games[-1]["events"][:3]}
            export = {"schema": 1, "exportedAt": sent_at, "games": games}
            copy = f" ({len(paths)})" if paths else ""
            path = folder / tester.name / f"neuraldoku-records{copy}.json"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(export), encoding="utf-8")
            paths.append(path)
    return paths


def expected_counts(plans: dict[Tester, list[dict[str, Any]]]) -> dict[str, Any]:
    """What the report should say, from the plan alone."""
    games = [
        game
        for tester, of_tester in plans.items()
        for game in of_tester
        if tester.sends and game["startedAt"] < sending_time(tester.sends[-1])
    ]
    weeks = Counter(tester.week_two for tester in plans)
    return {
        "sent_a_file": sum(bool(tester.sends) for tester in plans),
        "week_two": {key: weeks[key] for key in ("played", "stopped", "unknown")},
        "days_played": sorted((len(t.days) for t in plans if t.sends), reverse=True),
        "by_level": {
            level: count_endings([game for game in games if game["level"] == level])
            for level in LEVELS
        },
        "by_version": {
            (version or NO_VERSION).split("+")[0]: count_endings(
                [game for game in games if game.get("version") == version]
            )
            for _, version in reversed(VERSIONS)
        },
    }


def count_endings(games: Sequence[dict[str, Any]]) -> dict[str, int]:
    endings = Counter(game["ending"] for game in games)
    return {"games": len(games), **{outcome: endings[outcome] for outcome in OUTCOMES}}


def found_counts(coming_back: dict[str, Any]) -> dict[str, Any]:
    """The same numbers from the report."""

    def by(key: str, rows: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
        return {row[key]: {name: row[name] for name in ("games", *OUTCOMES)} for row in rows}

    return {
        **{key: coming_back[key] for key in ("sent_a_file", "week_two", "days_played")},
        "by_level": by("level", coming_back["by_level"]),
        "by_version": by("version", coming_back["by_version"]),
    }


def play_the_trial(folder: Path, seed: int = 0) -> tuple[list[Path], dict[str, Any]]:
    """Returns the files the testers sent, and what the report should count in them."""
    rng = random.Random(seed)
    plans = {tester: plan_games(tester, rng) for tester in TESTERS}
    records = play([game for games in plans.values() for game in games])
    files = [
        path
        for tester, games in plans.items()
        for path in send_files(tester, [records[game["id"]] for game in games], folder)
    ]
    # In the order in which a shell lists them: the second download comes before the first.
    return sorted(files), expected_counts(plans)


def main() -> None:
    parser = argparse.ArgumentParser(description="Rehearses the two-week trial.")
    parser.add_argument("--output", type=Path, help="keep the testers' files in this folder")
    parser.add_argument("--seed", type=int, default=0)
    options = parser.parse_args()

    with TemporaryDirectory() as temporary:
        files, expected = play_the_trial(options.output or Path(temporary), options.seed)
        report = report_on(files, by_folder=True, invited=len(TESTERS))
    print(to_markdown(report))
    print(f"REHEARSAL with made-up testers over {DAYS} days, NOT real player data.")
    found = found_counts(report["coming_back"])
    wrong = [key for key in expected if found[key] != expected[key]]
    if wrong:
        raise SystemExit(f"The report miscounted: {', '.join(wrong)}.")
    print("The report counted everything as planned.")


if __name__ == "__main__":
    main()
