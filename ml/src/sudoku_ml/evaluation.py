"""Shared evaluation: all models are tested on the same players with the same metrics.

Rules:
- Players are split into folds. A model predicts the players of one fold after learning only
  from the other folds; it never sees a tested player during training.
- For every attempt the prediction comes first; the model is shown the outcome afterwards.
"""

import math
import random
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass

from sudoku_ml.data import History
from sudoku_ml.models.base import Predictor

PlayerPredictions = list[list[float]]
"""Per player, the probabilities given for each attempt, in order."""


@dataclass(frozen=True)
class Scores:
    """For log_loss, brier and calibration_error lower is better; for auc higher is better."""

    log_loss: float
    brier: float
    auc: float
    calibration_error: float


@dataclass(frozen=True)
class Interval:
    """An estimate and its 95% confidence interval."""

    value: float
    low: float
    high: float


def cross_validate(
    make_model: Callable[[], Predictor], histories: Sequence[History], folds: int, seed: int
) -> PlayerPredictions:
    """Returns, for each player, the predictions of a model that never saw them in training."""
    predictions: PlayerPredictions = [[] for _ in histories]
    for fold in range(folds):
        for i, of_player in predict_fold(make_model, histories, folds, seed, fold).items():
            predictions[i] = of_player
    return predictions


def predict_fold(
    make_model: Callable[[], Predictor],
    histories: Sequence[History],
    folds: int,
    seed: int,
    fold: int,
    training_players: int | None = None,
) -> dict[int, list[float]]:
    """One fold of `cross_validate`: the predictions for its players, by position.

    With `training_players`, the model learns from only that many of the other players.
    """
    if len({history.player for history in histories}) != len(histories):
        raise ValueError("All attempts of a player must be in a single History.")

    held_out = players_of_fold(len(histories), folds, seed, fold)
    model = make_model()
    others = [h for i, h in enumerate(histories) if i not in held_out]
    model.fit(others[:training_players])
    return {i: predict_player(model, histories[i]) for i in held_out}


def players_of_fold(players: int, folds: int, seed: int, fold: int) -> set[int]:
    """The players that this fold tests, by position. The others are there to learn from."""
    if not 2 <= folds <= players:
        raise ValueError("The number of folds must be between 2 and the number of players.")
    order = list(range(players))
    random.Random(seed).shuffle(order)
    return set(order[fold::folds])


def predict_player(model: Predictor, history: History) -> list[float]:
    tracker = model.start_player()
    predictions = []
    for attempt in history.attempts:
        chance = tracker.predict(attempt.question)
        if not 0 <= chance <= 1:
            raise ValueError(f"{model.name} gave a value that is not a probability: {chance}")
        predictions.append(chance)
        tracker.observe(attempt)
    return predictions


def score(predictions: PlayerPredictions, histories: Sequence[History]) -> Scores:
    chances = [chance for player in predictions for chance in player]
    outcomes = [attempt.success for history in histories for attempt in history.attempts]
    if not chances:
        raise ValueError("There are no attempts to score.")
    pairs = list(zip(chances, outcomes, strict=True))
    return Scores(
        log_loss=sum(log_loss(p, y) for p, y in pairs) / len(pairs),
        brier=sum((p - y) ** 2 for p, y in pairs) / len(pairs),
        auc=auc(chances, outcomes),
        calibration_error=calibration_error(chances, outcomes),
    )


def log_loss(chance: float, success: bool) -> float:
    """Negative logarithm of the probability given to the outcome that happened."""
    given = chance if success else 1 - chance
    return -math.log(given) if given > 0 else math.inf


def loss_on_advanced_moves(
    predictions: PlayerPredictions, histories: Sequence[History]
) -> float | None:
    """Log loss on the moves that need more than a single; None if there are none.

    Nine in ten moves of the game are hidden singles, so they decide the overall log loss. The
    difficulty of a puzzle depends on the others.
    """
    losses = [
        log_loss(chance, attempt.success)
        for player, history in zip(predictions, histories, strict=True)
        for chance, attempt in zip(player, history.attempts, strict=True)
        if not attempt.question.technique.endswith("-single")
    ]
    return sum(losses) / len(losses) if losses else None


def auc(chances: Sequence[float], outcomes: Sequence[bool]) -> float:
    """How often a random success is given a higher probability than a random failure.

    Ties count as half. Undefined (nan) if there is only one kind of outcome.
    """
    successes = sum(outcomes)
    failures = len(outcomes) - successes
    if successes == 0 or failures == 0:
        return math.nan
    pairs = sorted(zip(chances, outcomes, strict=True))
    wins = 0.0
    failures_below = 0
    start = 0
    while start < len(pairs):
        end = start
        while end < len(pairs) and pairs[end][0] == pairs[start][0]:
            end += 1
        tied_successes = sum(success for _, success in pairs[start:end])
        tied_failures = end - start - tied_successes
        wins += tied_successes * (failures_below + tied_failures / 2)
        failures_below += tied_failures
        start = end
    return wins / (successes * failures)


def calibration_error(chances: Sequence[float], outcomes: Sequence[bool], bins: int = 10) -> float:
    """When it says "70%", does it happen 70% of the time? Mean deviation over the bins."""
    chance_sum = [0.0] * bins
    success_sum = [0] * bins
    for chance, success in zip(chances, outcomes, strict=True):
        index = min(int(chance * bins), bins - 1)
        chance_sum[index] += chance
        success_sum[index] += success
    gaps = (abs(p - y) for p, y in zip(chance_sum, success_sum, strict=True))
    return sum(gaps) / len(chances)


def loss_difference(
    model: PlayerPredictions,
    reference: PlayerPredictions,
    histories: Sequence[History],
    seed: int,
    resamples: int = 2000,
) -> Interval:
    """Difference in log loss per attempt (model - reference). Negative: the model is better.

    Attempts of the same player depend on each other. The confidence interval therefore comes
    from resampling players (bootstrap), not attempts.
    """
    per_player: list[tuple[float, int]] = []
    for ours, theirs, history in zip(model, reference, histories, strict=True):
        difference = sum(
            log_loss(p, attempt.success) - log_loss(q, attempt.success)
            for p, q, attempt in zip(ours, theirs, history.attempts, strict=True)
        )
        per_player.append((difference, len(history.attempts)))

    rng = random.Random(seed)
    samples = sorted(
        mean_difference(rng.choices(per_player, k=len(per_player))) for _ in range(resamples)
    )
    return Interval(
        value=mean_difference(per_player),
        low=samples[int(0.025 * resamples)],
        high=samples[int(0.975 * resamples)],
    )


@dataclass(frozen=True)
class Lead:
    """The model with the lowest log loss, and how far the others are behind it."""

    best: str
    behind: dict[str, Interval]

    @property
    def is_clear(self) -> bool:
        """True if the best model beats every other one by more than chance would explain."""
        return all(interval.low > 0 for interval in self.behind.values())


def find_lead(
    predictions: Mapping[str, PlayerPredictions], histories: Sequence[History], seed: int
) -> Lead:
    losses = {name: score(of_model, histories).log_loss for name, of_model in predictions.items()}
    best = min(losses, key=losses.__getitem__)
    return Lead(
        best,
        {
            name: loss_difference(of_model, predictions[best], histories, seed)
            for name, of_model in predictions.items()
            if name != best
        },
    )


def mean_difference(per_player: Sequence[tuple[float, int]]) -> float:
    return sum(d for d, _ in per_player) / sum(n for _, n in per_player)
