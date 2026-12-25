#!/usr/bin/env bash
# Restore a backup into an EMPTY database, then re-apply migrations (idempotent) so roles, RLS and grants are correct.
# Usage: TARGET_DATABASE_URL=... scripts/restore.sh backups/db-<stamp>.dump [backups/uploads-<stamp>.tgz]
set -euo pipefail
DUMP="${1:?path to db dump}"; UPLOADS="${2:-}"; : "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL (owner connection to the empty target database)}"
( cd "$(dirname "$DUMP")" && sha256sum -c --ignore-missing SHA256SUMS-* ) || { echo "checksum failed"; exit 1; }
pg_restore --no-owner --no-privileges --exit-on-error -d "$TARGET_DATABASE_URL" "$DUMP"
MIGRATE_DATABASE_URL="$TARGET_DATABASE_URL" npx tsx scripts/migrate.ts
if [ -n "$UPLOADS" ]; then mkdir -p "${UPLOAD_DIR:?set UPLOAD_DIR}" && tar -C "$UPLOAD_DIR" -xzf "$UPLOADS"; fi
echo "restore complete — run the post-restore checks in docs/OPERATIONS.md"
