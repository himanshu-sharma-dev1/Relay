#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
uv sync --frozen
source .venv/bin/activate
python scripts/check_docs.py
npm --prefix clients/node test
node --experimental-strip-types --test frontend/timing.test.mjs
frontend/node_modules/.bin/tsc --noEmit --target es2022 --module nodenext clients/node/index.d.mts
ruff check --config pyproject.toml apps tests config scripts/*.py manage.py clients/python clients/starter examples/fielddesk examples/connected examples/parcel_demo.py examples/flightdesk.py examples/catalog_check.py
ruff format --config pyproject.toml --check apps tests config scripts/*.py manage.py clients/python clients/starter examples/fielddesk examples/connected examples/parcel_demo.py examples/flightdesk.py examples/catalog_check.py
node --test examples/connected/ledger.test.mjs
python manage.py check
python manage.py makemigrations --check --dry-run
RELAY_DEMO=1 RELAY_AI_PROVIDER=off RELAY_AI_KEY='' python manage.py test
python manage.py replay
npm --prefix frontend run build
if [[ "${GITHUB_ACTIONS:-}" == "true" || "${RELAY_TEST_TEAM:-0}" == "1" ]]; then
  python manage.py test tests.browser_team
fi
if [[ "${GITHUB_ACTIONS:-}" == "true" || "${RELAY_TEST_EXAMPLES:-0}" == "1" ]]; then
  python scripts/showcase.py --exercise
fi
