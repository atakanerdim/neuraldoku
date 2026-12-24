"""The numbers in README.md and the technical report must match the files in reports/."""

import json
import math
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from sudoku_ml.models.elo import sigmoid

ROOT = Path(__file__).parents[2]
REPORTS = ROOT / "ml" / "reports"


class ReportWithDetails(Path):
    """The technical report, read together with the full text of its sections 4 and 7."""

    def read_text(
        self, encoding: str | None = None, errors: str | None = None, newline: str | None = None
    ) -> str:
        details = self.with_name("technical-report-details.md")
        return "\n".join(
            Path(page).read_text(encoding, errors, newline) for page in (self, details)
        )


TECHNICAL_REPORT = ReportWithDetails(ROOT / "docs" / "technical-report.md")

WORLDS = ("markov", "bkt", "elo")
SAYS_RIGHT = ("says", "right")
PUZZLE_SETS = {
    "easy": "Easy",
    "easy-plus": "Easy+",
    "medium": "Medium",
    "hard": "Hard",
    "expert": "Expert",
    "extreme": "Sudoku-Extreme",
}


def load(name: str) -> dict[str, Any]:
    report: dict[str, Any] = json.loads((REPORTS / name).read_text(encoding="utf-8"))
    return report


def comparison_rows(name: str, measure: str = "log_loss") -> list[str]:
    """The table of log losses in Markdown, the best model of each column in bold."""
    columns = [load(name)["tables"][world] for world in WORLDS]
    # The last row is the true probability, which is not a model.
    best = [min(row[measure] for row in column[:-1]) for column in columns]
    rows = []
    for same_model in zip(*columns, strict=True):
        cells = [
            f"**{row[measure]:.3f}**" if row[measure] == lowest else f"{row[measure]:.3f}"
            for row, lowest in zip(same_model, best, strict=True)
        ]
        rows.append(f"| {same_model[0]['model']} | {' | '.join(cells)} |")
    return rows


def study_size_rows() -> list[str]:
    """In how many of 100 simulated studies the right model won clearly."""
    report = load("study-size.json")
    assert report["stamp"]["settings"]["repeats"] == 100
    right = {(r["games"], r["players"], r["world"]): r["right"] for r in report["sizes"]}
    sizes = dict.fromkeys((games, players) for games, players, _ in right)
    return [
        f"| {players} | {games} | {' | '.join(str(right[games, players, w]) for w in WORLDS)} |"
        for games, players in sizes
    ]


STARTING_OFF = {0.0: "exactly right", 0.3: "slightly off", 1.0: "far off"}


def starting_value_rows() -> list[str]:
    """What becomes of the starting values after a small trial, over all kinds of players."""
    report = load("starting-values.json")
    assert report["stamp"]["settings"]["repeats"] == 100
    rows = []
    for off, label in STARTING_OFF.items():
        for people in (12, 6):
            kinds = [r for r in report["trials"] if (r["off"], r["people"]) == (off, people)]
            assert len(kinds) == 4
            counts = [
                sum(kind[key] for kind in kinds)
                for key in ("learned_better", "pulled_better", "adopted", "adopted_but_worse")
            ]
            means = [
                f"{sum(kind[key] for kind in kinds) / 4:+.4f}".replace("-", "\N{MINUS SIGN}")
                for key in ("learned_mean", "pulled_mean", "rule_mean")
            ]
            rows.append(f"| {label} | {people} | {' | '.join(map(str, [*counts, *means]))} |")
    return rows


def solver_rows() -> list[str]:
    return [
        f"| {row['step']:,} | {percent(row['first_step'])} | {percent(row['last_step'])} |"
        for row in load("solver-early.json")["history"]
    ]


def score_rows() -> list[str]:
    """Some of the scores in the report, weakest first."""
    names = {
        "how often no single is left": "How often no single is left",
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


def loop_group(kind: str, picker: str, group: str) -> dict[str, Any]:
    """The results of one kind of simulated player with one picker."""
    results = load("loop.json")["results"]
    [groups] = [r["groups"] for r in results if (r["kind"], r["picker"]) == (kind, picker)]
    found: dict[str, Any] = groups[group]
    return found


def loop_rounds(kind: str, picker: str, group: str, games: str) -> dict[str, Any]:
    """The same, over some of their games."""
    rounds: dict[str, Any] = loop_group(kind, picker, group)["games"][games]
    return rounds


def knowledge_rows() -> list[str]:
    """How wrong the game is about steady players before some of their games, in points."""
    rows = []
    for game in ("1", "2", "5", "10", "30"):
        rounds = loop_rounds("steady", "closest", "all", game)
        cells = [
            points(rounds["errorNamed"]),
            f"{100 * rounds['errorUnmet']['value']:.1f}",
            f"{rounds['met']['value']:.1f}",
        ]
        rows.append(f"| {game} | {' | '.join(cells)} |")
    return rows


def picker_rows() -> list[str]:
    """How far the picks for steady players are from the target in games 21 to 30, in points."""
    pickers = [
        ("Nothing: everyone is average", "nothing", "offTarget"),
        ("What the game's model reads from the log", "closest", "offTarget"),
        ("The same log, and how players are spread", "informed", "offTarget"),
        ("The player's true chances", "closest", "bestOffTarget"),
    ]
    rows = []
    for label, picker, metric in pickers:
        cells = [
            f"{100 * loop_rounds('steady', picker, group, '21-30')[metric]['value']:.1f}"
            for group in ("all", "weakest", "middle", "strongest")
        ]
        rows.append(f"| {label} | {' | '.join(cells)} |")
    return rows


def trying_rows() -> list[str]:
    """Steady players with and without the turns that try a new technique."""
    rows = []
    for label, picker in (("Always the closest", "closest"), ("With the turns", "game")):
        cells = [
            f"{loop_rounds('steady', picker, 'all', '30')['met']['value']:.1f}",
            percent(loop_group("steady", picker, "all")["everHard"]["value"]),
            percent(loop_rounds("steady", picker, "all", "1-30")["success"]["value"]),
            f"{100 * loop_rounds('steady', picker, 'all', '21-30')['offTarget']['value']:.1f}",
        ]
        rows.append(f"| {label} | {' | '.join(cells)} |")
    return rows


VOTED_ON = {
    "markov": "Markov",
    "bkt": "BKT",
    "elo": "Elo",
    "mixed": "Mixed",
    "learning": "Learning",
}
VOTERS = ("Markov chain", "Hidden Markov (BKT)", "Elo", "Plain average", "Weighted vote")


def vote_table(moves: str) -> list[str]:
    rows = [
        f"| Players | {' | '.join(VOTERS)} | Vote minus Elo (95% interval) |",
        "|---" * (len(VOTERS) + 2) + "|",
    ]
    for world, label in VOTED_ON.items():
        result = load("vote.json")["worlds"][world]
        losses = [f"{result['log_loss'][name][moves]:.3f}" for name in VOTERS]
        gap = signed(result["vote_against"]["Elo"][moves], 1, ".4f")
        rows.append(f"| {label} | {' | '.join(losses)} | {gap} |")
    return rows


LOOP_KINDS = {"steady": "Steady", "learning": "Learning", "all-or-nothing": "Know it or not"}


def vote_loop_rows() -> list[str]:
    """What the vote changes in the game's loop, in points."""
    rows = []
    for kind, label in LOOP_KINDS.items():
        cells = []
        for metric in ("errorNamed", "offTarget"):
            for picker in ("elo", "closest"):
                value = loop_rounds(kind, picker, "all", "1-30")[metric]["value"]
                cells.append(f"{100 * value:.1f}")
            change = load("loop.json")["voteAgainstElo"][kind]["1-30"][metric]
            cells.append(signed(change, 100, ".2f"))
        rows.append(f"| {label} | {' | '.join(cells)} |")
    return rows


def smallest_step_rows() -> list[str]:
    """What the closest remedy of the long run changes in the game's loop, in points."""
    changes = load("loop.json")["smallestStepAgainstToday"]
    return [
        f"  | {label} | "
        + " | ".join(
            signed(changes[kind]["21-30"][metric], 100, ".2f")
            for metric in ("offTarget", "errorNamed")
        )
        + " |"
        for kind, label in LOOP_KINDS.items()
    ]


def signed(difference: dict[str, float], scale: int, digits: str) -> str:
    value, low, high = (
        f"{scale * difference[key]:+{digits}}".replace("-", "\N{MINUS SIGN}")
        for key in ("value", "low", "high")
    )
    return f"{value} ({low} to {high})"


def pupil_rows() -> list[str]:
    """Log loss on the answers of real pupils, the best model of each column in bold."""
    views = [load("real-students.json")["views"][view]["models"] for view in ("skills", "areas")]
    best = [min(row["log_loss"] for row in view) for view in views]
    rows = []
    for same_model in zip(*views, strict=True):
        cells = [
            f"**{row['log_loss']:.3f}**" if row["log_loss"] == lowest else f"{row['log_loss']:.3f}"
            for row, lowest in zip(same_model, best, strict=True)
        ]
        rows.append(f"| {same_model[0]['model']} | {' | '.join(cells)} |")
    return rows


def fewer_pupils_rows() -> list[str]:
    rows = []
    for row in load("real-students.json")["by_training_pupils"]:
        losses = " | ".join(f"{loss:.3f}" for loss in row["log_loss"].values())
        gap = signed(row["network_vs_elo"], 1, ".4f")
        rows.append(f"| {row['training_pupils']:,} | {losses} | {gap} |")
    return rows


LEAD_STEPS = {
    "Elo": "Elo",
    "Elo, own weights": "Elo's three numbers, each with its own weight",
    "+ last answer": "+ the last answer",
    "+ recent form": "+ recent form",
    "+ counts": "+ how many right and wrong so far",
    "+ order of the exercises": "+ the order of the exercises",
    "+ the network itself": "+ the network itself",
}


def lead_rows() -> list[str]:
    """What Elo gains from each kind of information, and how much of the way to the network."""
    return [
        f"| {LEAD_STEPS[row['step']]} | {row['log_loss']:.4f} | {100 * row['share_of_lead']:.0f}% |"
        for row in load("network-lead.json")["steps"]
    ]


def short_formula_rows() -> list[str]:
    """The short formula next to Elo and the network, by the number of pupils to learn from."""
    of_network = {
        row["training_pupils"]: row["log_loss"]["DKT (GRU)"]
        for row in load("real-students.json")["by_training_pupils"]
    }
    return [
        f"| {row['training_pupils']:,} | {row['log_loss']['Elo']:.3f} "
        f"| {row['log_loss']['Short formula']:.3f} | {of_network[row['training_pupils']]:.3f} "
        f"| {signed(row['short_vs_elo'], 1, '.4f')} |"
        for row in load("network-lead.json")["by_training_pupils"]
    ]


def formula_rows() -> list[str]:
    """The short formula on simulated players, with the parameters the game would have."""
    ways = ("Vote, formula in Elo's place", "Vote, formula as a fourth")
    rows = []
    for kind, label in {**VOTED_ON, "moody": "Moody (control)"}.items():
        result = load("formula.json")["versions"]["game"][kind]
        gaps = [result["formula_vs_elo"], *(result["vs_vote_of_today"][way] for way in ways)]
        rows.append(f"| {label} | {' | '.join(signed(gap, 1, '.4f') for gap in gaps)} |")
    return rows


def remedy_rows() -> list[str]:
    """Ways to keep learning after many games: what they gain after a change, and what they cost."""
    rows = []
    for name, round_ in load("long-run.json")["rounds"].items():
        for remedy, kinds in round_["choosing"].items():
            if remedy == "today":
                continue
            better, rusty = (
                kinds[kind]["windows"]["first 1,000 after"]["error_vs_today"]["value"]
                for kind in ("better", "rusty")
            )
            changes = " | ".join(
                f"{100 * change:+.0f}%".replace("-", "\N{MINUS SIGN}") for change in (better, rusty)
            )
            costs = [
                result["loss_vs_today"]["high"]
                for kind, result in kinds.items()
                if kind not in ("better", "rusty")
            ]
            allowed = "yes" if max(costs) < 0.001 else "no"
            cost = signed(kinds["elo"]["loss_vs_today"], 1, ".4f")
            label = remedy[0].upper() + remedy[1:]
            rows.append(f"| {label} | {name} | {changes} | {cost} | {allowed} |")
    return rows


def points(share: dict[str, float]) -> str:
    return interval({key: 100 * value for key, value in share.items()}, ".1f")


def interval(estimate: dict[str, float], digits: str) -> str:
    value, low, high = (format(estimate[key], digits) for key in ("value", "low", "high"))
    return f"{value} ({low} to {high})"


def percent(share: float) -> str:
    return f"{100 * share:.1f}%"


def parts(page: str) -> dict[str, str]:
    """The text under each heading of a page in docs/."""
    text = (ROOT / "docs" / page).read_text(encoding="utf-8")
    [_, *pieces] = re.split(r"^#+ (.+)$", text, flags=re.MULTILINE)
    return dict(zip(pieces[::2], pieces[1::2], strict=True))


def numbers(text: str) -> set[str]:
    """Every number with its sign and percent sign, without links and references to sections."""
    text = re.sub(r"\]\([^)]*\)|sections? \d+", "", text)
    return set(re.findall(r"[+\N{MINUS SIGN}]?\d+(?:[.,]\d+)*%?", text))


def test_short_answers_match_their_details() -> None:
    """The tests below find a number in either file, so the short answers may add none."""
    report, details = parts("technical-report.md"), parts("technical-report-details.md")
    [_, *shared] = details
    order = list(report)
    results, solver = order.index("4. Results"), order.index("7. The solver network")
    after_results = order.index("5. Does the difficulty rating agree with people?")
    assert shared == order[results:after_results] + order[solver : order.index("8. The lab")]
    for heading in shared:
        short, full = report[heading], details[heading]
        rows = {line for line in short.splitlines() if line.startswith("|")}
        assert rows <= set(full.splitlines()), heading
        assert numbers(short) <= numbers(full), heading
        anchor = re.sub(r"[^\w -]", "", heading.lower()).replace(" ", "-")
        assert f"](technical-report-details.md#{anchor})" in short, heading


@pytest.mark.parametrize("name", ["simulation.json", "simulation-30-players.json"])
def test_comparison_tables_match_the_report(name: str) -> None:
    assert "\n".join(comparison_rows(name)) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_advanced_moves_table_matches_the_report() -> None:
    rows = comparison_rows("simulation.json", "log_loss_advanced_moves")
    assert "\n".join(rows) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_study_size_table_matches_the_report() -> None:
    assert "\n".join(study_size_rows()) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_study_size_text_matches_the_report() -> None:
    sizes = load("study-size.json")["sizes"]
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    [five] = [r for r in sizes if (r["world"], r["players"], r["games"]) == ("bkt", 5, 10)]
    assert f"won clearly in {five['wrong']} of 100 such studies" in text
    most_wrong = max(row["wrong"] for row in sizes if row["players"] >= 20)
    assert f"won clearly in at most {most_wrong} of 100" in text


def test_starting_value_table_matches_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(starting_value_rows()) in text
    worst = {
        people: max(
            row["adopted_but_worse"]
            for row in load("starting-values.json")["trials"]
            if row["people"] == people
        )
        for people in (12, 6)
    }
    assert f"at most {worst[12]} of 100 trials with twelve people and {worst[6]} with six" in (
        " ".join(text.split())
    )


def test_pupil_tables_match_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(pupil_rows()) in text
    assert "\n".join(fewer_pupils_rows()) in text


def test_pupil_text_matches_the_report() -> None:
    report = load("real-students.json")
    by_skill, by_area = report["views"]["skills"], report["views"]["areas"]
    losses = [{r["model"]: r["log_loss"] for r in v["models"]} for v in (by_skill, by_area)]
    steps = [loss["Elo, step sizes of the game"] - loss["Elo"] for loss in losses]
    won = {row["pupils"]: row["right"] for row in report["small_groups"]["sizes"]}
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    for phrase in (
        f"tested on {report['pupils']:,} pupils",
        f"{report['attempts']:,} answers, about {report['attempts'] / report['pupils']:.0f} each",
        f"{100 * report['success_rate']:.0f}% were right",
        f"There are {by_skill['groups']:,}, and a pupil typically meets one only once",
        f"There are {by_area['groups']}, and that is closer",
        f"{-by_area['vote_vs_elo']['value']:.4f} per answer by area and "
        f"{-by_skill['vote_vs_elo']['value']:.4f} by skill",
        f"gains {steps[1]:.4f} by area and {steps[0]:.4f} by skill",
        f"won clearly in {won[5]} of 100 random groups of five pupils, in {won[20]} of 100 groups "
        f"of 20 and in {won[40]} of 100 groups of 40",
    ):
        assert phrase in text, phrase

    # What the text says in words.
    assert by_skill["median_attempts_per_pupil_and_group"] == 1
    assert report["stamp"]["settings"]["repeats"] == 100
    assert report["small_groups"]["right_model"] == "Elo"
    assert all(row["wrong"] == 0 for row in report["small_groups"]["sizes"])
    for view, loss in zip((by_skill, by_area), losses, strict=True):
        assert sorted(loss, key=lambda name: loss[name])[:3] == [
            "DKT (GRU)",
            "Weighted vote",
            "Elo",
        ]
        assert view["vote_vs_elo"]["high"] < 0
        assert loss["Plain average"] > loss["Elo"]
    ten, forty, *more = [row["network_vs_elo"] for row in report["by_training_pupils"]]
    assert ten["low"] > 0 > forty["high"] > max(gap["high"] for gap in more)


def test_lead_tables_match_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(lead_rows()) in text
    assert "\n".join(short_formula_rows()) in text


def test_lead_text_matches_the_report() -> None:
    report = load("network-lead.json")
    steps = {row["step"]: row for row in report["steps"]}
    known = {row["step"]: row for row in report["with_the_question"]}
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())

    def share(after: str, before: str) -> float:
        return float(steps[after]["share_of_lead"] - steps[before]["share_of_lead"])

    def gain(row: dict[str, Any]) -> str:
        return f"{-row['vs_previous']['value']:.4f}"

    def gain_between(stage: dict[str, Any]) -> str:
        return f"{stage['log_loss']['Elo'] - stage['log_loss']['Short formula']:.4f}"

    order, network = "+ order of the exercises", "+ the network itself"
    of_answers = share("+ counts", "Elo, own weights")
    without_question = steps["Elo, own weights"]["log_loss"] - steps["+ counts"]["log_loss"]
    start, ability, skill, ease, form, form_t = (
        row["mean"] for row in report["short_formula"]["weights"]
    )
    after_a_mistake = sigmoid(math.log(0.9 / 0.1) - form - form_t)
    first, second, _ = report["stages"]
    for phrase in (
        f"bring {100 * of_answers:.0f}% of the lead",
        f"brings another {100 * share(order, '+ counts'):.0f}%",
        f"Elo comes to {known['Elo, own weights, and the question']['log_loss']:.4f}",
        f"adds only {gain(known['Question, ' + order])} instead of {gain(steps[order])}",
        f"still add {gain(known['Question, + last answer, form, counts'])} instead of "
        f"{without_question:.4f}",
        f"best formula by {gain(steps[network])}, or by {gain(known['Question, ' + network])} if",
        f"\\sigma({start:.2f} + {ability:.2f}\\,\\text{{ability}} "
        f"+ {skill:.2f}\\,\\text{{skill}}_t "
        f"- {ease:.2f}\\,\\text{{difficulty}}_t + {form:.2f}\\,\\text{{form}} "
        f"+ {form_t:.2f}\\,\\text{{form}}_t)",
        f"said 90% before, it then says {100 * after_a_mistake:.0f}%",
        f"it gains {gain_between(first)} over Elo; on answers 51 to 200 it gains "
        f"{gain_between(second)}",
    ):
        assert phrase in text, phrase

    # What the text says in words, and in its summary.
    ten, *_ = report["by_training_pupils"]
    assert ten["training_pupils"] == 10 and ten["short_vs_elo"]["high"] < 0
    # The same pupils and folds as in the comparison of all models, so the same losses.
    of_all = {
        r["model"]: r["log_loss"] for r in load("real-students.json")["views"]["areas"]["models"]
    }
    assert report["alone"]["Elo"] == pytest.approx(of_all["Elo"])
    assert report["alone"]["Network"] == pytest.approx(of_all["DKT (GRU)"], abs=1e-4)


def test_answers_with_equal_times_match_the_report() -> None:
    report = load("equal-times.json")
    by_answer, together = report["log_loss_by_area"].values()
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    vote = report["vote_minus_elo_equal_times_together"]
    kept = report["vote_minus_elo_with_models_trained_on_the_stored_order"]
    recent = report["recent_answers_add"]["equal times together"]
    ten = report["short_formula_minus_elo_with_ten_pupils"]
    for phrase in (
        f"{100 * report['setup']['share_with_the_time_of_a_neighbour']:.0f}% of the answers have",
        f"by area is gone, {signed(vote['by area'], 1, '.4f')}, and by skill "
        f"{-vote['by skill']['value']:.4f} is left",
        f"{-kept['by area']['value']:.4f} is left by area and nothing by skill",
        f"it is {recent['question known']:.4f} instead of {recent['question unknown']:.4f}",
        f"shrinks from {by_answer['elo'] - by_answer['net']:.4f} to "
        f"{together['elo'] - together['net']:.4f}",
        f"{-report['short_formula_minus_elo_equal_times_together']['value']:.4f} instead of 0.0100",
        f"between {-ten['answer by answer']['worst']:.4f} and "
        f"{-ten['answer by answer']['best']:.4f}",
        f"in {ten['equal times together']['draws_where_formula_wins']} of the "
        f"{ten['draws_of_ten']} draws",
        "bring 18% of the lead instead of 36%, and the order of the exercises 44% instead of 27%",
    ):
        assert phrase in text, phrase

    # The losses are rounded, so the shares follow from them only to a percentage point.
    lead = together["elo"] - together["net"]
    assert (together["own weights"] - together["+counts"]) / lead == pytest.approx(0.18, abs=0.01)
    assert (together["+counts"] - together["+order"]) / lead == pytest.approx(0.44, abs=0.01)
    assert vote["by area"]["low"] < 0 < vote["by area"]["high"]
    assert vote["by skill"]["high"] < 0 and kept["by skill"]["high"] > 0
    assert (
        kept["by area"]["high"] < 0 and report["network_minus_elo_equal_times_together"]["high"] < 0
    )
    # Counted answer by answer, the second reading gives the numbers of this package.
    ours = {row["step"]: row["log_loss"] for row in load("network-lead.json")["steps"]}
    for step, theirs in (("Elo", "elo"), ("+ last answer", "+last"), ("+ counts", "+counts")):
        assert by_answer[theirs] == pytest.approx(ours[step], abs=5e-4)


def test_formula_table_matches_the_report() -> None:
    assert "\n".join(formula_rows()) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_formula_text_matches_the_report() -> None:
    report = load("formula.json")
    place, fourth = "Vote, formula in Elo's place", "Vote, formula as a fourth"
    assert report["passes_the_rule"] == {place: False, fourth: False}
    learned, game = report["versions"]["learned"], report["versions"]["game"]
    # With weights learned on their own kind, the formula beats Elo everywhere, but not in the vote.
    assert all(kind["formula_vs_elo"]["high"] < 0 for kind in learned.values())
    mixed = learned["mixed"]["vs_vote_of_today"]
    assert mixed[place]["low"] < 0 < mixed[place]["high"]
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    assert f"gains only {-mixed[fourth]['value']:.4f} on mixed players" in text
    # The control: the fourth member does help players with good and bad spells.
    assert game["moody"]["vs_vote_of_today"][fourth]["high"] < 0
    assert all(game[kind]["vs_vote_of_today"][fourth]["value"] > -0.0002 for kind in VOTED_ON)
    # The vote of today is the one measured in vote.json, on the same players.
    for kind in VOTED_ON:
        ours = learned[kind]["log_loss"]["Vote of today"]["all_moves"]
        theirs = load("vote.json")["worlds"][kind]["log_loss"]["Weighted vote"]["all_moves"]
        assert ours == pytest.approx(theirs)


def test_remedy_table_matches_the_report() -> None:
    assert "\n".join(remedy_rows()) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_long_run_text_matches_the_report() -> None:
    first, second = load("long-run.json")["rounds"].values()
    assert (first["chosen"], second["chosen"]) == ("recovery 0.1%", "smallest step 0.02")
    for round_ in (first, second):
        assert round_["passes"] == {
            "1 after the change": False,
            "2 costs nothing": True,
            "3 on pupils": True,
        }
    final = second["final"]
    today, ours = (final[name]["better"]["windows"] for name in ("today", second["chosen"]))
    soon, later = "first 1,000 after", "next 1,000"
    rusty = final[second["chosen"]]["rusty"]["windows"][soon]["error_vs_today"]["value"]
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    for phrase in (
        f"is {100 * today[soon]['error']:.1f} points off on advanced moves "
        f"in the next 1,000 moves, up from {100 * today['before']['error']:.1f}",
        f"and still {100 * today[later]['error']:.1f} in the 1,000 after that",
        f"by {-100 * ours[soon]['error_vs_today']['value']:.0f}% for better players and by "
        f"{-100 * rusty:.0f}% for rusty ones",
        f"costs steady players {final[second['chosen']]['elo']['loss_vs_today']['value']:.4f} per",
        f"learn slowly gain {-final[second['chosen']]['learning']['loss_vs_today']['value']:.4f}",
    ):
        assert phrase in text, phrase


def test_solver_table_matches_the_report() -> None:
    assert "\n".join(solver_rows()) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_trained_network_matches_the_report() -> None:
    log, extreme = load("solver-trained.json"), load("solver-trained-extreme.json")
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    rows = {
        row["step"]: f"| {row['step']:,} | {percent(row['first_step'])} "
        f"| {percent(row['last_step'])} |"
        for row in log["history"]
    }
    for step in (2_000, 4_000, 6_000, 10_000, 14_000, 20_000, log["steps_done"]):
        assert rows[step] in text
    assert all(row["last_step"] == 1 for row in log["history"] if row["step"] >= 14_000)
    assert f"trained for {log['hours']:.0f} hours on one {log['device']}" in text
    [state] = [
        row["steps"]
        for row in load("solver-probe-trained.json")["told_apart"]
        if row["reads"] == "inner state"
    ]
    scores = " and ".join(f"{state[step]['value']:.3f} after step {step}" for step in ("1", "16"))
    assert f"its inner state scores {scores}" in text
    assert extreme["puzzles"] == 300
    assert extreme["stamp"]["training_steps"] == log["steps_done"]
    share = f"{100 * extreme['solved']['any_step']:.0f}% of 300"
    assert share in text
    readme = " ".join((ROOT / "README.md").read_text(encoding="utf-8").split())
    assert share in readme
    first = f"{100 * extreme['solved']['first_step']:.0f}%"
    assert f"first answer is right for {first} of them" in text
    assert f"first answer is right for {first} of the 300" in text
    assert f"first answer is right for only {first} of those" in readme
    arena = json.loads((ROOT / "web/src/arena/results.json").read_text(encoding="utf-8"))
    solved = {name: row["network"]["solved"] for name, row in arena["results"].items()}
    assert "solves all of 100 puzzles at every level" in readme
    assert all(count == 100 for name, count in solved.items() if name != "extreme")


def test_arena_table_matches_the_measurement() -> None:
    results = json.loads((ROOT / "web/src/arena/results.json").read_text(encoding="utf-8"))
    assert results["puzzlesPerSet"] == 100
    first = load("solver-versions.json")["sets"]
    rows = []
    for key, solvers in results["results"].items():
        solved = [str(solvers[name]["solved"]) for name in ("search", "techniques", "network")]
        solved.append(f"{100 * first[key]['solved']['versions']['16']['value']:.0f}")
        rows.append(f"| {PUZZLE_SETS[key]} | {' | '.join(solved)} |")
    assert "\n".join(rows) in TECHNICAL_REPORT.read_text(encoding="utf-8")
    extreme = results["results"]["extreme"]["network"]["solved"]
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    assert f"solves {extreme} of 100" in text


def test_share_of_the_full_extreme_set_matches_the_report() -> None:
    mix = load("solver-training-mix.json")
    assert mix["setup"]["from_step"] == load("solver-early.json")["steps_done"]
    share = mix["share_solved_by_step"]["current"]["1250"]["sudoku_extreme"]
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    assert f"84% of 300 puzzles from the full test set, the first {100 * share:.0f}%" in text


def test_longer_training_without_rounds_matches_the_report() -> None:
    report = load("solver-rounds-longer.json")
    shares = report["share_solved_by_update"]
    full, steps_only = shares["full"]["5000"], shares["steps only"]["13000"]
    assert 13_000 / report["setup"]["updates_per_full_update"] == 5_000
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    assert (
        f"solves {100 * full['expert']:.0f} of 100 Expert puzzles, "
        f"without them {100 * steps_only['expert']:.0f};" in text
    )
    extremes = [f"{100 * run['sudoku_extreme']:.0f}%" for run in (full, steps_only)]
    assert f"Sudoku-Extreme it is {' and '.join(extremes)}." in text


def test_harder_training_puzzles_match_the_report() -> None:
    runs = load("solver-training-mix.json")["longer"]["share_solved_by_step"]
    usual, harder = runs["current"], runs["harder"]
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    usual_end, harder_end = usual["5000"], harder["5000"]
    assert (
        f"solve {100 * usual_end['expert']:.0f} of 100 Expert puzzles and the harder ones "
        f"{100 * harder_end['expert']:.0f};" in text
    )
    extreme = {round(100 * end["sudoku_extreme"]) for end in (usual_end, harder_end)}
    assert extreme == {30}
    assert "both reached 30%" in text
    for step in ("2000", "3000", "4000", "5000"):
        assert all(harder[step][name] <= share for name, share in usual[step].items())


def test_human_time_tables_match_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(score_rows()) in text
    assert "\n".join(seconds_rows()) in text


def test_loop_tables_match_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(knowledge_rows()) in text
    assert "\n".join(picker_rows()) in text
    assert "\n".join(trying_rows()) in text


def test_loop_text_matches_the_report() -> None:
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    strongest = loop_rounds("steady", "closest", "strongest", "21-30")
    ever_hard = loop_group("steady", "closest", "all")["everHard"]["value"]
    assert f"{100 * ever_hard:.0f}% ever get a Hard" in text
    assert f"succeed {100 * strongest['success']['value']:.0f}% of the time" in text
    assert f"{100 * strongest['easierThanBest']['value']:.0f}% of their puzzles" in text

    game = loop_rounds("steady", "game", "all", "1-30")
    assert f"About {30 * game['trying']['value']:.1f} of the six turns" in text
    assert f"is right {100 * game['successTrying']['value']:.0f}% of the time" in text

    def off_target(kind: str) -> list[str]:
        rounds = [loop_rounds(kind, p, "all", "21-30") for p in ("closest", "game", "nothing")]
        return [f"{100 * r['offTarget']['value']:.1f}" for r in rounds]

    learning = (
        "{} points off in games 21 to 30, {} with the turns for new techniques, and {} without"
    )
    assert learning.format(*off_target("learning")) in text
    assert "at all: {}, {} and {}.".format(*off_target("all-or-nothing")) in text


def test_smallest_step_in_the_loop_matches_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(smallest_step_rows()) in text
    changes = load("loop.json")["smallestStepAgainstToday"]
    learning = changes["learning"]["21-30"]["offTarget"]
    assert f"land {100 * learning['value']:.1f} points further" in " ".join(text.split())
    remedied, without_a_model = (
        100 * loop_rounds("learning", picker, "all", "21-30")["offTarget"]["value"]
        for picker in ("smallest-step", "nothing")
    )
    assert f"{remedied:.1f} points off, more than the {without_a_model:.1f} without" in " ".join(
        text.split()
    )
    # The rule allowed half a point.
    assert learning["low"] > 0.005
    assert all(
        changes[kind]["21-30"]["offTarget"]["high"] < 0.005 for kind in ("steady", "all-or-nothing")
    )


def test_vote_tables_match_the_report() -> None:
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(vote_table("all_moves")) in text
    assert "\n".join(vote_table("advanced_moves")) in text
    assert "\n".join(vote_loop_rows()) in text


def test_vote_text_matches_the_report() -> None:
    worlds = load("vote.json")["worlds"]
    against = {name: world["vote_against"] for name, world in worlds.items()}
    lost = {
        name: max(world["most_lost_to_elo_by_a_player"][name] for world in worlds.values())
        for name in ("Plain average", "Weighted vote")
    }
    weight = {name: world["mean_weights_after_the_last_game"] for name, world in worlds.items()}
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    for phrase in (
        f"On Elo players it is {against['elo']['Elo']['all_moves']['value']:.4f} behind",
        f"lost more than {lost['Weighted vote']:.2f} to Elo",
        f"a mean weight of {weight['markov']['Markov chain']:.2f} on Markov players and "
        f"{weight['bkt']['Hidden Markov (BKT)']:.2f} on BKT players",
        f"Elo has {weight['elo']['Elo']:.2f} on Elo players",
        f"{against['bkt']['Plain average']['all_moves']['value']:.4f} better on BKT players",
        f"{-against['markov']['Plain average']['all_moves']['value']:.4f} worse on Markov players",
        f"it lost up to {lost['Plain average']:.0f} to Elo on one player",
    ):
        assert phrase in text, phrase


def test_the_vote_passes_its_rule() -> None:
    """The report says so in words; this ties the words to the numbers."""
    against = {name: world["vote_against"] for name, world in load("vote.json")["worlds"].items()}
    for world in ("markov", "bkt", "mixed"):
        assert against[world]["Elo"]["all_moves"]["high"] < 0
    for world in ("elo", "learning"):
        assert against[world]["Elo"]["all_moves"]["high"] < 0.001
    for kind in load("loop.json")["voteAgainstElo"].values():
        assert kind["1-30"]["offTarget"]["high"] < 0.005
    # On mixed players the vote beats every single model, and the plain average.
    assert all(gap["all_moves"]["high"] < 0 for gap in against["mixed"].values())
    # On learning players the plain average is as good, on Markov players a little worse.
    gap = against["learning"]["Plain average"]["all_moves"]
    assert gap["low"] < 0 < gap["high"]
    assert against["markov"]["Plain average"]["all_moves"]["high"] < 0
    # The model that made the players stays ahead.
    for world, right in (("markov", "Markov chain"), ("bkt", "Hidden Markov (BKT)")):
        assert against[world][right]["all_moves"]["low"] > 0


def test_solver_summary_matches_the_report() -> None:
    log = load("solver-early.json")
    last = log["history"][-1]
    minutes = f"{60 * log['hours']:.0f} minutes"
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert f"solves {100 * last['last_step']:.0f}% of" in text
    assert percent(last["first_step"]) in text
    assert minutes in text


def intervention(
    aim: str, changed: str, report: str = "solver-intervention.json"
) -> dict[str, Any]:
    changes = load(report)["changes"]
    [row] = [row for row in changes if (row["aim"], row["changed"]) == (aim, changed)]
    found: dict[str, Any] = row
    return found


def test_intervention_numbers_match_the_report() -> None:
    aims = ("cross out a wrong digit that is possible", "cross out the right digit")
    names = {
        "list": "The digit is crossed out on the list",
        "neither": "Neither the list nor the draft, by the same amount",
        "draft": "The digit's score in the draft, by the same amount",
        "list, draft not held": "The digit is crossed out, and the draft may move along",
    }
    before = [percent(intervention(aim, "list")["chance_before"]) for aim in aims]
    rows = [f"| Nothing | {' | '.join(before)} |"]
    for changed, label in names.items():
        after = [percent(intervention(aim, changed)["chance"]) for aim in aims]
        rows.append(f"| {label} | {' | '.join(after)} |")
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(rows) in text

    text = " ".join(text.split())
    crossed_out = intervention(aims[0], "list")
    assert f"on {load('solver-intervention.json')['stamp']['settings']['puzzles']} new" in text
    assert (
        f"only {percent(crossed_out['read_as_possible'])} of the wrong digits still read as "
        f"possible; before, {percent(crossed_out['read_as_possible_before'])} did"
    ) in text
    not_held = intervention(aims[0], "list, draft not held")
    assert f"by {-not_held['score_moved']:.2f} on average" in text


def test_the_network_does_not_use_its_list() -> None:
    """The report says so in words; this ties the words to the numbers."""
    for aim in ("cross out a wrong digit that is possible", "cross out the right digit"):
        moved = {
            changed: intervention(aim, changed)["chance_moved"]
            for changed in ("list", "neither", "draft")
        }
        assert abs(moved["list"]["value"]) <= abs(moved["neither"]["value"])
        assert moved["draft"]["high"] < 10 * moved["list"]["low"]
    wrong = intervention("cross out a wrong digit that is possible", "list")["chance_moved"]
    assert -0.003 < wrong["low"] < 0 < wrong["high"] < 0.003
    for changed in ("list", "draft"):
        written_in = intervention("write in an impossible digit", changed)
        assert percent(written_in["chance_before"]) == percent(written_in["chance"]) == "0.2%"


def test_intervention_on_the_trained_network_matches_the_report() -> None:
    name = "solver-intervention-trained.json"
    settings = load(name)["stamp"]["settings"]
    assert (settings["puzzles"], settings["draws"], settings["steps"]) == (100, 5, 4)
    aims = ("cross out a wrong digit that is possible", "cross out the right digit")
    names = {
        "list": "The digit is crossed out on the list",
        "neither": "Neither the list nor the draft, by the same amount",
        "draft": "The digit's score in the draft, by the same amount",
        "list, draft not held": "The digit is crossed out, and the draft may move along",
    }
    before = [percent(intervention(aim, "list", name)["chance_before"]) for aim in aims]
    rows = [f"| Nothing | {' | '.join(before)} |"]
    for changed, label in names.items():
        after = [percent(intervention(aim, changed, name)["chance"]) for aim in aims]
        rows.append(f"| {label} | {' | '.join(after)} |")
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(rows) in text

    def points(change: float) -> str:
        return f"{100 * change:+.1f}".replace("-", "\N{MINUS SIGN}")

    text = " ".join(text.split())
    listed, drafted = (intervention(aims[0], changed, name) for changed in ("list", "draft"))
    moved = listed["chance_moved"]
    for phrase in (
        f"{100 * load(name)['untouched']['solved']:.0f}% of which it solves within four steps",
        f"by {points(moved['value'])} points, with a 95% interval from {points(moved['low'])} to "
        f"{points(moved['high'])}.",
        f"as large as the draft's ({points(drafted['chance_moved']['value'])} points)",
        f"from {percent(listed['chance_before'])} to {percent(listed['chance'])}, a difference "
        f"that may be luck; the same change to the draft takes it to {percent(drafted['chance'])}",
    ):
        assert phrase in text
    for aim in aims:  # "only the changes that reach the draft have a clear effect"
        for changed in names:
            reached = intervention(aim, changed, name)["chance_moved"]
            assert (reached["high"] < 0) == ("draft" in changed)
            assert reached["low"] < 0
    new = load("solver-confidence-trained.json")["sets"]["generated"]["knows"]["by_step"][2]
    assert new["step"] == 4  # "after four steps it is almost always 100% sure"
    assert new["says"] > 0.999


def test_limits_of_the_trained_network_match_the_report() -> None:
    trained = load("solver-confidence-trained.json")["sets"]
    for part in ("timed on people", "generated"):
        assert trained[part]["hard"]["solved"]["value"] == 1
    sets = [load("solver-confidence.json")["sets"]["extreme"], trained["extreme"]]
    knows = [part["knows"] for part in sets]
    apart = "lowest_confidence_points_to_wrong_boards"
    spots = "confidence_points_to_right_cells_of_a_wrong_board"
    solved = [round(part["puzzles"] * part["hard"]["solved"]["value"]) for part in sets]
    table = {
        "Boards solved": [
            f"{n} of {part['puzzles']}" for n, part in zip(solved, sets, strict=True)
        ],
        "All empty cells: says": [percent(k["by_step"][-1]["says"]) for k in knows],
        "All empty cells: is right": [percent(k["by_step"][-1]["right"]) for k in knows],
        "Boards it gets wrong: says": [percent(k["on_wrong_boards"]["says"]) for k in knows],
        "Boards it gets wrong: is right": [percent(k["on_wrong_boards"]["right"]) for k in knows],
        "The less confident weakest cell is on the wrong board": [
            percent(k[apart]["value"]) for k in knows
        ],
        "A right cell gets more confidence than a wrong one on the same board": [
            percent(k[spots]["value"]) for k in knows
        ],
    }
    rows = [f"| {label} | {' | '.join(cells)} |" for label, cells in table.items()]
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(rows) in text

    # Every solved board is above 90% in every cell, and no wrong one is even above 50%.
    share = sets[1]["hard"]["solved"]["value"]
    above = {row["above"]: (row["boards"], row["wrong"]) for row in knows[1]["every_cell_above"]}
    assert above[0.5] == above[0.9] == (share, 0)
    wrong = sets[1]["puzzles"] - solved[1]
    unseen = 1 - 0.05 ** (1 / wrong)
    possible = sets[1]["hard"]["points_to_failure"]["possible digits per empty cell"]
    needs_more = sets[1]["hard"]["by_rounds"][-1]
    assert needs_more["rounds"] == "singles are not enough"
    text = " ".join(text.split())
    for phrase in (
        f"it gets {wrong} wrong",
        f"each of the {solved[1]} boards it solves",
        f"each of the {wrong} it gets wrong",
        f"With only {wrong} such boards, up to {100 * unseen:.0f}% of its failures",
        f"For {needs_more['puzzles']} of the {sets[1]['puzzles']} puzzles singles are not enough",
        f"{100 * possible['value']:.0f}% of the time (95% interval {100 * possible['low']:.0f}% to "
        f"{100 * possible['high']:.0f}%)",
    ):
        assert phrase in text


def test_limits_of_the_solver_match_the_report() -> None:
    sets = load("solver-confidence.json")["sets"]
    timed, new = sets["timed on people"], sets["generated"]
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")

    rounds = [
        f"| {a['rounds'].capitalize()} | {a['puzzles']} | {percent(a['solved'])} "
        f"| {a['median_seconds']:.0f} s | {b['puzzles']} | {percent(b['solved'])} |"
        for a, b in zip(timed["hard"]["by_rounds"], new["hard"]["by_rounds"], strict=True)
    ]
    assert "\n".join(rounds) in text

    places: dict[str, Callable[[dict[str, Any]], dict[str, float]]] = {
        "After the first step": lambda knows: knows["by_step"][0],
        "After 16 steps": lambda knows: knows["by_step"][-1],
        "After 16 steps, boards it solves": lambda knows: knows["on_solved_boards"],
        "After 16 steps, boards it gets wrong": lambda knows: knows["on_wrong_boards"],
    }
    rows = []
    for label, pick in places.items():
        cells = [percent(pick(part["knows"])[key]) for part in (timed, new) for key in SAYS_RIGHT]
        rows.append(f"| {label} | {' | '.join(cells)} |")
    assert "\n".join(rows) in text

    text = " ".join(text.split())
    boards, spots = (
        [part["knows"][key]["value"] for part in (timed, new)]
        for key in (
            "lowest_confidence_points_to_wrong_boards",
            "confidence_points_to_right_cells_of_a_wrong_board",
        )
    )
    sure = [part["knows"]["every_cell_above"][1] for part in (timed, new)]
    assert [(row["above"], row["wrong"]) for row in sure] == [(0.8, 0), (0.8, 0)]
    old_failure, new_failure = (part["hard"]["points_to_failure"] for part in (timed, new))
    quarters = timed["hard"]["solved_by_quarter_of_human_time"]
    both = timed["hard"]["failed_and_slow"]
    failed = round(timed["puzzles"] * (1 - timed["hard"]["solved"]["value"]))
    chain, empty = "rounds of singles", "empty cells"
    for phrase in (
        f"the {timed['puzzles']:,} puzzles that people were timed on (section 5), and "
        f"{new['puzzles']:,} new ones",
        f"needs more rounds {100 * old_failure[chain]['value']:.0f}% of the time",
        f"The number of empty cells manages {100 * old_failure[empty]['value']:.0f}%",
        f"as well as the rounds ({100 * new_failure[chain]['value']:.0f}% for both)",
        f"It solves {100 * quarters[0]:.0f}% of the quarter that people were quickest on and "
        f"{100 * quarters[-1]:.0f}% of the slowest quarter",
        f"of the {failed} puzzles it fails, {both['puzzles']} are among the {failed} slowest for "
        f"people; {both['if_unrelated']:.0f} would",
        f"{percent(boards[0])} of the time on the timed puzzles and {percent(boards[1])} on the",
        f"only {100 * sure[0]['boards']:.0f}% and {100 * sure[1]['boards']:.0f}% of the boards",
        f"{100 * spots[0]:.0f}% of the time on the timed puzzles and {100 * spots[1]:.0f}% on the",
    ):
        assert phrase in text
    assert round(new_failure[chain]["value"], 2) == round(new_failure[empty]["value"], 2)


def test_difficulty_numbers_match_the_report() -> None:
    report = load("solver-difficulty.json")
    same, clues = report["same_puzzles"], report["is_it_the_rounds"]
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")

    def two(value: float) -> str:
        return f"{value:.2f}".replace("-", "\N{MINUS SIGN}")

    labels = {
        "rounds of singles": "Rounds of singles",
        "few places to go on": "Few places offer a next digit",
        "line singles": "Line singles",
        "naked singles": "Naked singles",
        "advanced moves": "Advanced moves",
        "empty cells": "Empty cells",
    }
    rows = []
    for name, label in labels.items():
        row = same["measures"][name]
        cells = [two(row[who]["value"]) for who in ("network", "people")]
        cells += [
            two(row["same_rounds"][who]["value"]) if "same_rounds" in row else "\N{EN DASH}"
            for who in ("network", "people")
        ]
        rows.append(f"| {label} | {' | '.join(cells)} |")
    assert "\n".join(rows) in text

    seconds = {
        row["kind"]: f"{row['seconds']['value']:.0f}"
        for row in load("human-times.json")["seconds_per_move"]
    }
    first = {row["kind"]: row["right_after_first_step"]["value"] for row in report["same_moves"]}
    rows = [
        f"| {kind.capitalize()} | {seconds.get(kind, '\N{EN DASH}')} | {percent(share)} |"
        for kind, share in first.items()
    ]
    assert "\n".join(rows) in text

    solved = clues["solved"]
    before, left = f"{clues['rounds_before']:.1f}", f"{clues['rounds_left']:.1f}"
    rows = [
        f"| {label} | {rounds} | {percent(solved[key]['value'])} |"
        for label, rounds, key in (
            ("None", before, "clue: none"),
            ("One that saves no round", before, "clue: saves no round"),
            ("One that saves rounds", left, "clue: saves rounds"),
        )
    ]
    assert "\n".join(rows) in text

    text = " ".join(text.split())
    link = same["network_and_people"]
    alone, both, equal = (
        {key: two(value) for key, value in link[name].items()}
        for name in ("one_version", "all_versions", "all_versions_same_rounds")
    )
    lead = {key: f"{100 * x:.1f}" for key, x in solved["difference of the two clues"].items()}
    for phrase in (
        f"rank correlation of {two(same['agreement_of_half_the_versions_with_the_rest'])}; so all",
        f"correlation of {both['value']} (95% interval {both['low']} to {both['high']})",
        f"gives only {alone['value']}.",
        f"{equal['value']} is left ({equal['low']} to {equal['high']})",
        f"agree there too ({two(same['the_same_at_equal_rounds'])})",
        f"on the {same['measures']['puzzles']:,} puzzles that the engine can solve",
        f"{clues['puzzles']} new puzzles with at least nine rounds",
        f"by {lead['value']} points (95% interval {lead['low']} to {lead['high']})",
    ):
        assert phrase in text


def test_version_numbers_match_the_report() -> None:
    sets = load("solver-versions.json")["sets"]
    drawn_again = load("solver-version-draws.json")["sets"]

    def solved(name: str, way: str, steps: int) -> str:
        assert sets[name]["puzzles"] == 100
        return f"{100 * sets[name]['solved'][way][str(steps)]['value']:.0f}"

    rows = []
    for name, label in PUZZLE_SETS.items():
        ways = [solved(name, way, 128) for way in ("longer", "new drafts", "versions")]
        rows.append(f"| {label} | {solved(name, 'longer', 16)} | {' | '.join(ways)} |")
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(rows) in text

    leads = [
        lead
        for name in PUZZLE_SETS
        if name != "easy"
        for lead in sets[name]["versions_ahead_of"].values()
    ]
    smallest = min(leads, key=lambda lead: lead["value"])
    assert smallest == sets["extreme"]["versions_ahead_of"]["new drafts"]
    assert min(lead["low"] for lead in leads) > 0

    def total(count: Callable[[dict[str, Any]], int]) -> int:
        return sum(count(result) for result in sets.values())

    def same_answer_again(way: str) -> float:
        again = total(lambda s: s["first_attempt_wrong"]["with_the_same_answer"][way])
        return 100 * again / total(lambda s: s["first_attempt_wrong"]["later_attempts"])

    agreement = {name: sets[name]["agreement"] for name in PUZZLE_SETS}
    same_wrong = total(lambda s: s["agreement"]["wrong_pairs_with_the_same_answer"])
    wrong = total(lambda s: s["agreement"]["wrong_pairs"])
    differ = {name: f"{100 * a['pairs_that_differ']:.0f}%" for name, a in agreement.items()}
    vote = {name: f"{100 * a['right_by_vote']['value']:.0f}" for name, a in agreement.items()}
    in_none, *_, in_all = agreement["medium"]["puzzles_by_versions_right"]
    points = {key: 100 * value for key, value in smallest.items()}
    text = " ".join(text.split())
    for phrase in (
        f"is {points['value']:.0f} puzzles (95% interval {points['low']:.0f} to "
        f"{points['high']:.0f})",
        f"exactly that answer {same_answer_again('longer'):.0f}% of the time",
        f"comes back to it {same_answer_again('new drafts'):.0f}% of the time, from another "
        f"version {same_answer_again('versions'):.1f}%",
        f"is solved {100 * agreement['medium']['right_per_version']:.0f}% of the time",
        f"different answers {differ['medium']} of the time; on Easy it is {differ['easy']}, on "
        f"Sudoku-Extreme {differ['extreme']}",
        f"Solved in all eight versions: {in_all} of the 100 Medium puzzles; in none: {in_none}.",
        f"the same in only {100 * same_wrong / wrong:.1f}% of the pairs",
        f"right for {vote['medium']} Medium, {vote['hard']} Hard, {vote['expert']} Expert and "
        f"{vote['extreme']} Sudoku-Extreme puzzles",
    ):
        assert phrase in text, phrase

    versions, one, longer = (
        # A single draw of versions can be lucky, so the summaries give the mean of ten.
        f"about {drawn_again['expert']['mean'][way]:.0f}"
        if (way, steps) == ("versions", 128)
        else solved("expert", way, steps)
        for way, steps in (("versions", 128), ("versions", 16), ("longer", 128))
    )
    assert f"versions solve {versions} of 100 Expert puzzles; one solves {one}" in text
    assert f"about that one solves {longer}." in text


def test_draws_of_versions_match_the_report() -> None:
    sets = load("solver-version-draws.json")["sets"]
    rows = []
    for name, label in PUZZLE_SETS.items():
        cells = []
        for way in ("new drafts", "versions"):
            draws = sets[name]["solved_by_draw"][way]
            assert len(draws) == 10
            low, high = min(draws), max(draws)
            cells += [f"{sum(draws) / 10:.1f}", f"{low} to {high}" if low < high else f"{low}"]
        rows.append(f"| {label} | {' | '.join(cells)} |")
        if name != "easy":
            by_way = sets[name]["solved_by_draw"]
            assert min(by_way["versions"]) > max(by_way["new drafts"])
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(rows) in text
    expert = sets["expert"]["solved_by_draw"]["versions"]
    solved = f"solved {min(expert)} to {max(expert)}"
    text = " ".join(text.split())
    assert f"{solved}, {sum(expert) / 10:.1f} on average" in text
    assert f"{solved} of them, {sum(expert) / 10:.1f} on average" in text


def test_draws_for_the_trained_network_match_the_report() -> None:
    sets = load("solver-version-draws-trained.json")["sets"]
    assert all(sets[name]["solved_at_once"] == 100 for name in PUZZLE_SETS if name != "extreme")
    extreme = sets["extreme"]
    drafts, versions = (extreme["solved_by_draw"][way] for way in ("new drafts", "versions"))
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    for phrase in (
        f"solves {extreme['solved_at_once']} of the 100 Sudoku-Extreme puzzles in its first 16",
        f"raise that to {sum(drafts) / 10:.1f} on average over ten draws, seven new versions to "
        f"{sum(versions) / 10:.1f}",
        f"{sum(drafts) / 10:.1f} on average ({min(drafts)} to {max(drafts)})",
        f"{sum(versions) / 10:.1f} ({min(versions)} to {max(versions)})",
    ):
        assert phrase in text, phrase


def test_probe_numbers_match_the_report() -> None:
    names = {
        "inner state": "Inner state",
        "answer scores": "Only the scores of its answer",
        "clues with the digit, counted on the whole board": (
            "No network: how many clues on the board have the digit"
        ),
        "inner state before training": "Inner state of an untrained network",
        "one round before training, a probe per cell": (
            "Untrained, one round only, with a probe for every cell"
        ),
        "inner state, lists of other puzzles": (
            "Inner state, probe fitted to the lists of other puzzles"
        ),
    }
    report = load("solver-probe.json")
    scores = {row["reads"]: row["steps"] for row in report["told_apart"]}
    rows = [
        f"| {label} | {scores[name]['1']['value']:.3f} | "
        + (f"{scores[name]['16']['value']:.3f} |" if "16" in scores[name] else "\N{EN DASH} |")
        for name, label in names.items()
    ]
    text = TECHNICAL_REPORT.read_text(encoding="utf-8")
    assert "\n".join(rows) in text

    first, text = report["first_step"], " ".join(text.split())
    settings = report["stamp"]["settings"]
    for phrase in (
        f"fitted on {settings['fit_puzzles']} puzzles",
        f"On {settings['test_puzzles']} puzzles",
        f"{percent(first['digits_right'])} of all digits",
        f"would give {percent(first['digits_right_if_all_impossible'])}",
        f"right in {100 * first['cells_right']:.0f}% of the cells",
        f"{percent(first['possible_left_out_if_a_single_rules_it_out'])} of those digits are left "
        f"out, against {percent(first['possible_left_out_otherwise'])} of the others",
    ):
        assert phrase in text

    readme = " ".join((ROOT / "README.md").read_text(encoding="utf-8").split())
    # The README speaks of the network that the app uses, not of the first one.
    scores = {row["reads"]: row["steps"] for row in load("solver-probe-trained.json")["told_apart"]}
    trained, untrained = (
        scores[name]["1"]["value"] for name in ("inner state", "inner state before training")
    )
    assert f"an impossible one {100 * trained:.0f}% of the time" in readme
    assert f"before the training it gets {100 * untrained:.0f}%" in readme


def ablation_runs(design: str) -> list[dict[str, Any]]:
    runs = [run for run in load("solver-ablation.json")["runs"] if run["design"] == design]
    return sorted(runs, key=lambda run: int(run["seed"]))


def test_ablation_table_matches_the_report() -> None:
    names = {
        "full": "Steps and rounds, the full design",
        "steps only": "Steps only",
        "cycles only": "Rounds only",
        "single pass": "Neither: a single pass",
    }
    report = load("solver-ablation.json")
    rows = []
    for row in report["comparison"]:
        design = report["designs"][row["design"]]
        passes = design["thinking_steps"] * design["h_cycles"] * (design["l_cycles"] + 1)
        mean, low, high = (100 * row["solved"][key] for key in ("mean", "low", "high"))
        cells = [
            names[row["design"]],
            str(passes),
            f"{row['updates']:,}",
            f"{mean:.1f}% ({low:.1f} to {high:.1f})",
            percent(row["solved_singles_enough"]["mean"]),
            percent(row["solved_singles_not_enough"]["mean"]),
        ]
        rows.append(f"| {' | '.join(cells)} |")
        assert row["runs"] == 3
        assert abs(row["training_time"] - 1) < 0.005
    assert "\n".join(rows) in TECHNICAL_REPORT.read_text(encoding="utf-8")


def test_ablation_text_matches_the_report() -> None:
    text = " ".join(TECHNICAL_REPORT.read_text(encoding="utf-8").split())
    report = load("solver-ablation.json")
    full, steps_only = ablation_runs("full"), ablation_runs("steps only")
    puzzles = report["stamp"]["settings"]["final_puzzles"]
    assert f"Share of {puzzles:,} new puzzles solved" in text
    assert (
        f"the {puzzles - report['final_puzzles_singles_enough']} where filling in singles" in text
    )

    def on_test_puzzles(run: dict[str, Any], update: int) -> float:
        [share] = [row["last_step"] for row in run["history"] if row["step"] == update]
        return 100 * float(share)

    same_updates = [
        sum(on_test_puzzles(run, 1250) for run in runs) / 3 for runs in (full, steps_only)
    ]
    phrase = (
        "full design solves {:.0f}% of the 400 test puzzles and the one with steps only {:.0f}%"
    )
    assert phrase.format(*same_updates) in text
    assert (
        "solve {:.0f}%, {:.0f}% and {:.0f}% of the 400 test puzzles".format(
            *(on_test_puzzles(run, 1250) for run in full)
        )
        in text
    )

    speed = [run["ms_per_update"] for run in report["runs"]]
    slower = sum(ms["full"] / ms["steps only"] for ms in speed) / len(speed)
    assert f"take {slower:.1f} times as long" in text
    leads = [100 * (a["solved"] - b["solved"]) for a, b in zip(steps_only, full, strict=True)]
    assert f"by {min(leads):.0f} to {max(leads):.0f} points" in text

    single, rounds = (
        [run["solved_after_step"] for run in ablation_runs(name)]
        for name in ("single pass", "cycles only")
    )
    first, last = (sum(run[at] for run in single) / 3 for at in (0, -1))
    assert f"fell from {percent(first)} to {percent(last)}" in text
    ends = [100 * run[-1] for run in rounds]
    assert f"rose to {max(ends):.0f}%, and another fell to {min(ends):.0f}%" in text
