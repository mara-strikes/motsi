#!/usr/bin/env bash
# motsi contact sheet: one frame per second, tiled, for grading against the color script.
# Usage: contact.sh in.mp4 out.jpg [cols]
set -euo pipefail
IN="${1:?input}"
OUT="${2:?output}"
COLS="${3:-4}"
ffmpeg -y -v error -i "$IN" -vf "fps=1,scale=420:-1,tile=${COLS}x1" "$OUT"
echo "contact sheet: $OUT"
