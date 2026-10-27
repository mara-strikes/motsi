#!/usr/bin/env bash
# contact.sh must tile one frame per second of the whole video into one image.
# Needs ffmpeg. Run: tests/contact.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0

check() { # seconds cols expected_rows
  local secs=$1 cols=$2 rows=$3
  ffmpeg -y -v error -f lavfi -i testsrc2=size=1280x720:rate=30 -t "$secs" -pix_fmt yuv420p "$TMP/in.mp4"
  rm -f "$TMP/sheet.jpg"
  if ! "$ROOT/tools/contact.sh" "$TMP/in.mp4" "$TMP/sheet.jpg" "$cols" >/dev/null 2>"$TMP/err"; then
    echo "FAIL ${secs}s, ${cols} cols: contact.sh exited non-zero: $(head -1 "$TMP/err")"; fail=1; return
  fi
  # Each cell is 420x236 (1280x720 scaled to width 420).
  local dims; dims="$(ffprobe -v error -show_entries stream=width,height -of csv=p=0 "$TMP/sheet.jpg")"
  if [ "$dims" = "$((cols * 420)),$((rows * 236))" ]; then echo "ok   ${secs}s, ${cols} cols -> ${rows} rows ($dims)"
  else echo "FAIL ${secs}s, ${cols} cols: sheet is $dims, expected $((cols * 420)),$((rows * 236))"; fail=1; fi
}

check 3 4 1
check 10 4 3
check 10.6 4 3
check 29 6 5
exit "$fail"
