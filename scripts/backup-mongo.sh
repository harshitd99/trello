#!/usr/bin/env bash
set -euo pipefail
umask 077

COMPOSE_FILE="${MONGO_COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${MONGO_ENV_FILE:-.env.staging}"
MONGO_SERVICE="${MONGO_SERVICE_NAME:-mongo}"
BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [ ! -f "$ENV_FILE" ]; then
  echo "Environment file not found: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

DB_NAME="${MONGO_DB:-trello_staging}"
AUTH_DB="${MONGO_AUTH_SOURCE:-admin}"
ROOT_USER="${MONGO_ROOT_USERNAME:?MONGO_ROOT_USERNAME must be set}"
ROOT_PASSWORD="${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD must be set}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

ARCHIVE_NAME="backup-${DB_NAME}-${TIMESTAMP}.archive.gz"
ARCHIVE_PATH="${BACKUP_DIR%/}/${ARCHIVE_NAME}"
CHECKSUM_PATH="${ARCHIVE_PATH}.sha256"

COMPOSE_ARGS=(docker compose)
if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
  COMPOSE_ARGS+=(-p "$COMPOSE_PROJECT_NAME")
fi
COMPOSE_ARGS+=(-f "$COMPOSE_FILE" --env-file "$ENV_FILE")

if [ "${MONGO_USE_OPLOG:-false}" = "true" ]; then
  DUMP_SCOPE="--oplog"
else
  DUMP_SCOPE="--db \"${DB_NAME}\""
fi

"${COMPOSE_ARGS[@]}" exec -T \
  -e MONGO_USER="$ROOT_USER" -e MONGO_PASS="$ROOT_PASSWORD" \
  "$MONGO_SERVICE" sh -c \
  "exec mongodump --username \"\$MONGO_USER\" --password \"\$MONGO_PASS\" --authenticationDatabase \"${AUTH_DB}\" ${DUMP_SCOPE} --archive --gzip" \
  > "$ARCHIVE_PATH"

chmod 600 "$ARCHIVE_PATH"
gzip -t "$ARCHIVE_PATH"
(cd "$BACKUP_DIR" && sha256sum "$ARCHIVE_NAME" > "${ARCHIVE_NAME}.sha256")
chmod 600 "$CHECKSUM_PATH"

echo "Backup created and verified: $ARCHIVE_PATH"
