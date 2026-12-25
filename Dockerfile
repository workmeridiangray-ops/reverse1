# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app && mkdir -p /var/data/uploads && chown app:app /var/data/uploads
# Standalone server + the pieces the one-off commands (migrate/bootstrap/worker) need
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/db ./db
COPY --from=build --chown=app:app /app/scripts ./scripts
COPY --from=build --chown=app:app /app/lib ./lib
COPY --from=build --chown=app:app /app/package.json /app/tsconfig.json ./
COPY --from=build --chown=app:app /app/node_modules/tsx ./node_modules/tsx
COPY --from=build --chown=app:app /app/node_modules/esbuild ./node_modules/esbuild
COPY --from=build --chown=app:app /app/node_modules/@esbuild ./node_modules/@esbuild
COPY --from=build --chown=app:app /app/node_modules/get-tsconfig ./node_modules/get-tsconfig
COPY --from=build --chown=app:app /app/node_modules/resolve-pkg-maps ./node_modules/resolve-pkg-maps
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
