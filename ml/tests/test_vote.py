import math

import pytest

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import log_loss, predict_player
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.vote import STARTING_WEIGHTS, PlainAverage, Vote
from sudoku_ml.parameters import starting_models
from sudoku_ml.simulation import BETWEEN, WORLDS, simulate
from sudoku_ml.vote_study import MODELS, study


class Always:
    """Gives every move the same chance."""

    def __init__(self, chance: float) -> None:
        self.name = f"always {chance}"
        self.chance = chance

    def fit(self, histories: object) -> None: ...

    def start_player(self) -> "Always":
        return self

    def predict(self, question: Question) -> float:
        return self.chance

    def observe(self, attempt: Attempt) -> None: ...


def attempts(*outcomes: bool) -> History:
    return History("p", tuple(Attempt(Question("t"), outcome) for outcome in outcomes))


def members_of_the_game() -> tuple[Predictor, ...]:
    _, markov, bkt, elo = starting_models()
    return markov, bkt, elo


def test_weights_match_hand_calculation() -> None:
    vote = Vote([Always(0.9), Always(0.5)], [0.5, 0.5])
    # A success makes them 0.45 : 0.25, a failure after that 0.045 : 0.125.
    assert predict_player(vote, attempts(True, False, True)) == pytest.approx(
        [0.7, (0.45 * 0.9 + 0.25 * 0.5) / 0.7, (0.045 * 0.9 + 0.125 * 0.5) / 0.17]
    )
    average = PlainAverage([Always(0.9), Always(0.5)])
    assert predict_player(average, attempts(True, False, True)) == pytest.approx([0.7] * 3)


def test_the_history_gets_the_weighted_sum_of_what_the_members_give_it() -> None:
    """Another way to compute the same thing, without a single update of the weights."""
    [player] = simulate(WORLDS["elo"], 1, 3, seed=3)
    members = members_of_the_game()

    def given(model: Predictor) -> float:
        chances = predict_player(model, player.history)
        return math.exp(
            -sum(
                log_loss(p, a.success)
                for p, a in zip(chances, player.history.attempts, strict=True)
            )
        )

    expected = sum(w * given(m) for w, m in zip(STARTING_WEIGHTS, members, strict=True))
    assert given(Vote(members)) == pytest.approx(expected, rel=1e-9)


@pytest.mark.parametrize(("world", "right"), [("markov", 0), ("bkt", 1), ("elo", 2)])
def test_the_model_that_made_the_player_wins_the_vote(world: str, right: int) -> None:
    """Positive control: from equal weights, the true rule must come out on top."""
    vote = Vote(members_of_the_game(), [1 / 3] * 3)
    ends = []
    for player in simulate(WORLDS[world], 60, 10, seed=4):
        tracker = vote.start_player()
        for attempt in player.history.attempts:
            tracker.observe(attempt)
        assert sum(tracker.weights) == pytest.approx(1)
        ends.append(tracker.weights)
    means = [sum(weights) / len(ends) for weights in zip(*ends, strict=True)]
    assert max(means) == means[right] > 0.6


@pytest.mark.parametrize("world", [*WORLDS, *BETWEEN])
def test_no_player_loses_much_against_elo(world: str) -> None:
    members = members_of_the_game()
    for player in simulate({**WORLDS, **BETWEEN}[world], 40, 10, seed=5):
        vote, elo = (
            sum(
                log_loss(p, a.success)
                for p, a in zip(
                    predict_player(model, player.history), player.history.attempts, strict=True
                )
            )
            for model in (Vote(members), members[-1])
        )
        assert vote <= elo + math.log(1 / STARTING_WEIGHTS[-1]) + 1e-9


def test_the_study_measures_what_it_says() -> None:
    result = study(players=12, games=2, folds=3, seed=1)["worlds"]
    assert result.keys() == {*WORLDS, *BETWEEN}
    for world in result.values():
        losses, against = world["log_loss"], world["vote_against"]
        assert against.keys() == {make_model().name for make_model in MODELS} - {Vote.name}
        for name, gaps in against.items():
            for moves, gap in gaps.items():
                difference = losses[Vote.name][moves] - losses[name][moves]
                assert gap["value"] == pytest.approx(difference)
        assert world["most_lost_to_elo_by_a_player"][Vote.name] <= math.log(1 / 0.8) + 1e-9
        assert sum(world["mean_weights_after_the_last_game"].values()) == pytest.approx(1)
