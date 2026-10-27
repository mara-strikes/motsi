#!/usr/bin/env bash
# master.sh must master the audio file it is given, even when the video already has an audio track.
# Needs ffmpeg and python3. Run: tests/master.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Video with a 220 Hz scratch track; the spine audio is 440 Hz.
ffmpeg -y -v error -f lavfi -i testsrc2=size=320x180:rate=30 -f lavfi -i sine=f=220:sample_rate=48000 \
  -t 4 -ac 2 -pix_fmt yuv420p -c:a aac "$TMP/scratch.mp4"
ffmpeg -y -v error -f lavfi -i sine=f=440:sample_rate=48000 -t 4 -ac 1 -c:a pcm_s16le "$TMP/spine.wav"

"$ROOT/tools/master.sh" "$TMP/scratch.mp4" "$TMP/spine.wav" "$TMP/out.mp4" >/dev/null

fail=0
streams="$(ffprobe -v error -show_entries stream=codec_type -of csv=p=0 "$TMP/out.mp4" | sort | tr '\n' ' ')"
if [ "$streams" = "audio video " ]; then echo "ok   one video + one audio stream"; else echo "FAIL streams: $streams"; fail=1; fi

# Dominant frequency of the mastered audio, by rising zero crossings over one second.
freq="$(ffmpeg -v error -i "$TMP/out.mp4" -map 0:a:0 -ac 1 -ar 8000 -f s16le - | python3 -c '
import struct, sys
d = sys.stdin.buffer.read()
s = struct.unpack("<%dh" % (len(d) // 2), d)[8000:16000]
print(sum(1 for a, b in zip(s, s[1:]) if a < 0 <= b))')"
if [ "$freq" -ge 430 ] && [ "$freq" -le 450 ]; then echo "ok   mastered audio is the spine (${freq} Hz)"; else echo "FAIL mastered audio is ${freq} Hz, expected the 440 Hz spine"; fail=1; fi
exit "$fail"
