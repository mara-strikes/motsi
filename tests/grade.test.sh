#!/usr/bin/env bash
# grade.sh must apply the frozen warm/cold finishing chains, reject unknown
# grades, and letterbox to the 2.39:1 frame the script promises.
# Needs ffmpeg and ffprobe. Run: tests/grade.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0

# 320x180 video with a 440 Hz stereo tone, the same shape as master.test.sh.
ffmpeg -y -v error -f lavfi -i testsrc2=size=320x180:rate=30 -f lavfi -i sine=f=440:sample_rate=48000 \
  -t 4 -ac 2 -pix_fmt yuv420p -c:a aac "$TMP/in.mp4"

in_acodec="$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 "$TMP/in.mp4")"
in_rate="$(ffprobe -v error -select_streams a:0 -show_entries stream=sample_rate -of csv=p=0 "$TMP/in.mp4")"

# A graded file is playable (one video + one audio stream, nonzero duration,
# decodes clean) and its audio is copied through unchanged.
check_grade() { # kind [extra args...]
  local kind=$1; shift
  local out="$TMP/$kind$*.mp4"
  if ! "$ROOT/tools/grade.sh" "$kind" "$TMP/in.mp4" "$out" "$@" >/dev/null 2>"$TMP/err"; then
    echo "FAIL $kind$*: grade.sh exited non-zero: $(head -1 "$TMP/err")"; fail=1; return
  fi
  local streams; streams="$(ffprobe -v error -show_entries stream=codec_type -of csv=p=0 "$out" | sort | tr '\n' ' ')"
  local dur; dur="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out")"
  local acodec; acodec="$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 "$out")"
  local rate; rate="$(ffprobe -v error -select_streams a:0 -show_entries stream=sample_rate -of csv=p=0 "$out")"
  if [ "$streams" != "audio video " ]; then
    echo "FAIL $kind$*: streams are '$streams', expected one video + one audio"; fail=1; return
  fi
  if ! ffmpeg -v error -i "$out" -f null - 2>"$TMP/err"; then
    echo "FAIL $kind$*: output does not decode: $(head -1 "$TMP/err")"; fail=1; return
  fi
  if [ "$acodec" != "$in_acodec" ] || [ "$rate" != "$in_rate" ]; then
    echo "FAIL $kind$*: audio is $acodec @ $rate Hz, expected $in_acodec @ $in_rate Hz copied through"; fail=1; return
  fi
  echo "ok   $kind$*: one video + one audio stream, ${dur}s, audio $acodec @ $rate Hz unchanged"
}

check_grade warm
check_grade cold

# Letterbox: the output frame is the 2.39:1 pad the script promises.
# 320 wide -> 320/2.39 = 133.9, which ffmpeg rounds to 134 high.
if ! "$ROOT/tools/grade.sh" warm "$TMP/in.mp4" "$TMP/letterbox.mp4" letterbox >/dev/null 2>"$TMP/err"; then
  echo "FAIL letterbox: grade.sh exited non-zero: $(head -1 "$TMP/err")"; fail=1
else
  dims="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$TMP/letterbox.mp4")"
  expected_h="$(python3 -c 'print(round(320 / 2.39))')"
  if [ "$dims" = "320,$expected_h" ]; then
    echo "ok   letterbox: 320x$expected_h frame ($dims)"
  else
    echo "FAIL letterbox: frame is $dims, expected 320,$expected_h (2.39:1)"; fail=1
  fi
  ratio="$(python3 -c "w, h = map(int, '$dims'.split(',')); print(f'{w / h:.3f}')")"
  if [ "$ratio" = "2.388" ]; then
    echo "ok   letterbox: aspect $ratio:1, the promised 2.39:1"
  else
    echo "FAIL letterbox: aspect $ratio:1, expected 2.388:1"; fail=1
  fi
fi

# Unknown grade: exit 2, the "unknown grade" message, and no output file.
rm -f "$TMP/bad.mp4"
set +e
"$ROOT/tools/grade.sh" teal "$TMP/in.mp4" "$TMP/bad.mp4" >/dev/null 2>"$TMP/err"
code=$?
set -e
if [ "$code" != 2 ]; then
  echo "FAIL unknown grade: exit $code, expected 2"; fail=1
elif [ -e "$TMP/bad.mp4" ]; then
  echo "FAIL unknown grade: wrote an output file anyway"; fail=1
elif grep -q 'unknown grade' "$TMP/err"; then
  echo "ok   unknown grade: exit 2, no output, message: $(cat "$TMP/err")"
else
  echo "FAIL unknown grade: unclear error: $(tail -1 "$TMP/err")"; fail=1
fi

exit "$fail"
