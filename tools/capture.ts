// motsi frame capture: step an HTML scene frame by frame in headless Chromium.
// Usage: bun run tools/capture.ts --scene path/to/scene.html --out frames-dir --frames N [--width 1280] [--height 720]
// The scene must expose window.setFrame(n). Motion must be a pure function of the frame number.
// Contract: see tools/CONTRACT.md.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

declare global {
  interface Window {
    setFrame: (n: number) => void;
  }
}

export interface CaptureOptions {
  scene: string;
  out: string;
  total: number;
  width: number;
  height: number;
}

export type ParseResult =
  | { ok: true; options: CaptureOptions }
  | { ok: false; error: string };

/** Pure argument parsing, extracted from the CLI entry so it can be unit
 *  tested without a browser. Returns the exact stderr message the CLI
 *  prints (with exit code 2) for the first validation failure, in the
 *  same order the original script checked: scene/out presence, then
 *  frames, width, height as positive safe integers. */
export function parseArgs(args: string[]): ParseResult {
  const opt = (name: string, dflt?: string): string | undefined => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? args[i + 1] : dflt;
  };
  const scene = opt('scene');
  const out = opt('out');
  if (!scene || !out) {
    return { ok: false, error: 'required: --scene <file> --out <dir> --frames <n>' };
  }
  const positiveInteger = (name: string, dflt?: string): number | null => {
    const raw = opt(name, dflt);
    const value = Number(raw);
    if (!/^[0-9]+$/.test(raw ?? '') || !Number.isSafeInteger(value) || value <= 0) {
      return null;
    }
    return value;
  };
  const total = positiveInteger('frames');
  if (total === null) {
    return { ok: false, error: 'capture: --frames must be a positive, finite integer' };
  }
  const width = positiveInteger('width', '1280');
  if (width === null) {
    return { ok: false, error: 'capture: --width must be a positive, finite integer' };
  }
  const height = positiveInteger('height', '720');
  if (height === null) {
    return { ok: false, error: 'capture: --height must be a positive, finite integer' };
  }
  return { ok: true, options: { scene, out, total, width, height } };
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(parsed.error);
    process.exit(2);
  }
  const { scene, out, total, width, height } = parsed.options;
  try {
    if (!fs.statSync(scene).isFile()) throw new Error('not a regular file');
  } catch (error) {
    console.error(`capture: scene must be an existing file: ${scene} (${(error as Error).message})`);
    process.exit(2);
  }

  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/opt/meta-chromium/chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--hide-scrollbars', '--allow-file-access-from-files'],
  });
  const t0 = Date.now();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    await page.goto(pathToFileURL(path.resolve(scene)).href, { waitUntil: 'load' });
    await new Promise(r => setTimeout(r, 600));
    if (!await page.evaluate(() => typeof window.setFrame === 'function')) {
      throw new Error('capture: scene must expose window.setFrame(n) as a function');
    }

    fs.mkdirSync(out, { recursive: true });
    for (let f = 0; f < total; f++) {
      await page.evaluate((n: number) => { window.setFrame(n); }, f);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: path.join(out, `f${String(f).padStart(4, '0')}.png`), type: 'png' });
      if (f % 150 === 0) console.log(`frame ${f}/${total} ${Math.round((Date.now() - t0) / 1000)}s`);
    }
  } finally {
    await browser.close();
  }
  console.log('capture done', total, 'frames in', Math.round((Date.now() - t0) / 1000), 's');
}

// Bun sets import.meta.main; Node (which runs the stubbed e2e tests in
// tests/capture.test.mjs) does not, so also treat being the argv entry
// point as main.
const invokedAsScript = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (import.meta.main || invokedAsScript) {
  await main();
}
