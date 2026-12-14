<div align="center">

# motsi

**Audio track in, directed motion-graphics video out.**

[![Version](https://img.shields.io/badge/version-26.12.12-blue?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square)](LICENSE)
[![Node](https://img.shields.io/badge/node-20%2B-green?style=flat-square)](#quickstart)
[![Python](https://img.shields.io/badge/python-3.12-green?style=flat-square)](#quickstart)
[![FFmpeg](https://img.shields.io/badge/ffmpeg-required-green?style=flat-square)](#quickstart)

</div>

Motsi is a code-driven video engine that turns an audio track into directed motion-graphics and limited-animation video.

## What it does

You write a scene as an HTML page whose every frame is a pure function of the frame number. Motsi extracts a timing and loudness spine from your audio, captures the scene frame by frame in headless Chromium, then grades and masters the render with FFmpeg.

Pipeline stages, each a separate tool:

1. **Spine** (`tools/envelope.py`): per-frame loudness envelope from a mono 16-bit WAV, plus word-level timing you supply. All direction hangs off this data.
2. **Capture** (`tools/capture.ts`): steps a scene in headless Chromium, one PNG per frame. The scene must expose `window.setFrame(n)`; see `tools/CONTRACT.md` for the full contract.
3. **Grade** (`tools/grade.sh`): applies a named finishing chain (`warm` or `cold`: color grade, grain, vignette, optional letterbox) from the frozen color script.
4. **Master** (`tools/master.sh`): muxes the spine audio onto the video with two-pass measured loudnorm to about -14 LUFS / -1 dBTP.
5. **Contact sheet** (`tools/contact.sh`): one frame per second, tiled, for grading the render against its color script before it ships.

## Quickstart

Prerequisites: Bun, Node 20+, Python 3.12, FFmpeg, and a Chromium binary (default path `/opt/meta-chromium/chrome`, override with `CHROME_PATH`).

```sh
cd tools && npm ci && cd ..
bash examples/hello/run.sh
```

This runs the whole pipeline on a 2-second example and writes a finished video to `examples/hello/out/hello.mp4`, with its contact sheet beside it. `examples/hello/scene.html` is the smallest complete scene: copy it as the starting point for your own.

## Rules

- Motion is a pure function of the frame number. No timers, no randomness, no state carried between frames; capture must be able to render any frame on its own.
- Easing comes from a fixed token set chosen per situation. Scenes do not invent curves.
- Color is decided before animation in a color script: one locked palette per piece. Grades are applied per shot from that table.
- Coded-shape renders (characters drawn as code geometry) are timing-test scaffolding only. Never present them as finished output.
- Character art is generated once as a sheet per character; every pose is derived from that sheet, never generated independently. Poses and loops are bank assets: generate once, expose many times.
- Every render is contact-sheet graded against its color script and reference frames before it ships.

## Tests

```sh
bash scripts/run-tests.sh
```

Runs every suite: envelope, contact sheet, mastering, grading, capture end-to-end (browser stubbed), and capture argument parsing. CI (`.github/workflows/ci.yml`) runs the same script.

## Layout

- `tools/` the pipeline: capture, envelope, grade, master, contact sheet
- `examples/` runnable examples (`examples/hello/` is the quickstart)
- `docs/` architecture notes
- `assets/bank/` reusable character art, named character-pose (project art is not distributed with the engine)

Version: see `version.txt` (CalVer).

License: MIT, see `LICENSE`.
