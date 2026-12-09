#!/usr/bin/env bash
# Restore a single tenant database into a quarantine target without touching others.
# Usage:
#   ./infra/scripts/restore-tenant-db.sh <backup.sql> <target_db_name>
set -euo pipefail

BACKUP_FILE=${1:-}
TARGET_DB=${2:-}

if [[ -z "${BACKUP_FILE}" || -z "${TARGET_DB}" ]]; then
  echo "Usage: $0 <backup.sql> <target_db_name>" >&2
  exit 1
fi

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "Backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

HOST=${CONTROL_DB_HOST:-localhost}
PORT=${CONTROL_DB_PORT:-5435}
USER=${CONTROL_DB_USER:-plentywise}
export PGPASSWORD=${CONTROL_DB_PASSWORD:-plentywise_dev_password}

echo "Creating quarantine database ${TARGET_DB} (if missing)..."
psql -h "$HOST" -p "$PORT" -U "$USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "SELECT 1 FROM pg_database WHERE datname = '${TARGET_DB}'" | grep -q 1 \
  || psql -h "$HOST" -p "$PORT" -U "$USER" -d postgres -v ON_ERROR_STOP=1 \
    -c "CREATE DATABASE \"${TARGET_DB}\""

echo "Restoring ${BACKUP_FILE} into ${TARGET_DB}..."
psql -h "$HOST" -p "$PORT" -U "$USER" -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${BACKUP_FILE}"

echo "Restore complete. Verify integrity before switching routing."
