# Changelog

Versions are CalVer (YY.M.D).

## 26.12.14

- Capture can hand the audio envelope to the scene: `--envelope envelope.json` sets `window.motsiEnvelope` before the page loads, and the hello example's bars and ball now actually move with the audio. `--start` renders a partial frame range for checking one moment
- Capture finds Chrome/Chromium via `CHROME_PATH`, `PATH`, or the usual install locations, and fails with a clear message when none is installed
- Letterbox grading works on normal 16:9 video (center-crop) as well as wider sources (pad), and unknown grade options are rejected instead of ignored
- Contact sheets work for sub-second clips and no longer pad short clips with empty black tiles
- Runtime refreshed: Node 24, puppeteer-core 26, current GitHub Actions, a TypeScript typecheck in the test suite, and Dependabot keeping dependencies current
- README and docs rewritten around the shipped tools, with a CLI reference and scene contract in `docs/cli.md`

## 26.12.12

- `tools/capture.ts`: typed frame capture with unit-tested argument parsing
- Capture input correctness: scene validation, browser closed on failure, envelope output can no longer overwrite its input, partial final frames kept
- Full test suite under one command, `scripts/run-tests.sh` (envelope, contact sheet, mastering, grading, capture end-to-end, capture parsing); CI runs the same script
- `examples/hello/`: runnable quickstart that drives the whole pipeline end to end

## 26.10.20

Initial release.

- Frame capture for HTML scenes (scene file, output dir, frame count, viewport as arguments)
- `tools/envelope.py` per-frame RMS/peak audio envelope
- `tools/grade.sh` warm and cold finishing chains with optional letterbox
- `tools/master.sh` two-pass measured loudnorm mastering (about -14 LUFS, -1 dBTP) with a verification measurement printed after encoding
- `tools/contact.sh` contact sheet extraction for review
- `docs/ARCHITECTURE.md`: stage separation, data formats, and current limitations
