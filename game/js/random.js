// random.js — deterministic seeded noise and random helpers.
// Everything in the world comes from one seed, so ?seed=N always rebuilds the same rift.

/** Mix a number into a well-distributed 32-bit integer (xorshift-ish avalanche). */
export function hash32(n) {
  n = n | 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

/** Hash three integer coordinates plus a seed to [0, 1). */
export function hash3(x, y, z, seed) {
  let h = seed | 0;
  h = Math.imul(h ^ (x | 0), 0x27d4eb2d);
  h = Math.imul(h ^ (y | 0), 0x165667b1);
  h = Math.imul(h ^ (z | 0), 0x9e3779b1);
  return hash32(h) / 4294967296;
}

/** Hash two integer coordinates plus a seed to [0, 1). */
export function hash2(x, z, seed) {
  let h = seed | 0;
  h = Math.imul(h ^ (x | 0), 0x27d4eb2d);
  h = Math.imul(h ^ (z | 0), 0x165667b1);
  return hash32(h) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth 2D value noise in [0, 1). */
export function valueNoise2(x, z, seed) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const tx = smooth(x - xi);
  const tz = smooth(z - zi);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  const top = a + (b - a) * tx;
  const bottom = c + (d - c) * tx;
  return top + (bottom - top) * tz;
}

/** Fractal value noise in [0, 1). */
export function fbm2(x, z, seed, octaves = 4, lacunarity = 2.03, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2(x * freq, z * freq, seed + i * 1013) * amp;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

/** A small, fast, seedable PRNG (mulberry32) for object scatter and gameplay rolls. */
export class Rng {
  constructor(seed) {
    this.state = hash32(seed || 1);
  }

  /** Float in [0, 1). */
  next() {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [0, n). */
  int(n) {
    return Math.floor(this.next() * n);
  }

  /** Integer in [a, b], inclusive. */
  range(a, b) {
    return a + this.int(b - a + 1);
  }

  /** One element of a list. */
  pick(list) {
    return list[this.int(list.length)];
  }
}

/** Turn a URL seed (number or word) into a stable 32-bit integer. */
export function seedFromString(text) {
  if (/^-?\d+$/.test(text)) return Number(text) | 0;
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}
