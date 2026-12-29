ARG BUN_VERSION=1.5.0

# Runs on the build machine's own platform, so that building for another one
# needs no emulation. Only works while no production dependency has native code.
FROM --platform=$BUILDPLATFORM oven/bun:${BUN_VERSION}-slim AS dependencies
WORKDIR /app

COPY package.json bun.lock* ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --production --ignore-scripts

FROM oven/bun:${BUN_VERSION}-slim
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080

COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src/ ./src/

USER bun
EXPOSE 8080

# The start interval, which makes a new container healthy at once, needs Docker 25
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --start-interval=1s --retries=3 \
    CMD ["bun", "src/health-check.ts"]

CMD ["bun", "src/index.ts"]
