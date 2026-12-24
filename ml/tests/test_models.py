import math
from collections.abc import Sequence
from itertools import pairwise, product

import pytest

from sudoku_ml.compare import MODELS, compare
from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import predict_player
from sudoku_ml.models.bkt import BayesianKnowledgeTracing, SkillParameters, em_step, smooth
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain
from sudoku_ml.simulation import STARTING, WORLDS, bkt_world, markov_world, simulate


def history(outcomes: Sequence[bool], technique: str = "t") -> History:
    return History("p", tuple(Attempt(Question(technique), outcome) for outcome in outcomes))


@pytest.mark.parametrize("make_model", MODELS)
def test_untrained_model_and_unknown_technique_still_give_probabilities(make_model) -> None:  # type: ignore[no-untyped-def]
    model = make_model()
    model.fit([])
    assert all(0 < p < 1 for p in predict_player(model, history([True, False, True])))
    model.fit([history([True, False])])
    assert all(0 < p < 1 for p in predict_player(model, history([True, False], "unseen")))


def test_markov_counts_transitions() -> None:
    model = MarkovChain(prior_strength=0)
    model.fit([history([True, True, False, True]), history([False, False, False])])
    assert model.rates["t", "first"] == 1 / 2
    assert model.rates["t", "success"] == 1 / 2
    assert model.rates["t", "failure"] == 1 / 3


# In the game's own puzzles the hard techniques are too rare to recover their parameters exactly.
DRILL = ("hidden-single", "naked-pair", "x-wing", "swordfish")


def test_markov_recovers_simulated_rates() -> None:
    model = MarkovChain()
    model.fit([p.history for p in simulate(markov_world, 1000, 25, seed=5, puzzles=[DRILL])])
    assert model.rates.keys() == {(t, previous) for t in DRILL for previous in model.overall}
    for case, rate in model.rates.items():
        assert rate == pytest.approx(STARTING.markov.rates[case], abs=0.05)


def path_probability(
    skill: SkillParameters, path: Sequence[bool], outcomes: Sequence[bool]
) -> float:
    """Probability of one hidden path (a knows/does not know sequence) with the outcomes."""
    total = skill.known if path[0] else 1 - skill.known
    for now, after in pairwise(path):
        if now:
            total *= 1.0 if after else 0.0
        else:
            total *= skill.learn if after else 1 - skill.learn
    for knows, success in zip(path, outcomes, strict=True):
        chance = 1 - skill.slip if knows else skill.guess
        total *= chance if success else 1 - chance
    return total


def test_bkt_smoothing_matches_enumerating_every_hidden_path() -> None:
    skill = SkillParameters(known=0.3, learn=0.2, slip=0.1, guess=0.25)
    outcomes = [False, True, False, True, True]
    paths = {
        path: path_probability(skill, path, outcomes)
        for path in product([False, True], repeat=len(outcomes))
    }
    total = sum(paths.values())
    known, learned, log_likelihood = smooth(skill, outcomes)
    assert log_likelihood == pytest.approx(math.log(total))
    for i in range(len(outcomes)):
        assert known[i] == pytest.approx(sum(p for path, p in paths.items() if path[i]) / total)
    for i in range(len(outcomes) - 1):
        switched = sum(p for path, p in paths.items() if not path[i] and path[i + 1])
        assert learned[i] == pytest.approx(switched / total)


def test_bkt_stays_a_probability_after_a_long_run_of_successes() -> None:
    """Close to certainty, rounding errors must not grow with every failure that follows."""
    outcomes = [True] * 40 + [False] * 40
    model = BayesianKnowledgeTracing()
    assert all(0 < chance < 1 for chance in predict_player(model, history(outcomes)))
    known, _, _ = smooth(model.overall, outcomes)
    assert all(0 <= chance <= 1 for chance in known)


def test_em_never_lowers_the_likelihood() -> None:
    sequences = [[False, True, True], [False, False, True, False], [True, True]]
    skill, scores = SkillParameters(), []
    for _ in range(30):
        skill, score = em_step(skill, sequences)
        scores.append(score)
    assert all(b >= a - 1e-9 for a, b in pairwise(scores))


def test_bkt_recovers_simulated_parameters() -> None:
    model = BayesianKnowledgeTracing(max_iterations=500, tolerance=1e-7)
    model.fit([p.history for p in simulate(bkt_world, 1000, 25, seed=6, puzzles=[DRILL])])
    assert model.skills.keys() == set(DRILL)
    for technique, found in model.skills.items():
        truth = STARTING.bkt.skills[technique]
        for field in ("known", "learn", "slip", "guess"):
            assert getattr(found, field) == pytest.approx(getattr(truth, field), abs=0.05)


def test_elo_moves_more_on_surprises_and_ranks_techniques() -> None:
    tracker = Elo().start_player()
    question = Question("t")
    before = tracker.predict(question)
    tracker.observe(Attempt(question, True))
    after_first = tracker.predict(question)
    tracker.observe(Attempt(question, True))
    after_second = tracker.predict(question)
    assert before == 0.5
    assert after_first - before > after_second - after_first > 0

    model = Elo()
    model.fit([history([True] * 9 + [False], "easy"), history([False] * 9 + [True], "hard")])
    assert model.difficulty["easy"] < model.difficulty["hard"]


def test_a_smallest_step_keeps_elo_learning_about_the_player_only() -> None:
    model = Elo()
    model.smallest_step = 0.02
    assert model.player_step_size(0) == model.step
    assert model.player_step_size(10_000) == 0.02
    # The difficulty of a technique comes from everyone, and settles as before.
    assert model.step_size(10_000) < 0.001

    def chance_after_a_turn(model: Elo) -> float:
        tracker = model.start_player()
        question = Question("t")
        for move in range(3000):
            tracker.observe(Attempt(question, move % 2 == 0 or move >= 2000))
        return tracker.predict(question)

    assert chance_after_a_turn(model) > chance_after_a_turn(Elo()) + 0.05


@pytest.mark.parametrize(
    ("world", "expected"),
    [("markov", "Markov chain"), ("bkt", "Hidden Markov (BKT)"), ("elo", "Elo")],
)
def test_each_model_wins_in_its_own_world(world: str, expected: str) -> None:
    """Positive control: the model holding the assumption that made the data must come first."""
    players = simulate(WORLDS[world], players=150, games=20, seed=7, puzzles=[DRILL])
    rows = compare([p.history for p in players], folds=3, seed=0)
    assert min(rows, key=lambda row: row["log_loss"])["model"] == expected
    # DKT, which knows no assumption, and the generating model must beat the baseline everywhere.
    for row in rows:
        if row["model"] in (expected, "DKT (GRU)"):
            assert row["log_loss_vs_baseline"]["high"] < 0
