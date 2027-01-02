#!/bin/bash
# Rebuilds every phone landmark asset. Needs Chrome and the desktop assets in public/__cursor/assets.
# bash tools/phone/landmarks/build.sh [workdir]
set -e
cd "$(dirname "$0")/../../.."
W=${1:-.cache/phone-landmarks}
mkdir -p "$W"
node scripts/headless.mjs tools/phone/landmarks/survey.ts "$W/survey.json"
node tools/phone/landmarks/bake.mjs --work "$W"
rm -rf "${W:?}/tex" public/__cursor/assets/phone/landmarks
node tools/phone/landmarks/assemble.mjs --work "$W"
echo '{"*": {"noAlpha": true, "q": 150}, "*cards*": {"noAlpha": false, "q": 200}, "*wall*": {"noAlpha": true, "q": 200}}' > "$W/rules.json"
bash "${ENCODER:-tools/phone/tex/encode.sh}" "$W/tex" --out=public/__cursor/assets/phone/landmarks --rules="$W/rules.json"
