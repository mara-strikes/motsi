// The model must reproduce the MOTSI repo's own numbers at claim time
// (2026-11-17, master head 3c59de05): tools/envelope.py (--fps 30,
// per-frame RMS/peak, exact sample boundaries), tools/capture.mjs
// (1280x720 viewport), tools/master.sh (-14 LUFS / -1 dBTP / LRA 11).
// Run: node --test docs/figures/capture-gantry/
import test from 'node:test';
import assert from 'node:assert/strict';
import { FPS, FRAMES, COLS, ROWS, SAMPLE_RATE_HZ, CAPTURE_WIDTH, CAPTURE_HEIGHT, MASTER_LUFS, MASTER_DBTP, MASTER_LRA, FILL_PER_RMS, demoRms, demoPeak, frameTime, frameSamples, wellFor, fillHeight, frame, readout } from './model.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test('fps is 30, the envelope default (envelope.py; tests run at 30 fps)', () => {
  assert.equal(FPS, 30);
  assert.equal(FRAMES, 30);
  assert.equal(COLS, 6);
  assert.equal(ROWS, 5);
  assert.equal(COLS * ROWS, FRAMES);
});

test('capture viewport 1280x720 and mastering -14 LUFS / -1 dBTP / LRA 11', () => {
  assert.equal(CAPTURE_WIDTH, 1280);
  assert.equal(CAPTURE_HEIGHT, 720);
  assert.equal(MASTER_LUFS, -14);
  assert.equal(MASTER_DBTP, -1);
  assert.equal(MASTER_LRA, 11);
});

test('the demo swell peaks at frame 14 (RMS 0.80) and is quiet at the ends', () => {
  assert.equal(demoRms(14), 0.8);
  assert.equal(demoRms(0), 0.0943);
  assert.equal(demoRms(29), 0.088);
  assert.equal(demoRms(7), demoRms(21));
  for (let n = 0; n < FRAMES; n++) assert.ok(demoRms(n) >= 0 && demoRms(n) <= 1, `rms ${n} in range`);
});

test('peak rides above RMS and never exceeds 1.0', () => {
  assert.equal(demoPeak(14), 0.96);
  assert.equal(demoPeak(0), 0.1132);
  for (let n = 0; n < FRAMES; n++) {
    assert.ok(demoPeak(n) >= demoRms(n), `peak ${n} >= rms`);
    assert.ok(demoPeak(n) <= 1, `peak ${n} <= 1`);
  }
});

test('frame n covers audio time n/30 s (envelope.py frame alignment)', () => {
  near(frameTime(0), 0, 1e-9, 'frame 0 time');
  near(frameTime(14), 14 / 30, 1e-9, 'frame 14 time');
  near(frameTime(29), 29 / 30, 1e-9, 'frame 29 time');
});

test('frame sample boundaries are exact at 16 kHz / 30 fps (envelope.py)', () => {
  assert.deepEqual(frameSamples(0), [0, 533]);
  assert.deepEqual(frameSamples(1), [533, 1066]);
  assert.deepEqual(frameSamples(14), [7466, 8000]);
  assert.deepEqual(frameSamples(29), [15466, 16000]);
  assert.equal(SAMPLE_RATE_HZ, 16000);
});

test('the head visits the wells row-major, back row first', () => {
  assert.deepEqual(wellFor(0), { col: 0, row: 0 });
  assert.deepEqual(wellFor(5), { col: 5, row: 0 });
  assert.deepEqual(wellFor(6), { col: 0, row: 1 });
  assert.deepEqual(wellFor(14), { col: 2, row: 2 });
  assert.deepEqual(wellFor(29), { col: 5, row: 4 });
});

test('fill height is 12 world units per RMS 1.0 (display scale)', () => {
  assert.equal(FILL_PER_RMS, 12);
  assert.equal(fillHeight(14), 9.6);
  assert.equal(fillHeight(0), 1.1);
  assert.deepEqual(frame(14), {
    n: 14, time: 14 / 30, rms: 0.8, peak: 0.96,
    col: 2, row: 2, samples: [7466, 8000], fill: 9.6,
  });
});

test('readout stays short (sandbox lesson 2)', () => {
  assert.equal(readout(14), 'frame 14/30 · 0.47 s · RMS 0.80');
  assert.equal(readout(0), 'frame 0/30 · 0.00 s · RMS 0.09');
  assert.ok(readout(29).length <= 44);
});

test('the built pages carry this model, not a stale copy', async () => {
  const { readFileSync } = await import('node:fs');
  const here = new URL('.', import.meta.url);
  const model = readFileSync(new URL('model.mjs', here), 'utf8').replace(/^export /gm, '');
  for (const page of ['capture-gantry.html', 'capture-gantry-light.html']) {
    const html = readFileSync(new URL(page, here), 'utf8');
    assert.ok(html.includes(model), `${page} is stale: rerun build.mjs`);
  }
});
