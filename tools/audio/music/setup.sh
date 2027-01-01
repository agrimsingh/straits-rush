#!/bin/sh
# Music toolchain dependencies. Idempotent.
set -e
sh "$(dirname "$0")/../common/setup.sh"
python3 -c "import matplotlib" 2>/dev/null || pip3 install -q --break-system-packages matplotlib 2>/dev/null || pip3 install -q matplotlib
command -v cc >/dev/null || { echo "A C compiler (cc) is required" >&2; exit 1; }
