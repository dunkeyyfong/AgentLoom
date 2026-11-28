# syntax=docker/dockerfile:1
# AgentLoom app image: server + Studio + CLI (packaging.md §2). Build: docker compose build app

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TURBO_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

FROM base AS build
# Download every package listed in the lockfile first: this layer is reused until the lockfile changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    --mount=type=cache,id=pnpm-meta,target=/root/.cache/pnpm \
    pnpm fetch --store-dir /pnpm/store
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    --mount=type=cache,id=pnpm-meta,target=/root/.cache/pnpm \
    pnpm install --prefer-offline --frozen-lockfile --store-dir /pnpm/store
RUN pnpm build
# Drop dev dependencies (TypeScript, Vitest, Biome…) from the final image.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    --mount=type=cache,id=pnpm-meta,target=/root/.cache/pnpm \
    pnpm install --prefer-offline --frozen-lockfile --prod --store-dir /pnpm/store

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    AGENTLOOM_DATA_DIR=/data \
    AGENTLOOM_HOST=0.0.0.0 \
    AGENTLOOM_PORT=4777 \
    AGENTLOOM_AUTH=on
WORKDIR /app
COPY --from=build /app /app
COPY docker/entrypoint.sh /usr/local/bin/agentloom-entrypoint
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 4777
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.AGENTLOOM_PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["agentloom-entrypoint"]
CMD ["node", "apps/cli/dist/index.js", "start"]
