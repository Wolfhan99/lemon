#!/usr/bin/env bash
set -euo pipefail

# Lemon VPS Restore Script
# Usage: ./scripts/restore.sh <backup.tar.gz> [target_data_dir]

ARCHIVE_PATH="${1:-}"
TARGET_DATA_DIR="${2:-./data}"

if [ -z "$ARCHIVE_PATH" ] || [ ! -f "$ARCHIVE_PATH" ]; then
  echo "Usage: $0 <lemon-backup-YYYYMMDD-HHMMSS.tar.gz> [target_data_dir]" >&2
  exit 1
fi

echo "⚠️  Make sure Lemon containers are stopped first: docker compose down"
mkdir -p "$TARGET_DATA_DIR"
rm -f "${TARGET_DATA_DIR}/db/lemon.db-wal" "${TARGET_DATA_DIR}/db/lemon.db-shm"
tar -xzf "$ARCHIVE_PATH" -C "$TARGET_DATA_DIR"
echo "✓ Restored backup into $TARGET_DATA_DIR"
echo "Now restart Lemon: docker compose up -d"
