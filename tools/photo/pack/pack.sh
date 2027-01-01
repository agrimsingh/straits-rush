#!/usr/bin/env bash
# Pack one stretch's candidates. See tools/photo/pack/README.md.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
exec node scripts/headless.mjs tools/photo/pack/pack.ts "$@"
