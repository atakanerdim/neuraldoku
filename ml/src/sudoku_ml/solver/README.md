# Solver network

A small recursive network that learns sudoku from solved examples; nobody tells it the rules. The
"Solver" page of the app shows it working step by step.

The app has two networks of this design:

| | First network | Trained network |
|---|---|---|
| File in `web/src/solver` | `network.onnx` | `trained.onnx` |
| Training log in `ml/reports` | `solver-early.json` | `solver-trained.json` |
| Trained for | 25 minutes on a CPU | 11 hours on one GPU |
| Used by | the "Can you break it?" page and the studies below | everything else |

Reading order:

1. `puzzles.py`: generates the training puzzles and checks answers against the rules. No external data.
2. `model.py`: the network itself.
3. `train.py`: the training loop and the measurements.
4. `export.py`: converts a network to ONNX, the format that the browser opens.
5. `notebook.py`: builds the notebook that runs the training on Kaggle.
6. `probe.py`: reads the digits that the network counts as possible from its inner state, and tests
   how far that reading can be trusted.
7. `intervene.py`: changes that list inside the network and watches whether the answer changes.
8. `confidence.py`: measures which puzzles are hard for the network and whether it knows when it is
   wrong.
9. `measure.py`: measures a trained network on a file of puzzles, such as Sudoku-Extreme.
10. `versions.py`: shows the network the same puzzle in several versions, and compares that with
    spending the same number of steps on the original puzzle.
11. `ablation.py`: trains the network with parts of its repetition removed, for the same time.
12. `difficulty.py`: tests whether the puzzles that are hard for the network are also hard for people,
    and for the same reasons.

```bash
cd ml
uv run python -m sudoku_ml.solver.notebook solver-training.ipynb        # the file to upload to Kaggle
uv run python -m sudoku_ml.solver.export out ../web/src/solver/trained.onnx \
  --start ../web/src/solver/trained-start.json
uv run python -m sudoku_ml.solver.probe reports/solver-early.json       # the first network
uv run python -m sudoku_ml.solver.probe reports/solver-trained.json --network ../web/src/solver/trained.onnx \
  --report reports/solver-probe-trained.json --weights ../web/src/solver/probe-trained.json
uv run python -m sudoku_ml.solver.intervene reports/solver-early.json   # after the probe
uv run python -m sudoku_ml.solver.confidence
uv run python -m sudoku_ml.solver.intervene reports/solver-trained.json --network ../web/src/solver/trained.onnx \
  --weights ../web/src/solver/probe-trained.json --puzzles extreme --draws 5 \
  --report reports/solver-intervention-trained.json                     # after the probe
uv run python -m sudoku_ml.solver.confidence --network ../web/src/solver/trained.onnx \
  --report reports/solver-confidence-trained.json
uv run python -m sudoku_ml.solver.difficulty                            # needs npm ci in web/
uv run python -m sudoku_ml.solver.versions reports/solver-early.json    # needs npm ci in web/
cd ../web && npm run measure-arena   # the arena shows measured results; a test fails until this is done
```

`export` expects `model.safetensors` and `log.json`, downloaded from Kaggle, in the `out` folder.
`log.json` records the settings, hardware, duration and every measurement of the training run.

`probe` takes about two minutes with the early network, and longer with a larger one. It writes
`ml/reports/solver-probe.json` and `web/src/solver/probe.json`. The second file belongs to one
network: a test fails if the network changes and the probe is not fitted again.

`intervene` needs the probe of the same network and also takes about two minutes. It writes
`ml/reports/solver-intervention.json`; a test fails if the network or the probe changes and it has not
run again. The trained network is almost always 100% sure of new puzzles, so it is tested on the
hundred Sudoku-Extreme puzzles of the arena (`--puzzles extreme`), several times with other digits
(`--draws`). That takes about 15 minutes.

`confidence` needs only the network and takes under two minutes. It writes
`ml/reports/solver-confidence.json`; a test fails if the network changes and it has not run again. With
the trained network it takes about 17 minutes.

`difficulty` takes about 7 minutes on four cores with the early network, and longer with a larger one. It
writes `ml/reports/solver-difficulty.json`; a test fails if the network changes and it has not run
again. It takes `--network` and `--report` like `versions`.

`versions` takes about 11 minutes on four cores with the early network, and longer with a larger one.
It writes `ml/reports/solver-versions.json`; a test fails if the network changes and it has not run
again. To try it on a network that is not in the app yet, export that network to another file and pass
it with `--network`, and a place for the result with `--report`.

`ablation` trains one network per command, for about half an hour on four cores; there are four designs
with three seeds each (see the top of `ablation.py`). It belongs to the design of the early network, not
to its weights, so it does not have to run again when the network is replaced.

When the trained network is replaced, its log goes to `ml/reports`, and the probe, `intervene`,
`confidence`, `measure`, `version_draws` (with `--network` and `--report`) and the arena run again with it;
the numbers in the main README and in `docs/technical-report.md` (section 7) change with it
(`tests/test_docs.py` checks them), and `cd web && npm run readme:images` redraws the pictures. The other
studies belong to the first network, which stays as it is.
