"""Do the times and pauses in game records look the way the game assumes?

Two assumptions of the game are measured on records and put next to the hand-picked numbers:
- The time per digit is log-normal around what the move should take this player
  (web/src/predict/ghost.ts). Measured: the spread, and how slow each player is.
- A player is either making progress or stuck, and does different things in the two states
  (web/src/predict/stuck.ts). Measured: how often each thing happens in each state, by expectation
  maximization, because nobody writes down when they are stuck.

The records are read by the game's own code through web/scripts/pace.mjs, so `npm ci` must have
run in web/ first.
"""

import json
import subprocess
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numba
import numpy as np
import numpy.typing as npt

WEB = Path(__file__).parents[3] / "web"
ACTIONS = ("place", "doubt", "note")
"""What can be seen in a second; anything else is silence. A doubt is an undo or an erased digit."""
SILENCE = -1

type Array = npt.NDArray[np.float64]


@dataclass(frozen=True)
class DigitTime:
    player: str
    kind: str
    seconds: float
    expected: float
    """What the game expects of a practiced player."""


@dataclass(frozen=True)
class Stretch:
    """Consecutive seconds of play without help."""

    seen: npt.NDArray[np.int64]
    """Position in ACTIONS, or SILENCE."""
    moves: Array
    """Length of the second, in move lengths of this player at this point of the puzzle."""


@dataclass(frozen=True)
class StuckRates:
    """The parameters of the model. Row 0 or index 0: making progress; 1: stuck."""

    actions: Array
    """Expected number of each action within one move length; one row per state."""
    switching: Array
    """Rate of leaving the state within one move length."""
    start: float
    """Chance of being stuck at the start and after a hint."""


@dataclass(frozen=True)
class Assumptions:
    spread: float
    slowness: float
    rates: StuckRates


def read_pace(
    games: Sequence[dict[str, Any]], web: Path = WEB
) -> tuple[Assumptions, list[DigitTime], list[Stretch]]:
    result = subprocess.run(
        ["node", str(web / "scripts/pace.mjs")],
        input=json.dumps(games),
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    )
    first, *rows = (json.loads(line) for line in result.stdout.splitlines())
    rates = StuckRates(
        actions=np.array([[first[state][a] for a in ACTIONS] for state in ("flowing", "stuck")]),
        switching=np.array([first["gettingStuck"], first["recovering"]]),
        start=first["start"],
    )
    times = [
        DigitTime(row["player"], d["kind"], d["seconds"], d["expected"])
        for row in rows
        for d in row["digits"]
    ]
    codes = {"silence": SILENCE, **{action: i for i, action in enumerate(ACTIONS)}}
    stretches = [
        Stretch(
            np.array([codes[seen] for seen, _ in stretch]),
            np.array([moves for _, moves in stretch], dtype=np.float64),
        )
        for row in rows
        for stretch in row["stretches"]
    ]
    return Assumptions(first["spread"], first["slowness"], rates), times, stretches


def slowness_of_players(times: Iterable[DigitTime]) -> dict[str, float]:
    """How many times longer than a practiced player each one takes for a digit, on average."""
    ratios: defaultdict[str, list[float]] = defaultdict(list)
    for time in times:
        ratios[time.player].append(time.seconds / time.expected)
    return {player: float(np.mean(of_player)) for player, of_player in ratios.items()}


def spread_of_times(times: Iterable[DigitTime]) -> float | None:
    """Standard deviation of the logarithm of the time per digit, for one player and kind of move.

    Each player's own average for each kind is taken out first, so neither slow players nor kinds
    of moves that take longer than the game expects count as spread.
    """
    groups: defaultdict[tuple[str, str], list[float]] = defaultdict(list)
    for time in times:
        groups[time.player, time.kind].append(np.log(time.seconds))
    squares = sum(float(np.var(group)) * len(group) for group in groups.values())
    # Every average that was taken out costs one observation.
    freedom = sum(len(group) - 1 for group in groups.values())
    return float(np.sqrt(squares / freedom)) if freedom > 0 else None


def fit_stuck_rates(
    stretches: Sequence[Stretch], start: StuckRates, iterations: int = 500, tolerance: float = 1e-7
) -> StuckRates:
    """Expectation maximization, beginning at `start`.

    Stops when the log-likelihood per second improves by less than `tolerance`.
    """
    seen = np.concatenate([stretch.seen for stretch in stretches])
    moves = np.concatenate([stretch.moves for stretch in stretches])
    first = np.zeros(len(seen), dtype=np.bool_)
    first[np.cumsum([0, *(len(stretch.seen) for stretch in stretches[:-1])])] = True
    rates, previous = start, -np.inf
    for _ in range(iterations):
        improved, score = em_step(seen, moves, first, rates)
        if (score - previous) / len(seen) < tolerance:
            break
        rates, previous = improved, score
    return rates


def em_step(
    seen: npt.NDArray[np.int64], moves: Array, first: npt.NDArray[np.bool_], rates: StuckRates
) -> tuple[StuckRates, float]:
    """One step of EM. Returns the new parameters and the log-likelihood of the OLD ones."""
    actions, switching, start, score = _em_step(
        seen, moves, first, rates.actions, rates.switching, rates.start
    )
    return StuckRates(actions, switching, start), score


@numba.njit
def _times_if_any(expected):  # type: ignore[no-untyped-def]
    """The average number of times something happened, given that it happened at all."""
    return expected / -np.expm1(-expected) if expected > 0 else 1.0


@numba.njit
def _em_step(seen, moves, first, actions, switching, start):  # type: ignore[no-untyped-def]
    """Within a second of length m, something with rate r happens with chance 1 - exp(-r m). If it
    happened, it happened r m / (1 - exp(-r m)) times on average; that is what is counted below.

    With very little play, a state can lose all its actions, its switches or all its time. A rate of
    zero then means "never", and a state without any time keeps the rates it had.
    """
    n = len(seen)
    totals = actions.sum(axis=1)
    likely = np.empty((n, 2))  # chance of what was seen, given the state
    leave = np.empty((n, 2))  # chance of leaving the state at the beginning of this second
    before = np.empty((n, 2))  # chance of each state at the end of the second before
    after = np.empty((n, 2))  # the same at the end of this second, from what was seen so far
    score = 0.0
    for t in range(n):
        for s in range(2):
            silent = np.exp(-totals[s] * moves[t])
            if seen[t] == SILENCE:
                likely[t, s] = silent
            elif totals[s] > 0:
                likely[t, s] = (1 - silent) * actions[s, seen[t]] / totals[s]
            else:
                likely[t, s] = 0.0
            leave[t, s] = -np.expm1(-switching[s] * moves[t])
        if first[t]:
            before[t] = 1 - start, start
        else:
            before[t] = after[t - 1]
        for s in range(2):
            arrived = before[t, s] * (1 - leave[t, s]) + before[t, 1 - s] * leave[t, 1 - s]
            after[t, s] = arrived * likely[t, s]
        total = after[t].sum()
        score += np.log(total)
        after[t] /= total

    counts = np.zeros((2, len(ACTIONS)))
    exposure = np.zeros(2)  # move lengths spent in each state
    switches = np.zeros(2)
    exposure_before = np.zeros(2)
    stuck_at_start = 0.0
    later = np.ones(2)  # how much better each state explains the rest of the stretch
    for t in range(n - 1, -1, -1):
        now = after[t] * later
        now /= now.sum()
        # The chance of each pair (state before, state now), given the whole stretch.
        arrival = likely[t] * later
        pair = np.empty((2, 2))
        for s in range(2):
            pair[s, s] = before[t, s] * (1 - leave[t, s]) * arrival[s]
            pair[s, 1 - s] = before[t, s] * leave[t, s] * arrival[1 - s]
        pair /= pair.sum()
        for s in range(2):
            exposure[s] += now[s] * moves[t]
            if seen[t] != SILENCE:
                counts[s, seen[t]] += now[s] * _times_if_any(totals[s] * moves[t])
            switches[s] += pair[s, 1 - s] * _times_if_any(switching[s] * moves[t])
            exposure_before[s] += pair[s].sum() * moves[t]
        if first[t]:
            stuck_at_start += pair[1].sum()
            later = np.ones(2)
        else:
            earlier = np.empty(2)
            for s in range(2):
                earlier[s] = (1 - leave[t, s]) * arrival[s] + leave[t, s] * arrival[1 - s]
            later = earlier / earlier.sum()

    fitted, fitted_switching = actions.copy(), switching.copy()
    for s in range(2):
        if exposure[s] > 0:
            fitted[s] = counts[s] / exposure[s]
        if exposure_before[s] > 0:
            fitted_switching[s] = switches[s] / exposure_before[s]
    return fitted, fitted_switching, stuck_at_start / first.sum(), score
