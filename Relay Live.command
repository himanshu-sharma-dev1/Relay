#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ] || [ ! -f frontend/dist/index.html ]; then
  uv sync --frozen
  npm --prefix frontend ci
  npm --prefix frontend run build
fi
exec .venv/bin/python scripts/live.py --open
