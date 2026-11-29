/**
 * Deterministic hashing & PRNG (Mulberry32 + FNV-1a string hash)
 * Enables an infinite, consistent universe from any coordinate seed.
 */
export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function hashInts(a: number, b: number, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export class SeededRNG {
  private state: number;

  constructor(seed: number | string) {
    this.state = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    if (this.state === 0) this.state = 0x9e3779b9;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  chance(prob: number): boolean {
    return this.next() < prob;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  weightedPick<T>(items: readonly { item: T; weight: number }[]): T {
    let total = 0;
    for (const entry of items) total += entry.weight;
    let r = this.next() * total;
    for (const entry of items) {
      r -= entry.weight;
      if (r <= 0) return entry.item;
    }
    return items[items.length - 1].item;
  }
}

const SYLLABLES_A = [
  'Aet', 'Vey', 'Sol', 'Kyr', 'Zel', 'Ori', 'Nyx', 'Thal', 'Cael', 'Vyr',
  'Ery', 'Lyr', 'Xan', 'Oph', 'Ser', 'Val', 'Drak', 'Is', 'Ar', 'Umb',
  'Kael', 'Mire', 'Astr', 'Ceph', 'Taur', 'Hesp', 'Vesper', 'Alch', 'Nere', 'Syr'
];

const SYLLABLES_B = [
  'ar', 'en', 'is', 'on', 'ul', 'ae', 'or', 'ix', 'el', 'an',
  'os', 'yr', 'ia', 'um', 'eth', 'ir', 'al', 'ev', 'ov', 'in'
];

const SYLLABLES_C = [
  'is', 'a', 'os', 'um', 'on', 'ea', 'ix', 'or', 'us', 'an', 'ion', 'aris', 'eth', 'en'
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const SECTOR_PREFIXES = [
  'Veil of', 'Reach of', 'Expanse of', 'Drift of', 'Crown of', 'Abyss of', 'Halo of', 'Rift of'
];

const SECTOR_NOUNS = [
  'Erebus', 'Cassiopeia', 'Vespera', 'Aetherion', 'Lyra', 'the Silent Choir',
  'Ophiuchus', 'Cygnus', 'Hyperion', 'Nyx', 'the Pale Loom', 'Solstice'
];

export function generateStarName(rng: SeededRNG): string {
  const style = rng.next();
  const base =
    rng.pick(SYLLABLES_A) +
    (rng.chance(0.65) ? rng.pick(SYLLABLES_B) : '') +
    rng.pick(SYLLABLES_C);

  if (style < 0.45) {
    return base.toUpperCase();
  } else if (style < 0.78) {
    const suffix = rng.pick(['PRIME', 'MAJORIS', 'MINORIS', 'APEX', 'ULTIMA', 'VEX', 'NEXUS', 'DEEP']);
    return `${base.toUpperCase()} ${suffix}`;
  } else {
    const code = `${rng.pick(['AX', 'VX', 'HD', 'NG', 'AE', 'ZL'])}-${rng.int(104, 989)}`;
    return `${base.toUpperCase()} ${code}`;
  }
}

export function generatePlanetName(starName: string, index: number, rng: SeededRNG): string {
  if (rng.chance(0.55)) {
    const shortStar = starName.split(' ')[0];
    return `${shortStar} ${ROMAN[index] ?? String(index + 1)}`;
  }
  const unique = rng.pick(SYLLABLES_A) + rng.pick(SYLLABLES_B) + rng.pick(SYLLABLES_C);
  return unique.toUpperCase();
}

export function generateSectorName(rng: SeededRNG): string {
  return `${rng.pick(SECTOR_PREFIXES)} ${rng.pick(SECTOR_NOUNS)}`;
}

export function rgbToHex(rgb: [number, number, number]): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * 255)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * 255)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * 255)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
