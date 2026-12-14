# Architecture

motsi is five small tools with plain files between them. There is no daemon, no project format, and no shared library: each stage reads files the previous stage wrote, so any stage can be replaced by your own tooling as long as it speaks the same formats.

## Data flow

```text
audio.wav ── envelope.py ──> envelope.json ──┐
                                             ├── capture.ts ──> frames/f0000.png …
scene.html ──────────────────────────────────┘                        │
                                                                      v
contact.jpg <── contact.sh <── hello.mp4 <── master.sh <── grade.sh <── ffmpeg assemble
                                  ^                                        ^
                                  └──────────── audio.wav ─────────────────┘
```

1. **Envelope.** `tools/envelope.py` reads a mono 16-bit PCM WAV and writes a JSON array with one `{ "rms": …, "peak": … }` entry per frame at a chosen frame rate. Frame boundaries are exact integer sample ranges, so the envelope stays aligned with the picture for the whole file, and a partial final frame is kept rather than dropped.
2. **Capture.** `tools/capture.ts` loads a local HTML scene in headless Chromium and calls `window.setFrame(n)` for each frame, screenshotting after the browser has painted. With `--envelope`, the parsed envelope is set on `window.motsiEnvelope` before the page loads, so the scene can direct itself from the audio.
3. **Assemble.** One FFmpeg command turns the PNG sequence into silent video at the same frame rate. This step is deliberately not wrapped in a tool; the example shows the command.
4. **Grade.** `tools/grade.sh` applies one of two fixed finishing chains (`warm`, `cold`): color grade, grain, and vignette, with an optional 2.39:1 frame that pads wider sources and center-crops taller ones.
5. **Master.** `tools/master.sh` muxes the original audio onto the graded video. Loudness is normalized with two-pass measured loudnorm (about -14 LUFS integrated, -1 dBTP): the first pass measures, the second applies linear correction with those measurements, and a final measurement is printed so you can see where it landed. Single-pass dynamic loudnorm and naive limiters both misbehave on short clips; the measured two-pass method is the reliable chain.
6. **Contact sheet.** `tools/contact.sh` tiles one frame per second into a single image. It is a review artifact: the fastest way to see whether a render's shots, colors, and pacing hold together before shipping it.

## Why frames are pure functions

The scene contract is that `setFrame(n)` alone determines what frame `n` looks like. No timers, no randomness, no state carried between frames.

That constraint buys three things. Capture is deterministic: the same scene and envelope produce the same frames. Any frame can be rendered in isolation, so a bad frame can be inspected without replaying the piece. And the envelope becomes a direction signal the scene reads by index, exactly aligned with the audio, instead of a clock the scene hopes it is keeping up with.

The cost is real too: scenes cannot use CSS animations, `requestAnimationFrame` loops, or physics that integrate over time. Everything is computed from `n`, usually with easing functions and the envelope. The hello scene shows the shape.

## Keeping frame rate in sync

Frame rate is chosen by you and repeated in three places: the envelope's `--fps`, the capture frame count (duration × fps), and the assemble command's `-framerate`. Nothing checks that they agree. Mismatched rates are the most likely way to get a render whose motion drifts from its audio, so pick one rate per piece and use it everywhere.

## Current limitations

- The envelope tool accepts mono 16-bit PCM WAV only. Convert first with FFmpeg; the error message shows how. Stereo and per-voice work means producing the mono file (or files) you actually want measured.
- Scenes are local files. Capture waits a fixed 600 ms after page load before the first frame, so large images and webfonts need to be ready within that window; inline or preload anything critical.
- `setFrame` is synchronous from capture's point of view. If it returns a promise, capture does not wait for it.
- Capture is sequential, one screenshot at a time, with no resume. Long pieces take a while and produce a lot of PNGs.
- The grade chains and mastering targets are fixed. They are starting points with opinions, not a color or loudness system.
- The shell tools assume Bash and FFmpeg with libx264 and loudnorm. Windows means WSL.
