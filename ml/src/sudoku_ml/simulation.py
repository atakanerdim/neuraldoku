"""Simulated players. This is NOT real player data.

The aim is not to imitate people but to test the measuring tool and the models on data with a
known answer. Each world follows one model's assumption exactly.

What the players share with the game:
- They play whole puzzles of the game (shared/game-moves.json), so they meet the techniques as
  often, and in the same order, as someone who always places the easiest next digit.
- A new player's chance with each technique is what the game expects at the start
  (shared/starting-parameters.json).
Assumptions: every level is played equally often, and all these parameters are hand-picked.

`WORLDS` holds the worlds that belong to one model. `BETWEEN` holds two that belong to none: they
test what a combination of the models is worth.
"""

import json
import random
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.event_log import TECHNIQUES
from sudoku_ml.models.elo import sigmoid
from sudoku_ml.parameters import SHARED, BrowserModels, starting_models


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

STARTING = starting_models()
ABILITY_SPREAD = 1.0
SKILL_SPREAD = 0.5
LEARNING = 0.02
"""What a learning player gains in a technique with every attempt, in log-odds."""


def load_puzzles() -> list[tuple[str, ...]]:
    """The technique of every move, for puzzles of the game; the same number from each level."""
    levels = json.loads((SHARED / "game-moves.json").read_text(encoding="utf-8"))
    return [
        tuple(TECHNIQUES[int(move)] for move in moves)
        for puzzles in levels.values()
        for moves in puzzles
    ]


PUZZLES = load_puzzles()


def markov_world(rng: random.Random, truth: BrowserModels = STARTING) -> Play:
    """The last outcome with a technique sets the chance of the next one."""
    last: dict[str, bool] = {}

    def play(technique: str) -> tuple[float, Callable[[bool], None]]:
        previous = "first"
        if technique in last:
            previous = "success" if last[technique] else "failure"
        chance = truth.markov.rates[technique, previous]  # type: ignore[index]
        return chance, lambda success: last.update({technique: success})

    return play


def bkt_world(rng: random.Random, truth: BrowserModels = STARTING) -> Play:
    """A player knows a technique or not, and may learn it with every attempt."""
    skills = truth.bkt.skills
    knows = {technique: rng.random() < skill.known for technique, skill in skills.items()}

    def play(technique: str) -> tuple[float, Callable[[bool], None]]:
        skill = skills[technique]

        def practice(success: bool) -> None:
            if not knows[technique]:
                knows[technique] = rng.random() < skill.learn

        return (1 - skill.slip if knows[technique] else skill.guess), practice

    return play


def elo_world(rng: random.Random, truth: BrowserModels = STARTING, learning: float = 0.0) -> Play:
    """Players differ in overall ability and in each technique, and stay as they are."""
    ability = rng.gauss(0, ABILITY_SPREAD)
    skill = {technique: ability + rng.gauss(0, SKILL_SPREAD) for technique in TECHNIQUES}

    def play(technique: str) -> tuple[float, Callable[[bool], None]]:
        chance = sigmoid(skill[technique] - truth.elo.difficulty[technique])
        return chance, lambda success: skill.update({technique: skill[technique] + learning})

    return play


def mixed_world(rng: random.Random, truth: BrowserModels = STARTING) -> Play:
    """Each player follows one of the three rules, drawn at random."""
    return rng.choice((markov_world, bkt_world, elo_world))(rng, truth)


def learning_world(rng: random.Random) -> Play:
    """Like the Elo players, but they get a little better with every attempt."""
    return elo_world(rng, learning=LEARNING)


WORLDS: dict[str, World] = {"markov": markov_world, "bkt": bkt_world, "elo": elo_world}
BETWEEN: dict[str, World] = {"mixed": mixed_world, "learning": learning_world}


def simulate(
    world: World,
    players: int,
    games: int | Sequence[int],
    seed: int,
    puzzles: Sequence[Sequence[str]] = PUZZLES,
) -> list[SimulatedPlayer]:
    """`games`: how many each player plays, or one number per player."""
    rng = random.Random(seed)
    result = []
    of_players = [games] * players if isinstance(games, int) else games
    for number, played in zip(range(players), of_players, strict=True):
        play = world(rng)
        history: list[Attempt] = []
        chances: list[float] = []
        for technique in (move for _ in range(played) for move in rng.choice(puzzles)):
            chance, learn_outcome = play(technique)
            success = rng.random() < chance
            learn_outcome(success)
            history.append(Attempt(Question(technique), success))
            chances.append(chance)
        result.append(SimulatedPlayer(History(f"sim-{number}", tuple(history)), chances))
    return result
