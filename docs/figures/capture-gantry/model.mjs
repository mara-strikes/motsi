// The capture gantry: the one model behind the figure.
//
// Every number here comes from the MOTSI repo (mara-strikes/motsi,
// master at claim time 2026-11-17, head 3c59de05). Source notes sit
// beside each constant. The figure shows no number this module does
// not produce.
//
// The mechanism: a scene is a web page whose every frame is a pure
// function of the frame number, and one headless capture pass steps
// through it frame by frame (tools/capture.mjs calls
// window.setFrame(n) for each n). The gantry's single head visits
// each frame in turn, the way the capture pass does; the well it
// stands over fills to that frame's envelope level.
//
// CORRECTION (verdict item, #22 norm): the brief's slice-4 concept
// says one shared GPU context serving many canvases, drawn as a
// gantry whose head visits 16 wells. No part of that is in MOTSI's
// own docs: the repo never mentions a GPU context, a canvas, or the
// number 16 (README, docs/ARCHITECTURE.md, tools/, tests/ all read
// at claim time). What the repo does document is the frame-stepping
// capture and the per-frame envelope at 30 fps. So the wells are the
// 30 frames of one second at the documented default 30 fps, not 16.
// The gantry object and the one-head-visits-each-well mapping are
// kept; only the count is corrected to live truth.
//
// Pure: no DOM, no clock, no randomness. build.mjs imports it to draw
// the gantry, and the page inlines it so the live readout comes from
// the same arithmetic.

// tools/envelope.py: --fps defaults to 30. The tests run at 30 fps
// (envelope.test.sh, master.test.sh, contact.test.sh).
export const FPS = 30;
// One second of a scene at that rate: 30 frames, 30 wells.
export const FRAMES = 30;
export const COLS = 6; // wells per row
export const ROWS = 5; // rows of wells: 6 x 5 = 30

// tools/envelope.py docstring: convert with ffmpeg to mono 16-bit PCM,
// example rate 16000 Hz. The demo spine is one second at that rate.
export const SAMPLE_RATE_HZ = 16000;

// tools/capture.mjs: the capture viewport defaults to 1280 x 720.
export const CAPTURE_WIDTH = 1280;
export const CAPTURE_HEIGHT = 720;

// tools/master.sh / README / docs/ARCHITECTURE.md: two-pass measured
// loudnorm, about -14 LUFS integrated, -1 dBTP, LRA 11. The finish,
// carried in the caption; the figure's mechanism is the capture.
export const MASTER_LUFS = -14;
export const MASTER_DBTP = -1;
export const MASTER_LRA = 11;

// Display scale, not a repo fact: a well's fill rises this many world
// units at RMS 1.0 (the figure's own geometry).
export const FILL_PER_RMS = 12;

const round4 = (x) => Math.round(x * 10000) / 10000;
const round1 = (x) => Math.round(x * 10) / 10;

// The demo spine: one second of audio whose loudness swells once and
// falls away. These are demo inputs to the pure functions, not a
// measured render: any per-frame envelope is a valid input, and this
// curve is chosen so the swell reads cleanly (quiet at the ends,
// RMS 0.80 at frame 14). The caption says so. The shape is a smooth
// bump; the numbers below are what the model computes from it.
export function demoRms(n) {
  return round4(0.08 + 0.72 * Math.exp(-((n - 14) * (n - 14)) / 50));
}

// Peak rides above RMS, capped at 1.0 (envelope.py: rms and peak on a
// 0..1 scale, each rounded to 4 decimals).
export function demoPeak(n) {
  return round4(Math.min(1, demoRms(n) * 1.2));
}

// Frame n covers audio time n/fps .. (n+1)/fps (tools/envelope.py).
export function frameTime(n) {
  return n / FPS;
}

// Exact per-frame sample boundaries (tools/envelope.py): frame n is
// samples floor(n*sr/fps) .. floor((n+1)*sr/fps), cut at the file end.
export function frameSamples(n) {
  const a = Math.floor((n * SAMPLE_RATE_HZ) / FPS);
  const b = Math.floor(((n + 1) * SAMPLE_RATE_HZ) / FPS);
  return [a, b];
}

// Which well the head stands over for frame n: row-major, left to
// right, back row first.
export function wellFor(n) {
  return { col: n % COLS, row: Math.floor(n / COLS) };
}

// How high the fill in well n rises, in world units.
export function fillHeight(n) {
  return round1(demoRms(n) * FILL_PER_RMS);
}

// One frame through the capture: what the figure shows for it.
export function frame(n) {
  const [s0, s1] = frameSamples(n);
  return {
    n,
    time: frameTime(n),
    rms: demoRms(n),
    peak: demoPeak(n),
    col: wellFor(n).col,
    row: wellFor(n).row,
    samples: [s0, s1],
    fill: fillHeight(n),
  };
}

// Short readout for the card (sandbox lesson 2: keep it short; the long
// truth goes in the caption).
export function readout(n) {
  const f = frame(n);
  return `frame ${f.n}/${FRAMES} · ${f.time.toFixed(2)} s · RMS ${f.rms.toFixed(2)}`;
}
