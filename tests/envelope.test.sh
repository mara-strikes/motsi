#!/usr/bin/env bash
# envelope.py must keep frame n aligned with audio time n/fps for the whole file.
# Needs python3. Run: tests/envelope.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0

# mono 16-bit wav of silence with a 10 ms burst starting exactly at `at` seconds
mkwav() { # path rate seconds at channels
  python3 - "$@" <<'EOF'
import struct, sys, wave
path, sr, secs, at, ch = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5])
buf = bytearray(sr * secs * 2 * ch)
start = int(at * sr)
for k in range(start, start + sr // 100):
    for c in range(ch):
        struct.pack_into("<h", buf, (k * ch + c) * 2, 30000)
w = wave.open(path, "wb"); w.setnchannels(ch); w.setsampwidth(2); w.setframerate(sr); w.writeframes(bytes(buf)); w.close()
EOF
}

burst_frames() { python3 -c 'import json,sys; print(*[i for i, x in enumerate(json.load(open(sys.argv[1]))) if x["peak"] > 0.5])' "$1"; }

check() { # rate fps seconds at expected_frame
  mkwav "$TMP/a.wav" "$1" "$3" "$4" 1
  python3 "$ROOT/tools/envelope.py" "$TMP/a.wav" "$TMP/a.json" --fps "$2" >/dev/null
  local got; got="$(burst_frames "$TMP/a.json")"
  if [ "$got" = "$5" ]; then echo "ok   ${1} Hz @ ${2} fps: burst at ${4}s -> frame $got"
  else echo "FAIL ${1} Hz @ ${2} fps: burst at ${4}s landed in frame(s) '$got', expected $5"; fail=1; fi
}

check 16000 30 61 60 1800
check 16000 24 181 180 4320
check 44100 24 61 60 1440
check 48000 30 61 60 1800

# Valid-rate regression: the fps == sample-rate boundary and fps == 1 stay aligned.
# At fps == sr each frame is one sample, so a 10 ms burst spans many frames;
# assert the burst starts at the right frame instead of matching exactly one.
check_first() { # rate fps seconds at expected_first_frame
  mkwav "$TMP/a.wav" "$1" "$3" "$4" 1
  python3 "$ROOT/tools/envelope.py" "$TMP/a.wav" "$TMP/a.json" --fps "$2" >/dev/null
  local got; got="$(burst_frames "$TMP/a.json" | cut -d' ' -f1)"
  if [ "$got" = "$5" ]; then echo "ok   ${1} Hz @ ${2} fps: burst starts at frame $got"
  else echo "FAIL ${1} Hz @ ${2} fps: burst starts at frame '$got', expected $5"; fail=1; fi
}

check_first 16000 16000 2 1 16000
check 16000 1 2 1 1

# Invalid --fps: clear error, nonzero exit, and no output file.
bad_fps() { # sample-rate fps
  mkwav "$TMP/b.wav" "$1" 2 1 1
  rm -f "$TMP/b.json"
  if python3 "$ROOT/tools/envelope.py" "$TMP/b.wav" "$TMP/b.json" --fps "$2" >/dev/null 2>"$TMP/err"; then
    echo "FAIL --fps $2 was accepted"; fail=1
  elif [ -e "$TMP/b.json" ]; then
    echo "FAIL --fps $2 wrote an output file anyway"; fail=1
  elif grep -q 'envelope: --fps' "$TMP/err" && ! grep -q Traceback "$TMP/err"; then
    echo "ok   --fps $2 rejected: $(cat "$TMP/err")"
  else
    echo "FAIL --fps $2: unclear error: $(tail -1 "$TMP/err")"; fail=1
  fi
}

bad_fps 16000 0
bad_fps 16000 -5
bad_fps 16000 abc
bad_fps 16000 32000

# Missing --fps value.
mkwav "$TMP/b.wav" 16000 2 1 1
rm -f "$TMP/b.json"
if python3 "$ROOT/tools/envelope.py" "$TMP/b.wav" "$TMP/b.json" --fps >/dev/null 2>"$TMP/err"; then
  echo "FAIL --fps with no value was accepted"; fail=1
elif [ -e "$TMP/b.json" ]; then
  echo "FAIL --fps with no value wrote an output file anyway"; fail=1
elif grep -q 'envelope: --fps' "$TMP/err" && ! grep -q Traceback "$TMP/err"; then
  echo "ok   --fps with no value rejected: $(cat "$TMP/err")"
else
  echo "FAIL --fps with no value: unclear error: $(tail -1 "$TMP/err")"; fail=1
fi

# Non-mono input: a clear error, not a struct.error traceback.
mkwav "$TMP/s.wav" 16000 2 1 2
if python3 "$ROOT/tools/envelope.py" "$TMP/s.wav" "$TMP/s.json" >/dev/null 2>"$TMP/err"; then
  echo "FAIL stereo input was accepted"; fail=1
elif grep -q 'mono 16-bit' "$TMP/err" && ! grep -q Traceback "$TMP/err"; then echo "ok   stereo input rejected: $(cat "$TMP/err")"
else echo "FAIL stereo input: unclear error: $(tail -1 "$TMP/err")"; fail=1; fi
exit "$fail"
