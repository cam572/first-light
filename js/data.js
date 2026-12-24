// Game data: species, regions, spots, unlocks, challenges. Tuning lives here.
export const W = 1600, H = 900, HORIZON = 470, WATER_BOT = 820;
export const HUNT_SECONDS = 270, BAG_LIMIT = 6, BAND_BONUS = 250, OVER_LIMIT_PENALTY = 100;

// colors: [head, chest, body, wing, bill], flags: ring tail crown cheek crest spoon
const sp = (name, pd, ph, size, flock, wary, bias, d, h, x = {}) =>
  ({ name, pts: [pd, ph], size, flock, wary, bias, d, h: h || d, ...x });
const HEN = [['#9a7b55', '#8a6a45', '#8a6a45', '#6b5236', '#d98032'], ''];

export const SPECIES = {
  mallard: sp('Mallard', 100, 50, 1, [2, 6], 0.02, 0.6,
    [['#1f6b3a', '#5b3320', '#b9b4a8', '#7d7a72', '#e2c044'], 'ring'], HEN,
    { limit: 4, henLimit: 2, names: ['Greenhead', 'Hen mallard'] }),
  pintail: sp('Pintail', 90, 20, 1, [2, 5], 0.1, 0,
    [['#5a3a22', '#f2f0e8', '#a9a9a4', '#77777a', '#4a5a6a'], 'tail'],
    [['#a88a63', '#98794f', '#98794f', '#75603f', '#4a5a6a'], ''],
    { limit: 1, rare: [1, 0], names: ['Pintail drake', 'Pintail hen'] }),
  canvasback: sp('Canvasback', 80, 80, 1.05, [1, 3], 0.08, 0.5,
    [['#8b2f1d', '#1c1c1c', '#ecebe4', '#c9c8c0', '#1a1a1a'], ''],
    [['#a08566', '#7a6248', '#b3aea2', '#8d897f', '#1a1a1a'], ''],
    { limit: 2, rare: [1, 1] }),
  wood: sp('Wood duck', 50, 50, 0.85, [2, 4], 0.05, -0.2,
    [['#1d4d3a', '#7a2f2a', '#c9a45c', '#2b3a55', '#c8402e'], 'crest cheek'],
    [['#7d776c', '#8a7a62', '#8a7a62', '#4d5560', '#555555'], 'cheek'],
    { limit: 3, rare: [1, 1] }),
  gadwall: sp('Gadwall', 20, 15, 0.95, [2, 6], 0, 0.2,
    [['#8a7f70', '#6f6a62', '#8e8a84', '#5c5852', '#2a2a2a'], ''], null),
  gwteal: sp('Green-winged teal', 20, 15, 0.68, [4, 9], -0.08, 0,
    [['#8b4a26', '#c9b79a', '#9a9a98', '#6e6e6c', '#2a2a2a'], ''],
    [['#8f7654', '#85694a', '#85694a', '#64503a', '#2a2a2a'], '']),
  bwteal: sp('Blue-winged teal', 20, 15, 0.7, [4, 9], -0.08, -0.9,
    [['#4d5f7a', '#b08a5a', '#a07a4c', '#7fa3c7', '#1a1a1a'], 'cheek'],
    [['#8f7654', '#85694a', '#85694a', '#7fa3c7', '#2a2a2a'], '']),
  wigeon: sp('Wigeon', 20, 15, 0.9, [2, 6], 0.02, 0.1,
    [['#3d6b4a', '#b98a7a', '#b98a7a', '#e8e6de', '#9fb4c7'], 'crown'],
    [['#8a8378', '#a07a5e', '#a07a5e', '#7a6a58', '#9fb4c7'], '']),
  cinnamon: sp('Cinnamon teal', 20, 15, 0.7, [2, 5], 0, 0,
    [['#a3401f', '#a3401f', '#9c3d1e', '#7fa3c7', '#1a1a1a'], ''],
    [['#8f7654', '#85694a', '#85694a', '#7fa3c7', '#2a2a2a'], '']),
  mottled: sp('Mottled duck', 20, 20, 1, [2, 3], 0.05, 0,
    [['#a88a63', '#5e4630', '#5e4630', '#463424', '#d9c044'], ''], null),
  redhead: sp('Redhead', 20, 15, 0.95, [2, 6], 0, 0.3,
    [['#a03a22', '#1c1c1c', '#9a9a98', '#77777a', '#8fa6bf'], ''],
    [['#8a6a4c', '#7a5e44', '#7a5e44', '#5e4a36', '#6f7f8f'], '']),
  whistler: sp('Whistling duck', 15, 15, 0.95, [3, 8], -0.05, 0,
    [['#b9b0a2', '#8a5a34', '#2a2420', '#e8e6de', '#e0607a'], ''], null),
  shoveler: sp('Shoveler', 10, 10, 0.9, [2, 6], -0.1, 0,
    [['#1f5a3a', '#f0eee6', '#8f4a26', '#7fa3c7', '#1a1a1a'], 'spoon'],
    [['#9a7b55', '#8a6a45', '#8a6a45', '#7fa3c7', '#c98032'], 'spoon'], { names: ['Spoonbill', 'Spoonbill hen'] }),
  scaup: sp('Bluebill', 1, 1, 0.8, [3, 8], -0.15, 0.3,
    [['#1c1f2a', '#1c1c1c', '#e6e6e0', '#8a8a88', '#8fb0d0'], ''],
    [['#5e4630', '#6b5038', '#7a6248', '#5e4a36', '#7f95ad'], ''], { junk: 1 }),
  bufflehead: sp('Bufflehead', 1, 1, 0.6, [2, 6], -0.15, 0.3,
    [['#1c1f2a', '#f2f2ee', '#f2f2ee', '#1c1c1c', '#8a98a8'], 'cheek'],
    [['#4a4038', '#8a8378', '#8a8378', '#3a342e', '#6f6f6f'], 'cheek'], { junk: 1 }),
  coot: sp('Coot', 1, 1, 0.8, [3, 8], -0.3, 0,
    [['#16181a', '#26292c', '#2c3034', '#1c1f22', '#f4f1e6'], ''], null, { junk: 1, coot: 1 }),
};

export const tierOf = (s, sex) => {
  const d = SPECIES[s];
  return d.junk ? 'junk' : d.rare && d.rare[sex] ? 'rare' : d.pts[sex] >= 50 ? 'big' : 'good';
};
export const birdName = (s, sex) => {
  const d = SPECIES[s];
  return d.names ? d.names[sex] : d.h === d.d ? d.name : d.name + (sex ? ' hen' : ' drake');
};
export const WHISTLE_BIRDS = ['pintail', 'wigeon', 'gwteal', 'bwteal', 'cinnamon', 'whistler'];

// Spot kinds. birds = flock-rate multiplier, ease = how easily birds decoy, comp = other hunters.
const KIND = {
  pothole: { birds: 0.75, ease: 0.1, wind: [2, 7], comp: 0, blurb: 'Quiet. Fewer birds, easy to work.' },
  lake: { birds: 1.25, ease: 0, wind: [10, 20], comp: 0.75, blurb: 'More birds, more wind, more hunters.' },
  boat: { birds: 1.55, ease: 0.06, wind: [6, 14], comp: 0.15, boat: 1, blurb: 'Boat only. The best water.' },
};
const spots = (scene, a, b, c) => [
  { id: 'pothole', name: a, kind: 'pothole', scene, ...KIND.pothole },
  { id: 'lake', name: b, kind: 'lake', scene, ...KIND.lake },
  { id: 'boat', name: c, kind: 'boat', scene, ...KIND.boat },
];

// ab = abundance by week (12 weeks, early Oct to late Jan). mx/my = map position in percent.
export const REGIONS = {
  canada: { name: 'Canada', sub: 'Saskatchewan', mx: 40, my: 9, travel: 1,
    ab: [1, 1, .9, .7, .5, .3, .12, .05, .05, .05, .05, .05],
    spots: spots('prairie', 'Prairie slough', 'Barley-field lake', 'Big water island'),
    birds: { mallard: 40, pintail: 10, gadwall: 12, wigeon: 10, bwteal: 12, canvasback: 6, redhead: 5, scaup: 6, coot: 8, gwteal: 8, shoveler: 6 } },
  nd: { name: 'North Dakota', sub: 'Prairie potholes', mx: 47, my: 25, need: 30,
    ab: [1, 1, .9, .8, .6, .4, .2, .1, .05, .05, .05, .05],
    spots: spots('prairie', 'Prairie pothole', 'Big lake shoreline', 'Rocky point'),
    birds: { mallard: 30, gadwall: 20, bwteal: 20, pintail: 6, shoveler: 10, canvasback: 4, redhead: 6, scaup: 8, coot: 12, bufflehead: 4, wigeon: 8, gwteal: 8 } },
  ks: { name: 'Kansas', sub: 'Central flyway marsh', mx: 48, my: 47, need: 20,
    ab: [.3, .4, .5, .7, .9, 1, 1, .9, .7, .5, .4, .3],
    spots: spots('prairie', 'Farm pond', 'Marsh dike', 'Reservoir island'),
    birds: { mallard: 35, gwteal: 15, gadwall: 14, pintail: 6, wigeon: 8, shoveler: 8, redhead: 3, coot: 8, bwteal: 8, wood: 2, bufflehead: 3 } },
  ar: { name: 'Arkansas', sub: 'Flooded timber', mx: 63, my: 57, need: 12,
    ab: [.15, .2, .3, .4, .6, .75, .9, 1, 1, 1, .9, .8],
    spots: spots('timber', 'Beaver slough', 'Timber hole', 'River oxbow'),
    birds: { mallard: 50, gadwall: 15, wood: 6, gwteal: 12, pintail: 3, shoveler: 6, wigeon: 4, coot: 5, scaup: 5 } },
  tx: { name: 'Texas', sub: 'Coastal prairie', mx: 43, my: 71,
    ab: [.4, .4, .45, .5, .55, .65, .8, .9, 1, 1, 1, .9],
    spots: spots('marsh', 'Stock tank', 'Reservoir point', 'Bay island'),
    birds: { gadwall: 18, gwteal: 16, bwteal: 12, pintail: 8, wigeon: 12, shoveler: 12, redhead: 10, mottled: 4, whistler: 4, scaup: 8, coot: 14, mallard: 8, canvasback: 2, bufflehead: 4 } },
  la: { name: 'Louisiana', sub: 'Coastal marsh', mx: 64, my: 73, need: 5,
    ab: [.4, .4, .4, .45, .55, .65, .8, .9, 1, 1, 1, .95],
    spots: spots('marsh', 'Rice-field pond', 'Cypress lake point', 'Marsh island'),
    birds: { gadwall: 22, gwteal: 18, bwteal: 14, mallard: 10, pintail: 5, shoveler: 12, mottled: 6, wood: 6, scaup: 10, coot: 16, wigeon: 6, canvasback: 3, whistler: 3 } },
  mx: { name: 'Mexico', sub: 'Laguna country', mx: 38, my: 92, travel: 1,
    ab: [.1, .15, .2, .3, .4, .5, .7, .8, .9, 1, 1, 1],
    spots: spots('marsh', 'Mangrove lagoon', 'Presa shoreline', 'Laguna flats'),
    birds: { pintail: 14, bwteal: 16, gwteal: 14, cinnamon: 6, shoveler: 14, wigeon: 10, whistler: 10, redhead: 8, gadwall: 8, coot: 12, scaup: 6 } },
};
export const START_REGION = 'tx';

export const WEEKS = ['Early Oct', 'Mid Oct', 'Late Oct', 'Early Nov', 'Mid Nov', 'Late Nov',
  'Early Dec', 'Mid Dec', 'Late Dec', 'Early Jan', 'Mid Jan', 'Late Jan'];

export function speciesWeights(regionId, spot, week) {
  const out = {};
  for (const [id, w] of Object.entries(REGIONS[regionId].birds)) {
    const d = SPECIES[id];
    let m = Math.max(0.1, 1 + d.bias * (week - 5.5) / 6);
    if (spot.kind === 'boat') m *= d.rare ? 2 : (id === 'redhead' ? 1.5 : 1);
    if (spot.kind === 'pothole') m *= id === 'wood' ? 1.6 : (d.junk && !d.coot) || id === 'canvasback' || id === 'redhead' ? 0.4 : 1;
    out[id] = w * m;
  }
  return out;
}

export const UNLOCKS = [
  { id: 'dozen', name: 'A dozen decoys', birds: 8, blurb: 'Twelve blocks. A bigger spread pulls more birds.' },
  { id: 'reed', name: 'Double-reed call', birds: 18, blurb: 'Your hail call reaches out farther.' },
  { id: 'blind', name: 'Brushed-in blind', ch: 'limit', blurb: 'Birds forgive a badly timed call.' },
  { id: 'whistle', name: 'Pintail whistle', birds: 30, blurb: 'Works pintails, teal and wigeon.' },
  { id: 'dog', name: 'The dog', birds: 40, ch: 'rare', blurb: 'No more wading out. The dog brings them back.' },
  { id: 'boat', name: 'Jon boat', birds: 60, blurb: 'Opens the far side, islands and better water.' },
  { id: 'spread', name: 'Two dozen spread', birds: 80, blurb: 'Twenty-four blocks.' },
  { id: 'canada', name: 'Trip to Canada', needs: ['dog', 'boat'], blurb: 'Early-season birds that have never seen a decoy.' },
  { id: 'mexico', name: 'Trip to Mexico', needs: ['dog', 'boat'], ch: 'mallards', blurb: 'Late-season pintails and cinnamon teal.' },
];
export const CHALLENGES = [
  { id: 'limit', name: 'Limit out', blurb: 'Take a full limit in one hunt.' },
  { id: 'mallards', name: 'Limit out on mallards', blurb: 'Four mallards in one hunt.' },
  { id: 'pintail', name: 'Shoot a pintail drake', blurb: 'One sprig.' },
  { id: 'band', name: 'Find a banded bird', blurb: 'Jewelry.' },
  { id: 'rare', name: 'Harvest a rare bird', blurb: 'Canvasback, wood duck or pintail drake.' },
];

export function gearOf(profile) {
  const u = profile.unlocked;
  return { decoys: u.spread ? 24 : u.dozen ? 12 : 6, reed: !!u.reed, whistle: !!u.whistle, dog: !!u.dog, blind: !!u.blind, boat: !!u.boat, dogName: profile.dogName || 'Gumbo' };
}
