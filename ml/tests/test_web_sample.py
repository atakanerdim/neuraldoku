"""Sample that checks that the browser models (web/src/predict) give the same numbers as Python.

Python trains the models on simulated players here and writes parameters and predictions to the
file; web/src/predict/parity.test.ts must produce the same predictions from those parameters.
The parameters in the file are only for this check; the game does not use them.

To refresh: uv run python tests/test_web_sample.py
"""

import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

from sudoku_ml.data import Attempt, History, Question
from sudoku_ml.evaluation import predict_player
from sudoku_ml.event_log import load_histories
from sudoku_ml.models.baseline import TechniqueRate
from sudoku_ml.models.bkt import BayesianKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain
from sudoku_ml.simulation import bkt_world, simulate

SHARED = Path(__file__).parents[2] / "shared"
SAMPLE = SHARED / "player-models-sample.json"


def build_sample() -> dict[str, Any]:
    *training, tested = [p.history for p in simulate(bkt_world, 41, 60, seed=11)]
    baseline, markov, bkt, elo = TechniqueRate(), MarkovChain(), BayesianKnowledgeTracing(), Elo()
    for model in (baseline, markov, bkt, elo):
        model.fit(training)

    markov_rates: dict[str, dict[str, float]] = {}
    for (technique, previous), rate in markov.rates.items():
        markov_rates.setdefault(technique, {})[previous] = rate

    # The sample log (counting rules), a simulated player, and a technique never seen in training.
    (from_log,) = load_histories([SHARED / "event-log-sample.json"])
    unseen = [Attempt(Question("swordfish"), success) for success in (False, True, True)]
    history = History("sample", (*from_log.attempts, *tested.attempts, *unseen))
    return {
        "parameters": {
            "source": "fitted",
            "baseline": {"overall": baseline.overall_rate, "techniques": baseline.rates},
            "markov": {"overall": markov.overall, "techniques": markov_rates},
            "bkt": {
                "overall": asdict(bkt.overall),
                "techniques": {t: asdict(skill) for t, skill in bkt.skills.items()},
            },
            "elo": {
                "step": elo.step,
                "decay": elo.decay,
                "usualDifficulty": elo.usual_difficulty,
                "difficulty": elo.difficulty,
            },
        },
        "attemptsFromLog": len(from_log.attempts),
        "attempts": [
            {"technique": a.question.technique, "success": a.success} for a in history.attempts
        ],
        "predictions": {
            "baseline": predict_player(baseline, history),
            "markov": predict_player(markov, history),
            "bkt": predict_player(bkt, history),
            "elo": predict_player(elo, history),
        },
    }


def rounded(value: Any) -> Any:
    """The last decimals can vary by operating system; round before comparing."""
    if isinstance(value, dict):
        return {key: rounded(item) for key, item in value.items()}
    if isinstance(value, list):
        return [rounded(item) for item in value]
    return round(value, 9) if isinstance(value, float) else value


def test_sample_is_current() -> None:
    assert rounded(json.loads(SAMPLE.read_text(encoding="utf-8"))) == rounded(build_sample())


if __name__ == "__main__":
    text = json.dumps(build_sample(), ensure_ascii=False, indent=1)
    SAMPLE.write_text(text + "\n", encoding="utf-8")
