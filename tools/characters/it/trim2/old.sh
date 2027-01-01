#!/bin/sh
# Copies the pedestrian and commuter layers of an earlier commit beside the current ones, as *old/, for compare.ts.
#   sh tools/characters/it/trim2/old.sh <ref>      sh tools/characters/it/trim2/old.sh --clean
set -e
D=src/characters/it
rm -rf $D/pedfitold $D/commutersold $D/keepbodyold src/characters/runtime/poseold.ts
[ "$1" = "--clean" ] && exit 0
X=$1
T=$(mktemp -d)
git archive "$X" $D/pedfit $D/commuters $D/keepbody src/characters/runtime/pose.ts | tar -x -C "$T"
for n in pedfit commuters keepbody; do
  mkdir $D/${n}old
  for f in "$T"/$D/$n/*.ts; do
    case $f in *.test.ts|*.system.ts) continue;; esac
    sed -e "s#'\.\./pedfit/#'../pedfitold/#g; s#'\.\./commuters/#'../commutersold/#g; s#'\.\./keepbody/#'../keepbodyold/#g; s#runtime/pose'#runtime/poseold'#" "$f" > $D/${n}old/$(basename "$f")
  done
done
cp "$T"/src/characters/runtime/pose.ts src/characters/runtime/poseold.ts
rm -rf "$T"
