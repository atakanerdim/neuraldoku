"""Markov chain: the next outcome depends only on the previous one with the same technique.

Three probabilities are kept per technique:
    P(success | first attempt), P(success | after a failure), P(success | after a success)
They are found by counting. The chain's state is the last observed outcome; nothing is hidden.
"""

from collections import Counter
from collections.abc import Sequence
from typing import Literal

from sudoku_ml.data import Attempt, History, Question

Previous = Literal["first", "failure", "success"]


class MarkovChain:
    name = "Markov chain"

    def __init__(self, prior_strength: float = 10.0) -> None:
        # Rare techniques are pulled toward the overall average by this many virtual attempts.
        self.prior_strength = prior_strength
        self.overall: dict[Previous, float] = {"first": 0.5, "failure": 0.5, "success": 0.5}
        self.rates: dict[tuple[str, Previous], float] = {}

    def fit(self, histories: Sequence[History]) -> None:
        tried: Counter[tuple[str, Previous]] = Counter()
        succeeded: Counter[tuple[str, Previous]] = Counter()
        for history in histories:
            last: dict[str, Previous] = {}
            for attempt in history.attempts:
                technique = attempt.question.technique
                key = (technique, last.get(technique, "first"))
                tried[key] += 1
                succeeded[key] += attempt.success
                last[technique] = outcome_state(attempt)

        for previous in self.overall:
            total = sum(n for (_, state), n in tried.items() if state == previous)
            wins = sum(n for (_, state), n in succeeded.items() if state == previous)
            self.overall[previous] = (wins + 1) / (total + 2)

        self.rates = {
            (technique, previous): (
                succeeded[technique, previous] + self.prior_strength * self.overall[previous]
            )
            / (count + self.prior_strength)
            for (technique, previous), count in tried.items()
        }

    def start_player(self) -> "MarkovTracker":
        return MarkovTracker(self)


class MarkovTracker:
    def __init__(self, model: MarkovChain) -> None:
        self.model = model
        self.last: dict[str, Previous] = {}

    def predict(self, question: Question) -> float:
        previous = self.last.get(question.technique, "first")
        return self.model.rates.get((question.technique, previous), self.model.overall[previous])

    def observe(self, attempt: Attempt) -> None:
        self.last[attempt.question.technique] = outcome_state(attempt)


def outcome_state(attempt: Attempt) -> Previous:
    return "success" if attempt.success else "failure"
