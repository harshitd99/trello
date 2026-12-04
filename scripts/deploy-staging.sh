#!/usr/bin/env bash
set -euo pipefail

DEPLOY_PATH="$1"
NEW_API_IMAGE="$2"
NEW_WEB_IMAGE="$3"
PUBLIC_URL="$4"
ACTOR="$5"
REGISTRY_TOKEN="${6:-}"

cd "$DEPLOY_PATH"

if [ -n "$REGISTRY_TOKEN" ]; then
  printf '%s' "$REGISTRY_TOKEN" | docker login ghcr.io -u "$ACTOR" --password-stdin
fi

PREV_API_IMAGE=""
PREV_WEB_IMAGE=""
if [ -f .env.staging.images ]; then
  PREV_API_IMAGE=$(grep -E '^API_IMAGE=' .env.staging.images | cut -d= -f2- || true)
  PREV_WEB_IMAGE=$(grep -E '^WEB_IMAGE=' .env.staging.images | cut -d= -f2- || true)
fi

rollback() {
  echo "Deployment health check failed; collecting logs..." >&2
  docker compose -f docker-compose.prod.yml --env-file .env.production logs --tail=50 api nginx || true
  if [ -n "$PREV_API_IMAGE" ] && [ -n "$PREV_WEB_IMAGE" ]; then
    echo "Rolling back to $PREV_API_IMAGE and $PREV_WEB_IMAGE..." >&2
    printf 'API_IMAGE=%s\nWEB_IMAGE=%s\n' "$PREV_API_IMAGE" "$PREV_WEB_IMAGE" > .env.staging.images
    API_IMAGE="$PREV_API_IMAGE" WEB_IMAGE="$PREV_WEB_IMAGE" \
      docker compose -f docker-compose.prod.yml --env-file .env.production up -d --no-build --remove-orphans
  fi
}

API_IMAGE="$NEW_API_IMAGE" WEB_IMAGE="$NEW_WEB_IMAGE" \
  docker compose -f docker-compose.prod.yml --env-file .env.production pull api web

printf 'API_IMAGE=%s\nWEB_IMAGE=%s\n' "$NEW_API_IMAGE" "$NEW_WEB_IMAGE" > .env.staging.images

if ! API_IMAGE="$NEW_API_IMAGE" WEB_IMAGE="$NEW_WEB_IMAGE" \
  docker compose -f docker-compose.prod.yml --env-file .env.production up -d --no-build --remove-orphans --wait; then
  rollback
  exit 1
fi

for _ in $(seq 1 20); do
  if curl -fsS "${PUBLIC_URL%/}/api/v1/health/ready" | grep -q '"database":"up"'; then
    echo "Staging health check passed for $NEW_API_IMAGE and $NEW_WEB_IMAGE"
    exit 0
  fi
  sleep 3
done

rollback
exit 1
