// The hunt simulation. No DOM, no rendering: inputs in, plain-object views out.
// One Sim runs solo, co-op (one site, many players) and competitive (one site per player),
// so the host's browser can run it and stream views to everyone else.
import { W, HORIZON, SPECIES, HUNT_SECONDS, BAG_LIMIT, BAND_BONUS, OVER_LIMIT_PENALTY,
  WHISTLE_BIRDS, REGIONS, speciesWeights, tierOf, birdName } from './data.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
export const waterScale = y => 0.42 + 0.58 * clamp((y - 540) / 250, 0, 1);
export const DECOY_AREA = { x0: 260, x1: 1340, y0: 545, y1: 790 };
export const PLAYER_COLORS = ['#ffd166', '#6ecbff', '#ff8fa3', '#9be28a'];

export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export function pattern(kind, n, rng = Math.random) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0.5; let x, y;
    if (kind === 'u') { const a = Math.PI * (1.04 + 0.92 * t); x = 800 + 330 * Math.cos(a); y = 715 + 120 * Math.sin(a); }
    else if (kind === 'j') {
      if (t < 0.45) { const k = t / 0.45; x = lerp(565, 540, k); y = lerp(775, 640, k); }
      else { const k = (t - 0.45) / 0.55, m = 1 - k; x = m * m * 540 + 2 * m * k * 700 + k * k * 1020; y = m * m * 640 + 2 * m * k * 545 + k * k * 640; }
    } else { const a = rng() * 6.283, r = Math.sqrt(rng()); x = 800 + Math.cos(a) * r * 120; y = 640 + Math.sin(a) * r * 45; }
    out.push({ x: Math.round(x + (rng() - 0.5) * 24), y: Math.round(clamp(y + (rng() - 0.5) * 14, DECOY_AREA.y0, DECOY_AREA.y1)) });
  }
  return out;
}

// Where will birds land, and how good is the spread? Birds want an open hole with decoys around it,
// and the closer that hole is to the blind the easier the shot.
export function evalSpread(decoys) {
  const n = decoys.length;
  if (!n) return { landing: { x: 800, y: 690 }, q: 0 };
  let best = null;
  for (let y = 570; y <= 770; y += 20) for (let x = 320; x <= 1280; x += 40) {
    let dmin = 1e9, near = 0; const ang = [];
    for (const d of decoys) { const dx = d.x - x, dy = (d.y - y) * 2.2, dist = Math.hypot(dx, dy); if (dist < dmin) dmin = dist; if (dist < 400) { near++; ang.push(Math.atan2(dy, dx)); } }
    if (near < Math.min(3, n)) continue;
    // how far the decoys wrap around the hole: a bunch off to one side is not a pocket
    ang.sort((a, b) => a - b); let gap = 6.283 - (ang[ang.length - 1] - ang[0]);
    for (let i = 1; i < ang.length; i++) gap = Math.max(gap, ang[i] - ang[i - 1]);
    const wrap = clamp((6.283 - gap - 1.0) / 1.6, 0, 1);
    const score = Math.min(dmin, 130) * (0.4 + 0.6 * wrap) + (y - 570) * 0.22 - Math.abs(x - 800) * 0.07 + Math.min(near, 8) * 5;
    if (!best || score > best.score) best = { x, y, dmin, score, wrap };
  }
  if (!best) best = { x: 800, y: 690, dmin: 0, wrap: 0 };
  const pocket = clamp((best.dmin - 45) / 80, 0, 1) * best.wrap, close = clamp((best.y - 570) / 190, 0, 1), cnt = clamp(Math.sqrt(n / 24), 0, 1);
  return { landing: { x: best.x, y: best.y }, q: 0.45 * pocket + 0.2 * close + 0.35 * cnt };
}

export class Sim {
  // cfg: { seed, region, spotId, week (0-11), mode: 'solo'|'coop'|'comp', players: [{id, name, gear}] }
  constructor(cfg) {
    this.cfg = cfg; this.rng = rngFrom(cfg.seed);
    this.region = REGIONS[cfg.region]; this.spot = this.region.spots.find(s => s.id === cfg.spotId);
    this.weights = speciesWeights(cfg.region, this.spot, cfg.week);
    this.ab = Math.max(0.12, this.region.ab[cfg.week]);
    this.t = 0; this.dur = HUNT_SECONDS; this.phase = 'setup'; this.setupT = cfg.mode === 'solo' ? Infinity : 45;
    this.wind = Math.round(lerp(this.spot.wind[0], this.spot.wind[1], this.rng())); this.windDir = this.rng() < 0.5 ? -1 : 1;
    this.events = []; this.evN = 0; this.ids = 0; this.flocks = []; this.falling = []; this.nextSpawn = 3; this.nextComp = 25; this.endT = -1;
    this.sites = []; this.players = {};
    cfg.players.forEach((pl, i) => {
      let site = cfg.mode === 'comp' ? null : this.sites[0];
      if (!site) { site = { i: this.sites.length, pids: [], gear: { decoys: 6 }, decoys: [], downed: [], bagged: [], jerks: [], motionT: -99, goodJerk: -99, dogT: 0, dogBird: null, msgT: {} }; this.sites.push(site); }
      site.pids.push(pl.id);
      const g = site.gear, pg = pl.gear;
      g.decoys = Math.max(g.decoys, pg.decoys); for (const k of ['reed', 'whistle', 'dog', 'blind']) g[k] = g[k] || pg[k];
      if (pg.dog && !g.dogName) g.dogName = pg.dogName;
      this.players[pl.id] = { id: pl.id, name: pl.name, color: PLAYER_COLORS[i % 4], site: site.i, ax: 800, ay: 380, shells: 3, cool: 0, reload: 0, wade: 0, callCd: 0, ready: false, bag: [], score: 0, pen: 0 };
    });
    for (const s of this.sites) { s.limit = BAG_LIMIT * s.pids.length; s.decoys = pattern('j', s.gear.decoys, this.rng); Object.assign(s, evalSpread(s.decoys)); }
  }

  ev(site, k, d = {}) { this.events.push({ n: ++this.evN, t: this.t, s: site, k, ...d }); }
  msg(site, text, key = text, gap = 6) {
    const s = this.sites[site]; if (s.msgT[key] !== undefined && this.t - s.msgT[key] < gap) return;
    s.msgT[key] = this.t; this.ev(site, 'msg', { text });
  }
  count(site) { const c = b => !SPECIES[b.sp].coot; return site.bagged.filter(c).length + site.downed.filter(c).length + this.falling.filter(b => b.site === site.i && c(b)).length; }

  input(pid, m) {
    const p = this.players[pid]; if (!p) return;
    const site = this.sites[p.site];
    if (m.type === 'aim') { p.ax = clamp(+m.x || 0, 0, W); p.ay = clamp(+m.y || 0, 0, 900); return; }
    if (this.phase === 'setup') {
      if (m.type === 'decoys' && Array.isArray(m.list)) {
        site.decoys = m.list.slice(0, site.gear.decoys).map(d => ({ x: clamp(Math.round(d.x), DECOY_AREA.x0, DECOY_AREA.x1), y: clamp(Math.round(d.y), DECOY_AREA.y0, DECOY_AREA.y1) }));
        Object.assign(site, evalSpread(site.decoys));
      } else if (m.type === 'preset') { site.decoys = pattern(m.kind, site.gear.decoys, this.rng); Object.assign(site, evalSpread(site.decoys)); }
      else if (m.type === 'ready') p.ready = true;
      return;
    }
    if (this.phase !== 'hunt' || p.wade > 0) return;
    if (m.type === 'shoot') this.shoot(p, site, clamp(+m.x || 0, 0, W), clamp(+m.y || 0, 0, 900));
    else if (m.type === 'reload') { if (p.shells < 3 && p.reload <= 0) { p.reload = 0.3 + 0.75 * (3 - p.shells); p.reloadFrom = p.reload; } }
    else if (m.type === 'call') this.call(p, site, m.kind);
    else if (m.type === 'jerk') this.jerk(site);
    else if (m.type === 'pickup') {
      if (site.downed.length && !site.gear.dog) {
        p.wade = 2.5 + 1.2 * site.downed.length; p.wadeFrom = p.wade;
        this.flareSite(site, 0); this.ev(site.i, 'wade', { p: p.id });
      }
    }
  }

  working(site) { return this.flocks.filter(f => f.site === site.i && (f.st === 'circle' || f.st === 'commit' || f.st === 'sit')); }
  flareSite(site, minP) {
    let any = false;
    for (const f of this.working(site)) if (f.st !== 'circle' || f.p >= minP) { this.flare(f); any = true; }
    return any;
  }
  flare(f) {
    f.st = 'flare'; f.ft = 0;
    for (const b of f.birds) if (b.alive) {
      const k = 0.5 + b.s; b.mode = 'fly';
      b.fl = { vx: (this.rng() < 0.5 ? -1 : 1) * (240 + this.rng() * 220) * k, vy: -(190 + this.rng() * 170) * k };
    }
  }

  shoot(p, site, x, y) {
    if (p.cool > 0 || p.reload > 0) return;
    if (p.shells <= 0) return;
    if (this.count(site) >= site.limit) { this.msg(site.i, site.gear.dog ? "That's your limit." : "That's your limit. Pick 'em up.", 'lim', 3); return; }
    p.shells--; p.cool = 0.45;
    this.ev(site.i, 'shot', { p: p.id, x, y });
    const cands = [];
    for (const f of this.flocks) if (f.site === site.i || f.site === -1) for (const b of f.birds) if (b.alive) {
      const d = Math.hypot(b.x - x, b.y - y), r = Math.max(30, 75 * b.s);
      if (d < r) cands.push({ b, f, d, r });
    }
    cands.sort((a, b) => a.d - b.d);
    let hits = 0, far = false;
    for (const c of cands.slice(0, 2)) {
      if (hits && (c.d > c.r * 0.7 || this.overLimit(site, c.f.sp, c.b.sex, 1))) break; // a stray pellet never costs you a ticket
      const s = c.b.s / SPECIES[c.f.sp].size;
      const pr = s >= 0.4 ? 1 : s >= 0.3 ? 0.6 : s >= 0.2 ? 0.2 : 0.05;
      if (this.rng() < pr) { this.kill(c.b, c.f, p, site); hits++; } else far = true;
    }
    if (!hits) { this.ev(site.i, 'miss', { x, y }); if (far) this.msg(site.i, "Too far. Let 'em work.", 'far', 5); }
    this.flareSite(site, 0);
    for (const f of this.flocks) if (f.st === 'in' && f.site === -1 && f.s > 0.2) f.interest[site.i] -= 0.5;
    if (p.shells === 0) { p.reload = 2.3; p.reloadFrom = 2.3; }
  }

  kill(b, f, p, site) {
    b.alive = false;
    const d = SPECIES[f.sp], swat = b.mode === 'sit';
    const bird = { id: b.id, sp: f.sp, sex: b.sex, x: b.x, y: b.y, s: b.s, vx: (b.fl ? b.fl.vx : f.face * 120 * b.s) * 0.5, vy: -60 * b.s, rot: 0,
      site: site.i, by: p.id, swat, band: !d.junk && this.rng() < 0.03, landY: clamp(540 + (b.s / d.size - 0.42) / 0.58 * 250, 545, 800) };
    if (swat) { bird.y = bird.landY = b.y; }
    this.falling.push(bird);
    this.ev(site.i, 'hit', { x: b.x, y: b.y, s: b.s });
    // species limits: the realism lives in the decisions
    const over = this.overLimit(site, f.sp, b.sex, 0);
    if (over) { p.pen += OVER_LIMIT_PENALTY; p.score -= OVER_LIMIT_PENALTY; this.ev(site.i, 'pen', { text: `Over the limit on ${over}. -${OVER_LIMIT_PENALTY}` }); }
  }

  // would one more of this bird (extra = 1), or the one just shot (extra = 0), break a species limit?
  overLimit(site, spId, sex, extra) {
    const d = SPECIES[spId], same = [...site.bagged, ...site.downed, ...this.falling.filter(q => q.site === site.i)].filter(q => q.sp === spId);
    if (d.henLimit && sex === 1 && same.filter(q => q.sex === 1).length + extra > d.henLimit) return 'hen ' + d.name.toLowerCase() + 's';
    if (d.limit && same.length + extra > d.limit * site.pids.length) return d.name.toLowerCase() + 's';
    return null;
  }

  bagBird(site, b) {
    const d = SPECIES[b.sp], p = this.players[b.by];
    let pts = d.pts[b.sex]; if (b.swat) pts = Math.ceil(pts / 2); if (b.band) pts += BAND_BONUS;
    const e = { sp: b.sp, sex: b.sex, pts, band: b.band, swat: b.swat, by: b.by };
    site.bagged.push(e); p.bag.push(e); p.score += pts;
    this.ev(site.i, 'bag', { ...e, x: b.x, y: b.y, tier: tierOf(b.sp, b.sex), name: birdName(b.sp, b.sex) });
    if (this.cfg.mode !== 'comp' && this.endT < 0 && site.bagged.filter(q => !SPECIES[q.sp].coot).length >= site.limit) this.endT = this.t + 2.5;
  }

  call(p, site, kind) {
    if (p.callCd > 0) return;
    if (kind === 'whistle' && !site.gear.whistle) return;
    p.callCd = 0.9; this.ev(site.i, 'call', { kind, p: p.id });
    const k = site.i, soft = site.gear.blind ? 0.5 : 1;
    for (const f of this.flocks) {
      const mine = f.site === k, wh = WHISTLE_BIRDS.includes(f.sp);
      if (f.st === 'in' && f.site === -1) {
        if (kind === 'hail') { const n = f.hails[k]++; f.interest[k] += n < 2 ? (site.gear.reed ? 0.3 : 0.22) : n < 4 ? 0.06 : -0.12; if (n >= 4) this.msg(k, 'Easy on the call.', 'over'); }
        else if (kind === 'whistle') { if (wh && f.hails[k]++ < 3) f.interest[k] += 0.3; }
        else if (f.feeds[k]++ < 2) f.interest[k] += 0.05;
      } else if (mine && f.st === 'circle') {
        if (kind === 'hail') { if (f.p > 0.25) { f.I -= 0.25 * soft; this.msg(k, "Too loud. They're close.", 'loud'); } else f.I += 0.05; }
        else if (kind === 'whistle') { if (wh) f.I += this.t - f.lastFeed > 1.5 ? 0.12 : 0.03; f.lastFeed = this.t; }
        else if (f.away) { f.I += this.t - f.lastFeed > 1.5 ? 0.13 : 0.03; f.lastFeed = this.t; }
        else { f.I -= 0.14 * soft; this.msg(k, 'They caught you calling. Wait for tail feathers.', 'caught', 8); }
      } else if (mine && (f.st === 'commit' || f.st === 'sit') && kind === 'hail' && this.rng() < 0.6 * soft) { this.flare(f); this.msg(k, 'Blew them out.', 'blew'); }
    }
  }

  jerk(site) {
    const k = site.i;
    site.jerks = site.jerks.filter(t => this.t - t < 1.3); site.jerks.push(this.t);
    if (site.jerks.length >= 3) {
      this.ev(k, 'ripple', { big: 1 }); site.jerks = [];
      if (this.flareSite(site, 0.15)) this.msg(k, 'Too much string. They flared.', 'string', 3);
      return;
    }
    this.ev(k, 'ripple', {}); site.motionT = this.t;
    if (this.t - site.goodJerk < 0.8) return;
    site.goodJerk = this.t;
    for (const f of this.flocks) {
      if (f.site === k && f.st === 'circle') f.I += 0.06;
      else if (f.st === 'in' && f.site === -1 && f.jk[k]++ < 3) f.interest[k] += 0.04;
    }
  }

  spawn() {
    const r = this.rng, ids = Object.keys(this.weights);
    let tot = 0; for (const id of ids) tot += this.weights[id];
    let pick = r() * tot, spId = ids[0];
    for (const id of ids) { pick -= this.weights[id]; if (pick <= 0) { spId = id; break; } }
    const d = SPECIES[spId], n = d.flock[0] + Math.floor(r() * (d.flock[1] - d.flock[0] + 1)), dir = r() < 0.5 ? 1 : -1;
    const f = { id: ++this.ids, sp: spId, st: 'in', site: -1, dir, face: dir, age: 0, p: 0, I: 0, lastFeed: -9,
      ax: dir > 0 ? -140 : W + 140, ay: 100 + r() * 150, s0: 0.17 + r() * 0.07, vx: dir * (125 + r() * 50) * (1 + this.wind / 60),
      decideX: 800 - dir * (r() * 320 - 80), interest: [], hails: [], feeds: [], jk: [], birds: [] };
    f.x = f.ax; f.y = f.ay; f.s = f.s0;
    for (const s of this.sites) { f.interest.push(0.12 + 0.38 * s.q + this.spot.ease - d.wary + (r() - 0.5) * 0.2); f.hails.push(0); f.feeds.push(0); f.jk.push(0); }
    for (let i = 0; i < n; i++) {
      const row = Math.ceil(i / 2);
      f.birds.push({ id: ++this.ids, i, alive: true, sex: r() < 0.55 ? 0 : 1, mode: 'fly', x: f.x, y: f.y, s: f.s,
        ox: -row * 46 + (r() - 0.5) * 16, oy: (i % 2 ? 1 : -1) * row * 24 + (r() - 0.5) * 12 });
    }
    this.flocks.push(f);
  }

  stepFlock(f, dt) {
    f.age += dt;
    const size = SPECIES[f.sp].size, chase = (tx, ty, ts, k = 2.2) => { const a = Math.min(1, dt * k); const px = f.x; f.x += (tx - f.x) * a; f.y += (ty - f.y) * a; f.s += (ts - f.s) * a; if (Math.abs(f.x - px) > 0.3 * dt * 60) f.dir = f.x > px ? 1 : -1; };
    let e = 0;
    if (f.st === 'in' || f.st === 'out') {
      f.ax += f.vx * dt; if (f.st === 'out') f.ay -= 28 * dt;
      chase(f.ax, f.ay + Math.sin(f.age * 1.3) * 12, f.s0);
      if (f.st === 'in' && f.site === -1 && (f.dir > 0 ? f.ax >= f.decideX : f.ax <= f.decideX)) {
        let k = 0; for (let i = 1; i < this.sites.length; i++) if (f.interest[i] > f.interest[k]) k = i;
        if (f.interest[k] >= 0.5) {
          f.site = k; f.st = 'circle'; f.I = Math.min(1.1, f.interest[k]); f.L = this.sites[k].landing; f.rot = f.dir;
          f.th = -Math.acos(clamp((f.x - f.L.x) / 600, -1, 1));
          for (const s of this.sites) if (s.i !== k) this.msg(s.i, `They're working ${this.players[this.sites[k].pids[0]].name}'s spread.`, 'lost', 4);
        } else { f.st = 'out'; f.site = -2; }
      }
      if (f.ax < -260 || f.ax > W + 260) f.dead = true;
    } else if (f.st === 'circle') {
      const site = this.sites[f.site], L = f.L, p = clamp(f.p, 0, 1);
      f.th += f.rot * (6.283 / 7.5) * (1 + this.wind / 60) * dt;
      const Rx = lerp(600, 320, p), c = Math.cos(f.th), sn = Math.sin(f.th);
      chase(L.x + Rx * c, lerp(210, 340, p) + 45 * sn, lerp(0.25, 0.5, p) * (1 + 0.18 * sn));
      f.away = c * (-sn * f.rot) > 0;
      f.I -= (0.025 + (this.wind < 8 && this.t - site.motionT > 5 ? 0.03 : 0)) * dt; f.I = clamp(f.I, 0, 1.3);
      f.p += clamp((f.I - 0.35) * 0.25, -0.05, 0.16) * dt;
      if (f.I < 0.25) { f.st = 'out'; f.ax = f.x; f.ay = f.y; f.s0 = 0.16; f.vx = f.dir * 170; this.msg(f.site, 'They lost interest.', 'lostint', 4); f.site = -2; }
      else if (f.p >= 1) { f.st = 'commit'; f.ct = 0; f.c0 = { x: f.x, y: f.y, s: f.s }; }
    } else if (f.st === 'commit') {
      f.ct += dt / 3.4; e = ease(clamp(f.ct, 0, 1));
      const px = f.x; f.x = lerp(f.c0.x, f.L.x, e); f.y = lerp(f.c0.y, f.L.y, e); f.s = lerp(f.c0.s, waterScale(f.L.y), e);
      if (Math.abs(f.x - px) > 0.2) f.dir = f.x > px ? 1 : -1;
      if (f.ct > 0.4 && !f.took) { f.took = 1; this.ev(f.site, 'take'); }
      if (f.ct >= 1) { f.st = 'sit'; f.sitT = 5 + this.rng() * 3; }
    } else if (f.st === 'sit') {
      e = 1; f.sitT -= dt; if (f.sitT <= 0) this.flare(f);
    }
    if (f.st === 'flare') { f.ft += dt; if (f.ft > 4.5) f.dead = true; }
    f.face += (f.dir - f.face) * Math.min(1, dt * 3);
    let alive = 0;
    for (const b of f.birds) if (b.alive) {
      alive++;
      if (f.st === 'flare') { b.x += b.fl.vx * dt; b.y += b.fl.vy * dt; b.s = Math.max(0.1, b.s - 0.06 * dt); continue; }
      b.mode = f.st === 'sit' ? 'sit' : f.st === 'commit' && f.ct > 0.15 ? 'cup' : 'fly';
      const w = f.st === 'sit' ? 0 : Math.sin(f.age * 2 + b.i * 1.7) * 6;
      b.x = f.x + b.ox * f.face * f.s * lerp(1, 1.4, e); b.y = f.y + (b.oy * lerp(1, 0.45, e) + w) * f.s; b.s = f.s * size;
    }
    if (!alive) f.dead = true;
  }

  step(dt) {
    if (this.phase === 'setup') {
      this.setupT -= dt;
      const ps = Object.values(this.players);
      if (this.setupT <= 0 || ps.every(p => p.ready)) { this.phase = 'hunt'; for (const s of this.sites) this.ev(s.i, 'start'); }
      return;
    }
    if (this.phase !== 'hunt') return;
    this.t += dt;
    this.events = this.events.filter(e => this.t - e.t < 2);
    for (const p of Object.values(this.players)) {
      p.cool -= dt; p.callCd -= dt;
      if (p.reload > 0) { p.reload -= dt; if (p.reload <= 0) { p.shells = 3; this.ev(p.site, 'reloaded', { p: p.id }); } }
      if (p.wade > 0) { p.wade -= dt; if (p.wade <= 0) { const s = this.sites[p.site]; for (const b of s.downed.splice(0)) this.bagBird(s, b); } }
    }
    // flocks arrive in pulses: busy at first and last light, slower midday
    if (this.t >= this.nextSpawn && this.flocks.length < 3 + (this.sites.length - 1)) {
      this.spawn();
      const act = 0.7 + 0.3 * Math.cos(6.283 * this.t / this.dur);
      this.nextSpawn = this.t + Math.min(50, 20 / (this.ab * this.spot.birds * act) / Math.sqrt(this.sites.length)) * (0.6 + 0.8 * this.rng());
    }
    for (const f of this.flocks) this.stepFlock(f, dt);
    this.flocks = this.flocks.filter(f => !f.dead);
    for (const b of this.falling) {
      b.vy += 620 * b.s * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += 7 * dt;
      if (b.y >= b.landY) { b.y = b.landY; b.done = true; b.t0 = this.t; this.sites[b.site].downed.push(b); this.ev(b.site, 'splash', { x: b.x, y: b.y, s: b.s }); }
    }
    this.falling = this.falling.filter(b => !b.done);
    for (const s of this.sites) if (s.gear.dog) {
      if (!s.dogBird && s.downed.length) { s.dogBird = s.downed[0]; s.dogT = 0; this.ev(s.i, 'dog'); }
      if (s.dogBird) { s.dogT += dt / 3.6; if (s.dogT >= 1) { s.downed = s.downed.filter(b => b !== s.dogBird); this.bagBird(s, s.dogBird); s.dogBird = null; } }
    }
    if (this.spot.comp && this.t >= this.nextComp) {
      this.nextComp = this.t + 28 + this.rng() * 24;
      if (this.rng() < this.spot.comp) {
        for (const s of this.sites) { this.ev(s.i, 'farshot'); if (this.working(s).length) this.msg(s.i, 'Shots down the bank.', 'bank'); }
        for (const f of this.flocks) { if (f.st === 'circle') f.I -= 0.18; else if (f.st === 'in') for (let i = 0; i < f.interest.length; i++) f.interest[i] -= 0.15; }
      }
    }
    if (this.endT < 0 && this.cfg.mode === 'comp' && this.sites.every(s => s.bagged.filter(q => !SPECIES[q.sp].coot).length >= s.limit)) this.endT = this.t + 2.5;
    if (this.t >= this.dur || (this.endT > 0 && this.t >= this.endT)) this.finish();
  }

  finish() {
    for (const b of this.falling) this.sites[b.site].downed.push(b);
    this.falling = [];
    for (const s of this.sites) for (const b of s.downed.splice(0)) this.bagBird(s, b);
    this.phase = 'done';
  }

  results() {
    return { mode: this.cfg.mode, players: Object.values(this.players).map(p => ({ id: p.id, name: p.name, color: p.color, site: p.site, score: p.score, pen: p.pen, bag: p.bag })) };
  }

  view(pid) {
    const me = this.players[pid], site = this.sites[me.site], r1 = v => Math.round(v * 10) / 10;
    const birds = [];
    for (const f of this.flocks) if (f.site === site.i || f.site < 0)
      for (const b of f.birds) if (b.alive) birds.push({ id: b.id, x: r1(b.x), y: r1(b.y), s: Math.round(b.s * 1000) / 1000, d: f.st === 'flare' ? (b.fl.vx > 0 ? 1 : -1) : f.face >= 0 ? 1 : -1, sp: f.sp, sex: b.sex, m: b.mode });
    const down = b => ({ id: b.id, x: r1(b.x), y: r1(b.y), s: b.s, sp: b.sp, sex: b.sex, rot: r1(b.rot) });
    const work = this.working(site);
    let dog = null;
    if (site.gear.dog) {
      dog = { name: site.gear.dogName, x: 800, y: 842, out: 0 };
      if (site.dogBird) { const k = site.dogT < 0.5 ? site.dogT * 2 : 2 - site.dogT * 2; dog.x = lerp(800, site.dogBird.x, k); dog.y = lerp(842, site.dogBird.y, k); dog.out = 1; dog.back = site.dogT >= 0.5; dog.d = (site.dogBird.x > 800) === (site.dogT < 0.5) ? 1 : -1; }
    }
    return {
      phase: this.phase, mode: this.cfg.mode, t: r1(this.t), dur: this.dur, setupT: this.setupT === Infinity ? -1 : Math.ceil(this.setupT),
      wind: this.wind, windDir: this.windDir, region: this.cfg.region, spotId: this.cfg.spotId, sceneType: this.spot.scene, week: this.cfg.week, me: pid,
      site: { decoys: site.decoys, landing: site.landing, q: site.q, n: site.gear.decoys, gear: site.gear, limit: site.limit, count: this.count(site), bagged: site.bagged.length, downed: site.downed.filter(b => b !== site.dogBird || site.dogT < 0.5).map(down) },
      birds, falling: this.falling.filter(b => b.site === site.i).map(down), dog,
      players: Object.values(this.players).map(p => ({ id: p.id, name: p.name, color: p.color, here: p.site === site.i, ax: Math.round(p.ax), ay: Math.round(p.ay), shells: p.shells, reload: p.reload > 0 ? r1(1 - p.reload / p.reloadFrom) : -1, wade: p.wade > 0 ? r1(1 - p.wade / p.wadeFrom) : -1, score: p.score, n: p.bag.length, ready: p.ready })),
      hint: { feed: work.some(f => f.st === 'circle' && f.away), working: work.length > 0 },
      events: this.events.filter(e => e.s === site.i || e.s === -1),
      results: this.phase === 'done' ? this.results() : null,
    };
  }
}
