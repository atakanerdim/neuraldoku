"""Elo plus what it forgets: a sum that people can read, with a learned weight for each clue.

        P(success) = sigmoid(start + sum of weight * clue)

Elo keeps three numbers: ability, skill and difficulty. Its steps shrink, so after a hundred
attempts one more hardly moves them. The clues added here are what it no longer sees by then:
- last answer: was the last attempt right, and the last one with this technique?
- recent form: the same for the last few. Each attempt counts half as much as the one after it.
- counts: how many attempts went right and how many wrong, overall and with this technique.

Right counts as +1, wrong as -1, and "nothing yet" as 0. The weights are found with logistic
regression, on the training players only.
"""

import math
from collections import defaultdict
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.models.elo import Elo, sigmoid

type Numbers = NDArray[np.float64]

CLUES = {
    "Elo": ("ability", "skill", "ease"),
    "last answer": ("last answer", "last answer, same technique"),
    "recent form": ("recent form", "recent form, same technique"),
    "counts": ("right", "wrong", "right, same technique", "wrong, same technique"),
}
"""The groups of clues and the numbers in each. "Ease" is Elo's difficulty with a minus sign."""
NAMES = tuple(name for names in CLUES.values() for name in names)

FADE = 0.5
PULL = 1.0
"""Pulls the weights a little toward 0, so that they stay finite when there is little data."""


class EloPlus:
    def __init__(self, groups: Sequence[str] = ("Elo", "recent form")) -> None:
        self.groups = groups
        self.elo = Elo()
        self.columns = columns_of(groups)
        self.weights = np.zeros(1 + len(self.columns))

    @property
    def name(self) -> str:
        return " + ".join(self.groups)

    def fit(self, histories: Sequence[History]) -> None:
        self.elo.fit(histories)
        clues = np.concatenate([read_clues(self.elo, history) for history in histories])
        self.weights = fit_weights(clues[:, self.columns], outcomes_of(histories))

    def start_player(self) -> "EloPlusTracker":
        return EloPlusTracker(self)


class EloPlusTracker:
    def __init__(self, model: EloPlus) -> None:
        self.model = model
        self.clues = Clues(model.elo)

    def predict(self, question: Question) -> float:
        clues = self.clues.read(question)
        start, *weights = self.model.weights.tolist()
        chosen = (clues[column] for column in self.model.columns)
        return sigmoid(start + sum(w * clue for w, clue in zip(weights, chosen, strict=True)))

    def observe(self, attempt: Attempt) -> None:
        self.clues.observe(attempt)


class Clues:
    """All the clues about one player, before each attempt."""

    def __init__(self, elo: Elo) -> None:
        self.elo = elo.start_player()
        # Under None: with any technique.
        self.last: defaultdict[str | None, int] = defaultdict(int)
        self.form: defaultdict[str | None, float] = defaultdict(float)
        self.count: defaultdict[tuple[str | None, bool], int] = defaultdict(int)

    def read(self, question: Question) -> list[float]:
        """In the order of `NAMES`."""
        technique = question.technique
        model = self.elo.model
        both = (None, technique)
        return [
            self.elo.ability,
            self.elo.skill[technique],
            -model.difficulty.get(technique, model.usual_difficulty),
            *(self.last[which] for which in both),
            *(self.form[which] for which in both),
            # Logarithms: the tenth attempt says more than the hundredth.
            *(math.log1p(self.count[which, right]) for which in both for right in (True, False)),
        ]

    def observe(self, attempt: Attempt) -> None:
        self.elo.observe(attempt)
        result = 1 if attempt.success else -1
        for which in (None, attempt.question.technique):
            self.last[which] = result
            self.form[which] = FADE * self.form[which] + (1 - FADE) * result
            self.count[which, attempt.success] += 1


def columns_of(groups: Sequence[str]) -> list[int]:
    return [NAMES.index(name) for group in groups for name in CLUES[group]]


def read_clues(elo: Elo, history: History) -> Numbers:
    """A row per attempt, with only what was known before it."""
    clues = Clues(elo)
    rows = np.empty((len(history.attempts), len(NAMES)))
    for row, attempt in zip(rows, history.attempts, strict=True):
        row[:] = clues.read(attempt.question)
        clues.observe(attempt)
    return rows


def outcomes_of(histories: Sequence[History]) -> Numbers:
    return np.array([float(a.success) for history in histories for a in history.attempts])


def fit_weights(clues: Numbers, outcomes: Numbers, steps: int = 25) -> Numbers:
    """Logistic regression with Newton's method: the start value, then a weight per column."""
    # Weights are pulled on a common scale, so that the unit of a clue does not matter.
    scale = clues.std(axis=0)
    scale[scale == 0] = 1
    inputs = with_start(clues / scale)
    pull = np.diag([1e-6, *[PULL] * clues.shape[1]])
    weights = np.zeros(inputs.shape[1])
    for _ in range(steps):
        chances = chances_from(weights, clues / scale)
        slope = inputs.T @ (chances - outcomes) + pull @ weights
        curve = inputs.T @ (inputs * (chances * (1 - chances))[:, None]) + pull
        change = np.linalg.solve(curve, slope)
        weights -= change
        if np.abs(change).max() < 1e-6:
            break
    weights[1:] /= scale
    return weights


def chances_from(weights: Numbers, clues: Numbers) -> Numbers:
    logits: Numbers = with_start(clues) @ weights
    chances: Numbers = 1 / (1 + np.exp(-np.clip(logits, -30, 30)))
    return chances


def with_start(clues: Numbers) -> Numbers:
    return np.column_stack([np.ones(len(clues)), clues])
