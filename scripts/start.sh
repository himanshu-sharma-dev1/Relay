#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export RELAY_LOCAL_IMPORT="${RELAY_LOCAL_IMPORT:-1}"
uv sync --frozen
if [ ! -x frontend/node_modules/.bin/vite ] || [ frontend/package-lock.json -nt frontend/node_modules/.package-lock.json ]; then
  npm --prefix frontend ci
fi
npm --prefix frontend run build
.venv/bin/python manage.py migrate --noinput
.venv/bin/python manage.py collectstatic --noinput
echo "Relay is starting on http://127.0.0.1:${PORT:-8765}"
exec .venv/bin/gunicorn --bind "127.0.0.1:${PORT:-8765}" --workers 1 --threads 4 config.wsgi
