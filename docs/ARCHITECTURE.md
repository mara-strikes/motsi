# Architecture

## Stages and their separation

Key animation, in-betweening, and the final grade are separate passes, never merged into one:

1. Direction: the timing chart and color script are written first, as documents.
2. Key art: character sheets, then derived key poses. This is the only stage where an image model is involved.
3. In-betweening: code. Camera moves, easing, micro-loops (blinks, breath, sway), interpolation. No new art is created here.
4. Finish: grade, grain, letterbox where the register calls for it, mastering.
5. Grade pass: contact sheet compared against the color script and the character sheet. Failures go back to the specific stage that owns them.

## Inputs

The engine consumes plain data, so its stages can be driven by any tooling that produces:

- Word-level timing for the spine audio
- Per-voice audio stems, so loudness envelopes are per speaker, not per mix
- Frame-rate loudness envelopes
- A mastering specification: two-pass measured loudnorm, about -14 LUFS integrated, -1 dBTP, verified by a measurement pass after encoding. Note: single-pass loudnorm in dynamic mode and naive limiter passes both misbehave on short clips; the two-pass measured method is the chain.

## Motion and color

- Easing comes from a fixed token set, chosen per situation (one curve for pushes and landings, one for pans and pulls, linear for endless drift). Scenes do not invent curves.
- Color is decided before animation in a color script: one locked palette, per-shot dominant/support/accent proportions and a value key, saturation reserved for the emotional peak. Grades are applied per shot from that frozen table.

## Registers

A piece picks one register at brief time and does not mix them:

- High-energy motion graphics: new shot every 1-2 seconds, nothing still for more than about 0.4s, cuts on beats.
- Limited animation: cuts on lyric phrases (3-4 shots per 30s chorus), held poses with micro-loops, stillness as the medium, color-shifted voids as emotional beats.

## Current limitations

- Mouths: raster poses have fixed mouths. A multi-shape flap system needs layered art (separate mouth layers), which the art stage does not yet produce.
- Puppet rigging: evaluated and not adopted as the default. Pose derivation stays primary because current rigs cannot do big acting or head turns; mesh-based micro-motion (blinks, breath, sway) remains a candidate for the loop layer.
