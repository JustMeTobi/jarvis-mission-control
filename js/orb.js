/* JARVIS orb: a rotating particle sphere that breathes when idle and pulses when speaking or listening. */
'use strict';

const Orb = (() => {
  let cv, ctx, pts = [], energy = 0.25, target = 0.25, rot = 0, raf = 0, w = 0, h = 0, dpr = 1;

  function build(n) {
    pts = [];
    const g = Math.PI * (3 - Math.sqrt(5));   // golden-angle spiral spreads points evenly
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), a = g * i;
      pts.push([Math.cos(a) * r, y, Math.sin(a) * r, Math.random() * Math.PI * 2]);
    }
  }
  function fit() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const b = cv.getBoundingClientRect(); w = b.width; h = b.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || !w) return;
    energy += (target - energy) * 0.08;
    rot += 0.004 + energy * 0.012;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.34 * (1 + Math.sin(t / 900) * 0.02 + energy * 0.08);
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.5);
    glow.addColorStop(0, 'rgba(57,208,255,' + (0.18 + energy * 0.25) + ')'); glow.addColorStop(1, 'rgba(57,208,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.5, 0, Math.PI * 2); ctx.fill();
    const cs = Math.cos(rot), sn = Math.sin(rot), tilt = 0.35, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (const [x, y, z, ph] of pts) {
      const wob = 1 + Math.sin(t / 300 + ph) * energy * 0.09;
      const x1 = x * cs - z * sn, z1 = x * sn + z * cs, y1 = y * ct - z1 * st, z2 = y * st + z1 * ct;
      const depth = (z2 + 1) / 2;
      ctx.fillStyle = 'rgba(' + Math.round(110 + depth * 120) + ',' + Math.round(200 + depth * 50) + ',255,' + (0.15 + depth * 0.75) + ')';
      ctx.fillRect(cx + x1 * R * wob, cy + y1 * R * wob, 1 + depth * 1.4, 1 + depth * 1.4);
    }
  }
  function mount(canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    build(window.innerWidth < 500 ? 420 : 650);
    fit(); window.addEventListener('resize', fit);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  }
  return { mount, set: (mode) => { target = mode === 'speaking' ? 0.9 : mode === 'listening' ? 0.7 : mode === 'thinking' ? 0.5 : 0.25; } };
})();
