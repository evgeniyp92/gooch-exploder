FROM oven/bun:1 AS base
WORKDIR /app

# ─── Install dependencies ────────────────────────────────────────────────────
# Copy lockfile and package.json first for layer caching — dependencies only
# re-install when these files change, not on every code change.
FROM base AS install
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# ─── Production image ────────────────────────────────────────────────────────
FROM base
COPY --from=install /app/node_modules ./node_modules
COPY package.json bun.lock ./
COPY src ./src

# The bot stores per-guild config in /app/config.json.bak.
# Mount a PVC at /app to persist this file across pod restarts.
# (See k8s/deployment.yaml for the volume mount.)

USER bun
CMD ["bun", "run", "src/index.ts"]
