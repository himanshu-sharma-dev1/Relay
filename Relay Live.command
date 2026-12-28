#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
uv sync --frozen --inexact
index=frontend/dist/index.html
if [[ ! -f "$index" || frontend/package-lock.json -nt "$index" || ! -x frontend/node_modules/.bin/vite ]]; then
  npm --prefix frontend ci
  npm --prefix frontend run build
elif [[ -n "$(find frontend/src frontend/index.html frontend/vite.config.js examples/n8n-agent.json -newer "$index" -print -quit)" ]]; then
  npm --prefix frontend run build
fi
exec .venv/bin/python scripts/live.py --open
