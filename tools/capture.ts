// motsi frame capture: step an HTML scene frame by frame in headless Chromium.
// Usage: bun run tools/capture.ts --scene path/to/scene.html --out frames-dir --frames N
//        [--width 1280] [--height 720] [--start 0] [--envelope envelope.json]
// The scene must expose window.setFrame(n). Motion must be a pure function of
// the frame number. With --envelope, the parsed envelope is available to the
// scene as window.motsiEnvelope before the page loads.
// Scene contract and CLI reference: see docs/cli.md.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface EnvelopeFrame {
  rms: number;
  peak: number;
}

declare global {
  interface Window {
    setFrame: (n: number) => void;
    motsiEnvelope?: EnvelopeFrame[];
  }
}

export interface CaptureOptions {
  scene: string;
  out: string;
  total: number;
  width: number;
  height: number;
  envelope?: string;
  start: number;
}

export type ParseResult =
  | { ok: true; options: CaptureOptions }
  | { ok: false; error: string };

/** Pure argument parsing, extracted from the CLI entry so it can be unit
 *  tested without a browser. Validation order: scene/out presence, then
 *  frames, width, height as positive safe integers. A flag's value may not
 *  be a `--`-prefixed token, and a repeated flag keeps the last value. */
export function parseArgs(args: string[]): ParseResult {
  const known = new Set(['--scene', '--out', '--frames', '--width', '--height', '--start', '--envelope']);
  for (const arg of args) {
    if (arg.startsWith('--') && !known.has(arg)) {
      return { ok: false, error: `capture: unknown option ${arg}` };
    }
  }
  // Each known flag takes the next token as its value. A value may not be
  // missing or itself start with `--`: a flag in a value position is an
  // error. A repeated flag keeps the last value (documented: last wins).
  const values = new Map<string, string | undefined>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('--')) {
      return { ok: false, error: `capture: unexpected argument ${arg}` };
    }
    if (i + 1 >= args.length || args[i + 1].startsWith('--')) {
      if (arg === '--envelope') {
        return { ok: false, error: 'capture: --envelope needs a JSON file path' };
      }
      if (arg === '--scene' || arg === '--out') {
        return { ok: false, error: `capture: ${arg} needs a value` };
      }
      // Numeric flags record the missing value and let their existing
      // integer validation name the error, instead of taking a default.
      values.set(arg.slice(2), undefined);
      continue;
    }
    values.set(arg.slice(2), args[i + 1]);
    i += 1;
  }
  const opt = (name: string, dflt?: string): string | undefined =>
    values.has(name) ? values.get(name) : dflt;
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
  const startRaw = opt('start', '0');
  const start = Number(startRaw);
  if (!/^[0-9]+$/.test(startRaw ?? '') || !Number.isSafeInteger(start)) {
    return { ok: false, error: 'capture: --start must be a non-negative, finite integer' };
  }
  const envelope = opt('envelope');
  if (args.includes('--envelope') && !envelope) {
    return { ok: false, error: 'capture: --envelope needs a JSON file path' };
  }
  return {
    ok: true,
    options: { scene, out, total, width, height, start, ...(envelope ? { envelope } : {}) },
  };
}

const CHROME_NAMES = [
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  'chromium-browser',
  'chrome',
];

const CHROME_PATHS = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

function isExecutable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

export type ChromeResult =
  | { ok: true; executablePath: string }
  | { ok: false; error: string };

/** Find a Chrome/Chromium binary: CHROME_PATH first, then PATH, then the
 *  usual install locations. */
export function resolveChromePath(env: NodeJS.ProcessEnv = process.env): ChromeResult {
  if (env.CHROME_PATH) {
    return isExecutable(env.CHROME_PATH)
      ? { ok: true, executablePath: env.CHROME_PATH }
      : {
          ok: false,
          error: `capture: CHROME_PATH is not an executable file: ${env.CHROME_PATH}`,
        };
  }
  const dirs = (env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const name of CHROME_NAMES) {
    for (const dir of dirs) {
      const candidate = path.join(dir, name);
      if (isExecutable(candidate)) return { ok: true, executablePath: candidate };
    }
  }
  for (const candidate of CHROME_PATHS) {
    if (isExecutable(candidate)) return { ok: true, executablePath: candidate };
  }
  return {
    ok: false,
    error:
      'capture: no Chrome/Chromium found. Install Chromium or Google Chrome, ' +
      'or set CHROME_PATH to the browser binary.',
  };
}

function readEnvelope(file: string): EnvelopeFrame[] {
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error('expected a JSON array');
  for (const [index, frame] of parsed.entries()) {
    const value = frame as Partial<EnvelopeFrame> | null;
    if (
      value === null ||
      typeof value !== 'object' ||
      typeof value.rms !== 'number' || typeof value.peak !== 'number' ||
      !Number.isFinite(value.rms) || !Number.isFinite(value.peak) ||
      value.rms < 0 || value.rms > 1 ||
      value.peak < 0 || value.peak > 1
    ) {
      throw new Error(`frame ${index} must have rms and peak values between 0 and 1`);
    }
  }
  return parsed as EnvelopeFrame[];
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(parsed.error);
    process.exit(2);
  }
  const { scene, out, total, width, height, envelope, start } = parsed.options;
  try {
    if (!fs.statSync(scene).isFile()) throw new Error('not a regular file');
  } catch (error) {
    console.error(`capture: scene must be an existing file: ${scene} (${(error as Error).message})`);
    process.exit(2);
  }

  let envelopeData: EnvelopeFrame[] | undefined;
  if (envelope) {
    try {
      envelopeData = readEnvelope(envelope);
      if (envelopeData.length < start + total) {
        throw new Error(
          `has ${envelopeData.length} frames, capture needs ${start + total} ` +
          `(--start ${start} + --frames ${total})`,
        );
      }
    } catch (error) {
      console.error(`capture: cannot read envelope ${envelope}: ${(error as Error).message}`);
      process.exit(2);
    }
  }

  const chrome = resolveChromePath();
  if (!chrome.ok) {
    console.error(chrome.error);
    process.exit(2);
  }

  const browser = await puppeteer.launch({
    executablePath: chrome.executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--hide-scrollbars', '--allow-file-access-from-files'],
  });
  const t0 = Date.now();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    if (envelopeData) {
      await page.evaluateOnNewDocument((data: EnvelopeFrame[]) => {
        window.motsiEnvelope = data;
      }, envelopeData);
    }
    await page.goto(pathToFileURL(path.resolve(scene)).href, { waitUntil: 'load' });
    await new Promise(r => setTimeout(r, 600));
    if (!await page.evaluate(() => typeof window.setFrame === 'function')) {
      throw new Error('capture: scene must expose window.setFrame(n) as a function');
    }

    fs.mkdirSync(out, { recursive: true });
    for (let f = start; f < start + total; f++) {
      await page.evaluate((n: number) => { window.setFrame(n); }, f);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: path.join(out, `f${String(f).padStart(4, '0')}.png`), type: 'png' });
      if ((f - start) % 150 === 0) console.log(`frame ${f}/${start + total} ${Math.round((Date.now() - t0) / 1000)}s`);
    }
  } finally {
    await browser.close();
  }
  console.log('capture done', total, 'frames in', Math.round((Date.now() - t0) / 1000), 's');
}

// Bun and current Node set import.meta.main; the argv check keeps the CLI
// working on runtimes that do not.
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
