// Screens, input and the game loop. The Sim decides what happens; this file shows it and feeds it inputs.
import { W, H, SPECIES, REGIONS, START_REGION, WEEKS, UNLOCKS, CHALLENGES, BAG_LIMIT, BAND_BONUS, OVER_LIMIT_PENALTY,
  speciesWeights, gearOf, birdName, tierOf } from './data.js';
import { Sim, pattern } from './sim.js';
import { drawScene, drawWalkIn, drawBird } from './render.js';
import { sfx, initAudio } from './audio.js';
import { loadProfile, saveProfile, applyHunt, regionOpen, regionLockText } from './save.js';
import { Net } from './net.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const stage = $('#stage'), canvas = $('#c'), ctx = canvas.getContext('2d'), ui = $('#ui');
const TOUCH = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', TOUCH);

let profile = loadProfile(), screen = '', scale = 1, time = 0;
const roomParam = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const G = { role: 'solo', sim: null, view: null, me: 'me', net: null, lobby: null, aim: { x: 800, y: 380 }, fx: [], lastEv: 0, recoil: 0,
  smooth: new Map(), drag: null, decoys: null, sel: START_REGION, selSpot: 'pothole', scene: null, wk: 0, toastT: 0, bigT: 0, lastAim: 0, lastCast: 0, simLast: 0, applied: null };

function resize() {
  const w = innerWidth, h = innerHeight; scale = Math.min(w / W, h / H);
  stage.style.width = W * scale + 'px'; stage.style.height = H * scale + 'px'; stage.style.fontSize = H * scale / 45 + 'px';
  const dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(W * scale * dpr); canvas.height = Math.round(H * scale * dpr);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  document.body.classList.toggle('portrait', h > w);
}
addEventListener('resize', resize); addEventListener('orientationchange', resize); resize();

function show(name, html) { screen = name; ui.innerHTML = html; stage.classList.remove('hunting'); }
const myName = () => (profile.name || 'Hunter').slice(0, 12);
const stars = ab => { const n = Math.max(1, Math.round(ab * 5)); return '★'.repeat(n) + '☆'.repeat(5 - n); };
const seasonLabel = () => `${WEEKS[profile.week]} · Season ${profile.season}`;

// ---------- screens ----------
function titleScreen() {
  show('title', `<div class="veil"><div class="title">
    <h1>FIRST LIGHT</h1><p>Call them. Work them. Take 'em.</p>
    <label>Hunter <input id="nm" maxlength="12" value="${esc(profile.name)}" placeholder="Your name"></label>
    <div class="btns">
      ${roomParam ? `<button class="primary" data-a="joinLink">Join room ${roomParam}</button>` : ''}
      <button class="${roomParam ? '' : 'primary'}" data-a="story">Hunt</button>
      <button data-a="friends">Hunt with friends</button>
      <button data-a="gear">Gear and challenges</button>
      <button data-a="guide">Field guide</button>
    </div><small>${seasonLabel()} · ${profile.birds} birds lifetime</small></div></div>`);
}
function keepName() { const i = $('#nm'); if (i) { profile.name = i.value.trim().slice(0, 12); saveProfile(profile); } }

function mapScreen() {
  const wk = profile.week, r = REGIONS[G.sel], open = regionOpen(profile, G.sel), gear = gearOf(profile);
  const nodes = Object.entries(REGIONS).map(([id, x]) => { const o = regionOpen(profile, id); return `<button class="node ${id === G.sel ? 'sel' : ''} ${o ? '' : 'locked'}" style="left:${x.mx}%;top:${x.my}%" data-a="region" data-id="${id}"><b>${o ? '' : '🔒 '}${x.name}</b><span>${stars(x.ab[wk])}</span></button>`; }).join('');
  const top = Object.entries(speciesWeights(G.sel, r.spots[1], wk)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => SPECIES[id].name.toLowerCase()).join(', ');
  const spotBtns = r.spots.map(s => { const locked = s.boat && !gear.boat; return `<button class="spot ${s.id === G.selSpot && !locked ? 'sel' : ''}" ${locked || !open ? 'disabled' : ''} data-a="spot" data-id="${s.id}"><b>${locked ? '🔒 ' : ''}${s.name}</b><small>${locked ? 'Needs the jon boat.' : s.blurb}</small></button>`; }).join('');
  show('map', `<div class="veil"><div class="card wide">
    <div class="head"><button data-a="title">Back</button><h2>Pick your spot</h2><span class="gold">${seasonLabel()}</span></div>
    <div class="cols"><div class="map"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M40 4 C50 20 46 40 50 52 S60 66 62 78 M50 52 C44 62 42 70 40 96" fill="none" stroke="#ffd166" stroke-opacity=".35" stroke-width="3" vector-effect="non-scaling-stroke" stroke-dasharray="6 8"/></svg>${nodes}</div>
    <div class="side"><h3>${r.name}</h3><small>${r.sub}</small>
      <div>Bird report: <span class="gold">${stars(r.ab[wk])}</span></div><div class="dim">Flying now: ${top}.</div>
      ${open ? spotBtns : `<div class="item">🔒 ${regionLockText(G.sel)}</div>`}
      <div class="grow"></div><small>The birds move south as the season goes. Every hunt is one week.</small>
      <button class="primary" data-a="go" ${open ? '' : 'disabled'}>Go hunting</button></div></div></div></div>`);
}

function gearScreen() {
  const u = UNLOCKS.map(x => {
    const got = profile.unlocked[x.id], need = [];
    if (x.birds) need.push(`${Math.min(profile.birds, x.birds)} / ${x.birds} birds`);
    if (x.ch && !profile.challenges[x.ch]) need.push(CHALLENGES.find(c => c.id === x.ch).name);
    if (x.needs) for (const n of x.needs) if (!profile.unlocked[n]) need.push(UNLOCKS.find(q => q.id === n).name);
    return `<div class="item ${got ? 'done' : ''}"><div class="g"><b>${got ? '✓ ' : ''}${x.name}${x.id === 'dog' && got ? ': ' + esc(profile.dogName || 'Gumbo') : ''}</b><small>${x.blurb}</small></div>${got ? '' : `<small>${need.join(' + ')}</small>`}</div>`;
  }).join('');
  const c = CHALLENGES.map(x => `<div class="item ${profile.challenges[x.id] ? 'done' : ''}"><div class="g"><b>${profile.challenges[x.id] ? '✓ ' : ''}${x.name}</b><small>${x.blurb}</small></div></div>`).join('');
  show('gear', `<div class="veil"><div class="card wide"><div class="head"><button data-a="title">Back</button><h2>Gear and challenges</h2><span class="gold">${profile.birds} birds · best hunt ${profile.best}</span></div>
    <div class="cols"><div class="side"><h3>Gear</h3><div class="list">${u}</div></div><div class="side"><h3>Challenges</h3><div class="list">${c}</div>
    <div class="grow"></div><small>You start with six decoys on a jerk string, a pump gun and no dog.</small></div></div></div></div>`);
}

function birdCanvases() {
  ui.querySelectorAll('canvas[data-sp]').forEach(c => { c.width = 160; c.height = 96; drawBird(c.getContext('2d'), 74, 72, 1.25, 1, c.dataset.sp, +c.dataset.sex, 'sit'); });
}
function guideScreen() {
  const cards = Object.entries(SPECIES).sort((a, b) => b[1].pts[0] - a[1].pts[0]).map(([id, d]) => {
    const lim = d.limit ? `Limit ${d.limit}${d.henLimit ? `, ${d.henLimit} hens` : ''}` : d.coot ? "Doesn't count on your limit" : '';
    return `<div class="item"><div class="row"><canvas data-sp="${id}" data-sex="0"></canvas>${d.h !== d.d ? `<canvas data-sp="${id}" data-sex="1"></canvas>` : ''}</div><b>${d.name}</b><span class="gold">${d.pts[0] === d.pts[1] ? d.pts[0] : d.pts[0] + ' drake, ' + d.pts[1] + ' hen'} pts</span><small>${lim}</small></div>`;
  }).join('');
  show('guide', `<div class="veil"><div class="card wide"><div class="head"><button data-a="title">Back</button><h2>Field guide</h2><small>Six ducks a hunt. A leg band adds ${BAND_BONUS}. Going over a species limit costs ${OVER_LIMIT_PENALTY}.</small></div><div class="grid" style="overflow:auto;touch-action:pan-y">${cards}</div></div></div>`);
  birdCanvases();
}

function hudHtml() {
  return `<div class="hud"><div class="pill" id="clock"></div><div class="pill" id="wind"></div><div class="grow"></div><div class="pill" id="bag"></div><div class="pill gold" id="score"></div></div>
  <div id="board"></div><div id="toast"></div><div id="big"></div><div id="tip"></div>
  <div id="setup" class="hide"><h2>Set the spread</h2><p>Drag the decoys. Leave an open hole close to the blind: that is where birds will want to land.</p>
    <div class="row"><button data-g="preset" data-kind="j">J-hook</button><button data-g="preset" data-kind="u">U</button><button data-g="preset" data-kind="b">Bunch</button></div>
    <div id="sq"></div><button class="primary" data-g="ready" id="bReady">Settle in</button></div>
  <div class="pad left hide" id="padL"><button data-g="jerk">JERK<small>Space</small></button><button data-g="pickup" id="bPick" class="hide">PICK UP<small>F</small></button></div>
  <div class="pad right hide" id="padR"><div class="calls"><button data-g="whistle" id="bWh" class="hide">WHISTLE<small>E</small></button><button data-g="hail">HAIL<small>Q</small></button><button data-g="feed" id="bFeed">FEED<small>W</small></button></div>
    <div id="shells" data-g="reload"><i></i><i></i><i></i><small>R</small></div><button data-g="fire" id="bFire">FIRE</button></div>`;
}

function resultsScreen(res) {
  const me = res.players.find(p => p.id === G.me) || res.players[0];
  if (G.applied !== res) {
    const team = res.players.filter(p => p.site === me.site), ducks = p => p.bag.filter(b => !SPECIES[b.sp].coot).length;
    G.applied = res; G.gain = applyHunt(profile, me.bag, me.score, { story: G.role === 'solo', teamLimit: team.reduce((n, p) => n + ducks(p), 0) >= BAG_LIMIT * team.length });
  }
  const g = G.gain, rows = me.bag.map(b => `<div class="bagrow"><canvas data-sp="${b.sp}" data-sex="${b.sex}"></canvas><span>${birdName(b.sp, b.sex)}${b.band ? ' <b class="gold">BANDED</b>' : ''}${b.swat ? ' <small>(on the water)</small>' : ''}</span><b>${b.pts}</b></div>`).join('');
  let board = '';
  if (res.players.length > 1) {
    const best = p => p.bag.length ? p.bag.reduce((a, b) => b.pts > a.pts ? b : a) : null, top = Math.max(...res.players.map(p => p.score));
    board = `<table><tr><th>Hunter</th><th>Points</th><th>Birds</th><th>Biggest bird</th><th>Coots</th></tr>${[...res.players].sort((a, b) => b.score - a.score).map(p => { const b = best(p); return `<tr><td><i class="dot" style="background:${p.color}"></i>${esc(p.name)}${p.score === top && res.mode === 'comp' ? ' 🏆' : ''}</td><td>${p.score}</td><td>${p.bag.length}</td><td>${b ? birdName(b.sp, b.sex) : 'none'}</td><td>${p.bag.filter(q => q.sp === 'coot').length}</td></tr>`; }).join('')}</table>`;
  }
  const news = [...g.newCh.map(id => `Challenge done: <b>${CHALLENGES.find(c => c.id === id).name}</b>`), ...g.newUn.map(id => { const u = UNLOCKS.find(q => q.id === id); return `Unlocked: <b>${u.name}</b>. ${u.blurb}`; }), ...g.newRegions.map(id => `New ground: <b>${REGIONS[id].name}</b> is open.`)];
  const next = G.role === 'solo' ? `<button class="primary" data-a="camp">Back to camp</button>` : G.role === 'host' ? `<button class="primary" data-a="relobby">Back to the lobby</button>` : `<small>Waiting on the host.</small><button data-a="leave">Leave</button>`;
  show('results', `<div class="veil"><div class="card" style="width:46em">
    <div class="head"><h2>${me.bag.length ? "Hunt's over" : 'Skunked'}</h2><span class="dim">${REGIONS[G.scene.region].name}</span></div>
    ${board}<div class="bag">${rows || '<div class="dim">No birds this time. Better spread, softer calling.</div>'}</div>
    ${me.pen ? `<div class="red">Over-limit penalties: -${me.pen}</div>` : ''}
    <div class="total gold">${me.score} points</div>
    ${news.map(n => `<div class="new">${n}</div>`).join('')}
    ${g.newUn.includes('dog') ? `<div class="new">Name your dog: <input id="dogName" maxlength="12" value="Gumbo"></div>` : ''}
    <div class="row" style="margin-top:.9em;justify-content:flex-end"><small class="grow">${profile.birds} birds lifetime</small>${next}</div></div></div>`);
  birdCanvases();
}
function keepDog() { const i = $('#dogName'); if (i) { profile.dogName = i.value.trim().slice(0, 12) || 'Gumbo'; saveProfile(profile); } }

// ---------- hunts ----------
function beginWalkIn(scene) {
  G.scene = scene; G.wk = 0; G.view = null; G.fx = []; G.lastEv = 0; G.smooth.clear(); G.drag = null; G.aim = { x: 800, y: 380 };
  show('walkin', `<div class="hud"><div class="grow"></div><div class="pill">Tap to skip</div></div>`);
}
function startSolo() {
  const gear = gearOf(profile);
  G.role = 'solo'; G.me = 'me';
  G.sim = new Sim({ seed: Math.random() * 2 ** 32 >>> 0, region: G.sel, spotId: G.selSpot, week: profile.week, mode: 'solo', players: [{ id: 'me', name: myName(), gear }] });
  G.simHold = true;
  beginWalkIn({ region: G.sel, spotId: G.selSpot, type: REGIONS[G.sel].spots[0].scene });
}
function enterPlay() { cache = {}; G.toastT = G.bigT = 0; G.simHold = false; G.simLast = performance.now(); show('play', hudHtml()); }
function sendInput(m) { if (G.role === 'client') G.net.toHost({ k: 'in', d: m }); else if (G.sim) G.sim.input(G.me, m); }
const myP = () => G.view && G.view.players.find(p => p.id === G.view.me);

// the host (or solo player) steps the sim on a timer so a hidden tab does not freeze everyone
setInterval(() => {
  if (!G.sim || G.role === 'client' || G.simHold) return;
  const now = performance.now(); let dt = Math.min(2, (now - G.simLast) / 1000); G.simLast = now;
  while (dt > 0.0001) { const h = Math.min(dt, 1 / 30); G.sim.step(h); dt -= h; }
  G.view = G.sim.view(G.me);
  if (G.role === 'host' && now - G.lastCast > (G.sim.phase === 'done' ? 1000 : 80)) {
    G.lastCast = now;
    for (const p of G.lobby.players) if (p.id !== G.me && G.sim.players[p.id]) G.net.to(p.id, { k: 'snap', v: G.sim.view(p.id) });
  }
}, 16);

// ---------- friends ----------
async function connect() {
  if (G.net) G.net.close();
  const net = G.net = new Net();
  try { await net.open(); } catch { G.net = null; show('friends', `<div class="veil"><div class="card" style="width:34em"><div class="head"><h2>Hunt with friends</h2></div><p>Rooms are not switched on at this address yet. They need the game server (<b>node server.js</b>). The solo story works here.</p><div class="row" style="margin-top:1em"><button data-a="title">Back</button></div></div></div>`); return null; }
  net.on.err = m => { alert(m.m); titleScreen(); };
  net.on.closed = () => { if (G.net !== net) return; G.net = null; G.role = 'solo'; G.sim = null; G.view = null; G.lobby = null; titleScreen(); setTimeout(() => alert('The room closed.'), 50); };
  net.on.created = m => { G.role = 'host'; G.me = m.id; G.lobby = { code: m.code, mode: 'coop', region: regionOpen(profile, G.sel) ? G.sel : START_REGION, spotId: 'pothole', week: profile.week, players: [{ id: m.id, name: myName(), gear: gearOf(profile), host: 1 }] }; lobbyScreen(); };
  net.on.joined = m => { G.role = 'client'; G.me = m.id; net.toHost({ k: 'hello', gear: gearOf(profile) }); show('lobby', `<div class="veil"><div class="card">Joining ${esc(m.code)}…</div></div>`); };
  net.on.peer = m => { G.lobby.players.push({ id: m.id, name: m.name, gear: { decoys: 6 } }); castLobby(); };
  net.on.left = m => { G.lobby.players = G.lobby.players.filter(p => p.id !== m.id); castLobby(); };
  net.on.msg = m => {
    const d = m.d || {};
    if (G.role === 'host') {
      const p = G.lobby.players.find(q => q.id === m.from); if (!p) return;
      if (d.k === 'hello' && d.gear) { const g = d.gear; p.gear = { decoys: [6, 12, 24].includes(g.decoys) ? g.decoys : 6, reed: !!g.reed, whistle: !!g.whistle, dog: !!g.dog, blind: !!g.blind, dogName: String(g.dogName || 'Gumbo').slice(0, 12) }; castLobby(); }
      else if (d.k === 'in' && G.sim && d.d && typeof d.d === 'object') G.sim.input(m.from, d.d);
    } else if (G.role === 'client') {
      if (d.k === 'lobby') { G.lobby = d.lobby; if (screen === 'results' || screen === 'lobby') { G.view = null; lobbyScreen(); } }
      else if (d.k === 'start') beginWalkIn(d.scene);
      else if (d.k === 'snap') G.view = d.v;
    }
  };
  return net;
}
function castLobby() { if (G.role === 'host') { G.net.toAll({ k: 'lobby', lobby: G.lobby }); if (screen === 'lobby') lobbyScreen(); } }
function lobbyScreen() {
  const L = G.lobby, host = G.role === 'host', link = `${location.origin}${location.pathname}?room=${L.code}`, r = REGIONS[L.region], gear = gearOf(profile);
  const players = L.players.map((p, i) => `<div class="item"><i class="dot" style="background:${['#ffd166', '#6ecbff', '#ff8fa3', '#9be28a'][i % 4]}"></i><div class="g"><b>${esc(p.name)}${p.host ? ' (host)' : ''}</b><small>${p.gear.decoys} decoys${p.gear.dog ? ', dog' : ''}${p.gear.whistle ? ', whistle' : ''}</small></div></div>`).join('');
  const ctl = host ? `<div class="row seg"><button data-a="mode" data-id="coop" class="${L.mode === 'coop' ? 'on' : ''}">Co-op</button><button data-a="mode" data-id="comp" class="${L.mode === 'comp' ? 'on' : ''}">Competitive</button></div>
    <div class="row"><select id="selR">${Object.entries(REGIONS).filter(([id]) => regionOpen(profile, id)).map(([id, x]) => `<option value="${id}" ${id === L.region ? 'selected' : ''}>${x.name} ${stars(x.ab[L.week])}</option>`).join('')}</select>
    <select id="selS">${r.spots.filter(s => !s.boat || gear.boat).map(s => `<option value="${s.id}" ${s.id === L.spotId ? 'selected' : ''}>${s.name}</option>`).join('')}</select></div>`
    : `<div><b>${L.mode === 'coop' ? 'Co-op' : 'Competitive'}</b> · ${r.name}, ${r.spots.find(s => s.id === L.spotId).name}</div>`;
  show('lobby', `<div class="veil"><div class="card" style="width:44em"><div class="head"><button data-a="leave">Leave</button><h2>Room ${esc(L.code)}</h2><span class="gold">${WEEKS[L.week]}</span></div>
    <div class="row"><div class="link">${esc(link)}</div><button data-a="share" data-link="${esc(link)}">Copy link</button></div>
    <div class="list" style="margin:.8em 0">${players}</div>${ctl}
    <p class="dim" style="margin:.6em 0">${L.mode === 'coop' ? 'Same blind, shared limit. One calls, one runs the string, one watches the sky. The blind uses the best gear anybody brought.' : 'Same water, different spots, same birds. If they are working someone else, they are not working you. Most points at last light wins.'}</p>
    <div class="row" style="justify-content:flex-end">${host ? `<button class="primary" data-a="startRoom">${L.players.length > 1 ? 'Start the hunt' : 'Start (waiting on friends)'}</button>` : '<small>Waiting on the host to start.</small>'}</div></div></div>`);
}

// ---------- actions ----------
const actions = {
  title() { titleScreen(); }, gear() { keepName(); gearScreen(); }, guide() { keepName(); guideScreen(); },
  story() { keepName(); if (!regionOpen(profile, G.sel)) G.sel = START_REGION; mapScreen(); },
  region(d) { G.sel = d.id; G.selSpot = 'pothole'; mapScreen(); },
  spot(d) { G.selSpot = d.id; mapScreen(); },
  go() { startSolo(); },
  camp() { keepDog(); G.sim = null; G.view = null; mapScreen(); },
  async friends() { keepName(); const net = await connect(); if (!net) return; show('friends', `<div class="veil"><div class="card" style="width:34em"><div class="head"><button data-a="leave">Back</button><h2>Hunt with friends</h2></div><div class="list"><button class="primary" data-a="create">Start a room</button><div class="row"><input id="code" maxlength="4" placeholder="CODE" style="width:6em;text-transform:uppercase"><button data-a="join">Join with a code</button></div></div><p class="dim" style="margin-top:.8em">Start a room and text the link. Two to four hunters, phone or laptop.</p></div></div>`); },
  create() { G.net.create(myName()); },
  join() { const c = ($('#code').value || '').toUpperCase(); if (c.length === 4) G.net.join(c, myName()); },
  async joinLink() { keepName(); const net = await connect(); if (net) net.join(roomParam, myName()); },
  leave() { if (G.net) G.net.close(); G.net = null; G.role = 'solo'; G.sim = null; G.view = null; G.lobby = null; titleScreen(); },
  mode(d) { G.lobby.mode = d.id; castLobby(); },
  share(d) { if (navigator.share && TOUCH) navigator.share({ title: 'First Light', text: 'Get in the blind.', url: d.link }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(d.link).then(() => { const b = ui.querySelector('[data-a=share]'); if (b) b.textContent = 'Copied'; }); },
  startRoom() {
    const L = G.lobby, scene = { region: L.region, spotId: L.spotId, type: REGIONS[L.region].spots[0].scene };
    G.sim = new Sim({ seed: Math.random() * 2 ** 32 >>> 0, region: L.region, spotId: L.spotId, week: L.week, mode: L.mode, players: L.players.map(p => ({ id: p.id, name: p.name, gear: p.gear })) });
    G.sim.setupT = 52; G.simHold = false; G.simLast = performance.now();
    G.net.toAll({ k: 'start', scene }); beginWalkIn(scene);
  },
  relobby() { keepDog(); G.sim = null; G.view = null; G.lobby.week = profile.week; castLobby(); lobbyScreen(); },
};
ui.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { initAudio(); actions[b.dataset.a](b.dataset); } });
ui.addEventListener('change', e => {
  if (G.role !== 'host' || !G.lobby) return;
  if (e.target.id === 'selR') { G.lobby.region = e.target.value; G.lobby.spotId = 'pothole'; castLobby(); }
  if (e.target.id === 'selS') { G.lobby.spotId = e.target.value; castLobby(); }
});

const game = {
  fire() { const v = G.view; if (v && v.phase === 'hunt') sendInput({ type: 'shoot', x: G.aim.x, y: G.aim.y }); },
  hail() { sendInput({ type: 'call', kind: 'hail' }); }, feed() { sendInput({ type: 'call', kind: 'feed' }); }, whistle() { sendInput({ type: 'call', kind: 'whistle' }); },
  jerk() { sendInput({ type: 'jerk' }); }, reload() { sendInput({ type: 'reload' }); }, pickup() { sendInput({ type: 'pickup' }); },
  preset(d) { G.drag = null; sendInput({ type: 'preset', kind: d.kind }); }, ready() { sendInput({ type: 'ready' }); },
};

// ---------- pointer and keys ----------
const toV = e => { const r = stage.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / scale, 0, W), y: clamp((e.clientY - r.top) / scale, 0, H) }; };
let aimPtr = null;
stage.addEventListener('pointerdown', e => {
  initAudio();
  const gb = e.target.closest('[data-g]');
  if (gb) { e.preventDefault(); if (!gb.disabled) game[gb.dataset.g](gb.dataset); return; }
  if (e.target.closest('button,input,select,.card')) return;
  if (screen === 'walkin') { if (G.role === 'solo' || G.wk > 0.2) G.wk = Math.max(G.wk, 0.93); return; }
  if (screen !== 'play' || !G.view) return;
  e.preventDefault();
  const p = toV(e), v = G.view;
  if (v.phase === 'setup') {
    let best = -1, bd = 70;
    v.site.decoys.forEach((d, i) => { const dist = Math.hypot(d.x - p.x, (d.y - 10 - p.y) * 1.6); if (dist < bd) { bd = dist; best = i; } });
    if (best >= 0) { G.drag = best; G.decoys = v.site.decoys.map(d => ({ ...d })); aimPtr = e.pointerId; stage.setPointerCapture(e.pointerId); }
    return;
  }
  if (e.pointerType === 'mouse') { G.aim = p; game.fire(); return; }
  aimPtr = e.pointerId; G.touch = { x: p.x, y: p.y, sx: p.x, sy: p.y, t: performance.now(), moved: 0 };
});
stage.addEventListener('pointermove', e => {
  if (screen !== 'play' || !G.view) return;
  const p = toV(e);
  if (G.view.phase === 'setup') {
    if (G.drag !== null && e.pointerId === aimPtr) { G.decoys[G.drag] = { x: p.x, y: p.y + 10 }; const now = performance.now(); if (now - G.lastAim > 50) { G.lastAim = now; sendInput({ type: 'decoys', list: G.decoys }); } }
    return;
  }
  if (e.pointerType === 'mouse') { G.aim = p; return; }
  if (e.pointerId === aimPtr && G.touch) {
    const t = G.touch, dx = p.x - t.x, dy = p.y - t.y; t.x = p.x; t.y = p.y; t.moved += Math.abs(dx) + Math.abs(dy);
    G.aim = { x: clamp(G.aim.x + dx * 1.5, 0, W), y: clamp(G.aim.y + dy * 1.5, 0, 800) };
  }
});
const up = e => {
  if (e.pointerId !== aimPtr) return; aimPtr = null;
  if (G.drag !== null) { sendInput({ type: 'decoys', list: G.decoys }); G.drag = null; return; }
  const t = G.touch; G.touch = null;
  if (t && t.moved < 14 && performance.now() - t.t < 300) G.aim = { x: t.sx, y: Math.min(t.sy, 800) }; // a tap puts the bead right there
};
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
stage.addEventListener('contextmenu', e => e.preventDefault());
const KEYS = { KeyQ: 'hail', Digit1: 'hail', KeyW: 'feed', Digit2: 'feed', KeyE: 'whistle', Digit3: 'whistle', Space: 'jerk', KeyR: 'reload', KeyF: 'pickup' };
addEventListener('keydown', e => {
  if (screen !== 'play' || !G.view || e.repeat || e.target.tagName === 'INPUT') return;
  if (G.view.phase === 'setup') { if (e.code === 'Enter') game.ready(); return; }
  const a = KEYS[e.code]; if (a) { e.preventDefault(); initAudio(); game[a](); }
});

// ---------- HUD ----------
let cache = {};
function set(id, text) { if (cache[id] !== text) { cache[id] = text; const el = document.getElementById(id); if (el) el.textContent = text; } }
function cls(id, name, on) { const k = id + '.' + name; if (cache[k] !== on) { cache[k] = on; const el = document.getElementById(id); if (el) el.classList.toggle(name, on); } }
function toast(text, red) { const el = $('#toast'); if (!el) return; el.textContent = text; el.classList.toggle('red', !!red); G.toastT = time + 2.8; }
function big(text) { const el = $('#big'); if (el) { el.textContent = text; G.bigT = time + 1.3; } }
const clock = u => { const m = 390 + Math.round(u * 660 / 5) * 5, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };

function handleEvent(e, v) {
  const mine = e.p === v.me, add = o => G.fx.push({ t0: time, ...o });
  switch (e.k) {
    case 'shot': sfx.shot(mine ? 1 : 0.55); if (mine) { add({ k: 'flash' }); G.recoil = 1; sfx.pump(); } break;
    case 'hit': add({ k: 'hit', x: e.x, y: e.y, s: e.s }); break;
    case 'miss': add({ k: 'miss', x: e.x, y: e.y }); break;
    case 'splash': add({ k: 'splash', x: e.x, y: e.y, s: e.s }); sfx.splash(); break;
    case 'ripple': add({ k: 'ripple', big: e.big }); e.big ? sfx.splash() : sfx.water(); break;
    case 'call': sfx[e.kind](); break;
    case 'bag': {
      const col = { rare: '#ffd166', big: '#9be28a', good: '#f3efe4', junk: '#9aa3ad' }[e.tier];
      add({ k: 'text', x: clamp(e.x, 160, W - 160), y: Math.min(e.y, 760), text: `+${e.pts} ${e.name}`, color: col, big: e.tier === 'rare' || e.tier === 'big' });
      sfx.bag(e.tier); if (e.band) { big('BANDED!'); sfx.band(); } break;
    }
    case 'msg': toast(e.text); break;
    case 'pen': toast(e.text, true); break;
    case 'farshot': sfx.far(); break;
    case 'take': big("TAKE 'EM!"); break;
    case 'reloaded': if (mine) sfx.click(); break;
    case 'dog': if (v.dog) toast(`${v.dog.name} is on it.`); break;
    case 'wade': if (mine) toast('Wading out to pick up.'); break;
    case 'start': toast('Shooting light. Good luck.'); break;
  }
}

function updateHud(v) {
  const me = myP(); if (!me) return;
  const setup = v.phase === 'setup', hunt = v.phase === 'hunt';
  stage.classList.toggle('hunting', hunt && !TOUCH);
  cls('setup', 'hide', !setup); cls('padL', 'hide', !hunt); cls('padR', 'hide', !hunt);
  if (setup) {
    const q = v.site.q, rate = q < 0.45 ? 'poor' : q < 0.65 ? 'fair' : q < 0.9 ? 'good' : 'deadly';
    set('sq', `Spread: ${rate} · ${v.site.decoys.length} decoys · wind ${v.wind} mph${v.setupT >= 0 ? ` · ${v.setupT}s` : ''}`);
    set('bReady', me.ready ? 'Waiting on the others' : 'Settle in');
    set('clock', 'Before first light');
  } else set('clock', clock(v.t / v.dur));
  set('wind', `Wind ${v.wind} mph`);
  set('bag', `${v.site.bagged ? v.site.bagged + ' in the bag · ' : ''}${v.site.count} / ${v.site.limit} ducks`);
  set('score', `${me.score} pts`);
  const sh = document.querySelectorAll('#shells i'); sh.forEach((el, i) => el.classList.toggle('on', i < me.shells));
  cls('shells', 'reloading', me.reload >= 0);
  cls('bFeed', 'glow', v.hint.feed); cls('bWh', 'hide', !v.site.gear.whistle);
  const nd = v.site.downed.length; cls('bPick', 'hide', !!v.site.gear.dog || !nd || me.wade >= 0);
  if (v.players.length > 1) set('board', [...v.players].sort((a, b) => b.score - a.score).map(p => `${p.name}  ${p.score}`).join('   ·   ')); else set('board', '');
  if (time > G.toastT) set2('toast'); if (time > G.bigT) set2('big');
  let tip = '';
  if (hunt && G.role === 'solo' && profile.hunts < 3) {
    if (me.wade >= 0) tip = '';
    else if (v.birds.some(b => b.m === 'cup' || b.m === 'sit')) tip = TOUCH ? 'Wings cupped. Drag to aim, hit FIRE.' : 'Wings cupped. Put the bead on one and click.';
    else if (v.hint.working) tip = v.hint.feed ? 'Tail feathers: hit the FEED call now.' : 'Let them work. A light pull on the JERK string helps. Stay off the call while they look at you.';
    else if (v.birds.length) tip = 'Birds! Hit the HAIL call once or twice to turn them.';
    else if (nd && !v.site.gear.dog) tip = 'No dog yet. PICK UP your birds while the sky is empty.';
    else tip = 'Watch the sky.';
  }
  set('tip', tip);
}
function set2(id) { const el = document.getElementById(id); if (el && el.textContent) el.textContent = ''; }

// ---------- frame ----------
const attractSim = new Sim({ seed: 11, region: START_REGION, spotId: 'pothole', week: 6, mode: 'solo', players: [{ id: 'x', name: '', gear: { decoys: 12 } }] });
const attract = { ...attractSim.view('x'), phase: 'hunt', t: 22, players: [] };
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; time = now / 1000;
  G.recoil = Math.max(0, G.recoil - dt * 5);
  G.fx = G.fx.filter(f => time - f.t0 < 2.5);
  if (screen === 'walkin') {
    G.wk += dt / 7;
    drawWalkIn(ctx, Math.min(1, G.wk), G.scene.type, G.scene.region + G.scene.spotId, time);
    if (G.wk >= 1) enterPlay();
  } else if (screen === 'play' && G.view) {
    const v = G.view;
    if (v.phase === 'done' && v.results) { resultsScreen(v.results); }
    else {
      for (const e of v.events) if (e.n > G.lastEv) { G.lastEv = e.n; handleEvent(e, v); }
      if (G.drag !== null && G.decoys) v.site.decoys = G.decoys;
      updateHud(v);
      if (v.phase === 'hunt' && now - G.lastAim > 100) { G.lastAim = now; if (v.players.length > 1) sendInput({ type: 'aim', x: G.aim.x, y: G.aim.y }); }
      drawScene(ctx, v, { time, dt, aim: G.aim, showAim: true, recoil: G.recoil, fx: G.fx, smooth: G.role === 'client' ? G.smooth : null, drag: G.drag });
      if (G.role === 'client') for (const [id, m] of G.smooth) if (time - m.seen > 1) G.smooth.delete(id);
    }
  } else {
    drawScene(ctx, attract, { time, dt, aim: G.aim, showAim: false, recoil: 0, fx: [], smooth: null, drag: null });
  }
  requestAnimationFrame(frame);
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
titleScreen();
requestAnimationFrame(frame);
window.__game = G; // handy for debugging in the console
