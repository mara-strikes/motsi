#!/usr/bin/env bash
# motsi contact sheet: one frame per second, tiled, for grading against the color script.
# Usage: contact.sh in.mp4 out.jpg [cols]
set -euo pipefail
IN="${1:?input}"
OUT="${2:?output}"
COLS="${3:-4}"
# One image for the whole video: fps=1 emits round(duration) frames, at most whole seconds + 1, so size the grid for that.
DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")"
SECS="${DUR%.*}"
[[ "$SECS" =~ ^[0-9]+$ ]] || { echo "cannot read duration of $IN: $DUR" >&2; exit 2; }
ROWS=$(( (SECS + COLS) / COLS ))
ffmpeg -y -v error -i "$IN" -vf "fps=1,scale=420:-1,tile=${COLS}x${ROWS}" -frames:v 1 "$OUT"
echo "contact sheet: $OUT"
