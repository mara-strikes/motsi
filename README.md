# motsi

Motsi is a code-driven video engine: it turns an audio spine (a song, a voice clip, a recorded bit) into directed motion graphics and limited-animation video. Scenes are web pages whose every frame is a pure function of time; a headless browser captures each frame; FFmpeg finishes, grades, and masters the render.

The name is Hausa for movement, motion, exercise.

## Quality tiers

1. Coded-shape renders (characters drawn as code geometry) are timing-test scaffolding only. Never present them as finished output.
2. Generated-art animatics: character sheets and derived poses from an image model, directed with animation craft (timing charts, anticipation, held poses with micro-loops), graded from a color script. This is the current production tier.
3. Cinematic compositing: multiplane parallax plates, depth of field, camera language, film finishing. In development; nothing ships under this label until a verification build passes review.
4. Video-model generation is a separate, optional route, used only by explicit decision.

## Pipeline

1. **Spine.** Audio first. Word-level timing and a per-frame loudness envelope are extracted from the audio. All direction hangs off this spine. The spine is plain data (JSON timing plus envelope), so any tool that can produce it can drive the engine.
2. **Board.** A written timing chart lists every cut: in/out frame, speaker, pose id, camera move, loop set. No assets are generated before the board exists.
3. **Art.** One character sheet per character (several expressions, identity locked in a single generation). Every scene pose is derived from the sheet by image edit, never generated independently. Poses and loops are bank assets: generate once, expose many times.
4. **Scene.** One HTML scene per piece (or per shot), images as layers, camera and motion driven by code. Motion uses a fixed set of easing tokens chosen per situation; no ad-hoc curves.
5. **Capture.** `tools/capture.mjs` steps the scene frame by frame in headless Chromium and writes PNG frames.
6. **Finish.** Per-shot grades from the frozen color script (`tools/grade.sh`), grain and vignette, then two-pass measured loudnorm mastering to about -14 LUFS / -1 dBTP (`tools/master.sh`). Every render is contact-sheet graded against its color script and reference frames before it ships.

## Layout

- `tools/` the pipeline (capture, envelope, grade, master, contact sheet)
- `assets/bank/` reusable character art, named character-pose (project art is not distributed with the engine)
- `examples/` reference builds (project examples are kept with their projects, not distributed with the engine)
- `docs/` architecture notes


Figures: [the capture gantry](docs/figures/capture-gantry/capture-gantry.html) — frame-by-frame capture as a gantry plotter (30 frames at 30 fps, one head visits every frame).

Version: see `version.txt` (CalVer).

License: MIT, see `LICENSE`.
