#!/usr/bin/env bash
# Backup/restore drill: dump the database, restore into a scratch DB, and verify row counts and ledger balance match.
# Row-level security is FORCED on every table, so a plain owner cannot read the data: backups MUST use a role with BYPASSRLS
# (or superuser), e.g.  CREATE ROLE erp_backup LOGIN PASSWORD '...' BYPASSRLS;  GRANT erp_owner TO erp_backup;
# Usage: BACKUP_URL=postgresql://erp_backup:pw@host/db scripts/restore-drill.sh
set -euo pipefail
SRC="${BACKUP_URL:?BACKUP_URL (a BYPASSRLS role) required}"; BASE="${SRC%/*}"; SCRATCH="restore_drill_$(date +%s)"; DUMP="$(mktemp)"
trap 'psql "$BASE/postgres" -qc "drop database if exists $SCRATCH" >/dev/null 2>&1 || true; rm -f "$DUMP"' EXIT
pg_dump -Fc "$SRC" > "$DUMP"; echo "dump: $(du -h "$DUMP" | cut -f1)"
psql "$BASE/postgres" -qc "create database $SCRATCH"
pg_restore --no-owner -d "$BASE/$SCRATCH" "$DUMP"
Q="set app.system='on'; select 'tenants', count(*) from tenants union all select 'users', count(*) from users union all select 'journal_lines', count(*) from journal_lines union all select 'stock_movements', count(*) from stock_movements union all select 'files', count(*) from files order by 1"
a=$(psql "$SRC" -Atc "$Q" | tr '\n' ' '); b=$(psql "$BASE/$SCRATCH" -Atc "$Q" | tr '\n' ' ')
echo "source:   $a"; echo "restored: $b"; [ "$a" = "$b" ] || { echo "MISMATCH"; exit 1; }
bal=$(psql "$BASE/$SCRATCH" -Atc "set app.system='on'; select count(*) from (select j.id from journals j join journal_lines l on l.journal_id=j.id where j.status<>'draft' group by j.id having sum(l.debit_paise)<>sum(l.credit_paise)) x" | tail -1)
[ "$bal" = "0" ] || { echo "unbalanced journals after restore: $bal"; exit 1; }
echo "RESTORE DRILL OK (counts match, all posted journals balance)"
