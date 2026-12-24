"""From the record files of real players to a report on the player models.

    uv run python -m sudoku_ml.player_report records/*.json

The files are the ones players download from the game's Records page. The report answers:
- Which model predicts these players best, and is its lead more than chance?
- What do the parameters look like when learned from them, next to the hand-picked ones that the
  game starts from?
- Do their times and pauses look the way the game assumes?
- Did the game keep its word: the chance of success it aimed for, and the time it forecast?

It is written to records/report/: report.md to read, report.json with every number and the
learned parameters in the format of web/src/predict/parameters.ts.

RECORDS OF REAL PEOPLE MUST NOT ENTER THIS REPOSITORY. Git ignores ml/records/, so keep both the
files and the report there. The report names no player and no file.
"""

import argparse
import hashlib
import json
from collections import Counter
from collections.abc import Callable, Sequence
from pathlib import Path
from statistics import median
from typing import Any

from sudoku_ml.compare import MODELS, compare, format_table, tool_stamp
from sudoku_ml.data import History
from sudoku_ml.event_log import TECHNIQUES, attempts_in_game, histories_of, load_games
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.vote import Vote
from sudoku_ml.pace import (
    ACTIONS,
    Assumptions,
    DigitTime,
    Stretch,
    StuckRates,
    fit_stuck_rates,
    read_pace,
    slowness_of_players,
    spread_of_times,
)
from sudoku_ml.parameters import AsInTheGame, fit_browser_models, starting_models, to_browser

ML = Path(__file__).parents[2]
STUDY_SIZE = ML / "reports" / "study-size.json"


def build_report(
    games: Sequence[dict[str, Any]],
    pace: tuple[Assumptions, list[DigitTime], list[Stretch]],
    folds: int,
    seed: int,
) -> dict[str, Any]:
    histories = histories_of(games)
    if len(histories) < folds:
        raise SystemExit(
            f"The records hold {len(histories)} players, at least {folds} are needed: each player "
            "is predicted by a model that learned only from other players."
        )
    games_each = median(Counter(game["player"] for game in games).values())
    return {
        "data": "game records",
        "players": len(histories),
        "games": len(games),
        "finished_games": sum(finish_time(game) is not None for game in games),
        "median_games_per_player": games_each,
        "attempts": sum(len(history.attempts) for history in histories),
        "simulated_studies_of_this_size": similar_studies(len(histories), games_each),
        "techniques": describe_techniques(histories),
        "models": compare(histories, folds, seed, models=[*MODELS, Vote, *models_of_the_game()]),
        "parameters": {
            "starting": to_browser(starting_models()),
            "fitted": to_browser(fit_browser_models(histories)),
        },
        "pace": measure_pace(*pace),
        "promises": check_promises(games),
        "stamp": tool_stamp("player_report", {"folds": folds, "seed": seed}),
    }


def models_of_the_game() -> list[Callable[[], Predictor]]:
    """The models with the parameters the game starts from. The vote of three picks its puzzles."""
    baseline, markov, bkt, elo = starting_models()
    models = (baseline, markov, bkt, elo, Vote((markov, bkt, elo)))
    return [lambda model=model: AsInTheGame(model) for model in models]  # type: ignore[misc]


def similar_studies(players: int, games: float) -> list[dict[str, Any]]:
    """How simulated studies ended that were as large as this one, or a little smaller."""
    rows = json.loads(STUDY_SIZE.read_text(encoding="utf-8"))["sizes"]
    smaller = [row for row in rows if row["players"] <= players and row["games"] <= games]
    if not smaller:
        return []
    most_players = max(row["players"] for row in smaller)
    most_games = max(row["games"] for row in smaller)
    return [row for row in smaller if (row["players"], row["games"]) == (most_players, most_games)]


def describe_techniques(histories: Sequence[History]) -> list[dict[str, Any]]:
    expected = starting_models().baseline.rates
    rows = []
    for technique in TECHNIQUES:
        of_players = [
            [a.success for a in history.attempts if a.question.technique == technique]
            for history in histories
        ]
        met = [outcomes for outcomes in of_players if outcomes]
        attempts = sum(len(outcomes) for outcomes in met)
        rows.append(
            {
                "technique": technique,
                "attempts": attempts,
                "players": len(met),
                "success_rate": sum(map(sum, met)) / attempts if met else None,
                "first_attempt": sum(outcomes[0] for outcomes in met) / len(met) if met else None,
                "first_attempt_assumed": expected[technique],
            }
        )
    return rows


def measure_pace(
    assumed: Assumptions, times: Sequence[DigitTime], stretches: Sequence[Stretch]
) -> dict[str, Any]:
    slowness = slowness_of_players(times)
    return {
        "digits": len(times),
        "median_slowness": median(slowness.values()) if slowness else None,
        "slowness_assumed": assumed.slowness,
        "spread": spread_of_times(times),
        "spread_assumed": assumed.spread,
        "seconds_of_play": sum(len(stretch.seen) for stretch in stretches),
        "stuck_rates": describe_rates(fit_stuck_rates(stretches, assumed.rates))
        if stretches
        else None,
        "stuck_rates_assumed": describe_rates(assumed.rates),
    }


def describe_rates(rates: StuckRates) -> dict[str, float]:
    flowing, stuck = (dict(zip(ACTIONS, row, strict=True)) for row in rates.actions.tolist())
    getting_stuck, recovering = rates.switching.tolist()
    return {
        **{f"{action}, making progress": rate for action, rate in flowing.items()},
        **{f"{action}, stuck": rate for action, rate in stuck.items()},
        "getting stuck": getting_stuck,
        "recovering": recovering,
        "stuck at the start": float(rates.start),
    }


def finish_time(game: dict[str, Any]) -> int | None:
    """Active time in ms, or None if the puzzle was not solved."""
    return next((event["t"] for event in game["events"] if event["type"] == "complete"), None)


def check_promises(games: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """What the game said before a game, against what happened. None if it never said anything."""
    chances, outcomes = [], []
    for game in games:
        if choice := game.get("choice"):
            hardest = [
                attempt.success
                for attempt in attempts_in_game(game["events"])
                if attempt.question.technique == choice["technique"]
            ]
            chances += [choice["chance"]] * len(hardest)
            outcomes += hardest
    in_range = [
        game["forecast"]["low"] <= time <= game["forecast"]["high"]
        for game in games
        if "forecast" in game and (time := finish_time(game)) is not None
    ]
    return {
        "hardest_technique_attempts": len(outcomes),
        "hardest_technique_chance_expected": mean(chances),
        "hardest_technique_success": mean(outcomes),
        "forecasts": len(in_range),
        "forecasts_in_range": mean(in_range),
    }


def mean(values: Sequence[float]) -> float | None:
    return sum(values) / len(values) if values else None


def to_markdown(report: dict[str, Any]) -> str:
    fitted, starting = report["parameters"]["fitted"], report["parameters"]["starting"]
    pace = report["pace"]
    return "\n".join(
        [
            "# Player models on real records",
            "",
            "This report comes from records of real people. Keep it out of the public repository "
            "unless they agreed to that.",
            "",
            f"{report['players']} players, {report['games']} games "
            f"({report['finished_games']} finished), {report['attempts']} attempts; "
            f"half of the players played at least {report['median_games_per_player']:g} games.",
            "",
            "## Which model predicts these players best?",
            "",
            verdict(report["models"]),
            "",
            format_table(report["models"]),
            "",
            "“Starting parameters” are the hand-picked ones in the game; the other rows learned "
            "from the other players.",
            "",
            *describe_studies(report["simulated_studies_of_this_size"]),
            "",
            "## What the players did with each technique",
            "",
            "| Technique | Attempts | Players | Success | First attempt | Assumed in the game |",
            "|---|---|---|---|---|---|",
            *(
                f"| {row['technique']} | {row['attempts']} | {row['players']} "
                f"| {percent(row['success_rate'])} | {percent(row['first_attempt'])} "
                f"| {percent(row['first_attempt_assumed'])} |"
                for row in report["techniques"]
            ),
            "",
            "## Learned parameters, with the hand-picked ones in brackets",
            "",
            "| Technique | BKT known | learn | slip | guess | Elo difficulty |",
            "|---|---|---|---|---|---|",
            *(
                f"| {technique} | "
                + " | ".join(
                    beside(fitted["bkt"]["techniques"][technique][name], assumed)
                    for name, assumed in starting["bkt"]["techniques"][technique].items()
                )
                + " | "
                + beside(
                    fitted["elo"]["difficulty"][technique],
                    starting["elo"]["difficulty"][technique],
                )
                + " |"
                for technique in TECHNIQUES
                if technique in fitted["bkt"]["techniques"]
            ),
            "",
            f"Elo step {beside(fitted['elo']['step'], starting['elo']['step'])}, "
            f"decay {beside(fitted['elo']['decay'], starting['elo']['decay'])}. "
            "A technique with few attempts has uncertain numbers.",
            "",
            "## Times and pauses",
            "",
            f"From {pace['digits']} digits and {pace['seconds_of_play']} seconds of play:",
            "",
            "| | In the records | Assumed in the game |",
            "|---|---|---|",
            f"| How many times slower than practiced players (median player) "
            f"| {number(pace['median_slowness'])} | {number(pace['slowness_assumed'])} |",
            f"| Spread of the time per digit | {number(pace['spread'])} "
            f"| {number(pace['spread_assumed'])} |",
            *(
                f"| {name[0].upper() + name[1:]} "
                f"| {number((pace['stuck_rates'] or {}).get(name))} | {number(assumed)} |"
                for name, assumed in pace["stuck_rates_assumed"].items()
            ),
            "",
            "Rates are per move length of the player. The two states are found without being "
            "told when anyone was stuck: check that the second really places fewer digits.",
            "",
            "## Did the game keep its word?",
            "",
            *describe_promises(report["promises"]),
            "",
            f"Tool stamp: `{json.dumps(report['stamp'])}`",
            "",
        ]
    )


def verdict(models: Sequence[dict[str, Any]]) -> str:
    best = min(models, key=lambda row: row["log_loss"])["model"]
    close = [
        row["model"]
        for row in models
        if row["log_loss_vs_best"] is not None and row["log_loss_vs_best"]["low"] <= 0
    ]
    if not close:
        return f"**{best}.** Its lead over every other model is more than chance would explain."
    return (
        f"**No clear answer.** {best} has the lowest log loss, but these are too close to call: "
        f"{', '.join(close)}."
    )


def describe_studies(rows: Sequence[dict[str, Any]]) -> list[str]:
    if not rows:
        return ["No simulated study was this small, so do not expect a clear answer."]
    first = rows[0]
    return [
        f"How far to trust that: this is how {first['right'] + first['wrong'] + first['open']} "
        f"simulated studies of each kind ended, with {first['players']} players and "
        f"{first['games']} games each (reports/study-size.json).",
        "",
        "| The players follow | The right model won clearly | A wrong one did | Open |",
        "|---|---|---|---|",
        *(f"| {row['world']} | {row['right']} | {row['wrong']} | {row['open']} |" for row in rows),
        "",
        "Real players may differ less clearly from one model to the next than simulated ones.",
    ]


def describe_promises(promises: dict[str, Any]) -> list[str]:
    lines = []
    if promises["hardest_technique_attempts"]:
        lines.append(
            "- Puzzles picked for the player: on the technique expected to be hardest, success was "
            f"expected in {percent(promises['hardest_technique_chance_expected'])} and came in "
            f"{percent(promises['hardest_technique_success'])} of "
            f"{promises['hardest_technique_attempts']} attempts."
        )
    if promises["forecasts"]:
        lines.append(
            f"- Time forecast: {percent(promises['forecasts_in_range'])} of "
            f"{promises['forecasts']} finished games ended within the range; the aim is 80%."
        )
    return lines or ["No puzzle was picked for a player, and no time was forecast."]


def percent(share: float | None) -> str:
    return "none" if share is None else f"{100 * share:.0f}%"


def number(value: float | None) -> str:
    return "none" if value is None else f"{value:.2f}"


def beside(fitted: float, assumed: float) -> str:
    return f"{fitted:.2f} ({assumed:.2f})"


def main() -> None:
    parser = argparse.ArgumentParser(description="Measures the player models on real records.")
    parser.add_argument("files", type=Path, nargs="+", help="files downloaded from the game")
    parser.add_argument("--output", type=Path, default=ML / "records" / "report")
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--seed", type=int, default=0)
    options = parser.parse_args()

    games = load_games(options.files)
    report = {
        **build_report(games, read_pace(games), options.folds, options.seed),
        "files_md5": sorted(
            hashlib.md5(path.read_bytes(), usedforsecurity=False).hexdigest()
            for path in options.files
        ),
    }
    text = to_markdown(report)
    print(text)
    options.output.mkdir(parents=True, exist_ok=True)
    (options.output / "report.md").write_text(text, encoding="utf-8")
    (options.output / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Written to {options.output}")


if __name__ == "__main__":
    main()
