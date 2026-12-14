#!/usr/bin/env bash
# motsi master: two-pass measured loudnorm (about -14 LUFS, -1 dBTP).
# Usage: master.sh video.mp4 audio.wav out.mp4
# Pass 1 measures the audio, pass 2 applies linear loudnorm with the measured values.
# Always verify the output afterwards with a measurement pass (see README).
set -euo pipefail
if [ $# -lt 3 ]; then echo "usage: master.sh video.mp4 audio.wav out.mp4" >&2; exit 2; fi
VID="$1"
AUD="$2"
OUT="$3"

MEAS=$(ffmpeg -i "$AUD" -af loudnorm=I=-14:TP=-1:LRA=11:print_format=json -f null - 2>&1 \
  | python3 -c "import sys,json; t=sys.stdin.read(); j=json.loads(t[t.index('{'):t.rindex('}')+1]); print(j['input_i'], j['input_tp'], j['input_lra'], j['input_thresh'], j['target_offset'])")
set -- $MEAS
# Explicit maps: without them ffmpeg keeps any audio track already in the video instead of the spine.
ffmpeg -y -v error -i "$VID" -i "$AUD" -map 0:v:0 -map 1:a:0 \
  -af loudnorm=I=-14:TP=-1:LRA=11:measured_I=$1:measured_TP=$2:measured_LRA=$3:measured_thresh=$4:offset=$5:linear=true \
  -c:v copy -c:a aac -ar 48000 "$OUT"
echo "mastered: $OUT"
ffmpeg -i "$OUT" -af loudnorm=print_format=json -f null - 2>&1 | grep -E '"input_i"|"input_tp"' || true
