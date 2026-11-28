# syntax=docker/dockerfile:1
# AgentLoom media worker, CPU profile (media-worker.md, packaging.md §2).
# Build context is the repo root: docker compose build worker

FROM python:3.12-slim-bookworm
COPY --from=ghcr.io/astral-sh/uv:0.9.26 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    AGENTLOOM_DATA_DIR=/data
WORKDIR /worker
COPY workers/python/pyproject.toml workers/python/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project
COPY workers/python/ ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev
RUN useradd --uid 1000 --create-home worker && mkdir -p /data && chown worker:worker /data
COPY docker/entrypoint.sh /usr/local/bin/agentloom-entrypoint
VOLUME /data
EXPOSE 8700
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["python", "-m", "agentloom_worker.healthcheck"]
ENTRYPOINT ["agentloom-entrypoint"]
# 0.0.0.0 is only reachable inside the compose network; the port is not published.
CMD ["agentloom-worker", "--host", "0.0.0.0", "--port", "8700"]
