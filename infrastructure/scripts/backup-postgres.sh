#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

FILE="$BACKUP_DIR/edusphere_${TIMESTAMP}.sql.gz"
echo "[EduSphere Backup] Dumping PostgreSQL database to $FILE..."
docker exec edusphere-postgres pg_dump -U "${POSTGRES_USER:-edusphere}" -d "${POSTGRES_DB:-edusphere}" | gzip > "$FILE"
echo "[EduSphere Backup] Completed: $FILE ($(du -h "$FILE" | cut -f1))"
