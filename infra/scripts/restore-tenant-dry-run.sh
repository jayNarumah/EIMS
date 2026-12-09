#!/usr/bin/env bash
# Dry-run evidence: backup one tenant DB and restore into a quarantine DB.
# Usage: ./infra/scripts/restore-tenant-dry-run.sh <source_db>
set -euo pipefail

SOURCE_DB=${1:-}
if [[ -z "${SOURCE_DB}" ]]; then
  echo "Usage: $0 <source_tenant_db>" >&2
  exit 1
fi

HOST=${CONTROL_DB_HOST:-localhost}
PORT=${CONTROL_DB_PORT:-5435}
USER=${CONTROL_DB_USER:-plentywise}
export PGPASSWORD=${CONTROL_DB_PASSWORD:-plentywise_dev_password}

TARGET_DB="${SOURCE_DB}_quarantine"
BACKUP_FILE="$(mktemp -t pw-tenant-XXXXXX.sql)"

echo "Dumping ${SOURCE_DB} -> ${BACKUP_FILE}"
pg_dump -h "$HOST" -p "$PORT" -U "$USER" -d "$SOURCE_DB" -f "$BACKUP_FILE"

echo "Dropping quarantine target if present..."
psql -h "$HOST" -p "$PORT" -U "$USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"${TARGET_DB}\" WITH (FORCE)"

echo "Creating quarantine DB ${TARGET_DB}"
psql -h "$HOST" -p "$PORT" -U "$USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "CREATE DATABASE \"${TARGET_DB}\""

echo "Restoring into quarantine..."
psql -h "$HOST" -p "$PORT" -U "$USER" -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "$BACKUP_FILE"

SETTINGS_COUNT=$(psql -h "$HOST" -p "$PORT" -U "$USER" -d "${TARGET_DB}" -Atc "SELECT count(*) FROM settings")
echo "Quarantine settings rows: ${SETTINGS_COUNT}"

# Ensure source still exists untouched
SOURCE_OK=$(psql -h "$HOST" -p "$PORT" -U "$USER" -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='${SOURCE_DB}'")
test "${SOURCE_OK}" = "1"

echo "Dry-run restore succeeded. Source ${SOURCE_DB} untouched; quarantine ${TARGET_DB} ready."
rm -f "$BACKUP_FILE"
