#!/usr/bin/env bash
set -euo pipefail

ARCHIVE_PATH="${1:?Usage: restore-mongo.sh <archive.gz> [target_db]}"
TARGET_DB="${2:-}"
COMPOSE_FILE="${MONGO_COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${MONGO_ENV_FILE:-.env.staging}"
MONGO_SERVICE="${MONGO_SERVICE_NAME:-mongo}"

if [ ! -f "$ARCHIVE_PATH" ]; then
  echo "Backup archive not found: $ARCHIVE_PATH" >&2
  exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "Environment file not found: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

SOURCE_DB="${MONGO_SOURCE_DB:-${MONGO_DB:-trello_staging}}"
TARGET_DB="${TARGET_DB:-${SOURCE_DB}_restore_verify}"
AUTH_DB="${MONGO_AUTH_SOURCE:-admin}"
ROOT_USER="${MONGO_ROOT_USERNAME:?MONGO_ROOT_USERNAME must be set}"
ROOT_PASSWORD="${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD must be set}"

if [ "$TARGET_DB" = "$SOURCE_DB" ] && [ "${ALLOW_ACTIVE_DB_OVERWRITE:-false}" != "true" ]; then
  echo "Refusing to overwrite active database '$SOURCE_DB'. Pass a separate target_db or set ALLOW_ACTIVE_DB_OVERWRITE=true." >&2
  exit 1
fi

ARCHIVE_DIR="$(dirname "$ARCHIVE_PATH")"
ARCHIVE_FILE="$(basename "$ARCHIVE_PATH")"
if [ -f "${ARCHIVE_PATH}.sha256" ]; then
  (cd "$ARCHIVE_DIR" && sha256sum -c "${ARCHIVE_FILE}.sha256")
fi
gzip -t "$ARCHIVE_PATH"

COMPOSE_ARGS=(docker compose)
if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
  COMPOSE_ARGS+=(-p "$COMPOSE_PROJECT_NAME")
fi
COMPOSE_ARGS+=(-f "$COMPOSE_FILE" --env-file "$ENV_FILE")

"${COMPOSE_ARGS[@]}" exec -T \
  -e MONGO_USER="$ROOT_USER" -e MONGO_PASS="$ROOT_PASSWORD" \
  "$MONGO_SERVICE" sh -c \
  "exec mongorestore --username \"\$MONGO_USER\" --password \"\$MONGO_PASS\" --authenticationDatabase \"${AUTH_DB}\" --nsInclude=\"${SOURCE_DB}.*\" --nsFrom=\"${SOURCE_DB}.*\" --nsTo=\"${TARGET_DB}.*\" --drop --archive --gzip" \
  < "$ARCHIVE_PATH"

echo "Restore completed into isolated database: $TARGET_DB"
