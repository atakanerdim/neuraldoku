"""Does a vote of the player models predict better than one model alone?

    uv run python -m sudoku_ml.vote_study --output reports/vote.json

The weighted vote is compared with each of its three members and with their plain average, on
players that follow one model's rule (`simulation.WORLDS`) and on players that follow none of them
exactly (`simulation.BETWEEN`). All of them are simulated: the vote's lead on real people is a
question for player_report.py.

The rule was fixed before these players were simulated, on others: the vote takes Elo's place in
the game only if
1. on Markov, BKT and mixed players its log loss is below Elo's, with the whole interval;
2. on Elo players and on learning ones, the interval stays below +0.001 per move;
3. in the game's own loop (web/scripts/measure-loop.mjs), its picks are not clearly further from
   the target than Elo's by more than half a point, for any kind of player.
"""

import argparse
import json
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from itertools import product, repeat
from pathlib import Path
from typing import Any

from sudoku_ml.compare import TRUTH, WARNING, format_gap, tool_stamp
from sudoku_ml.data import History
from sudoku_ml.evaluation import (
    PlayerPredictions,
    cross_validate,
    log_loss,
    loss_difference,
    loss_on_advanced_moves,
    score,
)
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.bkt import BayesianKnowledgeTracing
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.markov import MarkovChain
from sudoku_ml.models.vote import PlainAverage, Vote
from sudoku_ml.parameters import starting_models
from sudoku_ml.simulation import BETWEEN, WORLDS, SimulatedPlayer, simulate

MODELS: tuple[Callable[[], Predictor], ...] = (
    MarkovChain,
    BayesianKnowledgeTracing,
    Elo,
    PlainAverage,
    Vote,
)


def simulated(world: str, settings: dict[str, int]) -> list[SimulatedPlayer]:
    make_player = {**WORLDS, **BETWEEN}[world]
    return simulate(make_player, settings["players"], settings["games"], settings["seed"])


def predictions_of(
    world: str, make_model: Callable[[], Predictor], settings: dict[str, int]
) -> PlayerPredictions:
    histories = [player.history for player in simulated(world, settings)]
    return cross_validate(make_model, histories, settings["folds"], settings["seed"])


def only_advanced(
    predictions: PlayerPredictions, histories: list[History]
) -> tuple[PlayerPredictions, list[History]]:
    """The same players without the moves that need no more than a single."""
    kept = [
        [i for i, a in enumerate(h.attempts) if not a.question.technique.endswith("-single")]
        for h in histories
    ]
    return (
        [[player[i] for i in moves] for player, moves in zip(predictions, kept, strict=True)],
        [
            History(h.player, tuple(h.attempts[i] for i in moves))
            for h, moves in zip(histories, kept, strict=True)
        ],
    )


def weights_at_the_end(histories: list[History]) -> dict[str, float]:
    """Mean over players of each member's weight after their last game, as the game would have it:
    with its own starting parameters."""
    _, markov, bkt, elo = starting_models()
    vote = Vote((markov, bkt, elo))
    total = [0.0] * len(vote.members)
    for history in histories:
        tracker = vote.start_player()
        for attempt in history.attempts:
            tracker.observe(attempt)
        total = [t + w for t, w in zip(total, tracker.weights, strict=True)]
    return {m.name: t / len(histories) for m, t in zip(vote.members, total, strict=True)}


def total_loss(predictions: list[float], history: History) -> float:
    return sum(log_loss(p, a.success) for p, a in zip(predictions, history.attempts, strict=True))


def describe(
    world: str, predictions: dict[str, PlayerPredictions], settings: dict[str, int]
) -> dict[str, Any]:
    players = simulated(world, settings)
    histories = [player.history for player in players]
    seed = settings["seed"]
    vote = predictions[Vote.name]
    advanced_vote, advanced_histories = only_advanced(vote, histories)
    return {
        "log_loss": {
            name: {
                "all_moves": score(of_model, histories).log_loss,
                "advanced_moves": loss_on_advanced_moves(of_model, histories),
            }
            for name, of_model in {
                **predictions,
                TRUTH: [player.true_chances for player in players],
            }.items()
        },
        # Negative: the vote is better.
        "vote_against": {
            name: {
                "all_moves": asdict(loss_difference(vote, of_model, histories, seed)),
                "advanced_moves": asdict(
                    loss_difference(
                        advanced_vote,
                        only_advanced(of_model, histories)[0],
                        advanced_histories,
                        seed,
                    )
                ),
            }
            for name, of_model in predictions.items()
            if name != Vote.name
        },
        # Over all attempts of one player together. The weighted vote can never pass
        # log(1 / 0.8) = 0.223.
        "most_lost_to_elo_by_a_player": {
            name: max(
                total_loss(ours, history) - total_loss(elo, history)
                for ours, elo, history in zip(
                    predictions[name], predictions[Elo.name], histories, strict=True
                )
            )
            for name in (PlainAverage.name, Vote.name)
        },
        "mean_weights_after_the_last_game": weights_at_the_end(histories),
    }


def study(players: int, games: int, folds: int, seed: int) -> dict[str, Any]:
    settings = {"players": players, "games": games, "folds": folds, "seed": seed}
    worlds = [*WORLDS, *BETWEEN]
    # The models that learn slowest come first, so that no process waits for them at the end.
    jobs = list(product(reversed(MODELS), worlds))
    with ProcessPoolExecutor() as pool:
        results = pool.map(
            predictions_of, [w for _, w in jobs], [m for m, _ in jobs], repeat(settings)
        )
        found = dict(zip(((w, m().name) for m, w in jobs), results, strict=True))
        by_world = [{m().name: found[w, m().name] for m in MODELS} for w in worlds]
        described = list(pool.map(describe, worlds, by_world, repeat(settings)))
    return {
        "data": "simulated",
        "warning": WARNING,
        "stamp": tool_stamp("vote_study", settings),
        "worlds": dict(zip(worlds, described, strict=True)),
    }


def format_world(result: dict[str, Any]) -> str:
    lines = ["| Model | Log loss | Vote against it | Advanced moves | Vote against it |"]
    lines.append("|---|---|---|---|---|")
    for name, losses in result["log_loss"].items():
        gaps = result["vote_against"].get(name, {"all_moves": None, "advanced_moves": None})
        lines.append(
            f"| {name} | {losses['all_moves']:.4f} | {format_gap(gaps['all_moves'])} "
            f"| {losses['advanced_moves']:.4f} | {format_gap(gaps['advanced_moves'])} |"
        )
    weights = result["mean_weights_after_the_last_game"].items()
    lines.append("Weights at the end: " + ", ".join(f"{n} {w:.2f}" for n, w in weights))
    most_lost = result["most_lost_to_elo_by_a_player"].items()
    lines.append(
        "Most lost to Elo by one player: " + ", ".join(f"{n} {lost:.3f}" for n, lost in most_lost)
    )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Compares a vote of the models with each alone.")
    parser.add_argument("--players", type=int, default=300, help="players of each kind")
    parser.add_argument("--games", type=int, default=10, help="games per simulated player")
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()

    report = study(options.players, options.games, options.folds, options.seed)
    print(WARNING)
    for name, result in report["worlds"].items():
        print(f"\n{name}\n{format_world(result)}")
    print(f"\nTool stamp: {json.dumps(report['stamp'])}")
    if options.output:
        text = json.dumps(report, ensure_ascii=False, indent=2)
        options.output.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
