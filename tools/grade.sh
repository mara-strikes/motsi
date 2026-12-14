#!/usr/bin/env bash
# motsi grade: apply a named finishing chain to a rendered video.
# Usage: grade.sh warm|cold in.mp4 out.mp4 [letterbox]
# Finishing chains: grade, grain, vignette, optional letterbox.
# Order: grade, grain, vignette, then the 2.39:1 frame last so bars stay pure black.
# Letterbox pads wider sources and center-crops taller ones to the same ratio.
set -euo pipefail
if [ $# -lt 3 ]; then echo "usage: grade.sh warm|cold in.mp4 out.mp4 [letterbox]" >&2; exit 2; fi
KIND="$1"
IN="$2"
OUT="$3"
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

case "$LB" in
  "") ;;
  letterbox)
    # Crop only when the source is taller than 2.39:1, pad only when it is
    # wider. The target height is rounded down to an even number for yuv420p.
    VF="$VF,crop=iw:'min(ih,max(2,trunc(iw/2.39/2)*2))':0:'(ih-oh)/2',pad=iw:'max(2,trunc(iw/2.39/2)*2)':0:'(oh-ih)/2'"
    ;;
  *) echo "unknown grade option: $LB (expected letterbox)" >&2; exit 2 ;;
esac

# yuv420p needs even dimensions; crop a stray odd row/column first.
VF="crop=trunc(iw/2)*2:trunc(ih/2)*2,$VF"
ffmpeg -y -v error -i "$IN" -vf "$VF" -c:v libx264 -pix_fmt yuv420p -crf 17 -c:a copy "$OUT"
echo "graded ($KIND${LB:+, $LB}): $OUT"
