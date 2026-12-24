"""Weighted vote: several models judge the same player, and each counts as much as it has earned.

    P(success) = sum of weight * P(success) over the members

After every outcome, each weight is multiplied by the chance its model had given to that outcome
(Bayes' rule, if one of the members were the truth). Every player has their own weights.

The vote cannot do much worse than any one of its members, whatever the player is like: over all
of a player's attempts together, its log loss is at most log(1 / starting weight) above that
member's. That holds because the probability it gives to the whole history is the weighted sum of
theirs, and a sum is never smaller than one of its parts.
"""

from collections.abc import Sequence

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.models.base import PlayerTracker, Predictor
from sudoku_ml.models.bkt import BayesianKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain

STARTING_WEIGHTS = (0.1, 0.1, 0.8)
"""Markov chain, BKT, Elo. Chosen by hand: only Elo judges techniques the player has not met, so
the others have to earn their say. The vote can fall behind Elo by log(1 / 0.8) = 0.22 at most."""


class Vote:
    name = "Weighted vote"

    def __init__(
        self,
        members: Sequence[Predictor] | None = None,
        weights: Sequence[float] = STARTING_WEIGHTS,
    ) -> None:
        self.members = members or (MarkovChain(), BayesianKnowledgeTracing(), Elo())
        self.weights = weights

    def fit(self, histories: Sequence[History]) -> None:
        for member in self.members:
            member.fit(histories)

    def start_player(self) -> "VoteTracker":
        return VoteTracker([member.start_player() for member in self.members], self.weights)


class PlainAverage(Vote):
    """The yardstick for the weights: every model counts the same, always."""

    name = "Plain average"

    def start_player(self) -> "VoteTracker":
        members = [member.start_player() for member in self.members]
        return VoteTracker(members, [1 / len(members)] * len(members), learns=False)


class VoteTracker:
    def __init__(
        self, members: Sequence[PlayerTracker], weights: Sequence[float], learns: bool = True
    ) -> None:
        self.members = members
        self.weights = list(weights)
        self.learns = learns

    def predict(self, question: Question) -> float:
        chances = [member.predict(question) for member in self.members]
        return sum(w * p for w, p in zip(self.weights, chances, strict=True))

    def observe(self, attempt: Attempt) -> None:
        if self.learns:
            chances = [member.predict(attempt.question) for member in self.members]
            earned = [
                w * (p if attempt.success else 1 - p)
                for w, p in zip(self.weights, chances, strict=True)
            ]
            self.weights = [w / sum(earned) for w in earned]
        for member in self.members:
            member.observe(attempt)
