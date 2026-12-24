// Canvas drawing. Everything is drawn in a 1600x900 virtual space; main.js scales the context.
import { W, H, HORIZON, SPECIES } from './data.js';
import { waterScale, rngFrom, DECOY_AREA } from './sim.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// light through the day: u = 0 first light, 1 last light
const KEYS = [
  [0, [18, 24, 52], [214, 110, 70], 0.75], [0.12, [70, 110, 170], [250, 190, 120], 0.35],
  [0.3, [92, 150, 210], [200, 225, 240], 0], [0.7, [92, 150, 210], [200, 225, 240], 0],
  [0.88, [80, 100, 160], [250, 170, 90], 0.3], [1, [30, 26, 60], [200, 90, 60], 0.7]];
export function light(u) {
  u = clamp(u, 0, 1); let i = 1; while (i < KEYS.length - 1 && KEYS[i][0] < u) i++;
  const a = KEYS[i - 1], b = KEYS[i], t = (u - a[0]) / (b[0] - a[0]);
  return { top: mix(a[1], b[1], t), bot: mix(a[2], b[2], t), dark: lerp(a[3], b[3], t) };
}

const tintCache = new Map();
function tint(hex, k) {
  const q = Math.round(k * 8), key = hex + q; let v = tintCache.get(key);
  if (!v) { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); v = rgb(mix(c, [20, 22, 32], q / 8 * 0.85)); tintCache.set(key, v); }
  return v;
}

// ---- look pass: cached textures, rim light, grade. See README "Look".
const RIM = { a: 0, col: '', wing: '' };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
let TEX = null;
function textures() {
  if (TEX) return TEX;
  const r = rngFrom(4242);
  const [grain, gg] = mk(256, 256), id = gg.createImageData(256, 256);
  for (let i = 0; i < id.data.length; i += 4) { id.data[i] = id.data[i + 1] = id.data[i + 2] = 128 + (r() - 0.5) * 120; id.data[i + 3] = 255; }
  gg.putImageData(id, 0, 0);
  const [streak, sg] = mk(512, 256);   // water surface: stretched noise, wraps left to right
  for (let i = 0; i < 1100; i++) {
    const y = r() * 256, x = r() * 512, w = 16 + r() * 90 * (0.35 + y / 256), h = 1 + r() * (1 + y / 90);
    sg.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.02 + r() * 0.07})` : `rgba(0,10,20,${0.03 + r() * 0.09})`;
    sg.fillRect(x, y, w, h); if (x + w > 512) sg.fillRect(x - 512, y, w, h);
  }
  const [blob, bg] = mk(256, 64);      // soft mist puff
  bg.scale(1, 0.25); let g = bg.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  bg.fillStyle = g; bg.fillRect(0, 0, 256, 256);
  const clouds = [];
  for (let n = 0; n < 4; n++) {
    const [c, cg] = mk(512, 170);
    for (let i = 0; i < 34; i++) {
      const t = r() + r() - 1, x = 256 + t * 190, rad = (26 + r() * 46) * (1 - Math.abs(t) * 0.55), y = 118 - r() * 58 * (1 - Math.abs(t));
      g = cg.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(255,255,255,.30)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      cg.fillStyle = g; cg.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    cg.globalCompositeOperation = 'source-atop';   // shaded underside
    g = cg.createLinearGradient(0, 50, 0, 150); g.addColorStop(0, 'rgba(60,70,100,0)'); g.addColorStop(1, 'rgba(60,70,100,.5)');
    cg.fillStyle = g; cg.fillRect(0, 0, 512, 170);
    clouds.push(c);
  }
  return TEX = { grain, streak, blob, clouds, tinted: clouds.map(() => mk(512, 170)), tintKey: '', pat: new WeakMap() };
}
function cloudSprites(T, col) {
  const key = col.map(v => v >> 3).join();
  if (key !== T.tintKey) {
    T.tintKey = key;
    T.tinted.forEach(([c, g], i) => { g.globalCompositeOperation = 'copy'; g.drawImage(T.clouds[i], 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = rgb(col, 0.6); g.fillRect(0, 0, 512, 170); });
  }
  return T.tinted;
}
const sunAt = u => [250 + u * 1100, HORIZON + 14 - Math.sin(u * Math.PI) * 400, clamp(1 - Math.sin(u * Math.PI) * 1.5, 0, 1)];
// grade, vignette and grain over the finished frame
function post(ctx, L, low, time) {
  const T = textures();
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = `rgba(255,${190 - low * 30 | 0},${130 - low * 40 | 0},${0.12 + low * 0.2})`; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(800, 430, 480, 800, 430, 1020); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(4,6,14,${0.42 + L.dark * 0.2})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  let p = T.pat.get(ctx); if (!p) { p = ctx.createPattern(T.grain, 'repeat'); T.pat.set(ctx, p); }
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.11;
  const ox = (time * 60 | 0) * 97 % 256, oy = (time * 60 | 0) * 53 % 256;
  ctx.translate(-ox, -oy); ctx.fillStyle = p; ctx.fillRect(0, 0, W + 256, H + 256);
  ctx.restore();
}

export function drawBird(ctx, x, y, sc, dir, spId, sex, mode, ph = 0, dark = 0) {
  const d = SPECIES[spId], [cols, flags] = sex ? d.h : d.d, c = i => tint(cols[i], dark), k = sc * 1.6;
  const tri = (a, b, e, f, g, h) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(e, f); ctx.lineTo(g, h); ctx.fill(); };
  const ell = (cx, cy, rx, ry, a0 = 0, a1 = 6.2832) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, a0, a1); ctx.fill(); };
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * k, k);
  let hx, hy;
  if (mode === 'sit') {
    ctx.fillStyle = c(3); tri(-18, -9, -31, -15, -17, -13);
    if (flags.includes('tail')) tri(-20, -10, -44, -22, -22, -13);
    ctx.fillStyle = c(2); ell(0, -6, 21, 9, Math.PI, 0); ell(0, -6, 21, 3.5);
    ctx.fillStyle = 'rgba(0,0,0,.17)'; ell(0, -6, 21, 4.2, Math.PI, 0); ell(0, -6, 21, 3.5);
    ctx.fillStyle = c(1); ell(12, -6, 10, 8, Math.PI, 0); ell(12, -6, 10, 3.2);
    ctx.fillStyle = c(3); ell(-4, -10, 11, 4.2);
    if (RIM.a) { ctx.strokeStyle = RIM.col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, -6, 20.3, 8.3, 0, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke(); }
    ctx.fillStyle = flags.includes('tail') ? c(1) : c(0); ctx.fillRect(12.5, -20, 6, 12);
    hx = 16; hy = -22;
  } else if (mode === 'dead') {
    ctx.fillStyle = c(2); ell(0, -2, 20, 5.5);
    ctx.fillStyle = c(1); ell(8, -3, 10, 4.5);
    ctx.fillStyle = c(3); tri(-6, -4, -16, -15, 2, -5);
    ctx.fillStyle = c(0); ell(20, -1, 5, 3.5);
    ctx.restore(); return;
  } else {
    const cup = mode === 'cup', fold = mode === 'fall';
    if (cup) ctx.rotate(-0.26);
    const wy = fold ? -8 : cup ? -(13 + Math.sin(ph * 0.5) * 2) : Math.sin(ph) * 26;
    ctx.fillStyle = c(3); tri(-20, -3, -34, -1, -20, 4);
    if (flags.includes('tail')) tri(-22, -2, -50, 1, -22, 2);
    ctx.fillStyle = tint(cols[3], Math.min(1, dark + 0.35));
    ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(-8, -2); ctx.lineTo(-10, -2 - wy * 0.8); ctx.lineTo(4, -2 - wy * 0.95); ctx.fill();
    ctx.fillStyle = c(2); ell(0, 0, 23, 8);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ell(0, 1.5, 22, 6.5, 0, Math.PI);
    ctx.fillStyle = c(1); ell(13, 0.5, 10, 7.5);
    ctx.fillStyle = flags.includes('tail') ? c(1) : c(0);
    ctx.beginPath(); ctx.moveTo(18, -5); ctx.lineTo(30, -8); ctx.lineTo(30, -1); ctx.lineTo(18, 4.5); ctx.fill();
    if (cup) { ctx.strokeStyle = tint('#e08a2e', dark); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(-2, 15); ctx.moveTo(0, 6); ctx.lineTo(4, 15); ctx.stroke(); }
    ctx.fillStyle = c(3);
    ctx.beginPath(); ctx.moveTo(11, -3); ctx.lineTo(-10, -3); ctx.lineTo(-17, -3 - wy * 0.85); ctx.lineTo(-2, -3 - wy); ctx.fill();
    if (RIM.a) { ctx.fillStyle = RIM.wing; ctx.fill(); ctx.strokeStyle = RIM.col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, 0, 22.3, 7.3, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    hx = 31; hy = -5;
  }
  if (flags.includes('ring')) { ctx.fillStyle = tint('#f2f0e8', dark); mode === 'sit' ? ctx.fillRect(12.5, -13, 6, 2) : ctx.fillRect(23, -7, 2.2, 9); }
  if (flags.includes('crest')) { ctx.fillStyle = c(0); ell(hx - 6, hy + 1, 6, 4); }
  ctx.fillStyle = c(0); ell(hx, hy, 6.2, 6.2);
  if (flags.includes('crown')) { ctx.fillStyle = tint('#f2f0e8', dark); ell(hx + 1, hy - 3, 4.5, 2.6); }
  if (flags.includes('cheek')) { ctx.fillStyle = tint('#f2f0e8', dark); ell(hx - 1, hy + 0.5, 2.6, 3.2); }
  ctx.fillStyle = c(4);
  const bl = flags.includes('spoon') ? 13 : 9, bw = flags.includes('spoon') ? 3.6 : 2.4;
  tri(hx + 5, hy - bw, hx + 5 + bl, hy + 0.5, hx + 5, hy + bw);
  ctx.restore();
}

const sceneCache = new Map();
function sceneData(key, type) {
  if (sceneCache.has(key)) return sceneCache.get(key);
  let seed = 7; for (const ch of key) seed = seed * 31 + ch.charCodeAt(0) | 0;
  const r = rngFrom(seed), line = [], trunks = [], clouds = [], reeds = [];
  let h = 20;
  for (let x = 0; x <= W; x += 8) {
    if (type === 'timber') { h = lerp(h, 70 + r() * 90, 0.5); if (r() < 0.22) trunks.push({ x, w: 4 + r() * 7, h: 20 + r() * 50 }); }
    else if (type === 'marsh') h = 10 + r() * 22 + (r() < 0.04 ? 30 : 0);
    else h = lerp(h, 8 + r() * 18 + Math.sin(x / 190) * 8 + (r() < 0.03 ? 26 : 0), 0.4);
    line.push(h);
  }
  for (let i = 0; i < 6; i++) clouds.push({ x: r() * W, y: 60 + r() * 220, w: 120 + r() * 200, sp: 4 + r() * 8 });
  for (let i = 0; i < 190; i++) reeds.push({ x: r() * W, h: 40 + r() * 75, lean: (r() - 0.5) * 26, w: 2.5 + r() * 3.5, ph: r() * 6 });
  const d = { line, trunks, clouds, reeds }; sceneCache.set(key, d); return d;
}

function backdrop(ctx, L, sc, type, time, u, showSun = true, stars = false) {
  const T = textures(), [sx, sy, low] = sunAt(u), night = 1 - L.dark * 0.5;
  let g = ctx.createLinearGradient(0, 0, 0, HORIZON);
  g.addColorStop(0, rgb(L.top)); g.addColorStop(0.62, rgb(mix(L.top, L.bot, 0.62))); g.addColorStop(1, rgb(mix(L.bot, [255, 240, 215], 0.18))); ctx.fillStyle = g; ctx.fillRect(0, 0, W, HORIZON + 2);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, HORIZON + 2); ctx.clip();
  if (showSun) {   // sun disc with bloom
    ctx.globalCompositeOperation = 'lighter';
    g = ctx.createRadialGradient(sx, sy, 10, sx, sy, 560); g.addColorStop(0, `rgba(255,${200 - low * 40 | 0},${140 - low * 60 | 0},${0.28 + low * 0.3})`); g.addColorStop(0.45, `rgba(255,170,90,${0.06 + low * 0.1})`); g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, HORIZON + 2);
    g = ctx.createRadialGradient(sx, sy, 4, sx, sy, 120); g.addColorStop(0, 'rgba(255,248,225,1)'); g.addColorStop(0.2, 'rgba(255,232,170,.6)'); g.addColorStop(1, 'rgba(255,210,140,0)');
    ctx.fillStyle = g; ctx.fillRect(sx - 130, sy - 130, 260, 260);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (stars) { ctx.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 60; i++) ctx.fillRect(i * 277 % W, i * 131 % 380, 2, 2); }
  const cl = cloudSprites(T, mix(mix([255, 255, 255], L.bot, 0.3 + L.dark * 0.5), [14, 16, 30], L.dark * 0.45));
  sc.clouds.forEach((c, i) => { const x = (c.x + time * c.sp) % (W + 900) - 450, w = c.w * 3.1; ctx.globalAlpha = 0.85; ctx.drawImage(cl[i % 4][0], x - w / 2, c.y - w * 0.2, w, w * 0.33); });
  ctx.restore();
  // water: sky colour up top, deep and dark at your feet
  const wt = mix(L.bot, [44, 62, 72], 0.3), wb = mix(mix(L.top, [10, 28, 34], 0.6), [0, 0, 0], L.dark * 0.4);
  g = ctx.createLinearGradient(0, HORIZON, 0, H);
  g.addColorStop(0, rgb(wt)); g.addColorStop(0.3, rgb(mix(wt, wb, 0.55))); g.addColorStop(1, rgb(wb));
  ctx.fillStyle = g; ctx.fillRect(0, HORIZON, W, H - HORIZON);
  const off = time * 12 % W;
  ctx.globalAlpha = 0.9; ctx.drawImage(T.streak, -off, HORIZON, W, H - HORIZON); ctx.drawImage(T.streak, W - off, HORIZON, W, H - HORIZON); ctx.globalAlpha = 1;
  // far bank, hazed toward the sky, and its rippled reflection
  const base = type === 'timber' ? [44, 52, 38] : type === 'marsh' ? [86, 92, 48] : [112, 104, 62];
  const tree = rgb(mix(mix(base, [12, 14, 22], 0.25 + L.dark * 0.7), L.bot, 0.16));
  ctx.fillStyle = tree; ctx.beginPath(); ctx.moveTo(0, HORIZON + 3);
  sc.line.forEach((h, i) => ctx.lineTo(i * 8, HORIZON - h)); ctx.lineTo(W, HORIZON + 3); ctx.fill();
  ctx.globalAlpha = 0.36; ctx.beginPath(); ctx.moveTo(0, HORIZON + 2);
  sc.line.forEach((h, i) => ctx.lineTo(i * 8 + Math.sin(i * 1.7 + time * 1.6) * 2, HORIZON + 2 + h * 0.72 + Math.sin(i * 0.9 + time * 2.2) * 1.6)); ctx.lineTo(W, HORIZON + 2); ctx.fill(); ctx.globalAlpha = 1;
  for (const t of sc.trunks) { ctx.fillRect(t.x, HORIZON - 4, t.w, t.h); ctx.globalAlpha = 0.25; ctx.fillRect(t.x + Math.sin(time * 2 + t.x) * 1.5, HORIZON - 4 + t.h, t.w, t.h * 0.6); ctx.globalAlpha = 1; }
  if (showSun) {   // the sun's path on the water
    ctx.globalCompositeOperation = 'lighter';
    g = ctx.createRadialGradient(sx, HORIZON, 0, sx, HORIZON, 380); g.addColorStop(0, `rgba(255,200,130,${0.1 + low * 0.2})`); g.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = g; ctx.fillRect(sx - 380, HORIZON, 760, 380);
    for (let i = 0; i < 110; i++) {
      const k = (i * 0.618 % 1), h1 = Math.sin(i * 127.1) * 43758.5, rx = (h1 - Math.floor(h1)) * 2 - 1, fl = Math.sin(time * (2.5 + i % 7) + i * 1.7);
      if (fl < 0.1) continue;
      const y = HORIZON + 4 + Math.pow(k, 1.6) * (H - HORIZON - 70), w = (5 + k * 46) * fl, spread = 10 + k * 120;
      ctx.fillStyle = `rgba(255,${226 - low * 30 | 0},${180 - low * 50 | 0},${(0.55 - k * 0.3) * (0.3 + low * 0.7) * night * (1 - Math.abs(rx) * 0.6)})`;
      ctx.fillRect(sx + rx * spread - w / 2, y, w, 1.4 + k * 2.6);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1.6; ctx.beginPath();
  for (let i = 0; i < 46; i++) { const y = HORIZON + 12 + (i * 37 % 330) + i % 5, s = waterScale(y), x = (i * 211 + time * (10 + i % 7) * s) % (W + 200) - 100; ctx.moveTo(x, y); ctx.lineTo(x + 40 * s + i % 4 * 10, y); }
  ctx.stroke();
  // mist: thick at first light, a thin haze the rest of the day
  const fog = ((type === 'timber' ? 0.14 : 0.08) + clamp(1 - u * 5, 0, 1) * 0.3 + L.dark * 0.08) * night, fc = mix(L.bot, [236, 236, 242], 0.5);
  g = ctx.createLinearGradient(0, HORIZON - 90, 0, HORIZON + 110);
  g.addColorStop(0, rgb(fc, 0)); g.addColorStop(0.45, rgb(fc, fog)); g.addColorStop(1, rgb(fc, 0));
  ctx.fillStyle = g; ctx.fillRect(0, HORIZON - 90, W, 200);
  for (let i = 0; i < 6; i++) { ctx.globalAlpha = fog * 0.9; ctx.drawImage(T.blob, (i * 370 + time * (5 + i * 2)) % (W + 800) - 700, HORIZON - 34 + i * 15, 560 + i * 70, 64 + i * 6); }
  ctx.globalAlpha = 1;
}

function foreground(ctx, L, sc, time, low = 0) {
  const col = rgb(mix([74, 68, 36], [10, 10, 14], 0.3 + L.dark * 0.6)), col2 = rgb(mix(mix([110, 98, 52], [10, 10, 14], 0.3 + L.dark * 0.6), [255, 190, 110], low * 0.28));
  ctx.fillStyle = col; ctx.fillRect(0, 872, W, 30);
  ctx.lineCap = 'round';
  sc.reeds.forEach((r, i) => {
    const sway = Math.sin(time * 1.2 + r.ph) * 5;
    ctx.strokeStyle = i % 3 ? col : col2; ctx.lineWidth = r.w; ctx.beginPath(); ctx.moveTo(r.x, 905);
    ctx.quadraticCurveTo(r.x + r.lean * 0.3, 905 - r.h * 0.6, r.x + r.lean + sway, 905 - r.h); ctx.stroke();
  });
  const g = ctx.createLinearGradient(0, 800, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)');
  ctx.fillStyle = g; ctx.fillRect(0, 800, W, 100);
}

// ui: { time, aim:{x,y}, showAim, recoil, fx:[], smooth:Map|null, dt, setup, drag }
export function drawScene(ctx, v, ui) {
  const u = v.phase === 'setup' ? 0 : v.t / v.dur, L = light(u), time = ui.time;
  const type = v.sceneType, sc = sceneData(v.region + v.spotId, type);
  backdrop(ctx, L, sc, type, time, u);
  const site = v.site, dark = L.dark, low = sunAt(u)[2], ra = (0.25 + low * 0.55) * (1 - dark * 0.3);
  RIM.a = ra; RIM.col = `rgba(255,${226 - low * 30 | 0},${196 - low * 70 | 0},${ra})`; RIM.wing = `rgba(255,${200 - low * 30 | 0},${150 - low * 50 | 0},${ra * 0.32})`;
  // contact shadow: wide and soft, tight and dark where the bird meets the water
  const shadow = (x, y, s) => { ctx.fillStyle = 'rgba(0,8,14,.13)'; ctx.beginPath(); ctx.ellipse(x, y + 2 * s, 44 * s, 7 * s, 0, 0, 6.3); ctx.fill(); ctx.fillStyle = 'rgba(0,8,14,.24)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 27 * s, 3.4 * s, 0, 0, 6.3); ctx.fill(); };
  const sitter = (x, y, s, d, sp, sex) => {   // bird on the water with its mirror image under it
    shadow(x, y, s);
    ctx.save(); ctx.globalAlpha = 0.24; ctx.translate(Math.sin(time * 2.3 + x) * 1.5 * s, 1.8 * y + 3 * s); ctx.scale(1, -0.8); const a = RIM.a; RIM.a = 0; drawBird(ctx, x, y, s, d, sp, sex, 'sit', 0, Math.min(1, dark + 0.3)); RIM.a = a; ctx.restore();
    drawBird(ctx, x, y, s, d, sp, sex, 'sit', 0, dark);
  };

  if (v.phase === 'setup') {
    const l = site.landing, s = waterScale(l.y);
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; ctx.setLineDash([10, 10]);
    ctx.strokeRect(DECOY_AREA.x0 - 30, DECOY_AREA.y0 - 20, DECOY_AREA.x1 - DECOY_AREA.x0 + 60, DECOY_AREA.y1 - DECOY_AREA.y0 + 34);
    ctx.strokeStyle = `rgba(255,230,140,${0.5 + 0.3 * Math.sin(time * 3)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(l.x, l.y, 110 * s, 30 * s, 0, 0, 6.3); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,230,140,.9)'; ctx.font = '600 20px system-ui'; ctx.textAlign = 'center'; ctx.fillText('THE HOLE', l.x, l.y + 7);
  }
  // jerk-string ripples
  for (const f of ui.fx) if (f.k === 'ripple') {
    const a = (time - f.t0) / 1.3; if (a > 1) continue;
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - a)})`; ctx.lineWidth = 2;
    site.decoys.slice(0, f.big ? 6 : 3).forEach(d => { const s = waterScale(d.y), r = (20 + a * (f.big ? 110 : 60)) * s; ctx.beginPath(); ctx.ellipse(d.x, d.y, r, r * 0.28, 0, 0, 6.3); ctx.stroke(); });
  }
  // things on the water, far to near
  const water = [];
  site.decoys.forEach((d, i) => water.push({ y: d.y, f: () => { const s = waterScale(d.y), by = d.y + Math.sin(time * 1.5 + i * 2) * 1.5 * s; sitter(d.x, by, s * 0.95, i % 2 ? 1 : -1, 'mallard', i % 3 === 2 ? 1 : 0); if (ui.drag === i) { ctx.strokeStyle = '#ffe68c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(d.x, d.y - 8 * s, 42 * s, 26 * s, 0, 0, 6.3); ctx.stroke(); } } }));
  for (const b of site.downed) water.push({ y: b.y, f: () => { shadow(b.x, b.y, b.s * 0.7); drawBird(ctx, b.x, b.y + Math.sin(time * 1.4 + b.id) * 1.5, b.s, 1, b.sp, b.sex, 'dead', 0, dark); } });
  const birds = v.birds.map(b => {
    if (!ui.smooth) return b;
    let m = ui.smooth.get(b.id); if (!m) { m = { x: b.x, y: b.y, s: b.s }; ui.smooth.set(b.id, m); }
    const a = Math.min(1, ui.dt * 14); m.x += (b.x - m.x) * a; m.y += (b.y - m.y) * a; m.s += (b.s - m.s) * a; m.seen = time;
    return { ...b, x: m.x, y: m.y, s: m.s };
  });
  for (const b of birds) if (b.m === 'sit') water.push({ y: b.y, f: () => sitter(b.x, b.y, b.s, b.d, b.sp, b.sex) });
  const me = v.players.find(p => p.id === v.me);
  for (const p of v.players) if (p.here && p.wade >= 0) {
    const k = p.wade < 0.5 ? p.wade * 2 : 2 - p.wade * 2, x = lerp(800, site.landing.x, k), y = lerp(850, site.landing.y + 14, k);
    water.push({ y, f: () => { const s = waterScale(y) * 1.5; ctx.fillStyle = rgb(mix([52, 46, 30], [8, 8, 12], dark)); ctx.fillRect(x - 13 * s, y - 52 * s, 26 * s, 52 * s); ctx.beginPath(); ctx.arc(x, y - 62 * s, 11 * s, 0, 6.3); ctx.fill(); ctx.fillRect(x - 15 * s, y - 70 * s, 30 * s, 5 * s); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y, 30 * s, 6 * s, 0, 0, 6.3); ctx.stroke(); } });
  }
  if (v.dog && v.dog.out) { const g = v.dog; water.push({ y: g.y, f: () => drawDog(ctx, g.x, g.y, waterScale(g.y), g.d, dark, true, g.back) }); }
  water.sort((a, b) => a.y - b.y).forEach(o => o.f());
  for (const f of ui.fx) if (f.k === 'splash') {
    const a = (time - f.t0) / 0.8; if (a > 1) continue; const s = f.s || 0.6;
    ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - a)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(f.x, f.y, (20 + a * 80) * s, (6 + a * 20) * s, 0, 0, 6.3); ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - a)})`; for (let i = 0; i < 7; i++) { const dx = (i - 3) * 14 * s * (0.4 + a), dy = -Math.sin(a * 3.1) * (50 + i * 9 % 30) * s; ctx.beginPath(); ctx.arc(f.x + dx, f.y + dy, 3.2 * s, 0, 6.3); ctx.fill(); }
  }
  // birds in the air, far to near
  birds.filter(b => b.m !== 'sit').sort((a, b) => a.s - b.s).forEach(b => { ctx.globalAlpha = clamp(0.55 + b.s * 1.2, 0, 1); drawBird(ctx, b.x, b.y, b.s, b.d, b.sp, b.sex, b.m, time * (b.m === 'cup' ? 6 : 15 - b.s * 3) + b.id * 1.3, clamp(dark + (b.s < 0.3 ? 0.25 : 0), 0, 1)); });
  ctx.globalAlpha = 1;
  for (const b of v.falling) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot); drawBird(ctx, 0, 0, b.s, 1, b.sp, b.sex, 'fall', 0, dark); ctx.restore(); }
  for (const f of ui.fx) {
    const a = time - f.t0;
    if (f.k === 'hit' && a < 0.7) { ctx.fillStyle = `rgba(240,235,220,${1 - a / 0.7})`; for (let i = 0; i < 9; i++) { const an = i * 0.7 + f.x, r = a * 90 * (f.s + 0.3) * (0.5 + (i % 3) * 0.3); ctx.beginPath(); ctx.ellipse(f.x + Math.cos(an) * r, f.y + Math.sin(an) * r + a * a * 60, 5 * (f.s + 0.3), 2.5 * (f.s + 0.3), an, 0, 6.3); ctx.fill(); } }
    if (f.k === 'miss' && a < 0.25) { ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - a / 0.25)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(f.x, f.y, 14 + a * 140, 0, 6.3); ctx.stroke(); }
  }

  foreground(ctx, L, sc, time, low);
  if (v.dog && !v.dog.out) drawDog(ctx, 960, 868, 1.5, -1, dark, false);
  // gun
  if (v.phase === 'hunt' && me && me.wade < 0) {
    const bx = 800 + (ui.aim.x - 800) * 0.22, by = 960, an = Math.atan2(ui.aim.y - by, ui.aim.x - bx), len = 250 - ui.recoil * 40;
    const tx = bx + Math.cos(an) * len, ty = by + Math.sin(an) * len;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#17181c'; ctx.lineWidth = 18; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.strokeStyle = '#3a3d45'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(bx - 4, by); ctx.lineTo(tx - 4, ty); ctx.stroke();
    ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 24; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(an) * 80, by + Math.sin(an) * 80); ctx.stroke();
    for (const f of ui.fx) if (f.k === 'flash' && time - f.t0 < 0.09) { ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(tx, ty, 2, tx, ty, 190); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.25, 'rgba(255,200,90,.7)'); g.addColorStop(1, 'rgba(255,140,50,0)'); ctx.fillStyle = g; ctx.fillRect(tx - 190, ty - 190, 380, 380); ctx.fillStyle = 'rgba(255,200,130,.07)'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
  }
  post(ctx, L, low, time); RIM.a = 0;
  // floating score text
  ctx.textAlign = 'center';
  for (const f of ui.fx) if (f.k === 'text') {
    const a = (time - f.t0) / 2; if (a > 1) continue;
    ctx.font = `800 ${f.big ? 44 : 30}px system-ui`; ctx.globalAlpha = a < 0.8 ? 1 : (1 - a) * 5;
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(f.text, f.x, f.y - a * 90); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - a * 90); ctx.globalAlpha = 1;
  }
  // crosshairs
  if (v.phase === 'hunt') {
    for (const p of v.players) if (p.here && p.id !== v.me) cross(ctx, p.ax, p.ay, p.color, 0.6, p.name);
    if (ui.showAim && me && me.wade < 0) cross(ctx, ui.aim.x, ui.aim.y, '#fff', 1);
  }
}

function cross(ctx, x, y, color, alpha, label) {
  ctx.globalAlpha = alpha;
  for (const [w, c] of [[6, 'rgba(0,0,0,.55)'], [2.5, color]]) {
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, 24, 0, 6.3);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + dx * 16, y + dy * 16); ctx.lineTo(x + dx * 34, y + dy * 34); }
    ctx.stroke();
  }
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 3, 0, 6.3); ctx.fill();
  if (label) { ctx.font = '600 18px system-ui'; ctx.textAlign = 'center'; ctx.fillText(label, x, y - 42); }
  ctx.globalAlpha = 1;
}

function drawDog(ctx, x, y, s, dir, dark, swim, bird) {
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * s, s);
  if (swim) { ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-70, -9); ctx.moveTo(-10, 2); ctx.lineTo(-70, 11); ctx.stroke(); }
  ctx.fillStyle = tint('#3b2616', dark);
  ctx.beginPath(); ctx.ellipse(0, -8, 15, 12, 0, 0, 6.3); ctx.fill();
  ctx.beginPath(); ctx.ellipse(15, -4, 11, 6.5, 0.15, 0, 6.3); ctx.fill();
  ctx.fillStyle = tint('#2a1a0e', dark); ctx.beginPath(); ctx.ellipse(-7, -4, 6, 11, 0.3, 0, 6.3); ctx.fill();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(24, -6, 2.6, 0, 6.3); ctx.arc(6, -12, 1.8, 0, 6.3); ctx.fill();
  if (bird) { ctx.fillStyle = tint('#b9b4a8', dark); ctx.beginPath(); ctx.ellipse(24, 1, 12, 5, 0.2, 0, 6.3); ctx.fill(); }
  ctx.restore();
}

// Walk-in cutscene: truck, a few seconds of wading, into the blind. k = 0..1
export function drawWalkIn(ctx, k, type, key, time) {
  const sc = sceneData(key, type), L = light(0);
  L.top = mix(L.top, [6, 8, 20], 0.6); L.bot = mix(L.bot, [30, 26, 50], 0.75 - k * 0.5); L.dark = 0.9;
  backdrop(ctx, L, sc, type, time, 0, false, true);
  const cap = (t) => { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '600 34px system-ui'; ctx.textAlign = 'center'; ctx.fillText(t, 800, 120); };
  if (k < 0.36) {
    const a = k / 0.36, x = lerp(-300, 620, 1 - (1 - a) * (1 - a));
    ctx.fillStyle = '#0b0c10'; ctx.fillRect(0, 640, W, 260);
    const g = ctx.createLinearGradient(x + 250, 0, x + 800, 0); g.addColorStop(0, 'rgba(255,240,190,.5)'); g.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x + 262, 596); ctx.lineTo(x + 800, 520); ctx.lineTo(x + 800, 680); ctx.fill();
    ctx.fillStyle = '#050608'; ctx.fillRect(x, 560, 270, 70); ctx.fillRect(x + 110, 500, 110, 64); ctx.fillRect(x - 8, 520, 126, 12);
    ctx.beginPath(); ctx.arc(x + 55, 636, 30, 0, 6.3); ctx.arc(x + 215, 636, 30, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(x + 262, 588, 10, 14);
    cap('4:45 AM');
  } else {
    const a = (k - 0.36) / 0.64, x = lerp(200, 880, a), y = lerp(600, 800, a), s = waterScale(y) * 1.9, bob = Math.sin(time * 7) * 4 * s;
    ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x - i * 34 * s, y, (26 + i * 16) * s, (5 + i * 2) * s, 0, 0, 6.3); ctx.stroke(); }
    ctx.fillStyle = '#07080b';
    ctx.fillRect(x - 13 * s, y - 56 * s + bob, 26 * s, 56 * s); ctx.beginPath(); ctx.arc(x + 2 * s, y - 67 * s + bob, 11 * s, 0, 6.3); ctx.fill();
    ctx.fillRect(x - 10 * s, y - 76 * s + bob, 30 * s, 5 * s);
    ctx.beginPath(); ctx.ellipse(x - 20 * s, y - 40 * s + bob, 17 * s, 24 * s, 0.2, 0, 6.3); ctx.fill();
    ctx.fillRect(x + 8 * s, y - 74 * s + bob, 3 * s, -38 * s);
    foreground(ctx, L, sc, time);
    cap(a < 0.6 ? 'Wading in' : 'Set the spread before first light');
  }
  post(ctx, L, 0.3, time);
  if (k > 0.9) { ctx.fillStyle = `rgba(0,0,0,${(k - 0.9) * 10})`; ctx.fillRect(0, 0, W, H); }
}
