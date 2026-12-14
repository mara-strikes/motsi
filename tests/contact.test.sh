#!/usr/bin/env bash
# contact.sh must tile one frame per second of the whole video into one image.
# Needs ffmpeg. Run: tests/contact.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0

check() { # seconds cols expected_rows
  local secs=$1 cols=$2 rows=$3
  ffmpeg -y -v error -f lavfi -i testsrc2=size=1280x720:rate=30 -t "$secs" -pix_fmt yuv420p "$TMP/in.mp4"
  rm -f "$TMP/sheet.jpg"
  if ! "$ROOT/tools/contact.sh" "$TMP/in.mp4" "$TMP/sheet.jpg" "$cols" >/dev/null 2>"$TMP/err"; then
    echo "FAIL ${secs}s, ${cols} cols: contact.sh exited non-zero: $(head -1 "$TMP/err")"; fail=1; return
  fi
  if [ ! -s "$TMP/sheet.jpg" ]; then
    echo "FAIL ${secs}s, ${cols} cols: success without a nonempty sheet"; fail=1; return
  fi
  # Each cell is 420x236 (1280x720 scaled to width 420). Short clips use
  # only as many columns as they have sampled frames.
  local frames used_cols dims
  frames="$(awk -v d="$secs" 'BEGIN { n = int(d + 0.5); print n < 1 ? 1 : n }')"
  used_cols=$cols
  if [ "$used_cols" -gt "$frames" ]; then used_cols=$frames; fi
  dims="$(ffprobe -v error -show_entries stream=width,height -of csv=p=0 "$TMP/sheet.jpg")"
  if [ "$dims" = "$((used_cols * 420)),$((rows * 236))" ]; then echo "ok   ${secs}s, ${cols} cols -> ${rows} rows ($dims)"
  else echo "FAIL ${secs}s, ${cols} cols: sheet is $dims, expected $((used_cols * 420)),$((rows * 236))"; fail=1; fi
}

check 0.1 4 1
check 0.4 4 1
check 0.9 4 1
check 2.4 4 1
check 3 4 1
check 10 4 3
check 10.4 4 3
check 10.6 4 3
check 29 6 5

reject() { # input label; failure must not claim success or replace an existing sheet
  local input=$1 label=$2
  printf 'existing output\n' > "$TMP/sheet.jpg"
  if "$ROOT/tools/contact.sh" "$input" "$TMP/sheet.jpg" >"$TMP/out" 2>"$TMP/err"; then
    echo "FAIL $label: contact.sh exited zero"; fail=1
  elif [ ! -s "$TMP/err" ] || grep -q 'contact sheet:' "$TMP/out"; then
    echo "FAIL $label: missing diagnostic or claimed success"; fail=1
  elif [ "$(cat "$TMP/sheet.jpg")" != 'existing output' ]; then
    echo "FAIL $label: replaced existing output"; fail=1
  else
    echo "ok   $label rejected without replacing output"
  fi
}

: > "$TMP/empty.mp4"
printf 'invalid video\n' > "$TMP/invalid.mp4"
reject "$TMP/empty.mp4" 'empty input'
reject "$TMP/invalid.mp4" 'invalid input'

# Simulate an encoder exiting zero without an image, as fps=1 did for short clips.
mkdir "$TMP/bin"
printf '#!/usr/bin/env bash\nexit 0\n' > "$TMP/bin/ffmpeg"
chmod +x "$TMP/bin/ffmpeg"
PATH="$TMP/bin:$PATH" reject "$TMP/in.mp4" 'encoder emitted no image'
printf '#!/usr/bin/env bash\n: > "${@: -1}"\n' > "$TMP/bin/ffmpeg"
PATH="$TMP/bin:$PATH" reject "$TMP/in.mp4" 'encoder emitted empty image'
exit "$fail"
