"""Does the game keep learning about a player after many games?

    uv run python data/xes3g5m/download.py
    uv run python -m sudoku_ml.long_run_study --output reports/long-run.json

Elo's steps shrink with every move and never stop shrinking. After forty games a new result hardly
counts, so a player who gets better, or comes back rusty, would be misjudged for a long time.

Remedies, simplest first. Each changes the vote of the game and nothing else:
- a smallest step: Elo's steps stop shrinking there;
- old moves fade: the number of moves that shrinks the steps forgets a little with every move, so
  it levels off. That comes close to a smallest step, reached smoothly;
- the vote's weights recover: after every move each weight goes back a little toward its start;
- the short formula with recent form (models/elo_plus.py) as a fourth member of the vote;
- a smallest step and weights that recover.

All models have the parameters the game starts from. Players play 80 games. "Better" and "rusty"
players follow Elo's rule until something changes at once in all techniques, after about 40 games.

The rule was fixed before the first run. The remedy is chosen on players of one seed: among those
that cost no kind of player without a sudden change 0.001 or more of log loss per move, with the
whole interval, the one with the lowest log loss after the change, better and rusty players
together. If a simpler one is within 0.0002 of it, the simpler one is taken.
It enters the game only if, on players of another seed,
1. in the 1,000 moves after the change, its mean error on advanced moves is at least a third
   smaller than today's for better players, and smaller for rusty ones, with the whole intervals;
2. no kind of player without a sudden change loses 0.001 or more per move, with the whole interval;
3. on the answers of real pupils (real_students.py), Elo with the game's steps loses less than 0.001
   per answer, with the whole interval, if the remedy changes Elo;
4. in the game's own loop (web/scripts/measure-loop.mjs), the picks for no kind of player are
   clearly further from the target than today's by more than half a point.
"""

import argparse
import json
import math
import random
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict, dataclass
from itertools import product, repeat
from pathlib import Path
from typing import Any

from sudoku_ml.compare import WARNING, format_gap, tool_stamp
from sudoku_ml.data import History
from sudoku_ml.evaluation import (
    Interval,
    PlayerPredictions,
    cross_validate,
    loss_difference,
    predict_player,
)
from sudoku_ml.formula_study import formula_of_the_pupils
from sudoku_ml.models.base import Predictor
from sudoku_ml.models.elo import Elo
from sudoku_ml.models.vote import STARTING_WEIGHTS
from sudoku_ml.parameters import starting_models
from sudoku_ml.real_students import DATA, EloOfTheGame, choose, read_answers
from sudoku_ml.real_students import histories_of as histories_of_pupils
from sudoku_ml.simulation import BETWEEN, WORLDS, Play, SimulatedPlayer, World, elo_world, simulate

CHANGE_AFTER = 2000
"""Moves; 40 games of 50."""
CHANGE = 1.0
"""In log-odds: as much as players differ from each other (standard deviation)."""
WINDOWS = {
    "before": (0, CHANGE_AFTER),
    "first 1,000 after": (CHANGE_AFTER, CHANGE_AFTER + 1000),
    "next 1,000": (CHANGE_AFTER + 1000, CHANGE_AFTER + 2000),
}
TOLERANCE = 0.001
CHOOSING_SEED, FINAL_SEED = 1, 0


@dataclass(frozen=True)
class Remedy:
    smallest_step: float = 0.0
    fading: float = 0.0
    """The share of the moves so far that is forgotten with every move."""
    recovery: float = 0.0
    """The share of a weight that goes back to its start after every move."""
    formula: bool = False


TODAY = "today"
REMEDIES: dict[str, Remedy] = {
    TODAY: Remedy(),
    "smallest step 0.03": Remedy(smallest_step=0.03),
    "smallest step 0.06": Remedy(smallest_step=0.06),
    "smallest step 0.12": Remedy(smallest_step=0.12),
    "fading 0.5%": Remedy(fading=0.005),
    "fading 1%": Remedy(fading=0.01),
    "fading 2%": Remedy(fading=0.02),
    "recovery 0.1%": Remedy(recovery=0.001),
    "recovery 1%": Remedy(recovery=0.01),
    "formula": Remedy(formula=True),
    "smallest step 0.06, recovery 0.1%": Remedy(smallest_step=0.06, recovery=0.001),
}
"""Simplest first."""


class RemediedElo(Elo):
    def __init__(self, remedy: Remedy) -> None:
        super().__init__()
        self.remedy = remedy

    def step_size(self, seen: float) -> float:
        kept = 1 - self.remedy.fading
        remembered = seen if kept == 1 else (1 - kept**seen) / (1 - kept)
        return max(self.remedy.smallest_step, super().step_size(remembered))


def elo_of_the_game(remedy: Remedy) -> Elo:
    ours, start = RemediedElo(remedy), starting_models().elo
    ours.step, ours.decay = start.step, start.decay
    ours.difficulty, ours.usual_difficulty = start.difficulty, start.usual_difficulty
    return ours


def changing_world(change: float) -> World:
    def world(rng: random.Random) -> Play:
        """An Elo player whose log-odds move all at once."""
        steady = elo_world(rng)
        moves = 0

        def play(technique: str) -> tuple[float, Callable[[bool], None]]:
            nonlocal moves
            chance, learn = steady(technique)
            moves += 1
            if moves > CHANGE_AFTER:
                odds = chance / (1 - chance) * math.exp(change)
                chance = odds / (1 + odds)
            return chance, learn

        return play

    return world


CHANGING: dict[str, World] = {"better": changing_world(CHANGE), "rusty": changing_world(-CHANGE)}
KINDS: dict[str, World] = {**WORLDS, **BETWEEN, **CHANGING}


def players_of(kind: str, settings: Mapping[str, int], seed: int) -> list[SimulatedPlayer]:
    return simulate(KINDS[kind], settings["players"], settings["games"], seed)


def hold_vote(
    members: Sequence[Sequence[float]],
    weights: Sequence[float],
    history: History,
    recovery: float,
) -> list[float]:
    """The vote of models/vote.py, from what its members said, with weights that recover."""
    now = list(weights)
    votes = []
    for chances, attempt in zip(zip(*members, strict=True), history.attempts, strict=True):
        votes.append(sum(w * p for w, p in zip(now, chances, strict=True)))
        earned = [w * (p if attempt.success else 1 - p) for w, p in zip(now, chances, strict=True)]
        total = sum(earned)
        now = [
            (1 - recovery) * w / total + recovery * start
            for w, start in zip(earned, weights, strict=True)
        ]
    return votes


def vote_with(name: str, kind: str, settings: Mapping[str, int], seed: int) -> PlayerPredictions:
    remedy = REMEDIES[name]
    _, markov, bkt, _ = starting_models()
    members: list[Predictor] = [markov, bkt, elo_of_the_game(remedy)]
    weights: tuple[float, ...] = STARTING_WEIGHTS
    if remedy.formula:
        members.append(formula_of_the_pupils())
        weights = (0.1, 0.1, 0.7, 0.1)
    return [
        hold_vote(
            [predict_player(model, player.history) for model in members],
            weights,
            player.history,
            remedy.recovery,
        )
        for player in players_of(kind, settings, seed)
    ]


def part(player: SimulatedPlayer, first: int, last: int) -> History:
    return History(player.history.player, player.history.attempts[first:last])


def mean_errors(
    predictions: PlayerPredictions, players: Sequence[SimulatedPlayer], first: int, last: int
) -> list[tuple[float, float, int]]:
    """Per player, on the advanced moves of a window: the sum of the distances to the true chances,
    the sum of the differences, and the number of moves."""
    found = []
    for chances, player in zip(predictions, players, strict=True):
        gaps = [
            chance - truth
            for chance, truth, attempt in zip(
                chances[first:last],
                player.true_chances[first:last],
                player.history.attempts[first:last],
                strict=True,
            )
            if not attempt.question.technique.endswith("-single")
        ]
        found.append((sum(map(abs, gaps)), sum(gaps), len(gaps)))
    return found


def error_change(
    ours: Sequence[tuple[float, float, int]],
    today: Sequence[tuple[float, float, int]],
    resamples: int = 2000,
) -> Interval:
    """Mean error of ours divided by today's, minus 1. So -0.5 means half the error."""
    pairs = [(a[0], b[0]) for a, b in zip(ours, today, strict=True)]
    rng = random.Random(0)

    def change(chosen: Sequence[tuple[float, float]]) -> float:
        return sum(a for a, _ in chosen) / sum(b for _, b in chosen) - 1

    samples = sorted(change(rng.choices(pairs, k=len(pairs))) for _ in range(resamples))
    low, high = samples[int(0.025 * resamples)], samples[int(0.975 * resamples)]
    return Interval(change(pairs), low, high)


def describe(
    kind: str,
    ours: PlayerPredictions,
    today: PlayerPredictions,
    settings: Mapping[str, int],
    seed: int,
) -> dict[str, Any]:
    """Negative differences: the remedy is better than today."""
    players = players_of(kind, settings, seed)
    result: dict[str, Any] = {
        "loss_vs_today": asdict(loss_difference(ours, today, [p.history for p in players], seed))
    }
    windows = {}
    for window, (first, last) in WINDOWS.items():
        errors, errors_today = (mean_errors(p, players, first, last) for p in (ours, today))
        moves = sum(n for _, _, n in errors)
        windows[window] = {
            "loss_vs_today": asdict(
                loss_difference(
                    [p[first:last] for p in ours],
                    [p[first:last] for p in today],
                    [part(player, first, last) for player in players],
                    seed,
                )
            ),
            "error": sum(e for e, _, _ in errors) / moves,
            "too_high": sum(d for _, d, _ in errors) / moves,
            # On Markov players today's vote ends up exactly right: nothing to divide by.
            "error_vs_today": asdict(error_change(errors, errors_today))
            if kind in CHANGING
            else None,
        }
    return result | {"windows": windows}


def run(
    names: Sequence[str], settings: Mapping[str, int], seed: int
) -> dict[str, dict[str, dict[str, Any]]]:
    """For each remedy and kind of player, how it compares with today."""
    jobs = list(product(names, KINDS))
    with ProcessPoolExecutor() as pool:
        votes = pool.map(vote_with, *zip(*jobs, strict=True), repeat(settings), repeat(seed))
        said = dict(zip(jobs, votes, strict=True))
        described = pool.map(
            describe,
            [kind for _, kind in jobs],
            [said[job] for job in jobs],
            [said[TODAY, kind] for _, kind in jobs],
            repeat(settings),
            repeat(seed),
        )
        found = dict(zip(jobs, described, strict=True))
    return {name: {kind: found[name, kind] for kind in KINDS} for name in names}


def costs_nothing(kinds: Mapping[str, Mapping[str, Any]]) -> bool:
    return all(
        result["loss_vs_today"]["high"] < TOLERANCE
        for kind, result in kinds.items()
        if kind not in CHANGING
    )


def after_the_change(kinds: Mapping[str, Mapping[str, Any]]) -> float:
    """Log loss per move against today, over the 2,000 moves after the change."""
    parts = [
        kinds[kind]["windows"][window]["loss_vs_today"]["value"]
        for kind in CHANGING
        for window in ("first 1,000 after", "next 1,000")
    ]
    return float(sum(parts) / len(parts))


def choose_remedy(results: Mapping[str, Mapping[str, Mapping[str, Any]]]) -> str:
    allowed = [name for name, kinds in results.items() if costs_nothing(kinds)]
    best = min(after_the_change(results[name]) for name in allowed)
    return next(name for name in allowed if after_the_change(results[name]) <= best + 0.0002)


class PupilElo(EloOfTheGame):
    """The game's steps on pupils: the remedy changes how a pupil's ratings move, and the
    difficulties are learned as before."""

    def __init__(self, remedy: Remedy) -> None:
        super().__init__()
        self.remedy = remedy
        self.fitted = False

    def fit(self, histories: Sequence[History]) -> None:
        super().fit(histories)
        self.fitted = True

    def step_size(self, seen: float) -> float:
        if not self.fitted:
            return super().step_size(seen)
        ours = RemediedElo(self.remedy)
        ours.step, ours.decay = self.step, self.decay
        return ours.step_size(seen)


def on_pupils(name: str, data: Path, count: int) -> dict[str, float]:
    histories = histories_of_pupils(choose(read_answers(data), count, 0), "areas")
    ours, today = (
        cross_validate(lambda remedy=remedy: PupilElo(remedy), histories, 5, 0)  # type: ignore[misc]
        for remedy in (REMEDIES[name], REMEDIES[TODAY])
    )
    return asdict(loss_difference(ours, today, histories, 0))


def main() -> None:
    parser = argparse.ArgumentParser(description="Compares ways to keep learning about a player.")
    parser.add_argument("--data", type=Path, default=DATA)
    parser.add_argument("--players", type=int, default=200, help="players of each kind")
    parser.add_argument("--games", type=int, default=80, help="games per simulated player")
    parser.add_argument("--pupils", type=int, default=2000)
    parser.add_argument("--output", type=Path, help="file to write the JSON report to")
    options = parser.parse_args()
    settings = {"players": options.players, "games": options.games}

    choosing = run(list(REMEDIES), settings, CHOOSING_SEED)
    chosen = choose_remedy(choosing)
    final = run([TODAY, chosen], settings, FINAL_SEED)
    pupils = on_pupils(chosen, options.data, options.pupils)
    after = {kind: final[chosen][kind]["windows"]["first 1,000 after"] for kind in CHANGING}
    better, rusty = (after[kind]["error_vs_today"] for kind in CHANGING)
    report = {
        "data": "simulated, and the answers of real pupils in on_pupils",
        "warning": WARNING,
        "stamp": tool_stamp("long_run_study", {**settings, "pupils": options.pupils}),
        "choosing": choosing,
        "chosen": chosen,
        "final": final,
        "on_pupils": pupils,
        "passes": {
            "1 after the change": better["value"] <= -1 / 3
            and better["high"] < 0
            and rusty["high"] < 0,
            "2 costs nothing": costs_nothing(final[chosen]),
            "3 on pupils": pupils["high"] < TOLERANCE,
        },
    }
    print(WARNING)
    for name, kinds in choosing.items():
        print(f"\n{name}: after the change {after_the_change(kinds):+.4f}, {costs_nothing(kinds)}")
        for kind, result in kinds.items():
            errors = " ".join(
                f"{100 * w['error']:.1f} ({100 * w['too_high']:+.1f})"
                for w in result["windows"].values()
            )
            print(f"  {kind:<9} {format_gap(result['loss_vs_today'])}  errors {errors}")
    print(f"\nChosen: {chosen}\n{json.dumps(final[chosen], indent=1)}")
    print(f"Pupils: {format_gap(pupils)}\nPasses: {json.dumps(report['passes'])}")
    if options.output:
        text = json.dumps(report, ensure_ascii=False, indent=1)
        options.output.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
