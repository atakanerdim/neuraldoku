"""Do people come back to the game? Counted on the records of a trial, for player_report.py.

People who stop playing often send no file, so a share of the files received would look too good.
Everything about people is therefore counted against the number invited, and whoever cannot be
judged is called unknown, not left out.

Each person has their own days: day 1 is the day of their first game, and week two is days 8 to 14.
A day counts if a game was started on it. The records hold no other date, so finishing
yesterday's game is not seen. Days change at midnight UTC.
"""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from datetime import date
from typing import Any

DAYS = 14
WEEK = 7
LEVELS = ("easy", "easy-plus", "medium", "hard", "expert")
"""Same as LEVELS in web/src/engine/difficulty.ts."""
OUTCOMES = ("solved", "given_up", "left_open", "no_digit")
NO_VERSION = "not recorded"


def count_returns(
    exports: Sequence[dict[str, Any]],
    games: Sequence[dict[str, Any]],
    invited: int | None = None,
    start: str = "",
) -> dict[str, Any]:
    """`games`: every game of `exports` once, oldest first.

    `start`: the first day of the trial (YYYY-MM-DD), if someone had played before it. Games before
    that day are left out here.
    """
    games = [game for game in games if game["startedAt"] >= start]
    by_player = group(games, "player")
    people = len(by_player) if invited is None else invited
    if len(by_player) > people:
        raise SystemExit(
            f"The files hold {len(by_player)} players, but only {people} people were invited. "
            "If someone used two devices, sort the files into folders and add --by-folder."
        )

    # Position of a day, 0 for the first: which ones they played, and up to which one we know.
    played: dict[str, set[int]] = {}
    known: dict[str, int] = {}
    for player, of_player in by_player.items():
        first = day_of(of_player[0]["startedAt"])
        days = {(day_of(game["startedAt"]) - first).days for game in of_player}
        played[player] = {day for day in days if day < DAYS}
        # The exports are in time order, so the last one of this player is the latest.
        ids = {game["id"] for game in of_player}
        *_, last = (e for e in exports if any(game["id"] in ids for game in e["games"]))
        known[player] = (day_of(last["exportedAt"]) - first).days

    came_back = [player for player, days in played.items() if max(days) >= WEEK]
    stopped = [p for p in by_player if p not in came_back and known[p] >= DAYS - 1]
    return {
        "invited": invited,
        "sent_a_file": len(by_player),
        "week_two": {
            "played": len(came_back),
            "stopped": len(stopped),
            "unknown": people - len(came_back) - len(stopped),
        },
        "days_played": sorted((len(days) for days in played.values()), reverse=True),
        "by_day": [
            {
                "day": day + 1,
                "played": sum(day in days for days in played.values()),
                "known": sum(until >= day for until in known.values()),
            }
            for day in range(DAYS)
        ],
        "by_level": [
            {"level": level, **count_outcomes(of_level)}
            for level in LEVELS
            if (of_level := [game for game in games if game["puzzle"]["level"] == level])
        ],
        # In the order in which the versions were first played.
        "by_version": [
            {
                "version": version,
                "builds": len({game.get("version") for game in of_version}),
                "people": len(group(of_version, "player")),
                **count_outcomes(of_version),
            }
            for version, of_version in group(
                ({**game, "release": release_of(game)} for game in games), "release"
            ).items()
        ],
    }


def day_of(time: str) -> date:
    return date.fromisoformat(time[:10])


def release_of(game: dict[str, Any]) -> str:
    """ "0.1.0+f4de7e5" is version 0.1.0, built from the code f4de7e5."""
    version: str = game.get("version", NO_VERSION)
    return version.partition("+")[0]


def group(games: Iterable[dict[str, Any]], key: str) -> dict[str, list[dict[str, Any]]]:
    groups: defaultdict[str, list[dict[str, Any]]] = defaultdict(list)
    for game in games:
        groups[game[key]].append(game)
    return dict(groups)


def outcome_of(game: dict[str, Any]) -> str:
    types = {event["type"] for event in game["events"]}
    if "complete" in types:
        return "solved"
    if "place" not in types:
        return "no_digit"
    return "given_up" if "abandon" in types else "left_open"


def count_outcomes(games: Sequence[dict[str, Any]]) -> dict[str, int]:
    outcomes = [outcome_of(game) for game in games]
    return {"games": len(games), **{outcome: outcomes.count(outcome) for outcome in OUTCOMES}}


def to_markdown(result: dict[str, Any]) -> list[str]:
    invited, week_two = result["invited"], result["week_two"]
    people = result["sent_a_file"] if invited is None else invited
    return [
        "## Do they come back?",
        "",
        f"**{week_two['played']} of {people} people played in their second week.** "
        f"{week_two['stopped']} had stopped by then, and {week_two['unknown']} are unknown: they "
        "sent no games, or sent them before their two weeks were over.",
        "",
        "The number of people invited was not given (`--invited`), so people who sent nothing are "
        "missing here, and the result looks better than it is."
        if invited is None
        else f"{result['sent_a_file']} of the {invited} people invited sent games.",
        "",
        f"Days with a new game out of the first {DAYS}, one number per person who sent games: "
        f"{', '.join(map(str, result['days_played'])) or 'none'}.",
        "",
        "| Day | Started a game | People whose file reaches that day |",
        "|---|---|---|",
        *(f"| {row['day']} | {row['played']} | {row['known']} |" for row in result["by_day"]),
        "",
        "Day 1 is the day of a person's own first game. Finishing a game on a later day does not "
        "count as playing that day, because the records do not show it.",
        "",
        "## Which games are given up?",
        "",
        "| Level | Games | Solved | Given up | Left open | No digit placed |",
        "|---|---|---|---|---|---|",
        *(f"| {row['level']} | {outcomes(row)} |" for row in result["by_level"]),
        "",
        "| Version of the app | Builds | People | Games | Solved | Given up | Left open "
        "| No digit placed |",
        "|---|---|---|---|---|---|---|---|",
        *(
            f"| {row['version']} | {row['builds']} | {row['people']} | {outcomes(row)} |"
            for row in result["by_version"]
        ),
        "",
        "Given up: a new game was started before this one was solved. Left open: it could still be "
        "continued when the file was downloaded.",
        "",
    ]


def outcomes(row: dict[str, Any]) -> str:
    return " | ".join(str(row[key]) for key in ("games", *OUTCOMES))
