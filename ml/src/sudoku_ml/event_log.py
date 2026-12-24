"""Turns the event log exported by the game into the attempts the models read.

Format definition: web/src/game/events.ts. Shared sample file: shared/event-log-sample.json.
web/src/predict/attempts.ts does the same in the browser; shared/counting-rules-sample.json holds
the cases that both are tested on.

A cell counts at most once per game, and the first event decides:
- If the first digit placed is right it is a success, otherwise a failure. Later corrections do
  not count, because by then the player may know that the first digit was wrong.
- A hint taken before any digit is a failure: the player did not solve the cell unaided. How far
  the hint was opened (its `reveal` events; without `stage`, all of it) does not change that yet.
- Cells whose technique the engine does not know (technique = null) are skipped.
Cells where the player got stuck and never tried are not in the log, so they are not here either.
"""

import json
from collections import defaultdict
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from sudoku_ml.data import Attempt, History, Question

SCHEMA = 1

# Easiest first; same order as TECHNIQUES in web/src/engine/techniques.ts.
TECHNIQUES = (
    "hidden-single",
    "naked-single",
    "locked-candidates",
    "naked-pair",
    "hidden-pair",
    "naked-triple",
    "hidden-triple",
    "x-wing",
    "xy-wing",
    "swordfish",
)


def load_exports(paths: Iterable[Path], by_folder: bool = False) -> list[dict[str, Any]]:
    """The files as the game wrote them, the one downloaded first at the front.

    A player id belongs to one browser: a second phone, or the app on the Home Screen next to the
    same site in Safari, has its own. With `by_folder`, all files in one folder are one player's.
    """
    exports = []
    folder_of: dict[str, Path] = {}
    for path in paths:
        export = json.loads(path.read_text(encoding="utf-8"))
        for record in (export, *export["games"]):
            if record["schema"] != SCHEMA:
                raise ValueError(f"{path}: schema {record['schema']}, expected {SCHEMA}.")
        if by_folder:
            for game in export["games"]:
                if folder_of.setdefault(game["player"], path.parent) != path.parent:
                    raise ValueError(f"{path}: its player is also in {folder_of[game['player']]}.")
                game["player"] = str(path.parent)
        exports.append(export)
    return sorted(exports, key=lambda export: export["exportedAt"])


def load_games(paths: Iterable[Path]) -> list[dict[str, Any]]:
    return merge_games(load_exports(paths))


def merge_games(exports: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Every game once, oldest first. `exports`: in the order of `load_exports`.

    A game in two files is taken from the one downloaded later: in the earlier one it may not be
    finished yet. The names of the files do not tell which that is.
    """
    games = {game["id"]: game for export in exports for game in export["games"]}
    # startedAt is always UTC and ISO 8601, so text order is time order.
    return sorted(games.values(), key=lambda game: game["startedAt"])


def histories_of(games: Iterable[dict[str, Any]]) -> list[History]:
    """`games`: oldest first."""
    by_player: defaultdict[str, list[Attempt]] = defaultdict(list)
    for game in games:
        by_player[game["player"]] += attempts_in_game(game["events"])
    return [History(player, tuple(attempts)) for player, attempts in by_player.items() if attempts]


def attempts_in_game(events: Iterable[dict[str, Any]]) -> list[Attempt]:
    attempts = []
    decided: set[int] = set()
    for event in events:
        if event["type"] not in ("place", "hint") or event["cell"] in decided:
            continue
        decided.add(event["cell"])
        if event["type"] == "hint":
            technique = max(event["techniques"], key=TECHNIQUES.index)
            attempts.append(Attempt(Question(technique), success=False))
        elif event["technique"] is not None:
            attempts.append(Attempt(Question(event["technique"]), event["correct"]))
    return attempts
