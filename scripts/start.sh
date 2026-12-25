#!/bin/sh
# Container entrypoint.
#  EMBEDDED_DB=1 (demo hosting without an external database): starts a private Postgres inside this container and seeds a demo
#  workspace. Its data is EPHEMERAL (lost whenever the container restarts). Production must use a managed database instead.
set -e
APP_URL="${APP_URL:-$RENDER_EXTERNAL_URL}"; export APP_URL
if [ "$EMBEDDED_DB" = "1" ]; then
  PGBIN=$(ls -d /usr/lib/postgresql/*/bin | head -1); export PGDATA=/tmp/pgdata
  [ -d "$PGDATA" ] || "$PGBIN/initdb" -D "$PGDATA" -U mfg_owner -A trust >/dev/null
  "$PGBIN/pg_ctl" -D "$PGDATA" -o "-c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp" -l /tmp/pg.log -w start >/dev/null
  "$PGBIN/psql" -h 127.0.0.1 -U mfg_owner -d postgres -tAc "select 1 from pg_database where datname='mfg'" | grep -q 1 || "$PGBIN/psql" -h 127.0.0.1 -U mfg_owner -d postgres -qc "create database mfg"
  export MIGRATE_DATABASE_URL="postgres://mfg_owner@127.0.0.1:5432/mfg"
  export APP_DB_PASSWORD="${APP_DB_PASSWORD:-$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')}"
fi
: "${MIGRATE_DATABASE_URL:?set MIGRATE_DATABASE_URL (database owner URL)}"
if [ -z "$DATABASE_URL" ] && [ -n "$APP_DB_PASSWORD" ]; then
  DATABASE_URL=$(node -e 'const u=new URL(process.env.MIGRATE_DATABASE_URL);u.username="mfg_app";u.password=process.env.APP_DB_PASSWORD;console.log(u.toString())'); export DATABASE_URL
fi
node scripts/migrate.mjs
if [ -n "$PLATFORM_OWNER_EMAIL" ] && [ -n "$PLATFORM_OWNER_PASSWORD" ]; then node scripts/bootstrap-platform.mjs || true; fi
if [ "$EMBEDDED_DB" = "1" ] && [ -n "$DEMO_PASSWORD" ]; then node scripts/seed-demo.mjs || true; fi
if [ -n "$CRON_SECRET" ]; then (APP_URL="http://127.0.0.1:${PORT:-3000}" node scripts/worker.mjs &) ; fi
exec node server.js
