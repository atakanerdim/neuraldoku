"""Simulated players. This is NOT real player data.

The aim is not to imitate people but to test the measuring tool and the models on data with a
known answer. Each world follows one model's assumption exactly; all parameters are hand-picked.
"""

import random
from collections.abc import Callable
from dataclasses import dataclass

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.models.bkt import SkillParameters
from sudoku_ml.models.elo import sigmoid


@dataclass(frozen=True)
class SimulatedPlayer:
    history: History
    true_chances: list[float]
    """The true probability each outcome was drawn from. In real life we cannot know it."""


Play = Callable[[str], tuple[float, Callable[[bool], None]]]
"""A player: for a technique, gives the true chance of success and a function to call once the
outcome is known."""

World = Callable[[random.Random], Play]
"""Creates a new player."""

MARKOV_RATES = {
    # technique: (first attempt, after a failure, after a success)
    "hidden-single": (0.85, 0.60, 0.95),
    "naked-single": (0.70, 0.45, 0.88),
    "naked-pair": (0.50, 0.30, 0.75),
    "x-wing": (0.25, 0.15, 0.60),
}

BKT_SKILLS = {
    "hidden-single": SkillParameters(known=0.80, learn=0.20, slip=0.05, guess=0.40),
    "naked-single": SkillParameters(known=0.50, learn=0.10, slip=0.08, guess=0.30),
    "naked-pair": SkillParameters(known=0.25, learn=0.06, slip=0.12, guess=0.20),
    "x-wing": SkillParameters(known=0.05, learn=0.03, slip=0.15, guess=0.10),
}

ELO_DIFFICULTY = {"hidden-single": -2.0, "naked-single": -1.0, "naked-pair": 0.5, "x-wing": 1.5}
ELO_LEARNING = 0.02

TECHNIQUES = tuple(BKT_SKILLS)


def markov_world(rng: random.Random) -> Play:
    last: dict[str, bool] = {}

    def play(technique: str) -> tuple[float, Callable[[bool], None]]:
        first, after_failure, after_success = MARKOV_RATES[technique]
        chance = first
        if technique in last:
            chance = after_success if last[technique] else after_failure
        return chance, lambda success: last.update({technique: success})

    return play


def bkt_world(rng: random.Random) -> Play:
    knows = {technique: rng.random() < skill.known for technique, skill in BKT_SKILLS.items()}

    def play(technique: str) -> tuple[float, Callable[[bool], None]]:
        skill = BKT_SKILLS[technique]

        def practice(success: bool) -> None:
            if not knows[technique]:
                knows[technique] = rng.random() < skill.learn

        return (1 - skill.slip if knows[technique] else skill.guess), practice

    return play


def elo_world(rng: random.Random) -> Play:
    ability = rng.gauss(0, 1)
    skill = {technique: ability + rng.gauss(0, 0.5) for technique in ELO_DIFFICULTY}

    def play(technique: str) -> tuple[float, Callable[[bool], None]]:
        def practice(success: bool) -> None:
            skill[technique] += ELO_LEARNING

        return sigmoid(skill[technique] - ELO_DIFFICULTY[technique]), practice

    return play


WORLDS: dict[str, World] = {"markov": markov_world, "bkt": bkt_world, "elo": elo_world}


def simulate(world: World, players: int, attempts: int, seed: int) -> list[SimulatedPlayer]:
    rng = random.Random(seed)
    result = []
    for number in range(players):
        play = world(rng)
        history: list[Attempt] = []
        chances: list[float] = []
        for _ in range(attempts):
            technique = rng.choice(TECHNIQUES)
            chance, learn_outcome = play(technique)
            success = rng.random() < chance
            learn_outcome(success)
            history.append(Attempt(Question(technique), success))
            chances.append(chance)
        result.append(SimulatedPlayer(History(f"sim-{number}", tuple(history)), chances))
    return result
