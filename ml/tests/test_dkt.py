import math
import random

import pytest

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import cross_validate, predict_player, score
from sudoku_ml.models.dkt import DeepKnowledgeTracing
from sudoku_ml.models.elo import Elo


def copycat_player(name: str, rng: random.Random) -> History:
    """ "b" always has the same outcome as the last "a"; "a" is a coin flip."""
    attempts, last = [], False
    for _ in range(20):
        last = rng.random() < 0.5
        attempts += [Attempt(Question("a"), last), Attempt(Question("b"), last)]
    return History(name, tuple(attempts))


def test_finds_a_link_between_techniques_that_elo_cannot() -> None:
    """Positive control: the best loss is known: ln 2 for "a", 0 for "b", so ln 2 / 2 on average."""
    rng = random.Random(1)
    histories = [copycat_player(f"p{i}", rng) for i in range(100)]
    dkt = score(cross_validate(DeepKnowledgeTracing, histories, 2, seed=0), histories)
    elo = score(cross_validate(Elo, histories, 2, seed=0), histories)
    assert dkt.log_loss == pytest.approx(math.log(2) / 2, abs=0.03)
    assert elo.log_loss > dkt.log_loss + 0.1


def test_coin_flips_cannot_be_predicted() -> None:
    """Negative control: a network that memorizes would do clearly worse than ln 2 here."""
    rng = random.Random(2)
    histories = [
        History(f"p{i}", tuple(Attempt(Question("a"), rng.random() < 0.5) for _ in range(40)))
        for i in range(100)
    ]
    result = score(cross_validate(DeepKnowledgeTracing, histories, 2, seed=0), histories)
    assert result.log_loss == pytest.approx(math.log(2), abs=0.01)


def test_step_by_step_predictions_match_the_training_loss() -> None:
    """Predictions given one by one in play must equal those computed in bulk in training.

    Players have different lengths, which also shows that padding does not leak into the loss.
    """
    rng = random.Random(3)
    histories = [History(f"p{i}", copycat_player("", rng).attempts[: 5 + 3 * i]) for i in range(10)]
    model = DeepKnowledgeTracing(max_epochs=3)
    model.fit(histories)
    assert model.network is not None
    one_by_one = score([predict_player(model, h) for h in histories], histories).log_loss
    assert model.loss(model.network, histories).item() == pytest.approx(one_by_one, abs=1e-5)


def test_same_seed_gives_the_same_model() -> None:
    rng = random.Random(4)
    histories = [copycat_player(f"p{i}", rng) for i in range(10)]
    first, second = DeepKnowledgeTracing(max_epochs=2), DeepKnowledgeTracing(max_epochs=2)
    first.fit(histories)
    second.fit(histories)
    assert predict_player(first, histories[0]) == predict_player(second, histories[0])
