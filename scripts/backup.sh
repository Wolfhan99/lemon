#!/usr/bin/env bash
set -euo pipefail

# Lemon VPS Safe Hot Backup Script
# Usage: ./scripts/backup.sh [data_dir] [backup_dir] [keep_count]
# Crontab example (daily at 03:30):
#   30 3 * * * /opt/lemon/scripts/backup.sh /opt/lemon/data /opt/lemon/backups 14

DATA_DIR="${1:-./data}"
BACKUP_DIR="${2:-./backups}"
KEEP_COUNT="${3:-14}"

DB_FILE="${DATA_DIR}/db/lemon.db"
UPLOAD_DIR="${DATA_DIR}/uploads"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
TMP_DIR="$(mktemp -d)"
ARCHIVE_PATH="${BACKUP_DIR}/lemon-backup-${TIMESTAMP}.tar.gz"

trap 'rm -rf "$TMP_DIR"' EXIT

if [ ! -f "$DB_FILE" ]; then
  echo "Error: SQLite database not found at $DB_FILE" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR" "$TMP_DIR/db"

# Use SQLite online backup API so WAL transactions remain 100% consistent
sqlite3 "$DB_FILE" ".backup '${TMP_DIR}/db/lemon.db'"

if [ -d "$UPLOAD_DIR" ]; then
  cp -a "$UPLOAD_DIR" "$TMP_DIR/uploads"
else
  mkdir -p "$TMP_DIR/uploads"
fi

tar -czf "$ARCHIVE_PATH" -C "$TMP_DIR" db uploads
echo "Backup created: $ARCHIVE_PATH ($(du -h "$ARCHIVE_PATH" | cut -f1))"

# Rotate old backups keeping the latest KEEP_COUNT archives
if [ "$KEEP_COUNT" -gt 0 ]; then
  ls -1t "${BACKUP_DIR}"/lemon-backup-*.tar.gz 2>/dev/null | tail -n +$((KEEP_COUNT + 1)) | xargs -r rm -f
fi
