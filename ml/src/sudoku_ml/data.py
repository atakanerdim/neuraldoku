"""Data types shared by all prediction models.

Question and answer are kept apart on purpose: a model sees only the `Question` when it
predicts, and learns the outcome (`Attempt.success`) only after giving its prediction.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Question:
    """The move in front of the player. `technique` is the solving technique that cell needs."""

    technique: str


@dataclass(frozen=True)
class Attempt:
    """A move the player made. `success`: did they place the right digit without a hint?"""

    question: Question
    success: bool


@dataclass(frozen=True)
class History:
    """All attempts of one player, in time order."""

    player: str
    attempts: tuple[Attempt, ...]
