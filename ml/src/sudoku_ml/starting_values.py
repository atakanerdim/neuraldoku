"""When may the game start from values learned from its players instead of the hand-picked ones?

    uv run python -m sudoku_ml.starting_values --output reports/starting-values.json

A trial with a dozen people is small. Values learned from so few can easily be worse than the
hand-picked ones, so `decide` has two safeguards, and "keep the current values" is its answer
unless the records say otherwise:
1. The learned values are pulled towards the current ones, as if PULL more people had been in the
   trial for whom the current values are exactly right. A technique few people met hardly moves.
2. The pulled values are adopted only if they predict people they were not learned from better
   than the current values do, on all moves, by more than chance would explain (95% interval).

The command tests this on simulated trials. In each one the current values are wrong by a known
amount, and afterwards new players of the same kind show whether the decision was right.
"""

import argparse
import json
import math
import random
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, fields
from itertools import product
from pathlib import Path
from typing import Any

from sudoku_ml.compare import WARNING, tool_stamp
from sudoku_ml.data import History
from sudoku_ml.evaluation import Interval, cross_validate, loss_difference, predict_player
from sudoku_ml.event_log import TECHNIQUES
from sudoku_ml.models.base import PlayerTracker
from sudoku_ml.models.baseline import TechniqueRate
from sudoku_ml.models.bkt import LARGEST_ERROR, BayesianKnowledgeTracing, SkillParameters
from sudoku_ml.models.elo import Elo, sigmoid
from sudoku_ml.models.markov import MarkovChain, Previous, outcome_state
from sudoku_ml.models.vote import Vote
from sudoku_ml.parameters import BrowserModels, fit_browser_models, starting_models
from sudoku_ml.simulation import (
    Play,
    bkt_world,
    elo_world,
    markov_world,
    mixed_world,
    simulate,
)

PULL = 10
"""Chosen on other simulated trials than the ones in the report, from 0, 3, 10 and 30."""

FOLDS = 5


def pull_towards(current: BrowserModels, histories: Sequence[History]) -> BrowserModels:
    """The models learned from `histories`, each value pulled towards its `current` one.

    It counts people, not attempts: a hundred attempts of one person still show one person. The
    step sizes of Elo stay as they are, and so do the values for techniques nobody met.
    """
    learned = BrowserModels(TechniqueRate(), MarkovChain(), BayesianKnowledgeTracing(), Elo())
    learned.baseline.fit(histories)
    learned.markov.fit(histories)
    learned.bkt.fit(histories)
    learned.elo.smallest_step = current.elo.smallest_step
    learned.elo.learn_difficulty(histories, current.elo.step, current.elo.decay)
    met, met_after = people_who_met(histories)

    def pull(new: float, old: float, people: int) -> float:
        return (people * new + PULL * old) / (people + PULL)

    pulled = BrowserModels(TechniqueRate(), MarkovChain(), BayesianKnowledgeTracing(), Elo())
    pulled.baseline.overall_rate = current.baseline.overall_rate
    pulled.baseline.rates = {
        t: pull(learned.baseline.rates.get(t, old), old, met[t])
        for t, old in current.baseline.rates.items()
    }
    pulled.markov.overall = current.markov.overall
    pulled.markov.rates = {
        key: pull(learned.markov.rates.get(key, old), old, met_after[key])
        for key, old in current.markov.rates.items()
    }
    pulled.bkt.overall = current.bkt.overall
    pulled.bkt.skills = {
        t: SkillParameters(
            *(
                pull(getattr(learned.bkt.skills.get(t, old), f.name), getattr(old, f.name), met[t])
                for f in fields(SkillParameters)
            )
        )
        for t, old in current.bkt.skills.items()
    }
    pulled.elo.step, pulled.elo.decay = current.elo.step, current.elo.decay
    pulled.elo.smallest_step = current.elo.smallest_step
    pulled.elo.usual_difficulty = current.elo.usual_difficulty
    pulled.elo.difficulty = {
        t: pull(learned.elo.difficulty.get(t, old), old, met[t])
        for t, old in current.elo.difficulty.items()
    }
    return pulled


def people_who_met(
    histories: Sequence[History],
) -> tuple[Counter[str], Counter[tuple[str, Previous]]]:
    """How many people attempted each technique, and each one after which last outcome."""
    met: Counter[str] = Counter()
    met_after: Counter[tuple[str, Previous]] = Counter()
    for history in histories:
        last: dict[str, Previous] = {}
        seen: set[tuple[str, Previous]] = set()
        for attempt in history.attempts:
            technique = attempt.question.technique
            seen.add((technique, last.get(technique, "first")))
            last[technique] = outcome_state(attempt)
        met.update(last.keys())
        met_after.update(seen)
    return met, met_after


def vote_of(models: BrowserModels) -> Vote:
    """The model that picks the puzzles in the game."""
    return Vote((models.markov, models.bkt, models.elo))


class PulledVote:
    name = "Weighted vote, pulled values"

    def __init__(self, current: BrowserModels) -> None:
        self.current = current
        self.vote = vote_of(current)

    def fit(self, histories: Sequence[History]) -> None:
        self.vote = vote_of(pull_towards(self.current, histories))

    def start_player(self) -> PlayerTracker:
        return self.vote.start_player()


@dataclass(frozen=True)
class Decision:
    adopt: bool
    difference: Interval
    """Log loss per move with the pulled values minus with the current ones, on people the values
    were not learned from. Negative: the pulled values are better."""


def decide(
    histories: Sequence[History], current: BrowserModels, folds: int = FOLDS, seed: int = 0
) -> Decision:
    pulled = cross_validate(lambda: PulledVote(current), histories, folds, seed)
    unchanged = [predict_player(vote_of(current), history) for history in histories]
    difference = loss_difference(pulled, unchanged, histories, seed)
    return Decision(difference.high < 0, difference)


# The simulated trials.

WORLDS: dict[str, Callable[[random.Random, BrowserModels], Play]] = {
    "markov": markov_world,
    "bkt": bkt_world,
    "elo": elo_world,
    "mixed": mixed_world,
}
OFF = (0.0, 0.3, 1.0)
"""How far the current values are from the truth: standard deviation, in log-odds, of what is
added to the difficulty of each technique."""
PEOPLE = (6, 12)
"""Everybody sends their file, or only half of the twelve do."""
GAMES = (3, 15)
"""Fewest and most games of a person in the trial; any number in between is equally likely."""
NEW_PLAYERS = 60
NEW_GAMES = 8


@dataclass(frozen=True)
class Trial:
    world: str
    off: float
    people: int
    seed: int


@dataclass(frozen=True)
class Outcome:
    """What new players would get: log loss per move minus that of the current values."""

    learned: float
    pulled: float
    adopted: bool


def make_harder(models: BrowserModels, by: Mapping[str, float]) -> BrowserModels:
    """The same models in a world where techniques are harder by this much, in log-odds."""
    markov, bkt, elo = MarkovChain(), BayesianKnowledgeTracing(), Elo()
    markov.overall = models.markov.overall
    markov.rates = {
        (technique, previous): shift(rate, -by[technique])
        for (technique, previous), rate in models.markov.rates.items()
    }
    bkt.overall = models.bkt.overall
    bkt.skills = {
        t: SkillParameters(
            known=shift(skill.known, -by[t]),
            learn=skill.learn,
            slip=min(shift(skill.slip, by[t]), LARGEST_ERROR),
            guess=min(shift(skill.guess, -by[t]), LARGEST_ERROR),
        )
        for t, skill in models.bkt.skills.items()
    }
    elo.step, elo.decay = models.elo.step, models.elo.decay
    elo.smallest_step = models.elo.smallest_step
    elo.usual_difficulty = models.elo.usual_difficulty
    elo.difficulty = {t: d + by[t] for t, d in models.elo.difficulty.items()}
    return BrowserModels(models.baseline, markov, bkt, elo)


def shift(chance: float, log_odds: float) -> float:
    return sigmoid(math.log(chance / (1 - chance)) + log_odds)


def run(trial: Trial) -> Outcome:
    current = starting_models()
    rng = random.Random(repr(trial))
    truth = make_harder(current, {t: rng.gauss(0, trial.off) for t in TECHNIQUES})

    def world(rng: random.Random) -> Play:
        return WORLDS[trial.world](rng, truth)

    games = [rng.randint(*GAMES) for _ in range(trial.people)]
    testers = [p.history for p in simulate(world, trial.people, games, rng.getrandbits(32))]
    new = [p.history for p in simulate(world, NEW_PLAYERS, NEW_GAMES, rng.getrandbits(32))]

    unchanged = [predict_player(vote_of(current), history) for history in new]

    def against_current(models: BrowserModels) -> float:
        predictions = [predict_player(vote_of(models), history) for history in new]
        return loss_difference(predictions, unchanged, new, seed=0, resamples=40).value

    return Outcome(
        learned=against_current(fit_browser_models(testers)),
        pulled=against_current(pull_towards(current, testers)),
        adopted=decide(testers, current, seed=trial.seed).adopt,
    )


def summarize(outcomes: Sequence[Outcome]) -> dict[str, Any]:
    n = len(outcomes)
    return {
        "learned_better": sum(o.learned < 0 for o in outcomes),
        "learned_mean": sum(o.learned for o in outcomes) / n,
        "pulled_better": sum(o.pulled < 0 for o in outcomes),
        "pulled_mean": sum(o.pulled for o in outcomes) / n,
        "adopted": sum(o.adopted for o in outcomes),
        "adopted_but_worse": sum(o.adopted and o.pulled >= 0 for o in outcomes),
        "rule_mean": sum(o.pulled for o in outcomes if o.adopted) / n,
    }


def study(repeats: int, workers: int | None = None) -> list[dict[str, Any]]:
    settings = list(product(PEOPLE, OFF, WORLDS))
    trials = [Trial(w, off, n, seed) for n, off, w in settings for seed in range(repeats)]
    with ProcessPoolExecutor(workers) as pool:
        outcomes = list(pool.map(run, trials, chunksize=4))
    return [
        {
            "people": n,
            "off": off,
            "world": world,
            **summarize(outcomes[i * repeats : (i + 1) * repeats]),
        }
        for i, (n, off, world) in enumerate(settings)
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="When may learned starting values be adopted?")
    parser.add_argument("--repeats", type=int, default=100, help="trials per setting")
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    settings = {"repeats": options.repeats, "folds": FOLDS, "pull": PULL, "players": NEW_PLAYERS}
    trials = study(options.repeats)
    report = {
        "data": "simulated",
        "warning": WARNING,
        "stamp": tool_stamp("starting_values", settings),
        "trials": trials,
    }
    print(WARNING)
    for row in trials:
        print(
            f"{row['people']:2} people, off by {row['off']}, {row['world']:6}: better than now: "
            f"learned {row['learned_better']}, pulled {row['pulled_better']}; the rule adopts "
            f"{row['adopted']}, of which {row['adopted_but_worse']} worse; mean change "
            f"{row['learned_mean']:+.4f}, {row['pulled_mean']:+.4f}, {row['rule_mean']:+.4f}"
        )
    if options.output:
        options.output.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
