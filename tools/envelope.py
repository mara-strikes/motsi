#!/usr/bin/env python3
"""motsi envelope: per-frame RMS/peak envelope from a wav file.
Usage: envelope.py input.wav envelope.json [--fps 30]
Input should be mono 16kHz wav (convert with ffmpeg first if needed).
Output: JSON list of {"rms": float, "peak": float} per frame, 0..1 scale.
"""
import json
import math
import struct
import sys
import wave

src = sys.argv[1]
dst = sys.argv[2]
fps = 30
if "--fps" in sys.argv:
    fps = int(sys.argv[sys.argv.index("--fps") + 1])

w = wave.open(src)
n = w.getnframes()
sr = w.getframerate()
data = struct.unpack(f"<{n}h", w.readframes(n))
spf = sr // fps
env = []
for f in range(int(n / sr * fps)):
    seg = data[f * spf:(f + 1) * spf]
    if not seg:
        break
    env.append({
        "rms": round(math.sqrt(sum(x * x for x in seg) / len(seg)) / 32768, 4),
        "peak": round(max(abs(x) for x in seg) / 32768, 4),
    })
json.dump(env, open(dst, "w"))
print(f"envelope: {len(env)} frames at {fps}fps -> {dst}")
