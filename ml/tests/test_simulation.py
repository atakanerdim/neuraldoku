"""The simulated players must meet the techniques as the game's puzzles do."""

from collections import Counter

import pytest

from sudoku_ml.simulation import PUZZLES, STARTING, WORLDS, simulate


def test_techniques_are_as_common_as_in_the_game() -> None:
    in_puzzles = Counter(technique for puzzle in PUZZLES for technique in puzzle)
    players = simulate(WORLDS["elo"], players=1000, games=10, seed=1)
    met = Counter(a.question.technique for p in players for a in p.history.attempts)
    assert met.keys() == in_puzzles.keys()
    for technique, count in in_puzzles.items():
        share = count / in_puzzles.total()
        assert met[technique] / met.total() == pytest.approx(share, rel=0.1, abs=0.0005)


@pytest.mark.parametrize("world", ["markov", "bkt"])
def test_new_players_are_as_good_as_the_game_expects(world: str) -> None:
    """The first attempt at each technique succeeds as often as the starting parameters say."""
    players = simulate(WORLDS[world], 4000, 1, seed=2, puzzles=[tuple(STARTING.baseline.rates)])
    for number, (technique, expected) in enumerate(STARTING.baseline.rates.items()):
        wins = sum(p.history.attempts[number].success for p in players)
        assert wins / len(players) == pytest.approx(expected, abs=0.03), technique
