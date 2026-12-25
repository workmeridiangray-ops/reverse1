#!/usr/bin/env bash
# Logical backup of the database plus the uploads directory. Usage: MIGRATE_DATABASE_URL=... UPLOAD_DIR=... scripts/backup.sh [dest_dir]
set -euo pipefail
DEST="${1:-./backups}"; STAMP="$(date -u +%Y%m%dT%H%M%SZ)"; mkdir -p "$DEST"
: "${MIGRATE_DATABASE_URL:?set MIGRATE_DATABASE_URL (owner connection)}"
pg_dump --format=custom --no-owner --no-privileges "$MIGRATE_DATABASE_URL" -f "$DEST/db-$STAMP.dump"
if [ -n "${UPLOAD_DIR:-}" ] && [ -d "$UPLOAD_DIR" ]; then tar -C "$UPLOAD_DIR" -czf "$DEST/uploads-$STAMP.tgz" .; fi
( cd "$DEST" && sha256sum db-$STAMP.dump $( [ -f uploads-$STAMP.tgz ] && echo uploads-$STAMP.tgz ) > "SHA256SUMS-$STAMP" )
echo "backup written to $DEST ($STAMP)"
