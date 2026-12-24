import pytest

from sudoku_ml.evaluation import predict_player
from sudoku_ml.formula_study import (
    ELO,
    FORMULA,
    IN_PLACE,
    KINDS,
    TODAY,
    VOTES,
    formula_of_the_pupils,
    histories_of,
    hold_vote,
    make,
    passes,
    study,
)
from sudoku_ml.models.elo_plus import NAMES
from sudoku_ml.models.vote import Vote

SMALL = {"players": 12, "games": 2, "folds": 3, "seed": 1}


def test_the_votes_have_whole_weights() -> None:
    assert all(sum(weights.values()) == pytest.approx(1) for weights in VOTES.values())


def test_holding_the_vote_afterwards_gives_the_vote_of_the_game() -> None:
    histories = histories_of("mixed", SMALL)
    members = {
        name: [predict_player(make("game", name), history) for history in histories]
        for name in VOTES[TODAY]
    }
    vote = Vote([make("game", name) for name in VOTES[TODAY]])
    expected = [predict_player(vote, history) for history in histories]
    for ours, theirs in zip(hold_vote(members, VOTES[TODAY], histories), expected, strict=True):
        assert ours == pytest.approx(theirs)


def test_the_formula_has_the_weights_of_the_pupils_in_the_right_places() -> None:
    formula = formula_of_the_pupils()
    names = [NAMES[column] for column in formula.columns]
    weights = dict(zip(names, formula.weights[1:], strict=True))
    assert len(weights) == 5
    # An easier technique and a better run both raise the chance.
    assert all(weight > 0 for weight in weights.values())
    assert weights["recent form"] > weights["recent form, same technique"]


def test_the_formula_helps_moody_players() -> None:
    """Positive control, with weights learned from other moody players."""
    settings = {"players": 60, "games": 10, "folds": 2, "seed": 3}
    result = study(**settings)["versions"]["learned"]["moody"]
    assert result["formula_vs_elo"]["high"] < 0
    assert result["vs_vote_of_today"][IN_PLACE]["high"] < 0


def test_a_study_covers_every_kind() -> None:
    report = study(**SMALL)
    for kinds in report["versions"].values():
        assert kinds.keys() == KINDS.keys()
        for result in kinds.values():
            losses = result["log_loss"]
            gap = losses[FORMULA]["all_moves"] - losses[ELO]["all_moves"]
            assert result["formula_vs_elo"]["value"] == pytest.approx(gap)


@pytest.mark.parametrize(
    ("mixed", "others", "expected"),
    [
        ((-0.002, -0.003, -0.001), (0.0, -0.0005, 0.0005), True),
        ((-0.0005, -0.0007, -0.0003), (0.0, -0.0005, 0.0005), False),  # Too small a gain.
        ((-0.002, -0.005, 0.001), (0.0, -0.0005, 0.0005), False),  # It could be chance.
        ((-0.002, -0.003, -0.001), (0.0008, 0.0001, 0.0015), False),  # Harm elsewhere.
    ],
)
def test_the_rule(mixed: tuple[float, ...], others: tuple[float, ...], expected: bool) -> None:
    def result(gap: tuple[float, ...]) -> dict[str, object]:
        return {"vs_vote_of_today": {"way": dict(zip(("value", "low", "high"), gap, strict=True))}}

    kinds = {kind: result(mixed if kind == "mixed" else others) for kind in KINDS}
    kinds["moody"] = result((9.0, 9.0, 9.0))
    assert passes(kinds, "way") is expected
