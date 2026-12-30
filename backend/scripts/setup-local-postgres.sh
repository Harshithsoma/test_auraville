#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

database="${1:-}"
if [[ $# != 1 || ! "$database" =~ ^auraville_[a-z0-9_]{1,48}_(lab|test|empty|small)$ ]]; then
  echo "Select one disposable database name, for example auraville_phase14a_lab." >&2
  exit 1
fi
profile=".env.isolated"
if [[ -e "$profile" || -L "$profile" ]]; then
  echo "The isolated profile already exists; archive it explicitly before creating a new cluster." >&2
  exit 1
fi
if [[ "$(docker context show)" != "desktop-linux" || -n "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}" ]]; then
  echo "This helper requires the local Docker Desktop engine with no Docker overrides." >&2
  exit 1
fi
if ! docker image inspect postgres:16-alpine >/dev/null 2>&1; then
  echo "No local PostgreSQL 16 image is available; see the native setup notes." >&2
  exit 1
fi

marker="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(16).toString("hex"))')"
db_password="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("hex"))')"
admin_password="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("hex"))')"
name="auraville-local-${marker:0:12}"
cleanup() {
  if [[ "${created:-}" == yes ]]; then docker rm -fv "$name" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT

# No mounts, downloaded images, existing data, or all-interface port bindings.
created=yes
POSTGRES_PASSWORD="$admin_password" docker run --pull never --detach --name "$name" \
  --env POSTGRES_PASSWORD --publish 127.0.0.1::5432 postgres:16-alpine >/dev/null
binding="$(docker port "$name" 5432/tcp)"
if [[ ! "$binding" =~ ^127\.0\.0\.1:([0-9]+)$ ]]; then exit 1; fi
port="${BASH_REMATCH[1]}"
for (( attempt=0; attempt<40; ++attempt )); do
  if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres <<SQL
CREATE ROLE auraville_local LOGIN CREATEDB PASSWORD '$db_password';
CREATE DATABASE $database OWNER auraville_local;
COMMENT ON DATABASE $database IS '$marker';
SQL
(set -o noclobber; cat > "$profile" <<ENV
NODE_ENV=test
AURAVILLE_DB_MODE=local
AURAVILLE_DB_NAME=$database
AURAVILLE_DB_PORT=$port
AURAVILLE_DB_MARKER=$marker
DATABASE_URL=postgresql://auraville_local:$db_password@127.0.0.1:$port/$database
FRONTEND_URL=http://127.0.0.1:3000
JWT_ACCESS_SECRET=fixture-only-access-signing
JWT_REFRESH_SECRET=fixture-only-refresh-signing
OTP_HASH_PEPPER=fixture-only-otp-pepper
OTP_DELIVERY_MODE=dev_log
CLOUDINARY_CLOUD_NAME=fixture-only
CLOUDINARY_API_KEY=fixture-only
CLOUDINARY_API_SECRET=fixture-only
RAZORPAY_KEY_ID=rzp_test_fixture_only
RAZORPAY_KEY_SECRET=fixture-only-razorpay
RAZORPAY_WEBHOOK_SECRET=fixture-only-webhook
RAZORPAY_API_BASE_URL=http://127.0.0.1:8091
ENV
)
created=no
echo "Disposable PostgreSQL 16 is ready. An owner-only .env.isolated was created."
echo "When finished, remove the disposable container and anonymous volume with: docker rm -fv $name"
