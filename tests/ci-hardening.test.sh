#!/usr/bin/env bash
# CI supply-chain guards: every action pinned to a full commit SHA, and
# npm installs never run package lifecycle scripts.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CI="$ROOT/.github/workflows/ci.yml"
fail=0
while IFS= read -r line; do
  ref="${line##*uses: }"
  ref="${ref%% *}"
  if [[ "$ref" =~ @[0-9a-f]{40}$ ]]; then
    echo "ok   pinned: $ref"
  else
    echo "FAIL unpinned action: $ref"; fail=1
  fi
done < <(grep -E '^[[:space:]]*-?[[:space:]]*uses:' "$CI")
if grep -E 'npm ci' "$CI" | grep -vq -- '--ignore-scripts'; then
  echo "FAIL npm ci without --ignore-scripts"; fail=1
else
  echo "ok   npm ci uses --ignore-scripts"
fi
exit "$fail"
