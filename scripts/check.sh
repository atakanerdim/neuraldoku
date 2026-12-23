#!/usr/bin/env bash
# The same checks as CI. The browser test is separate: cd web && npm run test:e2e
set -euo pipefail
cd "$(dirname "$0")/.."

(cd web && npm run check)
(cd league && npm run check)
cd ml
uv run --locked ruff format --check .
uv run --locked ruff check .
uv run --locked mypy
uv run --locked pytest
