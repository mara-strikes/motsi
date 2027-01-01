// Unit tests for the pure argument parsing of tools/capture.ts.
// The browser-driving half is covered by end-to-end capture parity checks,
// not here. Run: bun test tools/capture.test.ts
import { describe, expect, test } from 'bun:test';
import { parseArgs, resolveChromePath } from './capture.ts';

describe('parseArgs', () => {
  test('parses a full argument set', () => {
    const r = parseArgs(['--scene', 'scene.html', '--out', 'frames', '--frames', '12', '--width', '640', '--height', '360']);
    expect(r).toEqual({ ok: true, options: { scene: 'scene.html', out: 'frames', total: 12, width: 640, height: 360, start: 0 } });
  });

  test('defaults width to 1280 and height to 720', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3']);
    expect(r).toEqual({ ok: true, options: { scene: 's.html', out: 'o', total: 3, width: 1280, height: 720, start: 0 } });
  });

  test('missing --scene is the required-args error', () => {
    const r = parseArgs(['--out', 'o', '--frames', '3']);
    expect(r).toEqual({ ok: false, error: 'required: --scene <file> --out <dir> --frames <n>' });
  });

  test('missing --out is the required-args error', () => {
    const r = parseArgs(['--scene', 's.html', '--frames', '3']);
    expect(r).toEqual({ ok: false, error: 'required: --scene <file> --out <dir> --frames <n>' });
  });

  test('required-args error wins over a bad --frames value', () => {
    const r = parseArgs(['--frames', 'abc']);
    expect(r).toEqual({ ok: false, error: 'required: --scene <file> --out <dir> --frames <n>' });
  });

  test('missing --frames is a positive-integer error, not a default', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o']);
    expect(r).toEqual({ ok: false, error: 'capture: --frames must be a positive, finite integer' });
  });

  test.each(['0', '-3', '2.5', 'abc', '1e3', ' 4', '9007199254740993'])(
    'rejects --frames %s',
    (bad) => {
      const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', bad]);
      expect(r).toEqual({ ok: false, error: 'capture: --frames must be a positive, finite integer' });
    },
  );

  test('rejects a bad --width and names width', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--width', '0']);
    expect(r).toEqual({ ok: false, error: 'capture: --width must be a positive, finite integer' });
  });

  test('rejects a bad --height and names height', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--height', 'x']);
    expect(r).toEqual({ ok: false, error: 'capture: --height must be a positive, finite integer' });
  });

  test('frames is validated before width, width before height', () => {
    const r1 = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', 'x', '--width', 'x', '--height', 'x']);
    expect(r1).toEqual({ ok: false, error: 'capture: --frames must be a positive, finite integer' });
    const r2 = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--width', 'x', '--height', 'x']);
    expect(r2).toEqual({ ok: false, error: 'capture: --width must be a positive, finite integer' });
  });

  test('unknown arguments are rejected, so a typo cannot silently drop the envelope', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--envlope', 'env.json']);
    expect(r).toEqual({ ok: false, error: 'capture: unknown option --envlope' });
  });

  test('parses --start for partial renders and rejects a negative start', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--start', '720']);
    expect(r.ok && r.options.start).toBe(720);
    const bad = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--start', '-1']);
    expect(bad).toEqual({ ok: false, error: 'capture: --start must be a non-negative, finite integer' });
  });
});

describe('envelope option', () => {
  test('parses --envelope', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--envelope', 'env.json']);
    expect(r).toEqual({
      ok: true,
      options: { scene: 's.html', out: 'o', total: 3, width: 1280, height: 720, start: 0, envelope: 'env.json' },
    });
  });

  test('rejects --envelope without a value', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--envelope']);
    expect(r).toEqual({ ok: false, error: 'capture: --envelope needs a JSON file path' });
  });
});

describe('resolveChromePath', () => {
  test('reports a bad CHROME_PATH instead of falling back silently', () => {
    const r = resolveChromePath({ CHROME_PATH: '/definitely/not/chrome', PATH: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('CHROME_PATH is not an executable file');
  });
});

describe('parseArgs flag and value positions', () => {
  test('a known flag in a value position is rejected', () => {
    const r = parseArgs(['--scene', '--out', 'frames', '--frames', '3']);
    expect(r).toEqual({ ok: false, error: 'capture: --scene needs a value' });
  });

  test('a repeated flag keeps the last value (last wins)', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--frames', '999']);
    expect(r).toEqual({ ok: true, options: { scene: 's.html', out: 'o', total: 999, width: 1280, height: 720, start: 0 } });
  });
});
