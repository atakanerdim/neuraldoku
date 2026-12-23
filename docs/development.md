# Development

- `web/`: React + TypeScript app. `ml/`: Python training and evaluation package. `league/`: server for an optional league, not online ([README](../league/README.md)).
- Needs: Node (`.nvmrc`) and uv.
- Setup: `./scripts/setup.sh`
- All checks (format, lint, types, tests, build): `./scripts/check.sh`
- Development server: `cd web && npm run dev`
- Browser test: `cd web && npm run test:e2e`. If Playwright's browser is missing, first run `npx playwright install chromium`. To use a browser you already have, set `CHROMIUM_PATH`.
- Phone layouts, upright and on its side: tested in `web/e2e/phone.spec.ts`.
- Event log format: `web/src/game/events.ts`; sample shared with `ml/`: `shared/event-log-sample.json`.
- Counting rule (log → attempts): `web/src/predict/attempts.ts` and `ml/src/sudoku_ml/event_log.py`; both are tested on `shared/counting-rules-sample.json`, written by hand.
- Prediction interface: `web/src/predict/types.ts`. `shared/player-models-sample.json` tests that it gives the same numbers as Python; if a Python model changes: `cd ml && uv run python tests/test_web_sample.py`.
- Solver arena: `web/src/arena/results.json` holds measured numbers. If `network.onnx`, the techniques or the puzzles a seed gives change, a test fails until `cd web && npm run measure-arena` has run.
- The whole loop with simulated players: `web/src/loop`. `ml/reports/loop.json` holds the measured numbers. If the picking rule, the decision model or the puzzles change, a test fails until `cd web && npm run measure-loop` has run (about 4 minutes); then update section 6 of the technical report.
- The solver network's “pencil marks”: `web/src/solver/probe.json` belongs to one `network.onnx`. If the network changes, a test fails until `cd ml && uv run python -m sudoku_ml.solver.probe reports/<log of the network>.json` has run.
- README pictures (`docs/images`) are drawn from the running app: `cd web && npm run readme:images` (needs uv). Redraw them when a page they show changes.
- Numbers in `README.md` and `docs/technical-report.md` are tested against `ml/reports` (`ml/tests/test_docs.py`).
- Installing the site, offline use and the Android app: `docs/android.md`. The site is tested in `web/e2e/offline.spec.ts`, the app on an emulator by `.github/workflows/android.yml`.
- CI (`.github/workflows/ci.yml`) runs the same checks and the browser test on `main` and on pull requests.
