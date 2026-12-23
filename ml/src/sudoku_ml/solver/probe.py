"""Does the network keep track of the digits that are still possible in each cell?

    uv run python -m sudoku_ml.solver.probe reports/solver-early.json

Nobody told it to: in training it saw puzzles and solutions, never a list of possible digits. A
probe is a formula that reads such a list from the network's inner state (y and z, see model.py). It
is a very simple one: multiply every number of a cell's state by a weight and add them up; a result
above 0 means "possible". All 81 cells share the same weights.

A digit is possible in an empty cell if no clue in its row, column or box has that digit. The probe
sees the state of one cell only, and that cell is empty in the puzzle. So whatever it reads there,
the network must have collected from other cells. The controls test the rest of the claim:

- the network's answer scores alone: is there more in the state than in the answer?
- the clues counted per digit: how far does one get without looking at rows, columns and boxes?
- the same network before training: does any large network give this away?
- lists that belong to other puzzles: can the probe learn what is not there?

Writes reports/solver-probe.json (the measurement) and web/src/solver/probe.json (the weights, with
which the browser reads the network's mind).
"""

import argparse
import hashlib
import json
import platform
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from importlib.metadata import version
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
import torch
import torch.nn.functional as F
from numpy.typing import NDArray
from torch import Tensor

from sudoku_ml.evaluation import Interval
from sudoku_ml.solver.model import CELLS, Config, Solver
from sudoku_ml.solver.puzzles import BOX, COLUMN, ROW, Grids, generate

ROOT = Path(__file__).parents[4]
NETWORK = ROOT / "web/src/solver/network.onnx"

STEPS = (1, 2, 4, 8, 16)
"""The thinking steps after which the state is read. One probe serves them all."""
FIT_PUZZLES, FIT_SEED = 800, 2_000_003
TEST_PUZZLES, TEST_SEED = 500, 4_000_037
"""Neither the network nor the probe has seen the test puzzles: training uses other seeds."""
PER_CELL_PUZZLES = 2_500
"""A probe for every single cell has 81 times as many weights and needs more examples."""
PENALTY = 1e-4
"""Keeps the weights small, so that the probe does not learn the fitting puzzles by heart."""
RESAMPLES = 500
SHUFFLES = 10

Floats = NDArray[np.float32]
Flags = NDArray[np.bool_]

DIGITS = np.arange(1, 10)
UNITS = [unit == index for unit in (ROW, COLUMN, BOX) for index in range(9)]
PEERS = sum(np.outer(unit, unit) for unit in UNITS) * (1 - np.eye(CELLS)) > 0
"""PEERS[a, b]: a and b are different cells of the same row, column or box."""


def possible_digits(grids: Grids) -> Flags:
    """(puzzle, 81, 9): no other cell in the row, column or box holds this digit."""
    holds = (grids[..., None] == DIGITS).astype(np.float32)
    seen: Floats = PEERS.astype(np.float32) @ holds
    possible: Flags = seen == 0
    return possible


def fill_singles(puzzles: Grids, solutions: Grids) -> Grids:
    """Fills every cell that has one digit left or is the only place for a digit."""
    possible = possible_digits(puzzles) & (puzzles == 0)[..., None]
    single = possible.sum(2) == 1
    for unit in UNITS:
        only_place = possible[:, unit].sum(1, keepdims=True) == 1
        single[:, unit] |= (possible[:, unit] & only_place).any(2)
    return np.where(single, solutions, puzzles)


def inner_states(network: Path, puzzles: Grids) -> tuple[Floats, Floats]:
    """(step, puzzle, 81, ...): the state (y, then z) and the answer scores after each of STEPS."""
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    session = ort.InferenceSession(network, options)
    width = session.get_inputs()[1].shape[-1]
    states = np.empty((len(STEPS), len(puzzles), CELLS, 2 * width), dtype=np.float32)
    scores = np.empty((len(STEPS), len(puzzles), CELLS, 9), dtype=np.float32)

    def think(n: int) -> None:
        puzzle = puzzles[n : n + 1].astype(np.int64)
        y = z = np.zeros((1, CELLS, width), dtype=np.float32)
        for step in range(1, STEPS[-1] + 1):
            given = {"puzzle": puzzle, "y": y, "z": z, "first": np.array(step == 1)}
            y, z, logits = session.run(None, given)
            if step in STEPS:
                at = STEPS.index(step)
                states[at, n] = np.concatenate([y[0], z[0]], axis=-1)
                scores[at, n] = logits[0]

    with ThreadPoolExecutor() as pool:
        list(pool.map(think, range(len(puzzles))))
    return states, scores


@dataclass(frozen=True)
class Probe:
    weights: Tensor
    """(group, number of the state, digit). There is one group, or one per cell."""
    bias: Tensor

    def read(self, states: Tensor) -> Tensor:
        """(group, example, digit): above 0 means that the digit is possible."""
        return states @ self.weights + self.bias


def fit(states: Tensor, possible: Tensor, used: Tensor, rounds: int = 100) -> Probe:
    """Logistic regression, for every group on its own.

    Shapes: (group, example, number), (group, example, digit), (group, example). Examples that are
    not `used` do not count.
    """
    share = (used / used.sum(1, keepdim=True))[..., None]
    middle = (states * share).sum(1, keepdim=True)
    spread = ((states - middle).square() * share).sum(1, keepdim=True).sqrt() + 1e-3
    scaled = (states - middle) / spread
    groups, _, numbers = states.shape
    weights = torch.zeros(groups, numbers, 9, requires_grad=True)
    bias = torch.zeros(groups, 1, 9, requires_grad=True)
    optimizer = torch.optim.LBFGS(
        [weights, bias], max_iter=rounds, line_search_fn="strong_wolfe", history_size=20
    )

    def loss() -> Tensor:
        optimizer.zero_grad()
        errors = F.binary_cross_entropy_with_logits(
            scaled @ weights + bias, possible, reduction="none"
        )
        total = (errors * share).sum() / 9 + PENALTY * weights.square().sum()
        total.backward()  # type: ignore[no-untyped-call]
        return total

    optimizer.step(loss)  # type: ignore[no-untyped-call]
    with torch.no_grad():
        plain = weights / spread.transpose(1, 2)
        return Probe(plain, bias - middle @ plain)


def told_apart(
    readings: Floats, possible: Flags, puzzle: NDArray[np.intp], seed: int = 0
) -> Interval:
    """How often a possible digit gets a higher reading than an impossible one; guessing gives 0.5.

    This is the area under the ROC curve. Ties count half. The 95% interval comes from drawing the
    puzzles again and again, because digits of the same puzzle are not independent.
    """
    _, rank = np.unique(readings, return_inverse=True)

    def share(times: NDArray[np.int64]) -> float:
        """`times`: how often each puzzle counts."""
        weight = times[puzzle]
        yes = np.bincount(rank, weight * possible)
        no = np.bincount(rank, weight * ~possible)
        return float(yes @ (no.cumsum() - no / 2) / (yes.sum() * no.sum()))

    puzzles = int(puzzle.max()) + 1
    rng = np.random.default_rng(seed)
    draws = rng.multinomial(puzzles, np.full(puzzles, 1 / puzzles), size=RESAMPLES)
    low, high = np.quantile([share(times) for times in draws], [0.025, 0.975])
    return Interval(share(np.ones(puzzles, dtype=np.int64)), float(low), float(high))


@dataclass(frozen=True)
class Puzzles:
    grids: Grids
    solutions: Grids

    @property
    def empty(self) -> Flags:
        empty: Flags = self.grids == 0
        return empty

    @property
    def possible(self) -> Flags:
        return possible_digits(self.grids)

    @property
    def judged(self) -> Flags:
        """The digits that count in the comparison: in empty cells, all but the right answer.

        The answer is always possible, and the network is trained to find it. Leaving it out keeps
        the probe from scoring by knowing the solution.
        """
        flags: Flags = np.logical_and(self.empty[..., None], self.solutions[..., None] != DIGITS)
        return flags

    def shuffled(self, seed: int) -> "Puzzles":
        order = np.random.default_rng(seed).permutation(len(self.grids))
        return Puzzles(self.grids[order], self.solutions[order])


def fit_shared(states: Floats, puzzles: Puzzles, labels: Puzzles | None = None) -> Probe:
    """One probe for all cells and steps. States: (step, puzzle, 81, number).

    `labels`: puzzles to take the possible digits from, if not the same ones.
    """
    labels = labels or puzzles
    used = puzzles.empty & labels.empty
    examples = torch.from_numpy(states[:, used]).flatten(0, 1)[None]
    possible = torch.from_numpy(labels.possible[used]).float().repeat(len(states), 1)[None]
    return fit(examples, possible, torch.ones(examples.shape[:2]))


def fit_per_cell(states: Floats, puzzles: Puzzles) -> Probe:
    """A probe for each of the 81 cells. States: (puzzle, 81, number)."""
    return fit(
        torch.from_numpy(states).transpose(0, 1),
        torch.from_numpy(puzzles.possible).float().transpose(0, 1),
        torch.from_numpy(puzzles.empty).float().T,
    )


def compare(readings: Floats, puzzles: Puzzles) -> Interval:
    """Readings: (puzzle, 81, 9)."""
    judged = puzzles.judged
    return told_apart(readings[judged], puzzles.possible[judged], np.nonzero(judged)[0])


def details(readings: Floats, puzzles: Puzzles) -> dict[str, float]:
    """How good the reading is when it has to say yes or no."""
    says, possible, judged = readings > 0, puzzles.possible, puzzles.judged
    right = says == possible
    allowed = judged & possible
    # Digits that the clues allow, but that fall away once the singles on the board are filled in.
    soon_gone = allowed & ~possible_digits(fill_singles(puzzles.grids, puzzles.solutions))
    shares = {
        "digits_right": right[puzzles.empty].mean(),
        "digits_right_if_all_impossible": 1 - possible[puzzles.empty].mean(),
        "cells_right": right[puzzles.empty].all(1).mean(),
        "impossible_read_as_possible": says[judged & ~possible].mean(),
        "possible_left_out": (~says)[allowed].mean(),
        "possible_left_out_if_a_single_rules_it_out": (~says)[soon_gone].mean(),
        "possible_left_out_otherwise": (~says)[allowed & ~soon_gone].mean(),
    }
    return {name: round(float(share), 4) for name, share in shares.items()}


def untrained(config: Config) -> Solver:
    torch.manual_seed(0)
    return Solver(config).eval().requires_grad_(False)


def first_states(solver: Solver, grids: Grids) -> Floats:
    """The state after one step, (puzzle, 81, number)."""
    parts = []
    for puzzle in torch.from_numpy(grids).long().split(500):  # type: ignore[no-untyped-call]
        y, z, _ = solver(puzzle, *solver.start(len(puzzle)))
        parts.append(torch.cat([y, z], dim=-1))
    return torch.cat(parts).numpy()


def measure(network: Path, config: Config) -> tuple[dict[str, Any], Probe]:
    many = Puzzles(*generate(PER_CELL_PUZZLES, FIT_SEED))
    fitting = Puzzles(many.grids[:FIT_PUZZLES], many.solutions[:FIT_PUZZLES])
    test = Puzzles(*generate(TEST_PUZZLES, TEST_SEED))
    rows: list[dict[str, Any]] = []

    def add(name: str, by_step: Sequence[Interval]) -> None:
        """`by_step`: one result for each of STEPS, or only for the first."""
        steps = {step: asdict(at) for step, at in zip(STEPS, by_step, strict=False)}
        rows.append({"reads": name, "steps": steps})
        print(name, [round(at.value, 3) for at in by_step], flush=True)

    def read(probe: Probe, states: Floats) -> list[Interval]:
        return [compare(probe.read(torch.from_numpy(at)).numpy(), test) for at in states]

    states, scores = inner_states(network, np.concatenate([fitting.grids, test.grids]))
    state_probe = fit_shared(states[:, :FIT_PUZZLES], fitting)
    add("inner state", read(state_probe, states[:, FIT_PUZZLES:]))
    score_probe = fit_shared(scores[:, :FIT_PUZZLES], fitting)
    add("answer scores", read(score_probe, scores[:, FIT_PUZZLES:]))

    # The rarer a digit is among the clues, the more places it has left.
    clues = -(test.grids[..., None] == DIGITS).sum(1, keepdims=True).astype(np.float32)
    counted = np.broadcast_to(clues, (TEST_PUZZLES, CELLS, 9))
    add("clues with the digit, counted on the whole board", [compare(counted, test)])

    blank = untrained(config)
    probe = fit_shared(first_states(blank, fitting.grids)[None], fitting)
    add("inner state before training", read(probe, first_states(blank, test.grids)[None]))

    # A deep untrained network scrambles its input, and differently for every cell. This one makes
    # it as easy as possible: a single round, and a probe for each cell.
    shallow = untrained(Config(config.width, layers=1, h_cycles=1, l_cycles=1))
    own = fit_per_cell(first_states(shallow, many.grids), many)
    seen = torch.from_numpy(first_states(shallow, test.grids)).transpose(0, 1)
    readings = own.read(seen).transpose(0, 1).numpy()
    add("one round before training, a probe per cell", [compare(readings, test)])

    # Each wrong probe is off in a direction of its own, so the interval is the range of several.
    values = [
        read(
            fit_shared(states[:1, :FIT_PUZZLES], fitting, fitting.shuffled(seed)),
            states[:1, FIT_PUZZLES:],
        )[0].value
        for seed in range(SHUFFLES)
    ]
    add(
        "inner state, lists of other puzzles",
        [Interval(float(np.mean(values)), min(values), max(values))],
    )

    first = state_probe.read(torch.from_numpy(states[0, FIT_PUZZLES:])).numpy()
    return {"told_apart": rows, "first_step": details(first, test)}, state_probe


def example(network: Path, probe: Probe) -> dict[str, Any]:
    """What the probe reads after the first step on one puzzle; the browser must read the same."""
    grids, _ = generate(1, TEST_SEED)
    state = torch.from_numpy(inner_states(network, grids)[0][0])
    says = probe.read(state)[0].numpy() > 0
    return {
        "puzzle": "".join(map(str, grids[0])),
        "possible": [
            "".join(map(str, DIGITS[row])) if clue == 0 else ""
            for row, clue in zip(says, grids[0], strict=True)
        ],
    }


def tool_stamp(network: Path, log: Path) -> dict[str, Any]:
    folder = Path(__file__).parent
    digest = hashlib.md5(usedforsecurity=False)
    for name in ("model.py", "probe.py", "puzzles.py"):
        digest.update(name.encode())
        digest.update((folder / name).read_bytes())
    return {
        "tool": "sudoku_ml.solver.probe",
        "version": version("sudoku-ml"),
        "source_md5": digest.hexdigest(),
        "network_sha256": hashlib.sha256(network.read_bytes()).hexdigest(),
        "network_log": log.name,
        "python": platform.python_version(),
        "torch": version("torch"),
        "onnxruntime": version("onnxruntime"),
        "settings": {
            "fit_puzzles": FIT_PUZZLES,
            "fit_seed": FIT_SEED,
            "per_cell_puzzles": PER_CELL_PUZZLES,
            "test_puzzles": TEST_PUZZLES,
            "test_seed": TEST_SEED,
            "penalty": PENALTY,
            "resamples": RESAMPLES,
            "shuffles": SHUFFLES,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Reads possible digits from the network's state.")
    parser.add_argument("log", type=Path, help="log.json of the network's training")
    parser.add_argument("--network", type=Path, default=NETWORK)
    parser.add_argument("--report", type=Path, default=ROOT / "ml/reports/solver-probe.json")
    parser.add_argument("--weights", type=Path, default=NETWORK.with_name("probe.json"))
    args = parser.parse_args()

    config = Config(**json.loads(args.log.read_text(encoding="utf-8"))["config"])
    results, probe = measure(args.network, config)
    stamp = tool_stamp(args.network, args.log)
    report = json.dumps({"stamp": stamp, **results}, indent=1)
    args.report.write_text(report + "\n", encoding="utf-8")

    trained, _, _, blank, *_ = results["told_apart"]
    for_browser = {
        "networkSha256": stamp["network_sha256"],
        "testPuzzles": TEST_PUZZLES,
        "toldApart": round(trained["steps"][1]["value"], 4),
        "toldApartBeforeTraining": round(blank["steps"][1]["value"], 4),
        "example": example(args.network, probe),
        "bias": [round(value, 5) for value in probe.bias.flatten().tolist()],
        "weights": [[round(value, 5) for value in row] for row in probe.weights[0].tolist()],
    }
    args.weights.write_text(json.dumps(for_browser) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
