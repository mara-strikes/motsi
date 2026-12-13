#!/usr/bin/env bash
# Run the full motsi test suite. This is the single source of truth for
# what CI runs: .github/workflows/ci.yml calls this script, and running it
# locally (the fleet's ephemeral script-clone pattern) is the same check.
#
# Prerequisites: bash, python3, node 20+, bun, ffmpeg, and tool deps
# installed (`npm ci` inside tools/).
set -euo pipefail
cd "$(dirname "$0")/.."

bash tests/envelope.test.sh
bash tests/contact.test.sh
bash tests/master.test.sh
bash tests/grade.test.sh
node --test tests/capture.test.mjs
bun test tools/capture.test.ts

echo "all motsi tests passed"
