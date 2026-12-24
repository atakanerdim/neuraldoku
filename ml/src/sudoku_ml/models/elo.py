"""Elo: as in chess, the player meets a technique and the outcome shifts the ratings.

        P(success) = sigmoid(overall ability + skill in the technique - difficulty of the technique)

A surprising outcome moves the ratings a lot, an expected one a little. Steps shrink as
attempts build up: step size = step / (1 + decay * number of attempts).

A player's own ratings can have a smallest step. Without one, a player who changes after thousands
of moves is followed ever more slowly. `fit` does not choose it; in the game it is set by hand.
"""

import math
from collections import defaultdict
from collections.abc import Sequence
from itertools import product

from sudoku_ml.data import Attempt, History, Question

STEPS = (0.2, 0.4, 0.8, 1.6)
DECAYS = (0.02, 0.05, 0.1, 0.3)


class Elo:
    name = "Elo"

    def __init__(self) -> None:
        self.step = 0.4
        self.decay = 0.05
        self.smallest_step = 0.0
        self.difficulty: dict[str, float] = {}
        self.usual_difficulty = 0.0

    def fit(self, histories: Sequence[History]) -> None:
        """Learns the step settings and the technique difficulties from the training players.

        Each setting is scored by the log loss of its predictions on the training players,
        made before seeing the outcome; the setting with the lowest loss is kept.
        """
        settings = list(product(STEPS, DECAYS))
        self.step, self.decay = min(settings, key=lambda s: self.learn_difficulty(histories, *s))
        self.learn_difficulty(histories, self.step, self.decay)

    def learn_difficulty(self, histories: Sequence[History], step: float, decay: float) -> float:
        """Replays all training attempts with the given setting and returns the total log loss."""
        self.step, self.decay = step, decay
        self.difficulty, self.usual_difficulty = {}, 0.0
        seen: defaultdict[str, int] = defaultdict(int)
        loss = 0.0
        for history in histories:
            tracker = self.start_player()
            for attempt in history.attempts:
                technique = attempt.question.technique
                chance = tracker.predict(attempt.question)
                loss -= math.log(chance if attempt.success else 1 - chance)
                # The player moves first, so that both sides move from the same prediction.
                tracker.observe(attempt)
                # If the technique won (the player failed), its difficulty goes up.
                surprise = attempt.success - chance
                change = self.step_size(seen[technique]) * surprise
                self.difficulty[technique] = self.difficulty.get(technique, 0.0) - change
                seen[technique] += 1
        if self.difficulty:
            self.usual_difficulty = sum(self.difficulty.values()) / len(self.difficulty)
        return loss

    def step_size(self, seen: float) -> float:
        return self.step / (1 + self.decay * seen)

    def player_step_size(self, seen: float) -> float:
        return max(self.smallest_step, self.step_size(seen))

    def start_player(self) -> "EloTracker":
        return EloTracker(self)


class EloTracker:
    def __init__(self, model: Elo) -> None:
        self.model = model
        self.ability = 0.0
        self.seen = 0
        self.skill: defaultdict[str, float] = defaultdict(float)
        self.seen_skill: defaultdict[str, int] = defaultdict(int)

    def predict(self, question: Question) -> float:
        technique = question.technique
        difficulty = self.model.difficulty.get(technique, self.model.usual_difficulty)
        return sigmoid(self.ability + self.skill[technique] - difficulty)

    def observe(self, attempt: Attempt) -> None:
        technique = attempt.question.technique
        surprise = attempt.success - self.predict(attempt.question)
        self.ability += self.model.player_step_size(self.seen) * surprise
        step = self.model.player_step_size(self.seen_skill[technique])
        self.skill[technique] += step * surprise
        self.seen += 1
        self.seen_skill[technique] += 1


def sigmoid(x: float) -> float:
    """The result is never exactly 0 or 1, so the log loss never becomes infinite."""
    return 1 / (1 + math.exp(-max(-30.0, min(30.0, x))))
