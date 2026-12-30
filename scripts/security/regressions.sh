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
: "${CI_DB_CONTAINER:?Select the fresh offline CI PostgreSQL container}"
: "${CI_NODE_IMAGE:?Select the pinned Linux Node image}"
[[ "$CI_DB_CONTAINER" =~ ^auraville-ci-[a-f0-9]{24}$ ]]
[[ "$CI_NODE_IMAGE" =~ ^node@sha256:[a-f0-9]{64}$ ]]
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}} {{json .HostConfig.PortBindings}}' "$CI_DB_CONTAINER")" == 'none {}' ]]
[[ "$(docker inspect -f '{{index .Config.Labels "auraville.ci"}}' "$CI_DB_CONTAINER")" == disposable ]]
[[ -z "$(docker inspect -f '{{range .Mounts}}{{if or (eq .Type "volume") (eq .Type "bind")}}{{.Destination}}{{end}}{{end}}' "$CI_DB_CONTAINER")" ]]
repo="$(pwd -P)"
marker="$(openssl rand -hex 16)"
password="$(openssl rand -hex 24)"
docker exec -i "$CI_DB_CONTAINER" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d postgres <<SQL
CREATE ROLE auraville_local LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$password';
SQL

run_suite() {
  local database="$1" toggle="$2" suite="$3"
  docker exec -i "$CI_DB_CONTAINER" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d postgres <<SQL
CREATE DATABASE $database OWNER auraville_local;
COMMENT ON DATABASE $database IS '$marker';
SQL
  [[ "$(docker exec "$CI_DB_CONTAINER" psql -XAt -v ON_ERROR_STOP=1 -U postgres -d "$database" -c "SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()")" == "$marker" ]]
  for migration in "$repo"/backend/prisma/migrations/*/migration.sql; do
    docker exec -i "$CI_DB_CONTAINER" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$database" -c 'SET ROLE auraville_local' -f - <"$migration"
  done
  docker exec -i "$CI_DB_CONTAINER" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$database" -c 'SET ROLE auraville_local' -f - <"$repo/scripts/security/fixture.sql"
  docker run --pull never --rm --network "container:$CI_DB_CONTAINER" --cap-drop ALL --security-opt no-new-privileges \
    --user "$(id -u):$(id -g)" -v "$repo:/repo:ro" -w /repo/backend \
    "$CI_NODE_IMAGE" env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/tmp NODE_ENV=test \
    AURAVILLE_DB_MODE=local AURAVILLE_DB_PORT=5432 AURAVILLE_DB_NAME="$database" AURAVILLE_DB_MARKER="$marker" \
    DATABASE_URL="postgresql://auraville_local:$password@127.0.0.1:5432/$database" \
    FRONTEND_URL=http://127.0.0.1:3000 OTP_DELIVERY_MODE=dev_log OTP_HASH_PEPPER=fixture-only-otp \
    JWT_ACCESS_SECRET=fixture-only-access JWT_REFRESH_SECRET=fixture-only-refresh \
    RAZORPAY_KEY_ID=rzp_test_fixture_only RAZORPAY_KEY_SECRET=fixture-only-payment \
    RAZORPAY_WEBHOOK_SECRET=fixture-only-webhook RAZORPAY_API_BASE_URL=http://127.0.0.1:8091 \
    CLOUDINARY_CLOUD_NAME=fixture-only CLOUDINARY_API_KEY=fixture-only CLOUDINARY_API_SECRET=fixture-only \
    "$toggle=1" timeout 90s node --import tsx --test "$suite"
}
run_suite auraville_phase13b_lab RUN_PHASE13B_DB_TESTS tests/phase13b-payment-reconciliation.ts
run_suite auraville_phase13c_lab RUN_PHASE13C_DB_TESTS tests/phase13c-fulfillment-integrity.ts
run_suite auraville_phase14a_lab RUN_PHASE14A_DB_TESTS tests/phase14a-auth-session.ts
# Use a fresh database for suites sharing the same guarded name.
docker exec "$CI_DB_CONTAINER" dropdb -U postgres auraville_phase14a_lab
run_suite auraville_phase14a_lab RUN_BATCH1_DB_TESTS tests/phase15c-batch1-identity.ts
docker exec "$CI_DB_CONTAINER" dropdb -U postgres auraville_phase13c_lab
run_suite auraville_phase13c_lab RUN_BATCH4_DB_TESTS tests/phase15c-batch4-boundaries.ts
