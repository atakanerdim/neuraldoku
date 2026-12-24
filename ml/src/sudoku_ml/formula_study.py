"""Should the short formula that beat Elo on school pupils join the vote of the game?

    uv run python -m sudoku_ml.formula_study --output reports/formula.json

The formula is Elo's three numbers plus recent form (models/elo_plus.py). It is tested here on
the same simulated players as the vote (vote_study.py), alone and in the vote, in two versions:
- "learned": every model learns from other players of the same kind. For the formula this is the
  best case, because its weights then suit exactly the kind of player it meets.
- "game": nobody's games are known yet, so every model has the parameters the game starts from, and
  the formula has the weights learned from the pupils (reports/network-lead.json).

It could enter the vote in two ways: in Elo's place, or as a fourth member that takes an eighth of
Elo's say.

The rule was fixed before the first run. The formula enters the vote only if one of the two ways, in
the "game" version and compared with today's vote on all moves of ten games,
1. gains at least 0.001 per move on mixed players, with the whole interval below 0;
2. stays below +0.001 per move on every other kind of player, with the whole interval.

A sixth kind, "moody" players, is a control and does not count for the rule. They are Elo players
who have good and bad spells, over all techniques at once. That is what the formula looks for, so if
it does not help there either, the test could not have found anything.
"""

import argparse
import json
import random
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from itertools import product, repeat
from pathlib import Path
from typing import Any, Literal

import numpy as np

from sudoku_ml.compare import WARNING, format_gap, tool_stamp
from sudoku_ml.data import History
from sudoku_ml.evaluation import (
    PlayerPredictions,
    cross_validate,
    loss_difference,
    loss_on_advanced_moves,
    score,
)
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.bkt import BayesianKnowledgeTracing
from sudoku_ml.models.elo import Elo, sigmoid
from sudoku_ml.models.elo_plus import EloPlus
from sudoku_ml.models.markov import MarkovChain
from sudoku_ml.models.vote import STARTING_WEIGHTS
from sudoku_ml.parameters import AsInTheGame, starting_models
from sudoku_ml.real_students import loss_between
from sudoku_ml.simulation import (
    ABILITY_SPREAD,
    BETWEEN,
    SKILL_SPREAD,
    STARTING,
    WORLDS,
    Play,
    World,
    simulate,
)

PUPIL_REPORT = Path(__file__).parents[2] / "reports" / "network-lead.json"

SPELL = 0.9
"""How much of a good or bad spell is left one move later: it fades to a third in ten moves."""
SPELL_SPREAD = 1.0
"""In log-odds, as large as the differences between players."""

type Version = Literal["learned", "game"]
VERSIONS: tuple[Version, ...] = ("learned", "game")

FORMULA = "Formula"
MARKOV, BKT, ELO = MarkovChain.name, BayesianKnowledgeTracing.name, Elo.name
TODAY = "Vote of today"
IN_PLACE = "Vote, formula in Elo's place"
FOURTH = "Vote, formula as a fourth"
VOTES: dict[str, dict[str, float]] = {
    TODAY: dict(zip((MARKOV, BKT, ELO), STARTING_WEIGHTS, strict=True)),
    IN_PLACE: dict(zip((MARKOV, BKT, FORMULA), STARTING_WEIGHTS, strict=True)),
    FOURTH: {MARKOV: 0.1, BKT: 0.1, ELO: 0.7, FORMULA: 0.1},
}
STAGES = ((1, 50), (51, 150), (151, None))
"""Moves of a player, first and last. A game has about 50."""


def moody_world(rng: random.Random) -> Play:
    """An Elo player whose chances rise and fall together for some moves at a time."""
    ability = rng.gauss(0, ABILITY_SPREAD)
    skill = {t: ability + rng.gauss(0, SKILL_SPREAD) for t in STARTING.elo.difficulty}
    spell = rng.gauss(0, SPELL_SPREAD)

    def play(technique: str) -> tuple[float, Callable[[bool], None]]:
        def move_on(success: bool) -> None:
            nonlocal spell
            # The new part is just large enough to keep the spread the same.
            spell = SPELL * spell + rng.gauss(0, SPELL_SPREAD * (1 - SPELL**2) ** 0.5)

        return sigmoid(skill[technique] + spell - STARTING.elo.difficulty[technique]), move_on

    return play


KINDS: dict[str, World] = {**WORLDS, **BETWEEN, "moody": moody_world}


def formula_of_the_pupils() -> EloPlus:
    """The game's Elo, with the weights that suited the pupils."""
    formula = EloPlus()
    formula.elo = starting_models().elo
    of_pupils = json.loads(PUPIL_REPORT.read_text(encoding="utf-8"))["short_formula"]["weights"]
    formula.weights = np.array([row["mean"] for row in of_pupils])
    return formula


def make(version: Version, name: str) -> Predictor:
    if version == "learned":
        learners: dict[str, Callable[[], Predictor]] = {
            MARKOV: MarkovChain,
            BKT: BayesianKnowledgeTracing,
            ELO: Elo,
            FORMULA: EloPlus,
        }
        return learners[name]()
    _, markov, bkt, elo = starting_models()
    fixed: dict[str, Predictor] = {
        MARKOV: markov,
        BKT: bkt,
        ELO: elo,
        FORMULA: formula_of_the_pupils(),
    }
    return AsInTheGame(fixed[name])


def histories_of(kind: str, settings: Mapping[str, int]) -> list[History]:
    players = simulate(KINDS[kind], settings["players"], settings["games"], settings["seed"])
    return [player.history for player in players]


def ask(kind: str, version: Version, name: str, settings: Mapping[str, int]) -> PlayerPredictions:
    histories = histories_of(kind, settings)
    return cross_validate(
        lambda: make(version, name), histories, settings["folds"], settings["seed"]
    )


def hold_vote(
    members: Mapping[str, PlayerPredictions],
    weights: Mapping[str, float],
    histories: Sequence[History],
) -> PlayerPredictions:
    """The weighted vote of models/vote.py, from what its members said."""
    votes = []
    for i, history in enumerate(histories):
        said = np.array([members[name][i] for name in weights])
        now = np.array(list(weights.values()))
        of_player = []
        for chances, attempt in zip(said.T, history.attempts, strict=True):
            of_player.append(float(now @ chances))
            earned = now * (chances if attempt.success else 1 - chances)
            now = earned / earned.sum()
        votes.append(of_player)
    return votes


def describe(
    kind: str, members: Mapping[str, PlayerPredictions], settings: Mapping[str, int]
) -> dict[str, Any]:
    histories = histories_of(kind, settings)
    votes = {name: hold_vote(members, weights, histories) for name, weights in VOTES.items()}
    everything = {**members, **votes}

    def gap(ours: str, theirs: str) -> dict[str, float]:
        return asdict(
            loss_difference(everything[ours], everything[theirs], histories, settings["seed"])
        )

    return {
        "log_loss": {
            name: {
                "all_moves": score(of_model, histories).log_loss,
                "advanced_moves": loss_on_advanced_moves(of_model, histories),
                "stages": [loss_between(of_model, histories, *stage) for stage in STAGES],
            }
            for name, of_model in everything.items()
        },
        # Negative: the one with the formula is better.
        "formula_vs_elo": gap(FORMULA, ELO),
        "vs_vote_of_today": {name: gap(name, TODAY) for name in (IN_PLACE, FOURTH)},
    }


def passes(kinds: Mapping[str, Mapping[str, Any]], way: str) -> bool:
    """The rule at the top of this file."""
    gaps = {kind: result["vs_vote_of_today"][way] for kind, result in kinds.items()}
    mixed = gaps["mixed"]
    others = [gap for kind, gap in gaps.items() if kind not in ("mixed", "moody")]
    return (
        mixed["value"] <= -0.001
        and mixed["high"] < 0
        and all(gap["high"] < 0.001 for gap in others)
    )


def study(players: int, games: int, folds: int, seed: int) -> dict[str, Any]:
    settings = {"players": players, "games": games, "folds": folds, "seed": seed}
    names = (BKT, FORMULA, ELO, MARKOV)  # Slowest first.
    jobs = [(kind, version, name) for name, version, kind in product(names, VERSIONS, KINDS)]
    with ProcessPoolExecutor() as pool:
        answers = pool.map(ask, *zip(*jobs, strict=True), repeat(settings))
        said = dict(zip(jobs, answers, strict=True))
        runs = list(product(VERSIONS, KINDS))
        by_run = [{name: said[kind, version, name] for name in names} for version, kind in runs]
        described = pool.map(describe, [kind for _, kind in runs], by_run, repeat(settings))
        found = dict(zip(runs, described, strict=True))
    versions = {v: {kind: found[v, kind] for kind in KINDS} for v in VERSIONS}
    return {
        "data": "simulated",
        "warning": WARNING,
        "stamp": tool_stamp("formula_study", settings),
        "versions": versions,
        "passes_the_rule": {way: passes(versions["game"], way) for way in (IN_PLACE, FOURTH)},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Tests the short formula on simulated players.")
    parser.add_argument("--players", type=int, default=300, help="players of each kind")
    parser.add_argument("--games", type=int, default=10, help="games per simulated player")
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    report = study(options.players, options.games, options.folds, options.seed)
    print(WARNING)
    for version, kinds in report["versions"].items():
        for kind, result in kinds.items():
            print(f"\n{version}, {kind}")
            for name, losses in result["log_loss"].items():
                stages = " ".join(f"{loss:.4f}" for loss in losses["stages"] if loss is not None)
                print(
                    f"{name:<30} {losses['all_moves']:.4f}  advanced "
                    f"{losses['advanced_moves']:.4f}  by stage {stages}"
                )
            print(f"Formula vs Elo: {format_gap(result['formula_vs_elo'])}")
            for way, gap in result["vs_vote_of_today"].items():
                print(f"{way} vs today: {format_gap(gap)}")
    print(f"\nPasses the rule: {json.dumps(report['passes_the_rule'])}")
    if options.output:
        text = json.dumps(report, ensure_ascii=False, indent=2)
        options.output.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
