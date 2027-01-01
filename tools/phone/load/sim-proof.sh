#!/bin/bash
# usage: bash tools/phone/load/sim-proof.sh [outdir] [seconds] [skip,ids]
# Runs every race track with the full world and with the phone skips, then compares the fingerprints.
set -e
O=${1:-out/sim-proof}; S=${2:-60}
K=${3:-$(node -e 'const s=require("fs").readFileSync("src/phone/load/skip.ts","utf8");console.log([...s.matchAll(/^\s*.([\w:-]+).:/gm)].map(m=>m[1]).join(","))')}
mkdir -p "$O"
node --expose-gc scripts/headless.mjs tools/phone/load/sim-proof.ts "$O/full.json" '' "$S" > "$O/full.log" 2>&1 &
A=$!
node --expose-gc scripts/headless.mjs tools/phone/load/sim-proof.ts "$O/phone.json" "$K" "$S" > "$O/phone.log" 2>&1 &
B=$!
wait $A; wait $B
node -e '
const [a,b]=process.argv.slice(1).map(f=>require(require("path").resolve(f)));
console.log("skipped:",b.skip);
console.log("world load ms",a.loadMs,"->",b.loadMs," heap MB",a.heapMB,"->",b.heapMB," buffers MB",a.bufMB,"->",b.bufMB," colliders",a.colliders,"->",b.colliders);
let bad=0;
for(const id in a.tracks){const x=a.tracks[id],y=b.tracks[id],same=JSON.stringify(x)===JSON.stringify(y);if(!same)bad++;
console.log((same?"SAME ":"DIFF ")+id,`probes=${x.probes} wallProbes=${x.hits} race=${x.race.lead}m/${x.race.events}ev/${x.race.walls}walls crash=${x.crash.walls}walls/${x.crash.events}ev trial=${x.trial.lead}m`);
if(!same)console.log(JSON.stringify(x),"\n",JSON.stringify(y));}
console.log(bad?bad+" tracks differ":"all "+Object.keys(a.tracks).length+" tracks identical");process.exit(bad?1:0);' "$O/full.json" "$O/phone.json"
