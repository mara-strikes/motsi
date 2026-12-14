#!/usr/bin/env bash
# motsi hello: run the whole engine end to end on a tiny example.
#
# Generates a 2-second pulsing tone as the audio spine, extracts its
# loudness envelope, captures 60 frames of scene.html in headless Chromium
# with that envelope exposed to the scene,
# assembles the frames into a video, grades it, masters it against the
# spine, and builds a contact sheet. Everything lands in out/.
#
# Prerequisites: Bun 1.4+, FFmpeg, Python 3.12+, Chrome or Chromium
# (found on PATH, or set CHROME_PATH), and tool dependencies installed
# (`npm ci` inside tools/).
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
OUT="$PWD/out"
mkdir -p "$OUT/frames"

echo "1/6 spine: 2s pulsing tone"
ffmpeg -y -v error -f lavfi -i "sine=frequency=440:duration=2" \
  -af "volume='6*(0.12+0.88*pow(abs(sin(PI*t*1.5)),2))':eval=frame" \
  -ac 1 -ar 16000 -c:a pcm_s16le "$OUT/spine.wav"

echo "2/6 envelope: per-frame loudness at 30 fps"
python3 "$ROOT/tools/envelope.py" "$OUT/spine.wav" "$OUT/envelope.json" --fps 30

echo "3/6 capture: 60 frames of scene.html"
bun run "$ROOT/tools/capture.ts" --scene "$PWD/scene.html" \
  --out "$OUT/frames" --frames 60 --width 640 --height 360 \
  --envelope "$OUT/envelope.json"

echo "4/6 assemble: frames to silent video"
ffmpeg -y -v error -framerate 30 -i "$OUT/frames/f%04d.png" \
  -c:v libx264 -pix_fmt yuv420p "$OUT/hello-raw.mp4"

echo "5/6 grade + master"
bash "$ROOT/tools/grade.sh" warm "$OUT/hello-raw.mp4" "$OUT/hello-graded.mp4"
bash "$ROOT/tools/master.sh" "$OUT/hello-graded.mp4" "$OUT/spine.wav" "$OUT/hello.mp4"

echo "6/6 contact sheet"
bash "$ROOT/tools/contact.sh" "$OUT/hello.mp4" "$OUT/contact.jpg"

echo "done: $OUT/hello.mp4 (contact sheet: $OUT/contact.jpg)"
