#!/usr/bin/env bash
# motsi contact sheet: one frame per second (first frame for sub-second clips), tiled.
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
SAMPLE="fps=1"
# fps=1 can round a sub-second clip down to zero frames.
if (( SECS == 0 )); then SAMPLE="select=eq(n\,0)"; fi
# Stage the image so an old output cannot hide a render that emitted no frames.
TMP="$(mktemp -d "${OUT}.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
SHEET="$TMP/${OUT##*/}"
ffmpeg -y -v error -i "$IN" -vf "${SAMPLE},scale=420:-1,tile=${COLS}x${ROWS}" -frames:v 1 "$SHEET"
[[ -s "$SHEET" ]] || { echo "no contact sheet produced for $IN" >&2; exit 2; }
mv -f -- "$SHEET" "$OUT"
[[ -f "$OUT" && -s "$OUT" ]] || { echo "no usable contact sheet: $OUT" >&2; exit 2; }
echo "contact sheet: $OUT"
