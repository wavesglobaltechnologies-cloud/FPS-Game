export interface SeededRng {
  next: () => number;
  range: (min: number, max: number) => number;
  int: (min: number, maxInclusive: number) => number;
  pick: <T>(items: readonly T[]) => T;
  chance: (probability: number) => boolean;
}

/**
 * Normalizes any numeric seed using Murmur3 finalizer avalanche
 * so adjacent seeds (e.g., 1 vs 2) produce completely distinct layouts,
 * while identical seeds always produce the exact same sequence.
 */
function normalizeSeed(seed: number): number {
  let h = (Math.floor(Number.isFinite(seed) ? seed : 1) | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = h ^ (h >>> 16);
  return h >>> 0;
}

export function createSeededRandom(seed: number): SeededRng {
  let state = normalizeSeed(seed);
  if (state === 0) state = 0x6d2b79f5;

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + next() * (max - min);

  const int = (min: number, maxInclusive: number): number =>
    Math.floor(range(min, maxInclusive + 1));

  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)];

  const chance = (probability: number): boolean => next() < probability;

  return { next, range, int, pick, chance };
}
