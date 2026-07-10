# ── build stage ───────────────────────────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app

# Install deps first (cached unless a package.json / lockfile changes).
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/
RUN npm ci

# Build: shared typecheck -> client (vite) -> server (esbuild single bundle).
COPY . .
RUN npm run build

# ── runtime stage ─────────────────────────────────────────────────────────────
# The server is a single esbuild bundle with all deps inlined, so the runtime
# image needs no node_modules — just the bundle + the built client.
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8090

RUN addgroup -S app && adduser -S app -G app

COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/client/dist ./client/dist
# NOTE: content/ is deliberately NOT in the image. Lot images live in S3
# (CONTENT_BUCKET, uploaded via the AWS CLI) and the manifest is only read by
# the seed/sync scripts, which run from a checkout — never inside the container.

USER app
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://localhost:8090/healthz || exit 1

CMD ["node", "server/dist/index.js"]
