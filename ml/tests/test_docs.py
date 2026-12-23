"""The numbers in README.md and docs/technical-report.md must match the files in reports/."""

import json
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).parents[2]
REPORTS = ROOT / "ml" / "reports"
TECHNICAL_REPORT = ROOT / "docs" / "technical-report.md"

WORLDS = ("markov", "bkt", "elo")


def load(name: str) -> dict[str, Any]:
    report: dict[str, Any] = json.loads((REPORTS / name).read_text(encoding="utf-8"))
    return report


def comparison_rows(name: str) -> list[str]:
    """The table of log losses in Markdown, the best model of each column in bold."""
    columns = [load(name)["tables"][world] for world in WORLDS]
    # The last row is the true probability, which is not a model.
    best = [min(row["log_loss"] for row in column[:-1]) for column in columns]
    rows = []
    for same_model in zip(*columns, strict=True):
        cells = [
            f"**{row['log_loss']:.3f}**" if row["log_loss"] == lowest else f"{row['log_loss']:.3f}"
            for row, lowest in zip(same_model, best, strict=True)
        ]
        rows.append(f"| {same_model[0]['model']} | {' | '.join(cells)} |")
    return rows


def solver_rows() -> list[str]:
    return [
        f"| {row['step']:,} | {percent(row['first_step'])} | {percent(row['last_step'])} |"
        for row in load("solver-early.json")["history"]
    ]


def score_rows() -> list[str]:
    """Some of the scores in the report, weakest first."""
    names = {
        "number of advanced moves": "Number of moves that need more than a single",
        "level of the hardest technique": "Level of the hardest technique",
        "expected time in the game": "Expected time, from the measured seconds per move",
        "few places to go on": "How few places offer a next digit",
    }
    scores = {row["score"]: row["mean_seconds"] for row in load("human-times.json")["scores"]}
    return [f"| {label} | {interval(scores[name], '.2f')} |" for name, label in names.items()]


def seconds_rows() -> list[str]:
    return [
        f"| {row['kind'].capitalize()} | {interval(row['seconds'], '.0f')} |"
        for row in load("human-times.json")["seconds_per_move"]
    ]


def interval(estimate: dict[str, float], digits: str) -> str:
    value, low, high = (format(estimate[key], digits) for key in ("value", "low", "high"))
    return f"{value} ({low} to {high})"


def percent(share: float) -> str:
    return f"{100 * share:.1f}%"


@pytest.mark.parametrize("name", ["simulation.json", "simulation-30-players.json"])
def test_comparison_tables_match_the_report(name: str) -> None:
    assert "\n".join(comparison_rows(name)) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_solver_table_matches_the_report() -> None:
    assert "\n".join(solver_rows()) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_arena_table_matches_the_measurement() -> None:
    results = json.loads((ROOT / "web/src/arena/results.json").read_text(encoding="utf-8"))
    assert results["puzzlesPerSet"] == 100
    names = {
        "easy": "Easy",
        "easy-plus": "Easy+",
        "medium": "Medium",
        "hard": "Hard",
        "expert": "Expert",
        "extreme": "Sudoku-Extreme",
    }
    rows = []
    for key, solvers in results["results"].items():
        solved = [str(solvers[name]["solved"]) for name in ("search", "techniques", "network")]
        rows.append(f"| {names[key]} | {' | '.join(solved)} |")
    assert "\n".join(rows) in TECHNICAL_REPORT.read_text(encoding="utf-8")
    extreme = results["results"]["extreme"]["network"]["solved"]
    for page in (ROOT / "README.md", TECHNICAL_REPORT):
        text = " ".join(page.read_text(encoding="utf-8").split())
        assert f"solves {extreme} of 100" in text


def test_share_of_the_full_extreme_set_matches_the_report() -> None:
    mix = load("solver-training-mix.json")
    assert mix["setup"]["from_step"] == load("solver-early.json")["steps_done"]
    share = mix["share_solved_by_step"]["current"]["1250"]["sudoku_extreme"]
    for page in (ROOT / "README.md", TECHNICAL_REPORT):
        text = " ".join(page.read_text(encoding="utf-8").split())
        assert f"{100 * share:.0f}% of 300" in text


def test_human_time_tables_match_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(score_rows()) in text
    assert "\n".join(seconds_rows()) in text


def test_solver_summary_matches_the_report() -> None:
    log = load("solver-early.json")
    last = log["history"][-1]
    minutes = f"{60 * log['hours']:.0f} minutes"
    for page in (ROOT / "README.md", TECHNICAL_REPORT):
        text = page.read_text(encoding="utf-8")
        assert f"solves {100 * last['last_step']:.0f}% of" in text
        assert minutes in text
