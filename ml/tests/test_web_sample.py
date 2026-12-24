"""Sample that checks that the browser models (web/src/predict) give the same numbers as Python.

Python trains the models on simulated players here and writes parameters and predictions to the
file; web/src/predict/parity.test.ts must produce the same predictions from those parameters.
The parameters in the file are only for this check; the game does not use them.

To refresh: uv run python tests/test_web_sample.py
"""

import json
from typing import Any

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import predict_player
from sudoku_ml.event_log import histories_of, load_games
from sudoku_ml.models.vote import Vote
from sudoku_ml.parameters import SHARED, fit_browser_models, from_browser, to_browser
from sudoku_ml.simulation import bkt_world, simulate

SAMPLE = SHARED / "player-models-sample.json"
UNSEEN = "hidden-triple"


def build_sample() -> dict[str, Any]:
    *players, tested = [p.history for p in simulate(bkt_world, 41, 3, seed=11)]
    # One technique is kept out of the training, to try it later as never seen.
    training = [
        History(h.player, tuple(a for a in h.attempts if a.question.technique != UNSEEN))
        for h in players
    ]
    models = fit_browser_models(training)
    # Large enough for this short history to reach it.
    models.elo.smallest_step = models.elo.step / 2
    # The sample log (counting rules), a simulated player, and a technique never seen in training.
    (from_log,) = histories_of(load_games([SHARED / "event-log-sample.json"]))
    unseen = [Attempt(Question(UNSEEN), success) for success in (False, True, True)]
    assert UNSEEN not in models.baseline.rates
    history = History("sample", (*from_log.attempts, *tested.attempts, *unseen))
    return {
        "parameters": to_browser(models),
        "attemptsFromLog": len(from_log.attempts),
        "attempts": [
            {"technique": a.question.technique, "success": a.success} for a in history.attempts
        ],
        "predictions": {
            name: predict_player(model, history)
            for name, model in {**models._asdict(), "vote": Vote(models[1:])}.items()
        },
    }


def rounded(value: Any) -> Any:
    """The last decimals can vary by operating system; round before comparing."""
    if isinstance(value, dict):
        return {key: rounded(item) for key, item in value.items()}
    if isinstance(value, list):
        return [rounded(item) for item in value]
    return round(value, 9) if isinstance(value, float) else value


def test_starting_parameters_survive_the_round_trip() -> None:
    written = json.loads((SHARED / "starting-parameters.json").read_text(encoding="utf-8"))
    assert to_browser(from_browser(written)) == {**written, "source": "fitted"}


def test_sample_is_current() -> None:
    assert rounded(json.loads(SAMPLE.read_text(encoding="utf-8"))) == rounded(build_sample())


if __name__ == "__main__":
    text = json.dumps(build_sample(), ensure_ascii=False, indent=1)
    SAMPLE.write_text(text + "\n", encoding="utf-8")
