"""Tiny recursive network.

Method: "Less is More: Recursive Reasoning with Tiny Networks" (TRM), arxiv.org/abs/2510.04871.
This is a simplified form of the MLP variant in that paper.

The network carries two things: y (the current draft answer) and z (a scratchpad). One small
network updates z several times while looking at the puzzle and the draft, then updates y once
while looking at z. `h_cycles` rounds of this make one "step". After every step the digits of all
81 cells are read from y.
"""

import math
from dataclasses import dataclass

import torch
import torch.nn.functional as F
from torch import Tensor, nn

CELLS = 81
MAX_STEPS = 16


@dataclass(frozen=True)
class Config:
    width: int = 256
    layers: int = 2
    h_cycles: int = 3
    l_cycles: int = 6


def rms_norm(x: Tensor) -> Tensor:
    """Scales the last dimension to unit size, in float32 because squares can overflow float16."""
    wide = x.float()
    return (wide / torch.sqrt(wide.square().mean(-1, keepdim=True) + 1e-5)).to(x.dtype)


def linear(inputs: int, outputs: int) -> nn.Linear:
    layer = nn.Linear(inputs, outputs, bias=False)
    nn.init.normal_(layer.weight, std=1 / math.sqrt(inputs))
    return layer


class SwiGLU(nn.Module):
    """Gated two-layer network: one half computes values, the other how much of them passes."""

    def __init__(self, width: int) -> None:
        super().__init__()
        inner = math.ceil(width * 8 / 3 / 64) * 64
        self.up = linear(width, 2 * inner)
        self.down = linear(inner, width)

    def forward(self, x: Tensor) -> Tensor:
        gate, value = self.up(x).chunk(2, dim=-1)
        out: Tensor = self.down(F.silu(gate) * value)
        return out


class Block(nn.Module):
    """First the cells look at each other, then each cell thinks on its own."""

    def __init__(self, width: int) -> None:
        super().__init__()
        self.across_cells = SwiGLU(CELLS)
        self.within_cell = SwiGLU(width)

    def forward(self, x: Tensor) -> Tensor:
        x = x.transpose(1, 2)
        x = rms_norm(x + self.across_cells(x)).transpose(1, 2)
        return rms_norm(x + self.within_cell(x))


class Solver(nn.Module):
    def __init__(self, config: Config) -> None:
        super().__init__()
        self.config = config
        width = config.width
        self.embed = nn.Embedding(10, width)
        nn.init.normal_(self.embed.weight, std=1 / math.sqrt(width))
        self.blocks = nn.ModuleList(Block(width) for _ in range(config.layers))
        self.head = linear(width, 9)
        # Initial draft and scratchpad: random vectors, the same for every puzzle, not trained.
        self.y_start = nn.Buffer(torch.randn(width))
        self.z_start = nn.Buffer(torch.randn(width))

    def start(self, batch: int) -> tuple[Tensor, Tensor]:
        shape = (batch, CELLS, self.config.width)
        return self.y_start.expand(shape), self.z_start.expand(shape)

    def think(self, state: Tensor, seen: Tensor) -> Tensor:
        state = state + seen
        for block in self.blocks:
            state = block(state)
        return state

    def cycle(self, x: Tensor, y: Tensor, z: Tensor) -> tuple[Tensor, Tensor]:
        for _ in range(self.config.l_cycles):
            z = self.think(z, x + y)
        return self.think(y, z), z

    def forward(self, puzzle: Tensor, y: Tensor, z: Tensor) -> tuple[Tensor, Tensor, Tensor]:
        """One step: the new y, the new z and a score for each of the 9 digits in every cell."""
        x = self.embed(puzzle) * math.sqrt(self.config.width)
        # Only the last round is differentiated in training; earlier ones just advance the draft.
        with torch.no_grad():
            for _ in range(self.config.h_cycles - 1):
                y, z = self.cycle(x, y, z)
        y, z = self.cycle(x, y, z)
        return y, z, self.head(y)
