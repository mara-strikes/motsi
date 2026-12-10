// motsi frame capture: step an HTML scene frame by frame in headless Chromium.
// Usage: node tools/capture.mjs --scene path/to/scene.html --out frames-dir --frames N [--width 1280] [--height 720]
// The scene must expose window.setFrame(n). Motion must be a pure function of the frame number.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : dflt;
};
const scene = opt('scene');
const out = opt('out');
if (!scene || !out) {
  console.error('required: --scene <file> --out <dir> --frames <n>');
  process.exit(2);
}
const positiveInteger = (name, dflt) => {
  const raw = opt(name, dflt);
  const value = Number(raw);
  if (!/^[0-9]+$/.test(raw ?? '') || !Number.isSafeInteger(value) || value <= 0) {
    console.error(`capture: --${name} must be a positive, finite integer`);
    process.exit(2);
  }
  return value;
};
const total = positiveInteger('frames');
const width = positiveInteger('width', '1280');
const height = positiveInteger('height', '720');
try {
  if (!fs.statSync(scene).isFile()) throw new Error('not a regular file');
} catch (error) {
  console.error(`capture: scene must be an existing file: ${scene} (${error.message})`);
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
    await page.evaluate((n) => { window.setFrame(n); }, f);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: path.join(out, `f${String(f).padStart(4, '0')}.png`), type: 'png' });
    if (f % 150 === 0) console.log(`frame ${f}/${total} ${Math.round((Date.now() - t0) / 1000)}s`);
  }
} finally {
  await browser.close();
}
console.log('capture done', total, 'frames in', Math.round((Date.now() - t0) / 1000), 's');
