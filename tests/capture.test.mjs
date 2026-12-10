// Run: node --test tests/capture.test.mjs (no Chromium or npm install needed).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const loader = fileURLToPath(new URL('./fixtures/capture-browser-loader.mjs', import.meta.url));

function capture(t, overrides = {}, sceneKind = 'valid') {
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
    '--loader', loader, path.join(root, 'tools/capture.mjs'), ...args,
  ], {
    encoding: 'utf8', timeout: 5000,
    env: { ...process.env, CAPTURE_TRACE: trace, CAPTURE_SCENE_KIND: sceneKind },
  });
  assert.ifError(result.error);
  const events = fs.existsSync(trace)
    ? fs.readFileSync(trace, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  return { ...result, out, scene: options.scene, events };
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
