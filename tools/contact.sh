#!/usr/bin/env bash
# motsi contact sheet: one frame per second (first frame for sub-second clips), tiled.
# Usage: contact.sh in.mp4 out.jpg [cols]
set -euo pipefail
if [ $# -lt 2 ]; then echo "usage: contact.sh in.mp4 out.jpg [cols]" >&2; exit 2; fi
IN="$1"
OUT="$2"
[[ ! -d "$OUT" ]] || { echo "output is a directory: $OUT" >&2; exit 2; }
COLS="${3:-4}"
[[ "$COLS" =~ ^[1-9][0-9]*$ ]] || { echo "cols must be a positive integer: $COLS" >&2; exit 2; }
# One image for the whole video: fps=1 emits about round(duration) frames.
# Size the grid to the frames that will actually arrive, so short clips do
# not get a row of empty black tiles.
# Video-stream duration, not container duration: a longer audio track
# must not inflate the grid.
DUR="$(ffprobe -v error -select_streams v:0 -show_entries stream=duration -of csv=p=0 "$IN")"
[[ "$DUR" =~ ^[0-9]+(\.[0-9]+)?$ ]] || DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")"
SECS="${DUR%.*}"
[[ "$SECS" =~ ^[0-9]+$ ]] || { echo "cannot read duration of $IN: $DUR" >&2; exit 2; }
FRAMES="$(awk -v d="$DUR" 'BEGIN { n = int(d + 0.5); print n < 1 ? 1 : n }')"
if (( COLS > FRAMES )); then COLS=$FRAMES; fi
ROWS=$(( (FRAMES + COLS - 1) / COLS ))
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
