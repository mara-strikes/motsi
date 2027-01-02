#!/usr/bin/env bash
# Run the full motsi test suite. CI calls this same script.
#
# Prerequisites: bash, Python 3.12+, Node 24+, Bun 1.4+, FFmpeg, and tool
# dependencies installed (`npm ci --ignore-scripts` inside tools/).
set -euo pipefail
cd "$(dirname "$0")/.."

bash tests/ci-hardening.test.sh
bash tests/envelope.test.sh
python3 tests/test_envelope_stream.py
bash tests/contact.test.sh
bash tests/master.test.sh
bash tests/grade.test.sh
node --test tests/capture.test.mjs
bun test tools/capture.test.ts
npm --prefix tools run typecheck

echo "all motsi tests passed"
