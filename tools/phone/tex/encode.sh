#!/bin/bash
# Bootstrap and run the phone texture encoder. See `encode.sh --help`.
set -e
D="$(cd "$(dirname "$0")" && pwd)"
command -v node >/dev/null || { echo "node is required" >&2; exit 1; }
[ $# -eq 0 ] && set -- --setup
exec node "$D/encode.mjs" "$@"
