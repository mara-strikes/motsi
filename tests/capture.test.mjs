// Run: node --test tests/capture.test.mjs (no Chromium or npm install needed).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const register = fileURLToPath(new URL('./fixtures/register-capture-browser.mjs', import.meta.url));

function capture(t, overrides = {}, sceneKind = 'valid', envOverrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motsi-capture-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'frames');
  const trace = path.join(dir, 'trace.jsonl');
  const options = { scene: path.join(dir, 'scene #?% ü.html'), out, frames: '3', ...overrides };
  if (sceneKind === 'directory') fs.mkdirSync(options.scene);
  else if (sceneKind !== 'missing') {
    fs.writeFileSync(options.scene, sceneKind === 'no-setFrame'
      ? '<html></html>' : '<script>window.setFrame = n => {};</script>');
  }
  const args = Object.entries(options).flatMap(([key, value]) =>
    value === undefined ? ['--' + key] : ['--' + key, value]);
  const result = spawnSync(process.execPath, [
    '--import', register, path.join(root, 'tools/capture.ts'), ...args,
  ], {
    encoding: 'utf8', timeout: 5000,
    env: {
      ...process.env,
      CAPTURE_TRACE: trace,
      CAPTURE_SCENE_KIND: sceneKind,
      CHROME_PATH: process.execPath,
      ...envOverrides,
    },
  });
  assert.ifError(result.error);
  const events = fs.existsSync(trace)
    ? fs.readFileSync(trace, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  return { ...result, out, scene: options.scene, dir, events };
}

test('scene without window.setFrame fails before capture and closes the browser', t => {
  const result = capture(t, {}, 'no-setFrame');
  assert.notEqual(result.status, 0, result.stderr);
  assert.match(result.stderr, /window\.setFrame.*function/);
  assert.equal(result.events.at(-1).event, 'close');
  assert.equal(result.events.filter(item => item.event === 'close').length, 1);
  assert.equal(result.events.some(item => ['frame', 'screenshot'].includes(item.event)), false);
  assert.equal(fs.existsSync(result.out), false);
  assert.doesNotMatch(result.stdout, /capture done/);
});

for (const [kind, message] of [['load-error', /stub load failed/],
  ['screenshot-error', /stub screenshot failed/]]) {
  test(`${kind} keeps a failure exit status and closes the browser`, t => {
    const result = capture(t, {}, kind);
    assert.notEqual(result.status, 0, result.stderr);
    assert.match(result.stderr, message);
    assert.equal(result.events.at(-1).event, 'close');
    assert.equal(result.events.filter(item => item.event === 'close').length, 1);
    assert.doesNotMatch(result.stdout, /capture done/);
  });
}

for (const kind of ['missing', 'directory']) {
  test(`${kind} scene is rejected before any capture side effects`, t => {
    const result = capture(t, {}, kind);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /scene.*must.*file/);
    assert.ok(result.stderr.includes(result.scene));
    assert.equal(fs.existsSync(result.out), false);
    assert.deepEqual(result.events, []);
    assert.doesNotMatch(result.stdout, /capture done/);
  });
}

test('negative frame count is rejected before any capture side effects', t => {
  const result = capture(t, { frames: '-1' });
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /--frames.*positive.*integer/);
  assert.doesNotMatch(result.stdout, /capture done/);
  assert.equal(fs.existsSync(result.out), false);
  assert.deepEqual(result.events, []);
});

for (const name of ['frames', 'width', 'height']) {
  for (const value of ['0', '-2', '1.5', '12x', 'abc', '', 'NaN', 'Infinity', '1e309',
    '9007199254740992', undefined]) {
    test(`--${name} ${JSON.stringify(value)} is rejected before capture`, t => {
      const result = capture(t, { [name]: value });
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, new RegExp(`--${name}.*positive.*integer`));
      assert.doesNotMatch(result.stdout, /capture done/);
      assert.equal(fs.existsSync(result.out), false);
      assert.deepEqual(result.events, []);
    });
  }
}

test('scene filename survives URL conversion and frames are sequential', t => {
  const result = capture(t);
  assert.equal(result.status, 0, result.stderr);
  const values = event => result.events.filter(item => item.event === event).map(item => item.value);
  const url = new URL(values('url')[0]);
  assert.equal(fileURLToPath(url), result.scene);
  assert.equal(url.hash, '');
  assert.equal(url.search, '');
  assert.deepEqual(values('frame'), [0, 1, 2]);
  assert.deepEqual(values('screenshot'), ['f0000.png', 'f0001.png', 'f0002.png']
    .map(name => path.join(result.out, name)));
  assert.deepEqual(values('viewport'), [{ width: 1280, height: 720 }]);
  assert.equal(result.events.at(-1).event, 'close');
  assert.match(result.stdout, /capture done 3 frames/);
});

test('explicit dimensions and a single frame reach the browser', t => {
  const result = capture(t, { frames: '1', width: '640', height: '360' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.events.find(item => item.event === 'viewport').value,
    { width: 640, height: 360 });
  assert.deepEqual(result.events.filter(item => item.event === 'frame').map(item => item.value), [0]);
});

test('envelope JSON is exposed to the scene before capture', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motsi-envelope-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const envelope = path.join(dir, 'envelope.json');
  const data = [{ rms: 0.1, peak: 0.2 }, { rms: 0.5, peak: 0.8 }, { rms: 0.3, peak: 0.4 }];
  fs.writeFileSync(envelope, JSON.stringify(data));
  const result = capture(t, { envelope });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.events.find(item => item.event === 'envelope').value, data);
  assert.equal(result.events.find(item => item.event === 'launch').value.headless, true);
});

test('invalid envelope is rejected before launching a browser', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motsi-envelope-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const envelope = path.join(dir, 'envelope.json');
  fs.writeFileSync(envelope, JSON.stringify([{ rms: 'loud', peak: 0.8 }]));
  const result = capture(t, { envelope });
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /cannot read envelope.*rms and peak values between 0 and 1/);
  assert.deepEqual(result.events, []);
});

test('a bad CHROME_PATH fails with an actionable message and no stack trace', t => {
  const result = capture(t, {}, 'valid', { CHROME_PATH: '/definitely/not/chrome' });
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /CHROME_PATH is not an executable file/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
  assert.deepEqual(result.events, []);
});

test('a short envelope is rejected before launching a browser', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motsi-envelope-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const envelope = path.join(dir, 'envelope.json');
  fs.writeFileSync(envelope, JSON.stringify([{ rms: 0.1, peak: 0.2 }]));
  const result = capture(t, { envelope });
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /has 1 frames, capture needs 3/);
  assert.deepEqual(result.events, []);
});

test('--start renders a partial range with real frame numbers', t => {
  const result = capture(t, { start: '720', frames: '2' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.events.filter(item => item.event === 'frame').map(item => item.value),
    [720, 721]);
  assert.deepEqual(result.events.filter(item => item.event === 'screenshot').map(item => item.value),
    ['f0720.png', 'f0721.png'].map(name => path.join(result.out, name)));
});
