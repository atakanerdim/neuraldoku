"""Training puzzles: generates sudokus with one solution and checks answers against the rules.

No external dataset is used. The same seed gives the same puzzles.
"""

from concurrent.futures import ThreadPoolExecutor

import numba
import numpy as np
from numpy.typing import NDArray

Grids = NDArray[np.int8]
"""(puzzle, 81) array, row by row. 0 = empty, 1-9 = digit."""

ROW = np.arange(81) // 9
COLUMN = np.arange(81) % 9
BOX = ROW // 3 * 3 + COLUMN // 3
CHUNK = 1000


@numba.njit(nogil=True)
def _used(grid):  # type: ignore[no-untyped-def]
    """Bits of the digits already used in each row, column and box."""
    used = np.zeros((3, 9), dtype=np.int64)
    for cell in range(81):
        if grid[cell]:
            bit = 1 << (grid[cell] - 1)
            used[0, ROW[cell]] |= bit
            used[1, COLUMN[cell]] |= bit
            used[2, BOX[cell]] |= bit
    return used


@numba.njit(nogil=True)
def _search(grid, used, limit, keep):  # type: ignore[no-untyped-def]
    """Backtracking from the cell with fewest candidates; stops after `limit` solutions.

    `keep`: start from a random digit and leave the first solution found in `grid`.
    Otherwise `grid` is restored before returning.
    """
    best, best_free, best_count = -1, 0, 10
    for cell in range(81):
        if grid[cell]:
            continue
        free = 0x1FF & ~(used[0, ROW[cell]] | used[1, COLUMN[cell]] | used[2, BOX[cell]])
        count = 0
        rest = free
        while rest:
            rest &= rest - 1
            count += 1
        if count < best_count:
            best, best_free, best_count = cell, free, count
            if count <= 1:
                break
    if best == -1:
        return 1
    row, column, box = ROW[best], COLUMN[best], BOX[best]
    first = np.random.randint(9) if keep else 0
    found = 0
    for i in range(9):
        digit = (first + i) % 9
        bit = 1 << digit
        if not best_free & bit:
            continue
        grid[best] = digit + 1
        used[0, row] ^= bit
        used[1, column] ^= bit
        used[2, box] ^= bit
        found += _search(grid, used, limit - found, keep)
        used[0, row] ^= bit
        used[1, column] ^= bit
        used[2, box] ^= bit
        if keep and found:
            return found
        grid[best] = 0
        if found >= limit:
            break
    return found


@numba.njit(nogil=True)
def _generate(count, seed):  # type: ignore[no-untyped-def]
    np.random.seed(seed)
    puzzles = np.zeros((count, 81), dtype=np.int8)
    solutions = np.zeros((count, 81), dtype=np.int8)
    for n in range(count):
        solution = np.zeros(81, dtype=np.int8)
        # The three diagonal boxes do not constrain each other; the search fills in the rest.
        for box in range(3):
            digits = np.random.permutation(9)
            for i in range(9):
                solution[(box * 3 + i // 3) * 9 + box * 3 + i % 3] = digits[i] + 1
        _search(solution, _used(solution), 1, True)
        solutions[n] = solution

        # Empty cells in random order while the solution stays unique. Half of the puzzles are
        # dug as far as possible, the other half stop at a random number of clues.
        fewest = 0 if np.random.random() < 0.5 else np.random.randint(24, 45)
        puzzle = solution.copy()
        clues = 81
        for cell in np.random.permutation(81):
            if clues <= fewest:
                break
            digit = puzzle[cell]
            puzzle[cell] = 0
            if _search(puzzle, _used(puzzle), 2, False) > 1:
                puzzle[cell] = digit
            else:
                clues -= 1
        puzzles[n] = puzzle
    return puzzles, solutions


def generate(count: int, seed: int) -> tuple[Grids, Grids]:
    """`count` puzzles and their unique solutions, generated on all CPU cores."""
    sizes = [min(CHUNK, count - start) for start in range(0, count, CHUNK)]
    _generate(1, 0)  # compile in one thread first; compiling in several at once crashes
    seeds = np.random.SeedSequence(seed).generate_state(len(sizes))
    with ThreadPoolExecutor() as pool:
        parts = list(pool.map(_generate, sizes, seeds.tolist()))
    return np.concatenate([p for p, _ in parts]), np.concatenate([s for _, s in parts])


def solved(puzzles: Grids, answers: Grids) -> NDArray[np.bool_]:
    """Does each answer keep the clues and hold 1-9 once in every row, column and box?"""
    result: NDArray[np.bool_] = ((puzzles == 0) | (puzzles == answers)).all(1)
    one_hot = answers[:, :, None] == np.arange(1, 10)
    for unit in (ROW, COLUMN, BOX):
        for index in range(9):
            result &= (one_hot[:, unit == index].sum(1) == 1).all(1)
    return result


def parse(text: str) -> Grids:
    """One puzzle per line; an empty cell is . or 0."""
    rows = [line.strip().replace(".", "0") for line in text.splitlines() if line.strip()]
    return np.array([[int(ch) for ch in row] for row in rows], dtype=np.int8)
