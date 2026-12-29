FROM node:22-bookworm-slim AS browser
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY examples/n8n-agent.json /examples/n8n-agent.json
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.18 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY config/ config/
COPY apps/ apps/
COPY examples/ examples/
COPY clients/ clients/
COPY scripts/ scripts/
COPY manage.py ./
COPY --from=browser /ui/dist frontend/dist
RUN useradd --create-home relay && mkdir staticfiles && chown relay staticfiles && DJANGO_SECRET_KEY=build-only python manage.py collectstatic --noinput
USER relay
CMD ["gunicorn","--bind","0.0.0.0:8765","--threads","4","config.wsgi"]
