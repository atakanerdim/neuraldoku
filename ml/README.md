# sudoku-ml: player prediction models

The question: will the player fill the cell in front of them correctly on the first try, without a hint, using the technique that cell needs?

Reading order (all under `src/sudoku_ml/`; the only external library is PyTorch, for DKT):

1. `data.py`: attempts and player history.
2. `event_log.py`: from the game's record file to attempts, and the counting rules.
3. `models/base.py`: the interface shared by all models.
4. `models/baseline.py`, `markov.py`, `bkt.py`, `elo.py`, `dkt.py`: the models, from simple to complex.
5. `evaluation.py`: metrics, and cross-validation split by player.
6. `simulation.py`, `compare.py`: simulated players and the comparison command.
7. `human_times.py`: the difficulty rating against solving times of real people.

```bash
uv run python -m sudoku_ml.compare                          # simulated players
uv run python -m sudoku_ml.compare --log a.json b.json      # records downloaded from the game
```

Human data: [reports/human-times.md](reports/human-times.md) compares the difficulty rating with real solving times.
It does not test the player models.

The model comparisons in `reports/` are simulated data (`simulation.json` 300 players, `simulation-30-players.json` 30).
Markov, BKT and Elo each win in the world generated from their own assumption. This shows that the tool and
the models work correctly; it does not show which one is good on real players. DKT is given no assumption:
with 300 players it comes second in every world, with 30 it falls further behind the model that generated the data.
