#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.sql.gz>"
  exit 1
fi

BACKUP_FILE="$1"
echo "[EduSphere Restore] Restoring $BACKUP_FILE into edusphere-postgres..."
gunzip -c "$BACKUP_FILE" | docker exec -i edusphere-postgres psql -U "${POSTGRES_USER:-edusphere}" -d "${POSTGRES_DB:-edusphere}"
echo "[EduSphere Restore] Database restore completed."
