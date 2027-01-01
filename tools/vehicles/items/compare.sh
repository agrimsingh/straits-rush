#!/bin/bash
# Matched review captures. compare.sh <prefix old|new> <outdir> [url]
set -e
p=$1; o=$2; mkdir -p $o; u=${3:-http://127.0.0.1:5400}
c() { node tools/vehicles/items/capture.mjs --url=$u "$@"; }
c --out=$o/$p-lineup.jpg --cell=360 --cols=5 &
c --out=$o/$p-closeup.jpg --ids=guli,kopi_boost,ice_kacang,tow_line,sky_toll,takraw_ball --cell=600 --cols=3 &
wait
c --out=$o/$p-closeup2.jpg --ids=tingkat,tingkat_double,chope_lane,showtime,guli_tin,durian_trap,homing_kite --cell=500 --cols=4 &
c --out=$o/$p-motion.jpg --demo=180,14,6,1 --times=0.6,1.5,1.75,2.0,2.95,3.4,4.3,5.3,6.0,7.6,8.3,9.5 --cell=640 --cols=4 &
c --out=$o/$p-showtime-tow.jpg --demo=140,16,7,1@1 --times=4.6,5.3,6.2 --cell=640 --cols=3 &
wait
c --out=$o/$p-lod1.jpg --cell=300 --cols=5 --query=itemlod=1 &
c --out=$o/$p-trios.jpg --ids=kopi_x3,takraw_x3,kite_x3,durian_x3 --cell=400 &
c --out=$o/$p-states.jpg --ids=tingkat,sky_toll,durian_trap,homing_kite --state='{"open":1,"break":1}' --cell=400 &
wait
c --out=$o/$p-icons48.jpg --icons=1 &
c --out=$o/$p-night.jpg --demo=180,20,7,0.6 --times=3.1,5.6,8.5 --cell=640 --cols=3 --query=light=night &
node tools/vehicles/items/race.mjs --url=$u --out=$o/$p-race.jpg > $o/$p-race.log 2>&1 || cat $o/$p-race.log &
wait
node tools/vehicles/items/race.mjs --url=$u --query=time=dusk --only=kite,durian,tow,show,lane,ice,pickup --out=$o/$p-race-dusk.jpg > /dev/null &
node tools/vehicles/shoot.mjs --url=$u --query='show=items&mode=demo' --views=chase --video=10 --out=$o/$p-demo.mp4 > /dev/null &
wait
c --out=$o/$p-views.jpg --ids=kopi_boost,tow_line,sky_toll,ice_kacang --view=front34,rear34,side,chase --cell=400 --cols=4
