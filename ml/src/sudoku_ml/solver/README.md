# Solver network

A small recursive network that learns sudoku from solved examples; nobody tells it the rules. The
"Solver" page of the app shows it working step by step.

Reading order:

1. `puzzles.py`: generates the training puzzles and checks answers against the rules. No external data.
2. `model.py`: the network itself.
3. `train.py`: the training loop and the measurements.
4. `export.py`: converts the trained network to `web/src/solver/network.onnx`, which the browser opens.
5. `notebook.py`: builds the notebook that runs the training on Kaggle.
6. `probe.py`: reads the digits that the network counts as possible from its inner state, and tests
   how far that reading can be trusted.
7. `measure.py`: measures a trained network on a file of puzzles, such as Sudoku-Extreme.

```bash
cd ml
uv run python -m sudoku_ml.solver.notebook solver-training.ipynb        # the file to upload to Kaggle
uv run python -m sudoku_ml.solver.export out ../web/src/solver/network.onnx
uv run python -m sudoku_ml.solver.probe reports/solver-early.json       # the log of that network
cd ../web && npm run measure-arena   # the arena shows measured results; a test fails until this is done
```

`export` expects `model.safetensors` and `log.json`, downloaded from Kaggle, in the `out` folder.
`log.json` records the settings, hardware, duration and every measurement of the training run.

`probe` takes about two minutes with the early network, and longer with a larger one. It writes
`ml/reports/solver-probe.json` and `web/src/solver/probe.json`. The second file belongs to one
network: a test fails if `network.onnx` changes and the probe is not fitted again.

When the network in the app is replaced, its log goes to `ml/reports`, the probe is fitted with that log
(what the texts say about it may then need a new look), the numbers in the main README and in `docs/technical-report.md` (section 7) change with it (`tests/test_docs.py` checks them), and
`cd web && npm run readme:images` redraws the pictures.
