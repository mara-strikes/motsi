#!/usr/bin/env bash
# envelope.py must keep frame n aligned with audio time n/fps for the whole file.
# Needs python3. Run: tests/envelope.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# envelope.py confines paths to the cwd tree, so run from the repo root
# with scratch space inside it.
cd "$ROOT"
TMP="$(mktemp -d "$ROOT/.envelope-test.XXXXXX")"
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

# End of file: a partial last frame is kept, complete frames keep their exact
# integer boundaries, and empty audio gives []. Each case writes a WAV sample by sample.
tail_case() { # name rate fps samples peak_at expected_frames expected_last_len
  python3 - "$TMP/t.wav" "$2" "$4" "$5" <<'EOF'
import struct, sys, wave
path, sr, n, at = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
# Quiet ramp so every frame has a distinct level, plus one loud sample at `at` (-1 = none).
s = [((k * 7) % 200) - 100 for k in range(n)]
if 0 <= at < n:
    s[at] = 31000
w = wave.open(path, "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
w.writeframes(struct.pack(f"<{n}h", *s)); w.close()
EOF
  rm -f "$TMP/t.json"
  if ! python3 "$ROOT/tools/envelope.py" "$TMP/t.wav" "$TMP/t.json" --fps "$3" >/dev/null 2>"$TMP/err"; then
    echo "FAIL $1: envelope exited nonzero: $(tail -1 "$TMP/err")"; fail=1; return
  fi
  local got
  got="$(python3 - "$TMP/t.json" "$TMP/t.wav" "$3" "$4" "$5" "$6" "$7" <<'EOF'
import json, math, struct, sys, wave
env = json.load(open(sys.argv[1]))
w = wave.open(sys.argv[2]); n = w.getnframes(); sr = w.getframerate()
data = struct.unpack(f"<{n}h", w.readframes(n))
fps, at, want, last_len = int(sys.argv[3]), int(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7])
err = []
if len(env) != want:
    err.append(f"{len(env)} frames, expected {want}")
# Independent reference: frame f is samples floor(f*sr/fps) .. floor((f+1)*sr/fps), cut at n.
for f, x in enumerate(env):
    a, b = math.floor(f * sr / fps), min(n, math.floor((f + 1) * sr / fps))
    seg = data[a:b]
    if f == len(env) - 1 and want and len(seg) != last_len:
        err.append(f"last frame has {len(seg)} samples, expected {last_len}")
    rms = round(math.sqrt(sum(v * v for v in seg) / len(seg)) / 32768, 4)
    peak = round(max(abs(v) for v in seg) / 32768, 4)
    if (x["rms"], x["peak"]) != (rms, peak):
        err.append(f"frame {f} is {x}, expected rms {rms} peak {peak}"); break
if at >= 0:
    loud = [i for i, x in enumerate(env) if x["peak"] > 0.5]
    if loud != [len(env) - 1]:
        err.append(f"loud sample landed in frame(s) {loud}, expected only the last frame {len(env) - 1}")
print("; ".join(err) or "ok")
EOF
)"
  if [ "$got" = ok ]; then echo "ok   $1"; else echo "FAIL $1: $got"; fail=1; fi
}

# Shorter than one frame (533.3 samples at 16 kHz / 30 fps): one short frame, not [].
tail_case "shorter than one frame -> 1 frame" 16000 30 200 150 1 200
# One second plus a 100-sample tail holding the only loud sample: 31 frames, the last is 100 samples.
tail_case "non-aligned tail with a peak -> kept in frame 30" 16000 30 16100 16050 31 100
# Exactly aligned: 2 s at 48 kHz / 30 fps is 60 whole frames and no extra frame.
tail_case "exactly aligned -> 60 frames, no extra" 48000 30 96000 -1 60 1600
# Non-divisible rates: 44.1 kHz / 24 fps is 1837.5 samples a frame; 89200 samples = 48 whole frames + 1000.
tail_case "44100 Hz @ 24 fps tail -> 49 frames" 44100 24 89200 89199 49 1000
# 16 kHz / 30 fps, 2 s plus 1 sample: the single last sample still gets its own frame.
tail_case "16000 Hz @ 30 fps one-sample tail -> 61 frames" 16000 30 32001 32000 61 1

# No samples at all: an empty list and exit 0 (documented in tools/envelope.py).
python3 - "$TMP/e.wav" <<'EOF'
import sys, wave
w = wave.open(sys.argv[1], "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(b""); w.close()
EOF
rm -f "$TMP/e.json"
if python3 "$ROOT/tools/envelope.py" "$TMP/e.wav" "$TMP/e.json" >/dev/null 2>"$TMP/err" && [ "$(cat "$TMP/e.json")" = "[]" ]; then
  echo "ok   empty audio -> []"
else
  echo "FAIL empty audio: expected [] and exit 0, got '$(cat "$TMP/e.json" 2>/dev/null)' $(tail -1 "$TMP/err")"; fail=1
fi

# Non-mono input: a clear error, not a struct.error traceback.
mkwav "$TMP/s.wav" 16000 2 1 2
if python3 "$ROOT/tools/envelope.py" "$TMP/s.wav" "$TMP/s.json" >/dev/null 2>"$TMP/err"; then
  echo "FAIL stereo input was accepted"; fail=1
elif grep -q 'mono 16-bit' "$TMP/err" && ! grep -q Traceback "$TMP/err"; then echo "ok   stereo input rejected: $(cat "$TMP/err")"
else echo "FAIL stereo input: unclear error: $(tail -1 "$TMP/err")"; fail=1; fi

# Refuse to overwrite the source WAV through identical paths and filesystem aliases.
alias_case() { # name alias_kind
  rm -f "$TMP/alias.wav"
  mkwav "$TMP/source.wav" 16000 2 1 1
  cp "$TMP/source.wav" "$TMP/before.wav"
  case "$2" in
    symlink) ln -sf "$TMP/source.wav" "$TMP/alias.wav" ;;
    hardlink) ln "$TMP/source.wav" "$TMP/alias.wav" ;;
  esac
  local input="$TMP/source.wav" output="$TMP/source.wav"
  case "$2" in
    symlink) output="$TMP/alias.wav" ;;
    hardlink) output="$TMP/alias.wav" ;;
  esac
  rm -f "$TMP/distinct.json"
  if python3 "$ROOT/tools/envelope.py" "$input" "$output" --fps 30 >"$TMP/out" 2>"$TMP/err"; then
    echo "FAIL $1: alias output was accepted"; fail=1
  elif ! grep -q 'envelope: output resolves to input WAV' "$TMP/err" || grep -q Traceback "$TMP/err"; then
    echo "FAIL $1: unclear error: $(tail -1 "$TMP/err")"; fail=1
  elif ! cmp -s "$TMP/source.wav" "$TMP/before.wav"; then
    echo "FAIL $1: input bytes changed"; fail=1
  else
    echo "ok   $1 rejected; input preserved"
  fi
}

alias_case "same path" same
alias_case "symlink alias" symlink
alias_case "hard-link alias" hardlink

# A distinct destination still produces a valid envelope and preserves the input.
mkwav "$TMP/source.wav" 16000 2 1 1
cp "$TMP/source.wav" "$TMP/before.wav"
if python3 "$ROOT/tools/envelope.py" "$TMP/source.wav" "$TMP/distinct.json" --fps 30 >/dev/null 2>"$TMP/err"; then
  if python3 - "$TMP/distinct.json" <<'EOF'
import json, sys
data = json.load(open(sys.argv[1]))
assert len(data) == 60 and all(set(frame) == {"rms", "peak"} for frame in data)
EOF
  then
    if cmp -s "$TMP/source.wav" "$TMP/before.wav"; then
      echo "ok   distinct output succeeds and preserves input"
    else
      echo "FAIL distinct output changed input"; fail=1
    fi
  else
    echo "FAIL distinct output did not contain 60 valid frames"; fail=1
  fi
else
  echo "FAIL distinct output: $(tail -1 "$TMP/err")"; fail=1
fi

# Path confinement: crafted input/output paths are refused with a clear
# error, and nothing is written through them.
mkwav "$TMP/source.wav" 16000 2 1 1
path_case() { # name input output
  if python3 "$ROOT/tools/envelope.py" "$2" "$3" --fps 30 >"$TMP/out" 2>"$TMP/err"; then
    echo "FAIL $1: path was accepted"; fail=1
  elif grep -q '^envelope: ' "$TMP/err" && ! grep -q Traceback "$TMP/err"; then
    echo "ok   $1 rejected: $(cat "$TMP/err")"
  else
    echo "FAIL $1: unclear error: $(tail -1 "$TMP/err")"; fail=1
  fi
}
outside="/tmp/motsi-envelope-escape-$$.json"
rm -f "$outside"
path_case "output outside cwd" "$TMP/source.wav" "$outside"
[ ! -e "$outside" ] || { echo "FAIL output outside cwd was written"; fail=1; }
path_case "output traversal" "$TMP/source.wav" "$TMP/../../escape.json"
path_case "output wrong suffix" "$TMP/source.wav" "$TMP/out.txt"
[ ! -e "$TMP/out.txt" ] || { echo "FAIL wrong-suffix output was written"; fail=1; }
path_case "input wrong suffix" "$TMP/distinct.json" "$TMP/x.json"
path_case "output parent missing" "$TMP/source.wav" "$TMP/nope/x.json"
echo '{"keep":true}' > "$TMP/target.json"
ln -sf "$TMP/target.json" "$TMP/link.json"
path_case "symlink output" "$TMP/source.wav" "$TMP/link.json"
grep -qx '{"keep":true}' "$TMP/target.json" || { echo "FAIL symlink target was overwritten"; fail=1; }
mkfifo "$TMP/pipe.json"
path_case "fifo output" "$TMP/source.wav" "$TMP/pipe.json"

# Missing arguments and a non-WAV input fail through fail() with no traceback.
check_fail_clean() { # name, then command...
  local name="$1"; shift
  if "$@" >/dev/null 2>"$TMP/err"; then
    echo "FAIL $name was accepted"; fail=1; return
  fi
  if grep -q Traceback "$TMP/err"; then
    echo "FAIL $name produced a traceback"; fail=1; return
  fi
  if ! grep -q '^envelope: ' "$TMP/err"; then
    echo "FAIL $name message missing envelope: prefix: $(cat "$TMP/err")"; fail=1; return
  fi
  echo "ok   $name: $(cat "$TMP/err")"
}
bad_input="$TMP/bad.wav"
echo "this is not a wav" > "$bad_input"
check_fail_clean "no args" python3 "$ROOT/tools/envelope.py"
check_fail_clean "one arg" python3 "$ROOT/tools/envelope.py" "$bad_input"
check_fail_clean "non-wav input" python3 "$ROOT/tools/envelope.py" "$bad_input" "$TMP/x.json"

exit "$fail"
