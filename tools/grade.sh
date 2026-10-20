#!/usr/bin/env bash
# motsi grade: apply a named finishing chain to a rendered video.
# Usage: grade.sh warm|cold in.mp4 out.mp4 [letterbox]
# Finishing chains: grade, grain, vignette, optional letterbox.
# Order: grade, grain, vignette, letterbox last so bars stay pure black.
set -euo pipefail
KIND="${1:?warm|cold}"
IN="${2:?input}"
OUT="${3:?output}"
LB="${4:-}"

case "$KIND" in
  warm)
    VF="eq=contrast=1.08:saturation=1.12:brightness=0.01:gamma_r=1.03:gamma_b=0.96,curves=r='0/0.03 0.5/0.52 1/0.98':g='0/0.02 0.5/0.5 1/0.97':b='0/0.08 0.5/0.48 1/0.92',lutrgb=r='val*0.96+8':g='val*0.99+3':b='val*1.04',noise=c0s=7:c0f=t+u,vignette=angle=PI/5.5"
    ;;
  cold)
    VF="eq=contrast=1.14:saturation=0.82:brightness=-0.03:gamma_b=1.08:gamma_r=0.94,curves=r='0/0.01 0.5/0.44 1/0.94':g='0/0.02 0.5/0.47 1/0.96':b='0/0.10 0.5/0.55 1/1.0',lutrgb=r='val*0.92':g='val*0.99':b='val*1.10+6',noise=c0s=9:c0f=t+u,vignette=angle=PI/4.6"
    ;;
  *) echo "unknown grade: $KIND" >&2; exit 2 ;;
esac

if [ "$LB" = "letterbox" ]; then
  VF="$VF,pad=iw:iw/2.39:(ow-iw)/2:(oh-ih)/2"
fi

ffmpeg -y -v error -i "$IN" -vf "$VF" -c:v libx264 -pix_fmt yuv420p -crf 17 -c:a copy "$OUT"
echo "graded ($KIND${LB:+, $LB}): $OUT"
