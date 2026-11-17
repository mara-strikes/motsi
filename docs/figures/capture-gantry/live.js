// Live layer of the capture gantry. Inlined after the kit, the model (as M),
// GEOM and PROJ by build.mjs. Every number shown comes from M.
(() => {
  const live = document.getElementById('gp-live');
  const needleG = document.getElementById('gp-needle');
  const readoutEl = document.querySelector('[data-readout]');
  const say = document.getElementById('gp-say');
  const prevBtn = document.getElementById('gp-prev');
  const nextBtn = document.getElementById('gp-next');
  const slider = document.getElementById('gp-slider');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wellX = (col) => GEOM.wellX0 + col * GEOM.wellDX;
  const wellY = (row) => GEOM.wellY0 + row * GEOM.wellDY;
  const fillBaseZ = GEOM.cupZ + GEOM.cupH;
  // The dial needle sweeps -120 to +120 degrees over RMS 0..1, on the
  // same convention as the kit's radialTicks: 0 degrees along -y.
  const needleAngle = (rms) => (-120 + (rms / GEOM.dialMaxRms) * 240) * Math.PI / 180;

  let frameIndex = 0;
  let fromIndex = 0;
  let phase = 1; // settled on frame 0 at load, so captures are deterministic
  let paused = false;
  let last = 0;

  function draw() {
    const from = M.frame(fromIndex);
    const to = M.frame(frameIndex);
    const f = ease(phase);
    const headX = lerp(wellX(from.col), wellX(to.col), f);
    const headY = lerp(wellY(from.row), wellY(to.row), f);
    const headBottomZ = lerp(GEOM.headRaisedZ, fillBaseZ + to.fill, f);
    const parts = [];
    // The fills: every visited well holds its frame's envelope level.
    // The well the head stands over fills as the head settles onto it.
    for (let n = 0; n <= frameIndex; n++) {
      const h = n < frameIndex ? M.fillHeight(n) : M.fillHeight(n) * f;
      if (h <= 0.05) continue;
      const w = M.wellFor(n);
      parts.push(
        K.solidSvg(K.cylinder(wellX(w.col), wellY(w.row), GEOM.fillR, fillBaseZ, h, PROJ, 16), n === frameIndex ? { lit: true } : { tone: 'mid' }),
      );
    }
    // The gantry bridge: twin bars with a gap the head descends through,
    // riding on the rails on two legs.
    for (const bx of [headX - 8, headX + 4]) {
      parts.push(K.solidSvg(K.slabOf({ x: bx, y: -58, w: 4, d: 116, r: 1 }, GEOM.bridgeZ, GEOM.bridgeH, PROJ, 4, 0.4), { tone: 'mid' }));
    }
    for (const ly of [55, -61]) {
      parts.push(K.solidSvg(K.slabOf({ x: headX - 8, y: ly, w: 16, d: 6, r: 1 }, 6, 16, PROJ, 4, 0.4), { tone: 'mid' }));
    }
    // The carriage rides the bridge; the head hangs from it.
    parts.push(K.solidSvg(K.slabOf({ x: headX - 9, y: headY - 7, w: 18, d: 14, r: 1 }, GEOM.carriageZ, GEOM.carriageH, PROJ, 4, 0.4), { tone: 'mid' }));
    parts.push(K.solidSvg(K.cylinder(headX, headY, GEOM.headR, headBottomZ, GEOM.headTopZ - headBottomZ, PROJ, 12)));
    live.innerHTML = parts.join('');

    // The dial needle, reading this frame's envelope RMS.
    const rms = lerp(from.rms, to.rms, f);
    const a = needleAngle(rms);
    const r = GEOM.dialR - 4;
    const tip = [GEOM.dialX + r * Math.sin(a), GEOM.dialY - r * Math.cos(a), GEOM.dialZ];
    const needle = K.lineSvg(K.segment([GEOM.dialX, GEOM.dialY, GEOM.dialZ], tip, PROJ), { tone: 'hi', free: 'end' });
    const hub = K.dotsSvg(K.pointsAt([[GEOM.dialX, GEOM.dialY, GEOM.dialZ]], PROJ), { size: 1.1, tone: 'hi' });
    needleG.innerHTML = needle + hub;
  }

  function announce() {
    const f = M.frame(frameIndex);
    readoutEl.textContent = M.readout(frameIndex);
    say.textContent =
      `Frame ${f.n} of ${M.FRAMES}, ${f.time.toFixed(2)} seconds: RMS ${f.rms.toFixed(2)}, peak ${f.peak.toFixed(2)}.`;
    slider.value = String(frameIndex);
  }

  function choose(i, focus) {
    fromIndex = frameIndex;
    frameIndex = ((i % M.FRAMES) + M.FRAMES) % M.FRAMES;
    phase = still ? 1 : 0;
    announce();
    draw();
    if (focus === prevBtn) prevBtn.focus();
    if (focus === nextBtn) nextBtn.focus();
    kick();
  }

  prevBtn.addEventListener('click', () => choose(frameIndex - 1, prevBtn));
  nextBtn.addEventListener('click', () => choose(frameIndex + 1, nextBtn));
  slider.addEventListener('input', () => choose(Number(slider.value)));
  for (const b of [prevBtn, nextBtn]) {
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); choose(frameIndex + 1, b); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); choose(frameIndex - 1, b); }
      else if (e.key === 'Home') { e.preventDefault(); choose(0, b); }
      else if (e.key === 'End') { e.preventDefault(); choose(M.FRAMES - 1, b); }
    });
  }
  const plate = document.querySelector('.iso-figure');
  for (const ev of ['pointerenter', 'focusin']) plate.parentElement.addEventListener(ev, () => { paused = true; clearTimeout(tourTimer); });
  for (const ev of ['pointerleave', 'focusout']) plate.parentElement.addEventListener(ev, () => { paused = false; scheduleTour(); });

  // One loop while the head is moving; nothing runs while it rests. The
  // idle tour is a timer: the next frame 2.5 s after the last one
  // settled, only while the figure is on screen and nobody points at or
  // focuses it.
  let running = false;
  let tourTimer = 0;
  let inView = true;
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView) scheduleTour(); }).observe(plate);
  function scheduleTour() {
    clearTimeout(tourTimer);
    if (still || paused || running) return;
    tourTimer = setTimeout(() => {
      if (!paused && inView && !document.hidden && !running) choose(frameIndex + 1, false);
    }, 2500);
  }
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    phase = Math.min(1, phase + dt / 0.5);
    draw();
    if (phase < 1) requestAnimationFrame(tick);
    else { running = false; scheduleTour(); }
  }
  function kick() {
    if (running || phase >= 1) { scheduleTour(); return; }
    running = true;
    last = performance.now();
    requestAnimationFrame(tick);
  }
  announce();
  draw();
  kick();
})();
