<div align="center">

<img src="docs/assets/icon.svg" width="96" height="96" alt="motsi icon">

# motsi

**HTML scenes that react to your audio, frame by frame.**

[![Release](https://img.shields.io/github/v/release/mara-strikes/motsi?style=flat-square)](https://github.com/mara-strikes/motsi/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/mara-strikes/motsi/ci.yml?branch=main&style=flat-square&label=ci)](https://github.com/mara-strikes/motsi/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square)](LICENSE)

<img src="docs/assets/hello-frames.jpg" alt="Six frames from the hello example: gold bars rising and falling with the audio pulse, a red ball riding the peaks">

*Frames from `examples/hello`, the two-second quickstart. The bars are driven by the audio envelope, not a timer.*

</div>

motsi is a small set of tools for making motion graphics from code. You write a scene as an HTML page whose every frame is a pure function of the frame number, extract a loudness envelope from your audio, and let the scene react to it frame by frame. Capture renders the scene in headless Chromium, one PNG per frame; FFmpeg assembles, grades, and masters the result.

It is deliberately not a timeline editor and not a framework. There is no project format and no plugin system: five small tools, plain files between them, and a scene contract you can hold in your head. It is early and opinionated, so expect rough edges outside the path the example walks.

## Quickstart

You need Bash (Linux, macOS, or WSL), [Bun](https://bun.sh) 1.4+, Node 24+ (for `npm ci --ignore-scripts` and the tests), Python 3.12+, [FFmpeg](https://ffmpeg.org/download.html), and Chrome or Chromium. On macOS, `brew install bun ffmpeg python` covers most of it. Capture looks for the browser on your `PATH` and in the usual install locations, so most people never set anything; if yours lives somewhere unusual, point `CHROME_PATH` at it:

```sh
export CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"  # macOS example
```

Then:

```sh
git clone https://github.com/mara-strikes/motsi.git
cd motsi
cd tools && npm ci --ignore-scripts && cd ..
bash examples/hello/run.sh
```

That generates a two-second pulsing tone, extracts its envelope, captures 60 frames of `examples/hello/scene.html` reacting to it, and writes the finished video to `examples/hello/out/hello.mp4` with its contact sheet beside it.

## How it fits together

| Stage | Tool | What happens |
|---|---|---|
| Envelope | `tools/envelope.py` | Per-frame loudness (`rms` and `peak`) from a mono 16-bit WAV, as JSON |
| Capture | `tools/capture.ts` | Steps your scene in headless Chromium, one PNG per frame, with the envelope exposed as `window.motsiEnvelope` |
| Assemble | FFmpeg | PNG sequence to silent video (one command, shown below) |
| Grade | `tools/grade.sh` | A named finishing chain, `warm` or `cold`: color grade, grain, vignette, optional 2.39:1 frame |
| Master | `tools/master.sh` | Muxes the original audio back on with two-pass measured loudnorm, about -14 LUFS / -1 dBTP |
| Contact sheet | `tools/contact.sh` | One frame per second, tiled into a single image for eyeballing the render |

The one hard rule: **motion is a pure function of the frame number.** No timers, no randomness, no state carried between frames. Any frame can be rendered on its own (capture has `--start` for partial renders), which is what makes the audio envelope a usable direction signal instead of a suggestion.

## Writing a scene

A scene is a local HTML file that exposes `window.setFrame(n)`. Capture calls it once per frame and screenshots the result. With `--envelope`, the loudness data is on `window.motsiEnvelope` before the page loads:

```html
<div id="bar"></div>
<script>
  var bar = document.getElementById('bar');
  window.setFrame = function (n) {
    var env = window.motsiEnvelope;
    var level = env[Math.min(n, env.length - 1)].rms;  // 0..1 loudness
    bar.style.height = (40 + level * 160) + 'px';
  };
</script>
```

`rms` is the smooth one, good for sustained motion; `peak` jumps, good for hits. Music RMS usually sits well below 1, so expect to apply gain (the hello scene multiplies by 1.7), and smooth jitter by averaging a few previous envelope entries, which stays a pure function of `n`.

Timed content like lyrics is the same shape: derive time from the frame, look up the active cue, ease from how far into the cue you are.

```js
var FPS = 30;
var cues = [
  { start: 0.0, end: 2.4, text: 'first line' },
  { start: 2.4, end: 5.0, text: 'second line' },
];
window.setFrame = function (n) {
  var t = n / FPS;
  var cue = cues.find(c => t >= c.start && t < c.end);
  var k = cue ? Math.min(1, (t - cue.start) / 0.3) : 0;  // 0.3s fade-in
  label.textContent = cue ? cue.text : '';
  label.style.opacity = k;
  label.style.transform = 'translateY(' + (1 - k) * 12 + 'px)';
};
```

`examples/hello/scene.html` is the smallest complete scene and the intended starting point. The full contract, including viewport sizing, asset loading, and the envelope format, is in [docs/cli.md](docs/cli.md).

## Make your own

For a 30-second piece at 30 fps, the whole recipe is:

```sh
# 1. Mono analysis copy of your audio (keep the original for mastering)
ffmpeg -i song.mp3 -ac 1 -ar 16000 -c:a pcm_s16le analysis.wav
python3 tools/envelope.py analysis.wav envelope.json --fps 30

# 2. Capture 30s x 30fps = 900 frames of your scene
bun run tools/capture.ts --scene scene.html --out frames --frames 900 \
  --width 1280 --height 720 --envelope envelope.json

# 3. Assemble at the same frame rate
ffmpeg -framerate 30 -i frames/f%04d.png -c:v libx264 -pix_fmt yuv420p raw.mp4

# 4. Grade and master with the original audio, not the mono analysis copy
bash tools/grade.sh warm raw.mp4 graded.mp4
bash tools/master.sh graded.mp4 song.mp3 final.mp4

# 5. Eyeball it
bash tools/contact.sh final.mp4 contact.jpg
```

Scale notes: 900 PNGs at 1280×720 is a few hundred megabytes and capture is sequential, so budget minutes, not seconds. For 1920×1080 or square formats, resize both your scene's stage and the capture `--width`/`--height` to match. To check one moment without rendering everything, capture a range: `--start 720 --frames 30` renders second 24 only, keeping real frame numbers.

Prefer your audio and colors untouched? Skip grade and master and mux directly:

```sh
ffmpeg -i raw.mp4 -i song.mp3 -map 0:v -map 1:a -c:v copy -c:a aac -shortest final.mp4
```

## Docs

- [docs/cli.md](docs/cli.md): every tool's usage, defaults, exit codes, and gotchas, plus the scene contract
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the stages fit, why frames are pure functions, and the current limitations
- [CHANGELOG.md](CHANGELOG.md): what changed per release

## Tests

```sh
bash scripts/run-tests.sh
```

Runs every suite (envelope, contact sheet, mastering, grading, capture end-to-end with a stubbed browser, capture argument parsing) plus a TypeScript typecheck. CI runs the same script and then renders the hello example for real.

## License

MIT, see [LICENSE](LICENSE).
