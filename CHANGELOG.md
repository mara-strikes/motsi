# Changelog

Versions are CalVer (YY.M.D).

## 26.10.20

Initial release.

- `tools/capture.mjs` frame capture for HTML scenes (scene file, output dir, frame count, viewport as arguments)
- `tools/envelope.py` per-frame RMS/peak audio envelope
- `tools/grade.sh` warm and cold finishing chains with optional letterbox
- `tools/master.sh` two-pass measured loudnorm mastering (about -14 LUFS, -1 dBTP) with a verification measurement printed after encoding
- `tools/contact.sh` contact sheet extraction for grading
- `docs/ARCHITECTURE.md`: stage separation, input data formats, motion and color rules, registers, current limitations
