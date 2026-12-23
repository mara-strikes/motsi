# CLI reference

Every tool is run from the repository root. Exit code `2` means the tool rejected its input and printed why on stderr; other nonzero exits are the underlying tool (FFmpeg, the browser) failing.

## `tools/envelope.py`

```sh
python3 tools/envelope.py input.wav envelope.json [--fps 30]
```

Reads a mono 16-bit PCM WAV and writes a JSON array, one entry per frame. Input must be a regular `.wav` file and output a `.json` file, both inside the current working directory tree; symlink outputs and non-regular files are refused:

```json
[{ "rms": 0.1204, "peak": 0.5312 }, { "rms": 0.1187, "peak": 0.4980 }]
```

- `--fps` defaults to 30 and must be a positive integer no greater than the WAV sample rate.
- Frame `n` covers audio time `n/fps` to `(n+1)/fps`. A partial final frame is kept; an empty WAV produces `[]`.
- Values are rounded to four decimal places. The file carries no frame-rate metadata, so keep track of the rate you chose.
- Stereo or non-16-bit input is rejected with the FFmpeg conversion command in the error message. The output path must not resolve to the input file.

## `tools/capture.ts`

```sh
bun run tools/capture.ts --scene scene.html --out frames --frames 60 \
  [--width 1280] [--height 720] [--start 0] [--envelope envelope.json]
```

Steps an HTML scene in headless Chromium and writes `f0000.png`, `f0001.png`, … into the output directory.

- `--scene`, `--out`, and `--frames` are required. `--frames`, `--width`, and `--height` must be positive integers. Unknown options are rejected, so a typo cannot silently drop the envelope.
- `--start N` renders frames `N` to `N + frames - 1`, keeping real frame numbers in the filenames, for checking one moment or re-rendering a range.
- The scene must expose `window.setFrame(n)` as a function. Capture waits 600 ms after load, checks for `setFrame`, then for each frame calls it, waits for the browser to paint, and screenshots.
- `--envelope` parses the envelope JSON, validates that every entry has `rms` and `peak` between 0 and 1 and that there are enough frames for the requested range, and sets it on `window.motsiEnvelope` before the page loads.
- The browser is found via `CHROME_PATH` first, then `google-chrome`, `chromium`, and friends on `PATH`, then the usual macOS and Linux install locations. If none is found, capture exits `2` and says so instead of dumping a stack trace.
- Size your scene's stage to the capture viewport. The defaults are 1280×720; the hello scene is 640×360 and passes `--width 640 --height 360` to match.
- Old frames in the output directory are not cleaned up. Rendering fewer frames into a directory from a longer run leaves stale frames behind for the assemble step to pick up, so use a fresh directory per render.

## Assemble (FFmpeg)

```sh
ffmpeg -framerate 30 -i frames/f%04d.png -c:v libx264 -pix_fmt yuv420p raw.mp4
```

Use the same frame rate as the envelope. This is the one pipeline step without a wrapper tool.

## `tools/grade.sh`

```sh
bash tools/grade.sh warm|cold in.mp4 out.mp4 [letterbox]
```

Applies a fixed finishing chain: color grade, grain, vignette. Video is re-encoded (libx264, CRF 17); audio is copied unchanged.

- `warm` lifts shadows toward amber; `cold` desaturates and pushes blue. There are no parameters; edit the script if you want different chains.
- `letterbox` frames the result to 2.39:1, padding wider sources with black bars and center-cropping taller ones (including normal 16:9).
- An unknown grade or option exits `2` and writes nothing.

## `tools/master.sh`

```sh
bash tools/master.sh video.mp4 audio.wav out.mp4
```

Muxes the audio onto the video (any audio already in the video is replaced) with two-pass measured loudnorm targeting about -14 LUFS integrated and -1 dBTP. Video is stream-copied; audio is encoded as AAC at 48 kHz. The measured loudness of the finished file is printed at the end.

- The targets are fixed; there are no flags.
- Very short or silent audio produces degenerate measurements. Master real audio.
- If the video and audio durations differ, the output follows the longer stream; trim beforehand if that is not what you want.

## `tools/contact.sh`

```sh
bash tools/contact.sh in.mp4 out.jpg [cols]
```

Tiles one frame per second into a single JPEG, 420 px wide per cell, `cols` columns (default 4). Sub-second clips use their first frame. The grid is sized to the frames that actually arrive, so short clips do not get empty black tiles. The output is staged and only moved into place once a nonempty sheet exists, so a failed run never replaces a good sheet with nothing.

## Scene contract

- A scene is a local HTML file. Relative asset paths resolve relative to the scene file.
- `window.setFrame(n)` must be a function by the time capture checks, 600 ms after load. Define it synchronously in a script tag.
- Frame `n` must be a pure function of `n` (and `window.motsiEnvelope`, when provided). No timers, randomness, or accumulated state.
- Capture runs with `--disable-gpu`, so canvas and WebGL scenes render in software. That is fine for shapes and text; heavy shaders will be slow.
- There is no audio playback inside the scene. The envelope is the audio, as data.
