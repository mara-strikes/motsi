// Unit tests for the pure argument parsing of tools/capture.ts.
// The browser-driving half is covered by end-to-end capture parity checks,
// not here. Run: bun test tools/capture.test.ts
import { describe, expect, test } from 'bun:test';
import { parseArgs } from './capture.ts';

describe('parseArgs', () => {
  test('parses a full argument set', () => {
    const r = parseArgs(['--scene', 'scene.html', '--out', 'frames', '--frames', '12', '--width', '640', '--height', '360']);
    expect(r).toEqual({ ok: true, options: { scene: 'scene.html', out: 'frames', total: 12, width: 640, height: 360 } });
  });

  test('defaults width to 1280 and height to 720', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3']);
    expect(r).toEqual({ ok: true, options: { scene: 's.html', out: 'o', total: 3, width: 1280, height: 720 } });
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

  test('unknown arguments are ignored', () => {
    const r = parseArgs(['--scene', 's.html', '--out', 'o', '--frames', '3', '--bogus', '1']);
    expect(r.ok).toBe(true);
  });
});
