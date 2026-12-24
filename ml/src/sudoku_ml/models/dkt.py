"""DKT (Deep Knowledge Tracing): a neural network that learns by itself to sum up a player.

In BKT and Elo we write down how a player learns. Here we do not: after every attempt a GRU
network updates a summary vector, and the chances of success are read from that vector.

        input   : technique and outcome of the last attempt (a single 1 per pair, the rest 0)
        summary : a vector of length `hidden_size`; everything known about the player
        output  : for each technique, the chance of success at the next attempt

Before the first attempt nothing is known, so the input is all zeros.
"""

import copy
import random
from collections.abc import Sequence

import torch
from torch import Tensor, nn
from torch.nn.functional import binary_cross_entropy_with_logits
from torch.nn.utils.rnn import pad_sequence

from sudoku_ml.data import Attempt, History, Question

VALIDATION_SHARE = 0.15
VALIDATION_BATCH = 50
"""Players whose loss is worked out at once. More take too much memory when histories are long."""


class Network(nn.Module):
    def __init__(self, techniques: int, hidden_size: int) -> None:
        super().__init__()
        self.gru = nn.GRU(2 * techniques, hidden_size, batch_first=True)
        self.output = nn.Linear(hidden_size, techniques)

    def forward(self, inputs: Tensor, summary: Tensor | None = None) -> tuple[Tensor, Tensor]:
        """A logit per technique at each step, and the last summary vector."""
        summaries, last = self.gru(inputs, summary)
        return self.output(summaries), last


class DeepKnowledgeTracing:
    name = "DKT (GRU)"

    def __init__(
        self,
        hidden_size: int = 32,
        learning_rate: float = 0.01,
        batch_size: int = 8,
        max_epochs: int = 100,
        patience: int = 10,
        seed: int = 0,
    ) -> None:
        self.hidden_size = hidden_size
        self.learning_rate = learning_rate
        self.batch_size = batch_size
        self.max_epochs = max_epochs
        self.patience = patience
        self.seed = seed
        self.index: dict[str, int] = {}
        self.overall_rate = 0.5
        self.network: Network | None = None

    def fit(self, histories: Sequence[History]) -> None:
        """Sets aside some training players; stops once the loss on them no longer falls."""
        attempts = [attempt for history in histories for attempt in history.attempts]
        techniques = sorted({attempt.question.technique for attempt in attempts})
        self.index = {technique: i for i, technique in enumerate(techniques)}
        self.overall_rate = (sum(a.success for a in attempts) + 1) / (len(attempts) + 2)
        self.network = None

        players = [history for history in histories if history.attempts]
        if len(players) < 2:
            return  # No separate player to choose the stopping point; the network is not trained.
        shuffler = random.Random(self.seed)
        shuffler.shuffle(players)
        held_out = max(1, round(VALIDATION_SHARE * len(players)))
        validation, training = players[:held_out], players[held_out:]

        with torch.random.fork_rng(devices=[]):
            torch.manual_seed(self.seed)
            self.network = Network(len(self.index), self.hidden_size)
        self.train(self.network, training, validation, shuffler)

    def train(
        self,
        network: Network,
        training: list[History],
        validation: list[History],
        shuffler: random.Random,
    ) -> None:
        optimizer = torch.optim.Adam(network.parameters(), lr=self.learning_rate)
        best_loss = float("inf")
        best_weights = copy.deepcopy(network.state_dict())
        epochs_without_progress = 0
        for _ in range(self.max_epochs):
            shuffler.shuffle(training)
            for start in range(0, len(training), self.batch_size):
                optimizer.zero_grad()
                self.loss(network, training[start : start + self.batch_size]).backward()  # type: ignore[no-untyped-call]
                nn.utils.clip_grad_norm_(network.parameters(), 1.0)
                optimizer.step()

            loss = self.validation_loss(network, validation)
            if loss < best_loss:
                best_loss, epochs_without_progress = loss, 0
                best_weights = copy.deepcopy(network.state_dict())
            else:
                epochs_without_progress += 1
                if epochs_without_progress == self.patience:
                    break
        network.load_state_dict(best_weights)

    def validation_loss(self, network: Network, histories: Sequence[History]) -> float:
        total = 0.0
        with torch.no_grad():
            for start in range(0, len(histories), VALIDATION_BATCH):
                batch = histories[start : start + VALIDATION_BATCH]
                attempts = sum(len(history.attempts) for history in batch)
                total += self.loss(network, batch).item() * attempts
        return total / sum(len(history.attempts) for history in histories)

    def loss(self, network: Network, histories: Sequence[History]) -> Tensor:
        """Mean log loss per attempt; the same metric as in the evaluation."""
        inputs = pad_sequence([self.encode_inputs(h) for h in histories], batch_first=True)
        logits, _ = network(inputs)
        # Players have different numbers of attempts; padding steps do not enter the loss.
        chosen = torch.cat(
            [
                logits[
                    row,
                    range(len(h.attempts)),
                    [self.index[a.question.technique] for a in h.attempts],
                ]
                for row, h in enumerate(histories)
            ]
        )
        outcomes = torch.tensor([float(a.success) for h in histories for a in h.attempts])
        return binary_cross_entropy_with_logits(chosen, outcomes)

    def encode_inputs(self, history: History) -> Tensor:
        """The input at step t is attempt t-1: the network cannot see the outcome it predicts."""
        inputs = torch.zeros(len(history.attempts), 2 * len(self.index))
        columns = [self.column(attempt) for attempt in history.attempts[:-1]]
        inputs[range(1, len(history.attempts)), columns] = 1
        return inputs

    def column(self, attempt: Attempt) -> int:
        """The slot in the input vector for this technique and outcome."""
        return 2 * self.index[attempt.question.technique] + attempt.success

    def start_player(self) -> "DktTracker":
        return DktTracker(self)


class DktTracker:
    def __init__(self, model: DeepKnowledgeTracing) -> None:
        self.model = model
        self.summary: Tensor | None = None
        self.chances: list[float] = []
        self.read(torch.zeros(2 * len(model.index)))

    def read(self, vector: Tensor) -> None:
        """Feeds the attempt to the network; keeps the new summary and all the chances."""
        if self.model.network is None:
            return
        with torch.no_grad():
            # The network expects (player, step, feature); here there is one player and one step.
            logits, self.summary = self.model.network(vector.view(1, 1, -1), self.summary)
        self.chances = torch.sigmoid(logits[0, 0]).tolist()

    def predict(self, question: Question) -> float:
        # The network has no output for a technique it never saw in training.
        if self.model.network is None or question.technique not in self.model.index:
            return self.model.overall_rate
        return self.chances[self.model.index[question.technique]]

    def observe(self, attempt: Attempt) -> None:
        if attempt.question.technique in self.model.index:
            vector = torch.zeros(2 * len(self.model.index))
            vector[self.model.column(attempt)] = 1
            self.read(vector)
