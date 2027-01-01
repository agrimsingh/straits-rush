#!/bin/sh
# Dev setup: installs deps and stages candidate road assets from $ROADS_DEV_ASSETS.
set -e
cd "$(dirname "$0")/../../../.."
[ -d node_modules ] || npm install --no-audit --no-fund --silent
node scripts/sync-assets.mjs
D=public/__cursor/assets/roads
mkdir -p $D
[ -z "$ROADS_DEV_ASSETS" ] || cp -R "$ROADS_DEV_ASSETS/." $D/
