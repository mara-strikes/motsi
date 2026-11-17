// Builds the capture gantry figure: capture-gantry.html (dark) and
// capture-gantry-light.html, each one standalone page.
//
// The drawing kit is not vendored. It is read at build time from the
// fleet's shared port of the anatomy kit (local-anatomy-figures).
// Point ANATOMY_KIT at that folder; the default is the local skill copy.
//
//   ANATOMY_KIT=/path/to/local-anatomy-figures node docs/figures/capture-gantry/build.mjs
//
// Every number on the figure comes from ./model.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FPS, FRAMES, COLS, ROWS, SAMPLE_RATE_HZ, CAPTURE_WIDTH, CAPTURE_HEIGHT, MASTER_LUFS, MASTER_DBTP, MASTER_LRA, FILL_PER_RMS, demoRms, demoPeak, frameTime, frameSamples, wellFor, fillHeight, frame, readout } from './model.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_ROOT = process.env.ANATOMY_KIT || '/home/hatch/workspace/custom-skills/local-anatomy-figures';
const K = await import(pathToFileURL(join(KIT_ROOT, 'kit/iso-kit.mjs')).href);
const { kitScript } = await import(pathToFileURL(join(KIT_ROOT, 'scripts/inline-kit.mjs')).href);

// ---- world layout -------------------------------------------------------
// x and y on the floor, z up. One well per frame: 6 columns x 5 rows =
// 30 wells, one second at 30 fps. The head visits the wells row-major,
// back row first, the way the capture pass steps frame by frame.
// The gantry bridge rides above the wells on two rails; the head hangs
// from the carriage through the gap between the bridge's twin bars and
// dips to the fill of the well it stands over.
const GEOM = {
  wellX0: -55, // first column
  wellY0: -44, // back row
  wellDX: 22,
  wellDY: 22,
  cupZ: 2, // tray top; cups stand on the tray
  cupH: 4,
  cupR: 7,
  fillR: 5, // fill base z = cupZ + cupH = 6
  railY: 58, // rails run along x at y = +/-58
  railX0: -78,
  railW: 156,
  bridgeZ: 22, // twin bridge bars
  bridgeH: 4,
  carriageZ: 26,
  carriageH: 5,
  headR: 2.5,
  headTopZ: 26,
  headRaisedZ: 18, // head bottom while travelling (clears the tallest fill, 15.6)
  dialX: 102, // RMS dial gauge centre
  dialY: -32,
  dialR: 16,
  dialZ: 6, // dial face height
  dialMaxRms: 1, // dial range, RMS 0..1
  scaleX: -112, // frame scale post
  scaleY: -30,
  knobX: 118, // frame-step knob
  knobY: 48,
};
const wellX = (col) => GEOM.wellX0 + col * GEOM.wellDX;
const wellY = (row) => GEOM.wellY0 + row * GEOM.wellDY;
const fillTopZ = (n) => GEOM.cupZ + GEOM.cupH + fillHeight(n);

const base = { x: -132, y: -70, w: 264, d: 140, r: 6 };
const W = 600;
const H = 360;
const P = K.fitProjection(
  [
    ...K.boxCorners(base, -14, 0),
    [GEOM.scaleX - 6, GEOM.scaleY - 6, 30],
    [GEOM.dialX + 20, GEOM.dialY + 6, 14],
    [GEOM.knobX, GEOM.knobY, 5],
    [55, 44, 16],
    [-63, -58, 26],
    [63, 58, 34],
  ],
  W,
  H,
  { pad: 26, azimuth: 57 },
);

const sv = (paths, o) => K.solidSvg(paths, o);
const back = [];
const front = [];

// Base plate on four feet.
for (const [fx, fy] of K.corners(base, 12)) back.push(sv(K.cylinder(fx, fy, 6, -14, 6, P, 16)));
back.push(sv(K.slabOf(base, -8, 8, P, 6, 0.8), { halo: true }));
for (const pt of K.corners(base, 7)) back.push(K.dotsSvg(K.pointsAt([[pt[0], pt[1], 0]], P), { size: 0.9 }));

// Well tray: the bed the 30 cups stand on.
const tray = { x: -70, y: -56, w: 140, d: 112, r: 3 };
back.push(sv(K.slabOf(tray, 0, 2, P, 4, 0.4), { tone: 'lo' }));

// The 30 well cups, row-major, back row first.
for (let n = 0; n < FRAMES; n++) {
  const { col, row } = wellFor(n);
  back.push(sv(K.cylinder(wellX(col), wellY(row), GEOM.cupR, GEOM.cupZ, GEOM.cupH, P, 20, 0.4), { tone: 'mid' }));
}

// Gantry rails along x at y = +/-58, with an end stop at each end.
for (const ry of [-GEOM.railY, GEOM.railY]) {
  back.push(sv(K.slabOf({ x: GEOM.railX0, y: ry - 3, w: GEOM.railW, d: 6, r: 1 }, 0, 6, P, 4, 0.4), { tone: 'mid' }));
  for (const ex of [GEOM.railX0 - 6, GEOM.railX0 + GEOM.railW]) {
    back.push(sv(K.slabOf({ x: ex, y: ry - 3, w: 6, d: 6, r: 1 }, 6, 4, P, 2, 0.3), { tone: 'mid' }));
  }
}

// Frame scale: a post at the back left with a tick every 10 frames from
// 0 to 30, each labelled. One world unit per frame. Ticks run from the
// post edge outward; the outer end is meant to stop (free: 'end').
const scaleTop = FRAMES;
back.push(sv(K.slabOf({ x: GEOM.scaleX - 2, y: GEOM.scaleY - 2, w: 4, d: 4, r: 1 }, 0, scaleTop, P, 2, 0.4)));
back.push(K.lineSvg(K.rise([GEOM.scaleX + 2, GEOM.scaleY + 2, 0], 0, scaleTop, P), { tone: 'lo' }));
const scaleTicks = [];
for (let F = 0; F <= FRAMES; F += 10) {
  const z = F;
  scaleTicks.push(K.segment([GEOM.scaleX + 2, GEOM.scaleY + 2, z], [GEOM.scaleX + 7, GEOM.scaleY + 2, z], P));
  back.push(
    K.faceTextSvg(K.sideMatrix([GEOM.scaleX + 8.5, GEOM.scaleY + 2, z], z, P, 'right'), String(F), { size: 3.4, tone: 'lo' }),
  );
}
back.push(K.lineSvg(scaleTicks.join(' '), { tone: 'lo', free: 'end' }));

// RMS dial gauge: stand, drum, face ring, ticks every 0.1 RMS over a
// 240-degree sweep, needle drawn live. Eleven ticks (count 10) at 24
// degrees apart: majors at 0, 0.5 and 1.0. The ticks end on the face
// ring, so each tick is a short mark rooted at its outer end.
const dial = { x: GEOM.dialX - 4, y: GEOM.dialY - 4, w: 8, d: 8, r: 1 };
back.push(sv(K.slabOf(dial, 0, 2, P, 2, 0.4)));
back.push(sv(K.cylinder(GEOM.dialX, GEOM.dialY, 5, 2, 2, P, 14)));
back.push(sv(K.cylinder(GEOM.dialX, GEOM.dialY, GEOM.dialR, 2, GEOM.dialZ - 2, P, 40, 0.6)));
back.push(K.lineSvg(K.ring(GEOM.dialX, GEOM.dialY, GEOM.dialR - 1.5, GEOM.dialZ, P, 40), { tone: 'mid' }));
const dialTicks = K.radialTicks(GEOM.dialX, GEOM.dialY, GEOM.dialR - 1.5, 10, 5, GEOM.dialZ, [2.5, 3.5], P, (-120 * Math.PI) / 180, (240 * Math.PI) / 180);
back.push(K.lineSvg(dialTicks.minor, { tone: 'faint', free: 'end' }), K.lineSvg(dialTicks.major, { tone: 'lo', free: 'end' }));
for (const [rms, ang] of [
  [0, -120],
  [0.5, 0],
  [1, 120],
]) {
  const a = (ang * Math.PI) / 180;
  const lx = GEOM.dialX + (GEOM.dialR - 10) * Math.sin(a);
  const ly = GEOM.dialY - (GEOM.dialR - 10) * Math.cos(a);
  back.push(K.faceTextSvg(K.topMatrix([lx - 2, ly - 1, GEOM.dialZ], GEOM.dialZ, P), String(rms), { size: 3.2, tone: 'lo' }));
}

// Frame-step knob, front right on the base.
front.push(sv(K.cylinder(GEOM.knobX, GEOM.knobY, 4, 0, 5, P, 16, 0.4), { tone: 'mid' }));
front.push(K.dotsSvg(K.pointsAt([[GEOM.knobX, GEOM.knobY, 5]], P), { size: 0.8 }));

// Label plate on the base, front left, one engraved word.
const plateL = { x: base.x + 10, y: base.y + base.d - 22, w: 58, d: 14, r: 2 };
front.push(sv(K.slabOf(plateL, 0, 1, P, 3, 0.3)));
front.push(K.dotsSvg(K.pointsAt(K.corners(plateL, 2.5).map(([x, y]) => [x, y, 1]), P), { size: 0.6 }));
front.push(K.faceTextSvg(K.topMatrix([plateL.x + 6, plateL.y + 8, 1], 1, P), 'capture', { size: 3.4, tone: 'lo' }));

const label =
  'Frame-by-frame capture drawn as a gantry plotter. One headless pass steps a scene frame by frame; ' +
  'the head visits each well in turn and the well it stands over fills to that frame\u2019s envelope level.';

const body = K.figureSvg({
  width: W,
  height: H,
  label,
  body:
    `<g data-part="back">${back.join('')}</g>` +
    `<g data-part="live" id="gp-live"></g>` +
    `<g data-part="front">${front.join('')}</g>` +
    `<g data-part="needle" id="gp-needle"></g>`,
});

const f0 = frame(0);
const f14 = frame(14);
const f29 = frame(29);
const caption =
  `Frame 0 stands over the first well at ${f0.time.toFixed(2)} s, RMS ${f0.rms.toFixed(2)}; ` +
  `the swell peaks at frame 14 (${f14.time.toFixed(2)} s, RMS ${f14.rms.toFixed(2)}, peak ${f14.peak.toFixed(2)}); ` +
  `frame 29 closes the second at ${f29.time.toFixed(2)} s, RMS ${f29.rms.toFixed(2)}. ` +
  `Frame n covers audio time n/${FPS} s and samples ${frameSamples(0)[0]}\u2013${frameSamples(0)[1]} at ${SAMPLE_RATE_HZ} Hz for frame 0; ` +
  `the capture viewport is ${CAPTURE_WIDTH}\u00d7${CAPTURE_HEIGHT}. ` +
  `After the capture, the finish is two-pass measured loudnorm at about ${MASTER_LUFS} LUFS / ${MASTER_DBTP} dBTP (LRA ${MASTER_LRA}). ` +
  `Numbers: tools/envelope.py (fps ${FPS}, per-frame RMS/peak, exact sample boundaries), ` +
  `tools/capture.mjs (window.setFrame(n), ${CAPTURE_WIDTH}\u00d7${CAPTURE_HEIGHT}), tools/master.sh. ` +
  `The one-second swell is the figure\u2019s demo spine, not a measured render. ` +
  `Correction: the brief\u2019s 16 wells are not in MOTSI\u2019s docs \u2014 no GPU context, canvas, or 16 anywhere in the repo \u2014 ` +
  `so the wells are the ${FRAMES} frames of one second at the documented ${FPS} fps.`;

const plate = K.plateHtml({
  fig: 'Fig 1',
  title: 'The capture gantry',
  hint: 'Step frames ← →',
  readout: readout(0),
  keys: [
    { mark: 'raised', label: 'the wells: one frame each, 30 frames in one second' },
    { mark: 'edge', label: 'the head: one capture pass, setFrame(n) per well' },
    { mark: 'flat', label: 'the fill, lit: this frame\u2019s envelope RMS' },
  ],
  caption,
  body,
});

const controls =
  '<div class="gp-stepper" role="group" aria-label="Frame stepper">' +
  '<button type="button" id="gp-prev" tabindex="0">\u25c0 Prev frame</button>' +
  `<input type="range" id="gp-slider" min="0" max="${FRAMES - 1}" step="1" value="0" aria-label="Frame">` +
  '<button type="button" id="gp-next">Next frame \u25b6</button>' +
  '</div><p class="gp-sr" aria-live="polite" id="gp-say"></p>';

const modelSrc = readFileSync(join(HERE, 'model.mjs'), 'utf8').replace(/^export /gm, '');
const live = readFileSync(join(HERE, 'live.js'), 'utf8');
// The pages inline the kit, so they carry its MIT notice (KIT-LICENSE).
const KIT_NOTICE =
  '/* Drawing kit inlined from anatomy (github.com/wheresryan22/anatomy, commit 1482e84),\n' +
  ' * MIT License, Copyright (c) 2026 Ryan. Full text: docs/figures/capture-gantry/KIT-LICENSE */\n';
const script =
  KIT_NOTICE +
  kitScript() +
  `\nconst K = { cylinder, slabOf, solidSvg, lineSvg, dotsSvg, pointsAt, segment, ring };` +
  `\nconst M = (() => {\n${modelSrc}\nreturn { FPS, FRAMES, COLS, ROWS, SAMPLE_RATE_HZ, CAPTURE_WIDTH, CAPTURE_HEIGHT, MASTER_LUFS, MASTER_DBTP, MASTER_LRA, FILL_PER_RMS, demoRms, demoPeak, frameTime, frameSamples, wellFor, fillHeight, frame, readout };\n})();\n` +
  `const GEOM = ${JSON.stringify(GEOM)};\nconst PROJ = ${JSON.stringify(P)};\n` +
  live;

const style = `<style>
.gp-stepper{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0 0}
.gp-stepper button{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--anatomy-faint,#555);background:transparent;color:inherit;font:inherit;cursor:pointer}
.gp-stepper button:focus-visible{outline:2px solid var(--anatomy-hi,#ddd);outline-offset:2px}
.gp-stepper input[type="range"]{flex:1;min-width:160px;accent-color:var(--anatomy-hi,#ddd)}
.gp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
</style>`;

for (const theme of ['dark', 'light']) {
  const html = K.pageHtml({ title: 'The capture gantry', theme, body: style + plate + controls, script });
  const out = join(HERE, theme === 'dark' ? 'capture-gantry.html' : 'capture-gantry-light.html');
  writeFileSync(out, html);
  console.log('wrote', out, html.length, 'bytes');
}
