#!/usr/bin/env bash
set -euo pipefail

# Run only in a clean, credential-free preparation environment.
export npm_config_registry=https://registry.npmjs.org
npm_config_dir="$(mktemp -d)"
trap 'rm -rf "$npm_config_dir"' EXIT
touch "$npm_config_dir/user" "$npm_config_dir/global"
export npm_config_userconfig="$npm_config_dir/user" npm_config_globalconfig="$npm_config_dir/global"
export PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1
node scripts/security/policy.mjs --lock-only
npm ci --ignore-scripts --no-audit --no-fund
node scripts/security/policy.mjs
(
  cd backend
  npm ci --ignore-scripts --no-audit --no-fund
  # Prisma 6 engines are not present after --ignore-scripts. Run only the locked
  # engine package's upstream downloader here, before moving to the offline lab.
  node node_modules/@prisma/engines/scripts/postinstall.js
)
