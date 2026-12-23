"""Baseline: knows nothing about the player, only the technique's average success.

A model that cannot beat this has learned nothing useful about the player.
"""

from collections import Counter
from collections.abc import Sequence

from sudoku_ml.data import Attempt, History, Question


class TechniqueRate:
    name = "Technique average (baseline)"

    def __init__(self) -> None:
        self.overall_rate = 0.5
        self.rates: dict[str, float] = {}

    def fit(self, histories: Sequence[History]) -> None:
        tried: Counter[str] = Counter()
        succeeded: Counter[str] = Counter()
        for history in histories:
            for attempt in history.attempts:
                tried[attempt.question.technique] += 1
                succeeded[attempt.question.technique] += attempt.success

        # One added success and one added failure keep the probability from being exactly 0 or 1.
        self.overall_rate = (succeeded.total() + 1) / (tried.total() + 2)
        self.rates = {t: (succeeded[t] + 1) / (tried[t] + 2) for t in tried}

    def start_player(self) -> "TechniqueRateTracker":
        return TechniqueRateTracker(self)


class TechniqueRateTracker:
    def __init__(self, model: TechniqueRate) -> None:
        self.model = model

    def predict(self, question: Question) -> float:
        return self.model.rates.get(question.technique, self.model.overall_rate)

    def observe(self, attempt: Attempt) -> None:
        """The baseline learns nothing from the player."""
