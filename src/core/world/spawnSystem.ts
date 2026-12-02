import { SeededRandom } from '../math/random';

export type SpawnableEnemyKind = 'zombie_basic' | 'zombie_brute' | 'goblin' | 'skeleton_archer';
export type SpawnableRarity = 'normal' | 'magic' | 'rare' | 'boss';

export interface SpawnPoolEntry {
  kind: SpawnableEnemyKind;
  weight: number;
  rarity?: SpawnableRarity;
}

export interface SpawnZoneConfig {
  id: string;
  x: number;
  z: number;
  spreadRadius: number;
  minCount: number;
  maxCount: number;
  zoneLevel: number;
  aggroRange: number;
  leashRange: number;
  pool: readonly SpawnPoolEntry[];
}

export interface ResolvedEnemySpawnInstruction {
  zoneId: string;
  kind: SpawnableEnemyKind;
  rarity: SpawnableRarity;
  level: number;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  aggroRange: number;
  leashRange: number;
}

export const DEFAULT_SPAWN_AGGRO_RANGE = 10.0;
export const DEFAULT_SPAWN_LEASH_RANGE = 25.0;
export const MIN_SPAWN_ZONE_SPACING = 20.0;

/**
 * Validates that all universal SpawnZone points respect the minimum spacing threshold (~20m)
 * so packs do not stack unfairly on top of each other.
 */
export function validateSpawnZonesSpacing(
  zones: readonly SpawnZoneConfig[],
  minSpacing = MIN_SPAWN_ZONE_SPACING
): { valid: boolean; minObservedDist: number } {
  let minObserved = Infinity;
  for (let i = 0; i < zones.length; i++) {
    for (let j = i + 1; j < zones.length; j++) {
      const a = zones[i]!;
      const b = zones[j]!;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < minObserved) minObserved = d;
    }
  }
  return {
    valid: zones.length <= 1 || minObserved >= minSpacing - 1e-4,
    minObservedDist: zones.length <= 1 ? Infinity : minObserved,
  };
}

function pickFromPool(pool: readonly SpawnPoolEntry[], rng: SeededRandom): SpawnPoolEntry {
  let totalW = 0;
  for (const e of pool) totalW += Math.max(0, e.weight);
  if (totalW <= 0) return pool[0]!;
  let roll = rng.next() * totalW;
  for (const e of pool) {
    roll -= Math.max(0, e.weight);
    if (roll <= 0) return e;
  }
  return pool[pool.length - 1]!;
}

/**
 * Data-driven encounter generator: turns declarative SpawnZoneConfig[] into deterministic
 * enemy spawn instructions with home coordinates, aggro (~10m), and leash (~25m).
 */
export function buildSpawnInstructionsFromZones(
  zones: readonly SpawnZoneConfig[],
  rng: SeededRandom
): ResolvedEnemySpawnInstruction[] {
  const out: ResolvedEnemySpawnInstruction[] = [];
  for (const z of zones) {
    const count =
      z.maxCount <= z.minCount
        ? z.minCount
        : Math.floor(rng.range(z.minCount, z.maxCount + 0.999));

    for (let i = 0; i < count; i++) {
      const picked = pickFromPool(z.pool, rng);
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + rng.range(-0.35, 0.35);
      const dist = count === 1 ? 0 : rng.range(0.35 * z.spreadRadius, z.spreadRadius);
      const sx = z.x + Math.cos(angle) * dist;
      const sz = z.z + Math.sin(angle) * dist;
      out.push({
        zoneId: z.id,
        kind: picked.kind,
        rarity: picked.rarity ?? 'normal',
        level: Math.max(1, z.zoneLevel),
        x: sx,
        z: sz,
        homeX: sx,
        homeZ: sz,
        aggroRange: z.aggroRange,
        leashRange: z.leashRange,
      });
    }
  }
  return out;
}

/**
 * Checks whether an enemy has exceeded its leash distance from its spawn home.
 */
export function isEnemyBeyondLeash(
  x: number,
  z: number,
  homeX: number,
  homeZ: number,
  leashRange: number
): boolean {
  if (leashRange <= 0) return false;
  const dx = x - homeX;
  const dz = z - homeZ;
  return dx * dx + dz * dz > leashRange * leashRange;
}
