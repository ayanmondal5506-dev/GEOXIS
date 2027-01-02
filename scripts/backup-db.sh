#!/usr/bin/env bash
# Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.
# Daily PostgreSQL + PostGIS backup script (pg_dump custom format + retention pruning).
# Example cron (02:15 UTC daily):
#   15 2 * * * /path/to/GEOXIS/scripts/backup-db.sh >> /var/log/geoxis-backup.log 2>&1

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups/postgres}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
POSTGRES_DB="${POSTGRES_DB:-geoxis}"
POSTGRES_USER="${POSTGRES_USER:-geoxis}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-postgres}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/geoxis_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

if command -v docker >/dev/null 2>&1 && docker compose ps -q "${CONTAINER_NAME}" >/dev/null 2>&1; then
  docker compose exec -T "${CONTAINER_NAME}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${OUT_FILE}"
else
  PGPASSWORD="${POSTGRES_PASSWORD:-geoxis_dev_password}" pg_dump \
    -h "${SPRING_DATASOURCE_HOST:-localhost}" \
    -p "${SPRING_DATASOURCE_PORT:-5432}" \
    -U "${POSTGRES_USER}" \
    -d "${POSTGRES_DB}" \
    -Fc \
    -f "${OUT_FILE}"
fi

find "${BACKUP_DIR}" -type f -name "geoxis_*.dump" -mtime "+${RETENTION_DAYS}" -delete
echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Backup written to ${OUT_FILE}"
