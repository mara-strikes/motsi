#!/usr/bin/env python3
"""motsi envelope: per-frame RMS/peak envelope from a wav file.
Usage: envelope.py input.wav envelope.json [--fps 30]
Input should be mono 16-bit PCM wav (convert with ffmpeg first if needed).
Output: JSON list of {"rms": float, "peak": float} per frame, 0..1 scale.

Paths: input must be a regular .wav file and output a .json file, both
inside the current working directory tree (tools are run from the repo
root; see docs/cli.md). Symlink outputs and non-regular files are refused,
so a crafted path cannot redirect the write outside the working tree or
onto another file.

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

Memory: samples are read in bounded chunks and each frame is written as
soon as it completes, so working memory does not grow with recording
duration. If the WAV data is truncated mid-stream the run fails with a
clear error and the output file may hold a partial JSON list; re-run with
a complete input to replace it.
"""
import json
import math
import os
import stat
import struct
import sys
import wave
from pathlib import Path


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


if len(sys.argv) < 3:
    fail("usage: envelope.py input.wav envelope.json [--fps 30]")
src = sys.argv[1]
dst = sys.argv[2]
fps = parse_fps(sys.argv)

# Refuse writing over the input through any alias before other checks, so
# same-path, symlink, and hard-link outputs all get this one clear error.
if os.path.exists(src) and os.path.exists(dst) and os.path.samefile(src, dst):
    fail("output resolves to input WAV; choose a distinct output file")


def confined(path, suffix, kind):
    """Resolve `path` and require the given suffix inside the cwd tree."""
    if Path(path).suffix.lower() != suffix:
        fail(f"{kind} must be a {suffix} file, got {path!r}")
    base = Path.cwd().resolve()
    resolved = (base / path).resolve() if not os.path.isabs(path) else Path(path).resolve()
    if os.path.commonpath([base, resolved]) != str(base):
        fail(f"{kind} must be inside the current working directory, got {path!r}")
    return resolved


src_path = confined(src, ".wav", "input")
if not src_path.is_file():
    fail(f"input is not a regular file: {src!r}")

# Validate the output's parent, not a final symlink: the write below uses
# O_NOFOLLOW, and an existing symlink/non-regular destination is refused.
if Path(dst).suffix.lower() != ".json":
    fail(f"output must be a .json file, got {dst!r}")
base = Path.cwd().resolve()
dst_parent = (base / Path(dst).parent).resolve() if not os.path.isabs(dst) else Path(dst).parent.resolve()
if os.path.commonpath([base, dst_parent]) != str(base):
    fail(f"output must be inside the current working directory, got {dst!r}")
if not dst_parent.is_dir():
    fail(f"output directory does not exist: {str(Path(dst).parent)!r}")
dst_path = dst_parent / Path(dst).name
try:
    mode = os.lstat(dst_path).st_mode
except FileNotFoundError:
    mode = None
if mode is not None and not stat.S_ISREG(mode):
    fail(f"output exists and is not a regular file (symlinks are refused): {dst!r}")

try:
    w = wave.open(str(src_path))
except (wave.Error, EOFError, OSError, struct.error) as error:
    fail(f"cannot read WAV input {src}: {error}")
if w.getnchannels() != 1 or w.getsampwidth() != 2:
    fail(f"{src} must be mono 16-bit PCM wav (convert with: ffmpeg -i in -ac 1 -ar 16000 -c:a pcm_s16le out.wav)")
n = w.getnframes()
sr = w.getframerate()
if fps < 1:
    fail(f"--fps must be a positive integer, got {fps}")
if fps > sr:
    fail(f"--fps {fps} exceeds the WAV sample rate {sr}; use a rate between 1 and {sr}")
# Round the frame count up so a partial last frame is kept (see End of file above).
frames = -(-n * fps // sr)
fd = os.open(dst_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o644)
with os.fdopen(fd, "w") as output:
    output.write("[")
    # Stream the PCM in bounded chunks, accumulating only the current
    # frame's exact integer sum of squares, peak, and sample count, and
    # write each frame as it completes. Frame f covers samples
    # f * sr // fps .. (f + 1) * sr // fps (exact integer boundaries; a
    # rounded samples-per-frame step would drift when sr is not a
    # multiple of fps), cut at the last sample, so the final frame may
    # be shorter but is never empty.
    frame = 0
    frame_end = min(n, sr // fps) if frames else 0
    sumsq = peak = count = pos = 0
    while pos < n:
        raw = w.readframes(min(8192, n - pos))
        if not raw or len(raw) % 2:
            fail(f"truncated WAV input {src}: expected {n} samples, got {pos}")
        chunk = struct.unpack(f"<{len(raw) // 2}h", raw)
        i = 0
        while i < len(chunk):
            take = min(frame_end - pos, len(chunk) - i)
            seg = chunk[i:i + take]
            sumsq += sum(x * x for x in seg)
            peak = max(peak, max(abs(x) for x in seg))
            count += take
            pos += take
            i += take
            if pos == frame_end:
                if frame:
                    output.write(", ")
                json.dump({
                    "rms": round(math.sqrt(sumsq / count) / 32768, 4),
                    "peak": round(peak / 32768, 4),
                }, output)
                frame += 1
                sumsq = peak = count = 0
                if frame < frames:
                    frame_end = min(n, (frame + 1) * sr // fps)
    output.write("]")
w.close()
print(f"envelope: {frames} frames at {fps}fps -> {dst}")
