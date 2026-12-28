#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
uv sync --frozen
source .venv/bin/activate
python scripts/check_docs.py
ruff check --config pyproject.toml apps tests config scripts/*.py manage.py clients/python examples/fielddesk
ruff format --config pyproject.toml --check apps tests config scripts/*.py manage.py clients/python examples/fielddesk
python manage.py check
python manage.py makemigrations --check --dry-run
RELAY_DEMO=1 RELAY_AI_PROVIDER=off RELAY_AI_KEY='' python manage.py test
python manage.py replay
npm --prefix frontend run build
if [[ "${GITHUB_ACTIONS:-}" == "true" || "${RELAY_TEST_TEAM:-0}" == "1" ]]; then
  python manage.py test tests.browser_team
fi
