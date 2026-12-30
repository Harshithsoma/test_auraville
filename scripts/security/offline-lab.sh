#!/usr/bin/env bash
set -euo pipefail
# Reject remote Docker endpoints and override variables before any lab operation.
if [[ -n "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}" ]]; then
  echo "Docker overrides are not allowed in the security lab" >&2
  exit 1
fi
context="$(docker context show)" || exit 1
endpoint="$(docker context inspect --format '{{.Endpoints.docker.Host}}' "$context")" || exit 1
[[ "$endpoint" == unix://* ]] || exit 1
# Digest pins refer to the official multi-platform images.
CI_NODE_IMAGE=node@sha256:94e2ee3f505eff24c7ce2b866a6df9285f9652c42c9beefd1070ec3effc13e1f
pg_image=postgres@sha256:5264710be20f409750ac6dc4e5706dcef929c87e241605463f0f9aefa932a8d9
command="${1:-}"
[[ "$command" =~ ^(build|regressions)$ ]]
repo="$(pwd -P)"
# The repo mount must not contain local dotenv files or credentials.
node scripts/security/policy.mjs
engines=("$repo"/backend/node_modules/@prisma/engines/libquery_engine-*-openssl-3.0.x.so.node)
schemas=("$repo"/backend/node_modules/@prisma/engines/schema-engine-*-openssl-3.0.x)
[[ "${#engines[@]}" == 1 && -f "${engines[0]}" && "${#schemas[@]}" == 1 && -x "${schemas[0]}" ]]

clean_node() {
  docker run --pull never --rm --network none --cap-drop ALL --security-opt no-new-privileges \
    --user "$(id -u):$(id -g)" -v "$repo:/repo:rw" -w /repo "$CI_NODE_IMAGE" \
    env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/tmp CI=true NEXT_TELEMETRY_DISABLED=1 \
    CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1 \
    PRISMA_QUERY_ENGINE_LIBRARY="/repo/backend/node_modules/@prisma/engines/${engines[0]##*/}" \
    PRISMA_SCHEMA_ENGINE_BINARY="/repo/backend/node_modules/@prisma/engines/${schemas[0]##*/}" \
    NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:9 "$@"
}
if [[ "$command" == build ]]; then
  clean_node npm run lint
  clean_node npm --prefix backend run build
  clean_node npm --prefix backend run typecheck
  clean_node env DATABASE_URL=postgresql://auraville_local@127.0.0.1:9/auraville_ci_lab npm --prefix backend run prisma:validate
  clean_node npm run build
  clean_node npm run typecheck
else
  clean_node npm --prefix backend run prisma:generate
  clean_node node --import ./backend/node_modules/tsx/dist/loader.mjs --test \
    backend/tests/database-safety.test.ts backend/tests/zod4-compatibility.test.ts \
    tests/phase14a-session-cart.test.ts tests/phase15c-batch5.test.ts
  export CI_NODE_IMAGE CI_DB_CONTAINER="auraville-ci-$(openssl rand -hex 12)"
  trap 'docker rm -fv "$CI_DB_CONTAINER" >/dev/null 2>&1 || true' EXIT
  POSTGRES_PASSWORD="$(openssl rand -hex 24)" docker run --pull never --detach --name "$CI_DB_CONTAINER" \
    --network none --label auraville.ci=disposable --memory 768m --cpus 1 --tmpfs /var/lib/postgresql/data:rw,nosuid,size=192m \
    --env POSTGRES_PASSWORD "$pg_image" -c listen_addresses=127.0.0.1 >/dev/null
  for (( attempt=0; attempt<40; attempt++ )); do
    if docker exec "$CI_DB_CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
    sleep 1
  done
  docker exec "$CI_DB_CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres
  # The test client was generated before this fresh database was started.
  bash scripts/security/regressions.sh
fi
