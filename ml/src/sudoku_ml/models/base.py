"""The one interface of all prediction models: player history in, chance of success out.

Order of use:
1. `fit` learns general parameters from past players.
2. `start_player` opens an empty tracker for a new player.
3. For each attempt, call `predict` first, then `observe`.
"""

from collections.abc import Sequence
from typing import Protocol

from sudoku_ml.data import Attempt, History, Question


class PlayerTracker(Protocol):
    """What is known so far about a single player."""

    def predict(self, question: Question) -> float:
        """The player's chance of getting this move right unaided."""
        ...

    def observe(self, attempt: Attempt) -> None:
        """Learn the outcome of the attempt and update what is known about the player."""
        ...


class Predictor(Protocol):
    @property
    def name(self) -> str: ...

    def fit(self, histories: Sequence[History]) -> None: ...

    def start_player(self) -> PlayerTracker: ...
