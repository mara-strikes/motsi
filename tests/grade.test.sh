#!/usr/bin/env bash
# grade.sh must finish video, preserve audio, and optionally frame to 2.39:1.
# Needs ffmpeg and ffprobe. Run: bash tests/grade.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0

# Wider than 2.39:1, so letterbox adds bars.
# At width 320 the yuv420p pad height is 132 (320/2.39 rounded down to even).
ffmpeg -y -v error -f lavfi -i testsrc2=size=320x100:rate=24 \
  -f lavfi -i sine=f=440:sample_rate=44100 -t 1 -pix_fmt yuv420p -c:a aac "$TMP/in.mp4"
audio="$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,sample_rate -of csv=p=0 "$TMP/in.mp4")"

check() { # grade [letterbox]
  local kind=$1 lb=${2:-} out="$TMP/$1-${2:-plain}.mp4" streams dims expected
  if ! "$ROOT/tools/grade.sh" "$kind" "$TMP/in.mp4" "$out" "$lb" >"$TMP/log" 2>&1; then
    echo "FAIL $kind ${lb:-plain}: $(cat "$TMP/log")"; fail=1; return
  fi
  streams="$(ffprobe -v error -show_entries stream=codec_type -of csv=p=0 "$out" | sort | tr '\n' ' ')"
  if [ "$streams" = "audio video " ] && ffmpeg -v error -xerror -i "$out" -map 0:v:0 -map 0:a:0 -f null -; then
    echo "ok   $kind ${lb:-plain}: playable, one video + one audio stream"
  else
    echo "FAIL $kind ${lb:-plain}: streams or decoding ($streams)"; fail=1
  fi
  if [ "$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,sample_rate -of csv=p=0 "$out")" = "$audio" ]; then
    echo "ok   $kind ${lb:-plain}: audio codec and sample rate unchanged ($audio)"
  else
    echo "FAIL $kind ${lb:-plain}: audio codec or sample rate changed"; fail=1
  fi
  expected=320,100
  if [ "$lb" = letterbox ]; then expected=320,132; fi
  dims="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$out")"
  if [ "$dims" = "$expected" ]; then
    echo "ok   $kind ${lb:-plain}: dimensions $dims"
  else
    echo "FAIL $kind ${lb:-plain}: dimensions $dims, expected $expected"; fail=1
  fi
}

check warm
check cold
check warm letterbox
check cold letterbox

status=0
"$ROOT/tools/grade.sh" unknown "$TMP/in.mp4" "$TMP/unknown.mp4" >"$TMP/log" 2>&1 || status=$?
if [ "$status" -eq 2 ] && grep -q 'unknown grade' "$TMP/log" && [ ! -e "$TMP/unknown.mp4" ]; then
  echo "ok   unknown grade: exit 2, clear message, no output"
else
  echo "FAIL unknown grade: exit $status, expected 2, unknown grade message, and no output"; fail=1
fi

# A normal 16:9 render is taller than 2.39:1, so letterbox center-crops it.
ffmpeg -y -v error -f lavfi -i testsrc2=size=640x360:rate=24 \
  -f lavfi -i sine=f=440:sample_rate=44100 -t 1 -pix_fmt yuv420p -c:a aac "$TMP/wide.mp4"
if "$ROOT/tools/grade.sh" warm "$TMP/wide.mp4" "$TMP/wide-letterbox.mp4" letterbox >"$TMP/log" 2>&1 \
  && [ "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$TMP/wide-letterbox.mp4")" = "640,266" ]; then
  echo "ok   warm letterbox: 16:9 input framed to 640x266"
else
  echo "FAIL warm letterbox on 16:9 input: $(cat "$TMP/log")"; fail=1
fi

status=0
"$ROOT/tools/grade.sh" warm "$TMP/in.mp4" "$TMP/bad-option.mp4" sideways >"$TMP/log" 2>&1 || status=$?
if [ "$status" -eq 2 ] && grep -q 'unknown grade option' "$TMP/log" && [ ! -e "$TMP/bad-option.mp4" ]; then
  echo "ok   unknown grade option: exit 2, clear message, no output"
else
  echo "FAIL unknown grade option: exit $status, expected 2 and no output"; fail=1
fi

# Odd dimensions are cropped to even for yuv420p; portrait letterbox pads.
ffmpeg -y -v error -f lavfi -i testsrc2=size=641x361:rate=24 \
  -f lavfi -i sine=f=440:sample_rate=44100 -t 1 -pix_fmt yuv444p -c:a aac "$TMP/odd.mp4"
if "$ROOT/tools/grade.sh" cold "$TMP/odd.mp4" "$TMP/odd-out.mp4" >"$TMP/log" 2>&1 \
  && [ "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$TMP/odd-out.mp4")" = "640,360" ]; then
  echo "ok   cold plain: odd input framed to 640x360"
else
  echo "FAIL cold plain on odd input: $(cat "$TMP/log")"; fail=1
fi
ffmpeg -y -v error -f lavfi -i testsrc2=size=360x640:rate=24 \
  -f lavfi -i sine=f=440:sample_rate=44100 -t 1 -pix_fmt yuv420p -c:a aac "$TMP/portrait.mp4"
if "$ROOT/tools/grade.sh" warm "$TMP/portrait.mp4" "$TMP/portrait-out.mp4" letterbox >"$TMP/log" 2>&1 \
  && [ "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$TMP/portrait-out.mp4")" = "360,150" ]; then
  echo "ok   warm letterbox: portrait input framed to 360x150"
else
  echo "FAIL warm letterbox on portrait input: $(cat "$TMP/log")"; fail=1
fi
exit "$fail"
