#!/usr/bin/env python3
"""motsi envelope: per-frame RMS/peak envelope from a wav file.
Usage: envelope.py input.wav envelope.json [--fps 30]
Input should be mono 16-bit PCM wav (convert with ffmpeg first if needed).
Output: JSON list of {"rms": float, "peak": float} per frame, 0..1 scale.

Frame rate rules: --fps must be a positive integer no greater than the WAV
sample rate. Each frame spans sr/fps samples, so frame n covers audio time
n/fps .. (n+1)/fps and stays aligned for the whole file. A rate of 0 or
below, a non-integer, a missing value, or a rate above the sample rate is
rejected with a clear error and a nonzero exit, and no output file is
written.

End of file: audio that does not fill a whole last frame still gets one
final, shorter frame (from the start of that frame to the last sample), so
no sound is dropped. The frame count is ceil(samples * fps / sr), and every
complete frame keeps the same exact integer boundaries. Audio shorter than
one frame gives one frame. A WAV with no samples gives an empty list [].
"""
import json
import math
import os
import struct
import sys
import wave


def fail(msg):
    print(f"envelope: {msg}", file=sys.stderr)
    sys.exit(2)


def parse_fps(argv):
    fps = 30
    if "--fps" not in argv:
        return fps
    i = argv.index("--fps")
    if i + 1 >= len(argv):
        fail("--fps needs a value, e.g. --fps 30")
    raw = argv[i + 1]
    try:
        fps = int(raw)
    except ValueError:
        fail(f"--fps must be an integer, got {raw!r}")
    return fps


src = sys.argv[1]
dst = sys.argv[2]
fps = parse_fps(sys.argv)

w = wave.open(src)
if w.getnchannels() != 1 or w.getsampwidth() != 2:
    fail(f"{src} must be mono 16-bit PCM wav (convert with: ffmpeg -i in -ac 1 -ar 16000 -c:a pcm_s16le out.wav)")
n = w.getnframes()
sr = w.getframerate()
if fps < 1:
    fail(f"--fps must be a positive integer, got {fps}")
if fps > sr:
    fail(f"--fps {fps} exceeds the WAV sample rate {sr}; use a rate between 1 and {sr}")
data = struct.unpack(f"<{n}h", w.readframes(n))
env = []
# Round the frame count up so a partial last frame is kept (see End of file above).
for f in range(-(-n * fps // sr)):
    # Exact integer boundaries: a rounded samples-per-frame step drifts when sr is not a multiple of fps.
    # The slice stops at the last sample, so the final frame may be shorter; it is never empty.
    seg = data[f * sr // fps:(f + 1) * sr // fps]
    env.append({
        "rms": round(math.sqrt(sum(x * x for x in seg) / len(seg)) / 32768, 4),
        "peak": round(max(abs(x) for x in seg) / 32768, 4),
    })
if os.path.exists(dst) and os.path.samefile(src, dst):
    fail("output resolves to input WAV; choose a distinct output file")
with open(dst, "w") as output:
    json.dump(env, output)
print(f"envelope: {len(env)} frames at {fps}fps -> {dst}")
