#!/bin/sh
# Stack two clips side by side (or one above the other with --vertical).
#   side-by-side.sh [--vertical] [--height PX] left.mp4 right.mp4 out.mp4
# Or compare whole folders of matching clips:
#   side-by-side.sh [--vertical] a_dir b_dir out_dir
set -eu
FF="${FFMPEG_PATH:-ffmpeg}"
stack=hstack
height=540
usage() { echo "usage: $0 [--vertical] [--height PX] A B OUT" >&2; exit 2; }
while [ $# -gt 0 ]; do
  case "$1" in
    --vertical) stack=vstack; shift ;;
    --height) [ $# -ge 2 ] || usage; height=$2; shift 2 ;;
    -h|--help) usage ;;
    *) break ;;
  esac
done
[ $# -eq 3 ] || usage

pair() {
  "$FF" -nostdin -loglevel error -y -i "$1" -i "$2" -filter_complex \
    "[0:v]fps=30,scale=-2:${height},setsar=1[a];[1:v]fps=30,scale=-2:${height},setsar=1[b];[a][b]${stack}=inputs=2:shortest=0,format=yuv420p" \
    -c:v libx264 -crf 21 -preset medium -movflags +faststart -an "$3"
  echo "$3"
}

if [ -d "$1" ]; then
  [ -d "$2" ] || usage
  mkdir -p "$3"
  for f in "$1"/*.mp4; do
    [ -e "$f" ] || { echo "no .mp4 files in $1" >&2; exit 1; }
    n=$(basename "$f")
    if [ -f "$2/$n" ]; then pair "$f" "$2/$n" "$3/$n"; else echo "skip $n: missing in $2" >&2; fi
  done
else
  pair "$1" "$2" "$3"
fi
