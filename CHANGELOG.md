# Changelog

Versions are CalVer (YY.M.D).

## 26.12.12

Finalization release.

- `tools/capture.ts` replaces `tools/capture.mjs`: typed frame capture with unit-tested argument parsing (`tools/capture.test.ts`) and a published contract (`tools/CONTRACT.md`)
- Capture input correctness: scene validation, browser closed on failure, envelope output can no longer overwrite its input, partial final frames kept
- Full test suite under one command, `scripts/run-tests.sh` (envelope, contact sheet, mastering, grading, capture end-to-end, capture parsing); CI runs the same script
- `examples/hello/`: runnable quickstart that drives the whole pipeline end to end
- README rewritten as a product doc
- Default branch renamed from master to main

## 26.10.20

Initial release.

- `tools/capture.mjs` frame capture for HTML scenes (scene file, output dir, frame count, viewport as arguments)
- `tools/envelope.py` per-frame RMS/peak audio envelope
- `tools/grade.sh` warm and cold finishing chains with optional letterbox
- `tools/master.sh` two-pass measured loudnorm mastering (about -14 LUFS, -1 dBTP) with a verification measurement printed after encoding
- `tools/contact.sh` contact sheet extraction for grading
- `docs/ARCHITECTURE.md`: stage separation, input data formats, motion and color rules, registers, current limitations
