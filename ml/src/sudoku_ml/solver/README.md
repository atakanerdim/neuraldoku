# Solver network

A small recursive network that learns sudoku from solved examples; nobody tells it the rules. The
"Solver" page of the app shows it working step by step.

Reading order:

1. `puzzles.py`: generates the training puzzles and checks answers against the rules. No external data.
2. `model.py`: the network itself.
3. `train.py`: the training loop and the measurements.
4. `export.py`: converts the trained network to `web/src/solver/network.onnx`, which the browser opens.
5. `notebook.py`: builds the notebook that runs the training on Kaggle.

```bash
cd ml
uv run python -m sudoku_ml.solver.notebook solver-training.ipynb        # the file to upload to Kaggle
uv run python -m sudoku_ml.solver.export out ../web/src/solver/network.onnx
cd ../web && npm run measure-arena   # the arena shows measured results; a test fails until this is done
```

`export` expects `model.safetensors` and `log.json`, downloaded from Kaggle, in the `out` folder.
`log.json` records the settings, hardware, duration and every measurement of the training run.

When the network in the app is replaced, its log goes to `ml/reports`, the numbers in the main README and
in `docs/technical-report.md` (section 7) change with it (`tests/test_docs.py` checks them), and
`cd web && npm run readme:images` redraws the pictures.
