#!/bin/sh
# Offline audio toolchain. Idempotent.
set -e
cd "$(dirname "$0")/../../.."
python3 -c "import numpy, scipy" 2>/dev/null || pip3 install -q --break-system-packages numpy scipy 2>/dev/null || pip3 install -q numpy scipy
mkdir -p out/audio public/__cursor/assets/audio
