#!/usr/bin/env bash
# Installs all dependencies in a fresh clone. Needs: Node (.nvmrc) and uv.
set -euo pipefail
cd "$(dirname "$0")/.."

(cd web && npm ci)
(cd league && npm ci)
(cd ml && uv sync --locked)
