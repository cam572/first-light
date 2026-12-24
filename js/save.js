// The player's story progress lives in this browser's localStorage.
import { UNLOCKS, REGIONS, SPECIES, BAG_LIMIT, tierOf } from './data.js';
const KEY = 'firstlight.profile.v1';
const fresh = () => ({ name: '', week: 0, season: 1, birds: 0, points: 0, hunts: 0, best: 0, unlocked: {}, challenges: {}, species: {}, dogName: '' });

export function loadProfile() {
  let p = fresh();
  try { Object.assign(p, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
  if (new URLSearchParams(location.search).has('unlockall')) { for (const u of UNLOCKS) p.unlocked[u.id] = 1; p.birds = Math.max(p.birds, 99); p.testing = 1; }
  return p;
}
export function saveProfile(p) { if (p.testing) return; try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
export function resetProfile() { try { localStorage.removeItem(KEY); } catch {} }

export function regionOpen(p, id) {
  const r = REGIONS[id];
  if (r.travel) return !!p.unlocked[id === 'canada' ? 'canada' : 'mexico'];
  return p.birds >= (r.need || 0);
}
export function regionLockText(id) {
  const r = REGIONS[id];
  return r.travel ? 'Needs the dog, the boat and a trip earned' : `${r.need} birds to open`;
}

// Fold one hunt into the profile. bag = this player's birds; teamLimit = the blind limited out.
export function applyHunt(p, bag, score, { story, teamLimit }) {
  const ducks = bag.filter(b => !SPECIES[b.sp].coot), newCh = [], newUn = [];
  p.hunts++; p.birds += ducks.length; p.points += Math.max(0, score); p.best = Math.max(p.best, score);
  for (const b of bag) p.species[b.sp] = (p.species[b.sp] || 0) + 1;
  const done = {
    limit: teamLimit || ducks.length >= BAG_LIMIT,
    mallards: bag.filter(b => b.sp === 'mallard').length >= 4,
    pintail: bag.some(b => b.sp === 'pintail' && b.sex === 0),
    band: bag.some(b => b.band),
    rare: bag.some(b => tierOf(b.sp, b.sex) === 'rare'),
  };
  for (const k in done) if (done[k] && !p.challenges[k]) { p.challenges[k] = 1; newCh.push(k); }
  for (let again = true; again;) {
    again = false;
    for (const u of UNLOCKS) {
      if (p.unlocked[u.id]) continue;
      if ((u.birds || 0) <= p.birds && (!u.ch || p.challenges[u.ch]) && (u.needs || []).every(n => p.unlocked[n])) { p.unlocked[u.id] = 1; newUn.push(u.id); again = true; }
    }
  }
  const before = p.birds - ducks.length, newRegions = Object.keys(REGIONS).filter(id => REGIONS[id].need && before < REGIONS[id].need && p.birds >= REGIONS[id].need);
  if (story) { p.week++; if (p.week > 11) { p.week = 0; p.season++; } }
  saveProfile(p);
  return { newCh, newUn, newRegions };
}
