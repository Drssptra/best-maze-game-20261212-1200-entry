// Seeded randomness: every hall of the Sunken Vault is reproducible from its seed,
// so a run can be replayed, raced and screenshot exactly the same way twice.

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class Rng {
  constructor(seed) {
    this.state = (typeof seed === 'string' ? hashSeed(seed) : seed >>> 0) || 0x9e3779b9;
  }
  next() {
    // mulberry32: tiny, fast, good enough for maze carving and loot placement.
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n) { return Math.floor(this.next() * n); }
  range(lo, hi) { return lo + this.int(hi - lo + 1); }
  chance(p) { return this.next() < p; }
  pick(list) { return list[this.int(list.length)]; }
  shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

export const WARDEN_NAMES = [
  'Morrow the Pale', 'Sister Vex', 'Old Brine', 'Captain Lumen', 'The Ninth Bell',
  'Widow Silt', 'Brother Coil', 'Madame Rook', 'The Drowned Abbot', 'Little Tempest',
  'Sergeant Gloom', 'Auntie Pressure', 'The Cartographer\'s Ghost', 'Baron Backwash',
];
export const WARDEN_TITLES = [
  'Keeper of the Third Stair', 'Collector of Lost Lanterns', 'Hears footsteps through stone',
  'Never sleeps, only drifts', 'Counts every wrong turn aloud', 'Guards the brass doors',
  'Smells lantern oil', 'Rings once for intruders', 'Patrols the flooded ring',
];
export const HALL_NAMES = [
  'I. The Drowned Antechamber',
  'II. The Gallery of Tides',
  'III. The Sunken Counting-House',
  'IV. The Choir Below the Waterline',
  'V. The Vault of the First Sun',
];
export const HALL_FLAVOUR = [
  'Ankle-deep water, brass doors, and something breathing in the dark.',
  'Tide-marks climb the walls. The wardens here know your name already.',
  'Ledgers of drowned gold. Every coin remembers its owner.',
  'The choir still sings, very quietly, through the flooded organ pipes.',
  'The last hall. The Sun Door is close enough to warm your face.',
];
