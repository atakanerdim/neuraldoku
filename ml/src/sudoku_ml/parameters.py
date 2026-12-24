"""The four models that also run in the browser, and their parameters in the browser's format.

The format is defined in web/src/predict/parameters.ts. shared/starting-parameters.json holds the
parameters the game starts from. They were chosen by hand, not learned from players.
"""

import json
from collections.abc import Sequence
from dataclasses import asdict
from pathlib import Path
from typing import Any, NamedTuple

from sudoku_ml.data import History
from sudoku_ml.models.base import PlayerTracker, Predictor
from sudoku_ml.models.baseline import TechniqueRate
from sudoku_ml.models.bkt import BayesianKnowledgeTracing, SkillParameters
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain

SHARED = Path(__file__).parents[3] / "shared"


class BrowserModels(NamedTuple):
    baseline: TechniqueRate
    markov: MarkovChain
    bkt: BayesianKnowledgeTracing
    elo: Elo


def fit_browser_models(histories: Sequence[History]) -> BrowserModels:
    models = BrowserModels(TechniqueRate(), MarkovChain(), BayesianKnowledgeTracing(), Elo())
    for model in models:
        model.fit(histories)
    return models


def to_browser(models: BrowserModels) -> dict[str, Any]:
    baseline, markov, bkt, elo = models
    markov_rates: dict[str, dict[str, float]] = {}
    for (technique, previous), rate in markov.rates.items():
        markov_rates.setdefault(technique, {})[previous] = rate
    return {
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
            "smallestStep": elo.smallest_step,
            "usualDifficulty": elo.usual_difficulty,
            "difficulty": elo.difficulty,
        },
    }


def from_browser(parameters: dict[str, Any]) -> BrowserModels:
    baseline, markov, bkt, elo = (parameters[key] for key in BrowserModels._fields)
    models = BrowserModels(TechniqueRate(), MarkovChain(), BayesianKnowledgeTracing(), Elo())
    models.baseline.overall_rate = baseline["overall"]
    models.baseline.rates = baseline["techniques"]
    models.markov.overall = markov["overall"]
    models.markov.rates = {
        (technique, previous): rate
        for technique, rates in markov["techniques"].items()
        for previous, rate in rates.items()
    }
    models.bkt.overall = SkillParameters(**bkt["overall"])
    models.bkt.skills = {t: SkillParameters(**skill) for t, skill in bkt["techniques"].items()}
    models.elo.step, models.elo.decay = elo["step"], elo["decay"]
    models.elo.smallest_step = elo["smallestStep"]
    models.elo.usual_difficulty = elo["usualDifficulty"]
    models.elo.difficulty = elo["difficulty"]
    return models


def starting_models() -> BrowserModels:
    path = SHARED / "starting-parameters.json"
    return from_browser(json.loads(path.read_text(encoding="utf-8")))


class AsInTheGame:
    """A model with the parameters the game starts from. It learns nothing from other players."""

    def __init__(self, model: Predictor) -> None:
        self.model = model
        self.name = f"{model.name}, starting parameters"

    def fit(self, histories: Sequence[History]) -> None:
        """The parameters stay as they are."""

    def start_player(self) -> PlayerTracker:
        return self.model.start_player()
