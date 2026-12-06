import { NavCollider } from '../navigation/navMeshSystem';
import { SeededRandom } from '../math/random';
import { Vec2 } from '../math/vec2';
import {
  DEFAULT_SPAWN_AGGRO_RANGE,
  DEFAULT_SPAWN_LEASH_RANGE,
  SpawnZoneConfig,
} from './spawnSystem';

export type WorldMode = 'sandbox' | 'act1_prologue' | 'village_hub';

export interface Act1FloraInstance {
  kind: 'pine' | 'dead_oak' | 'bush' | 'stump' | 'fallen_log' | 'dry_branch' | 'reed';
  x: number;
  z: number;
  scale: number;
  rotY: number;
  tiltZ: number;
}

export interface Act1RockInstance {
  kind: 'boulder' | 'moss_rock' | 'cliff_outcrop' | 'ruin_pillar' | 'ruin_wall' | 'gravestone';
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
}

export interface Act1CorpseProp {
  kind: 'peasant' | 'zombie_rift' | 'fallen_soldier';
  x: number;
  z: number;
  rotY: number;
  poseVariant: 0 | 1 | 2;
}

export interface Act1LightBeacon {
  kind: 'rift_crater' | 'sword_moonbeam' | 'campfire' | 'lantern_post' | 'gate_torch' | 'hub_torch';
  x: number;
  z: number;
  colorHex: string;
  intensity: number;
  distance: number;
}

export interface Act1LandmarkProp {
  kind: 'broken_cart' | 'signpost' | 'fence_segment' | 'bridge_post';
  x: number;
  z: number;
  rotY: number;
  scale: number;
}

export interface MapContourPolyline {
  kind: 'boundary' | 'road' | 'ruins' | 'village_wall' | 'river' | 'bridge';
  points: readonly Vec2[];
  closed?: boolean;
}

export type DestructiblePropKind = 'crate' | 'barrel' | 'urn';

export interface Act1DestructiblePlacement {
  id: string;
  kind: DestructiblePropKind;
  x: number;
  z: number;
  rotY: number;
  radius: number;
}

export interface Act1StaticLayout {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  riftCenter: Vec2;
  soldierCorpsePos: Vec2;
  prologueSwordPos: Vec2;
  prologueGateCollider: NavCollider;
  firstZombiePos: Vec2;
  bossArenaCenter: Vec2;
  bossArenaRadius: number;
  villageGatePos: Vec2;
  villageGateCollider: NavCollider;
  hubTransitionPos: Vec2;
  bruteBossSpawnPos: Vec2;
  bridgeCenter: Vec2;
  fordCenter: Vec2;
  colliders: NavCollider[];
  flora: Act1FloraInstance[];
  rocks: Act1RockInstance[];
  corpses: Act1CorpseProp[];
  beacons: Act1LightBeacon[];
  landmarks: Act1LandmarkProp[];
  destructibles: Act1DestructiblePlacement[];
  mapContours: MapContourPolyline[];
}

export const ACT1_BOUNDS = {
  minX: -82,
  maxX: 82,
  minZ: -86,
  maxZ: 82,
} as const;

// Key Story & Progression Coordinates across the Winding S-Curve Forest
export const ACT1_RIFT_POS: Vec2 = { x: -24.0, z: 62.0 };
export const ACT1_SOLDIER_POS: Vec2 = { x: -15.4, z: 54.4 };
export const ACT1_SWORD_POS: Vec2 = { x: -16.2, z: 55.3 };
export const ACT1_PROLOGUE_GATE_POS: Vec2 = { x: -12.6, z: 51.8 };
export const ACT1_FIRST_ZOMBIE_POS: Vec2 = { x: -2.0, z: 46.8 };

export const ACT1_BRIDGE_CENTER: Vec2 = { x: 32.0, z: 10.6 };
export const ACT1_FORD_CENTER: Vec2 = { x: -18.0, z: 10.2 };

export const ACT1_BOSS_ARENA_CENTER: Vec2 = { x: 0.0, z: -60.5 };
export const ACT1_BOSS_ARENA_RADIUS = 15.2;
export const ACT1_VILLAGE_GATE_POS: Vec2 = { x: 0.0, z: -76.2 };
export const ACT1_HUB_PORTAL_POS: Vec2 = { x: 0.0, z: -77.6 };
export const ACT1_BRUTE_SPAWN_POS: Vec2 = { x: 0.0, z: -72.0 };

// Kept for backward-compatible imports (Hub Waypoint lives inside separate Village Hub map)
export const ACT1_WAYPOINT_POS: Vec2 = { x: 0.0, z: 0.0 };

export const PROLOGUE_SWORD_GATE_ID = 'prologue_sword_gate';
export const VILLAGE_MAIN_GATE_ID = 'village_main_gate';

/**
 * Winding Main Dirt Road from South-West Rift Glade -> East Bridge -> North-West Bend -> Boss Forest Arena.
 */
export const ACT1_MAIN_ROAD_POINTS: readonly Vec2[] = [
  { x: -24, z: 61 },
  { x: -15, z: 54 },
  { x: -6, z: 48 },
  { x: 6, z: 42 },
  { x: 22, z: 34 },
  { x: 31, z: 22 },
  { x: 32, z: 11 }, // Wooden Bridge over Black Stream
  { x: 29, z: -2 },
  { x: 16, z: -13 },
  { x: 2, z: -18 },
  { x: -14, z: -21 },
  { x: -18, z: -33 },
  { x: -7, z: -42 },
  { x: 0, z: -48 }, // Forest throat into Boss Arena
  { x: 0, z: -61 }, // Boss Arena center
  { x: 0, z: -76 }, // Northern Gate -> Village Hub transition
];

/**
 * Secondary Winding Path: South Fork -> Rocky Ford -> Western Ruined Chapel -> rejoins Main Road.
 */
export const ACT1_WEST_RUINS_ROAD: readonly Vec2[] = [
  { x: -6, z: 48 },
  { x: -16, z: 34 },
  { x: -18, z: 22 },
  { x: -18, z: 10 }, // Rocky Shallow Ford
  { x: -24, z: -2 },
  { x: -38, z: -13 }, // Ruined Chapel Clearing
  { x: -22, z: -17 },
  { x: -14, z: -21 },
];

/**
 * Secondary Path: North of Bridge -> Eastern Old Graveyard & Upper Forest Pocket.
 */
export const ACT1_EAST_GRAVE_ROAD: readonly Vec2[] = [
  { x: 29, z: -2 },
  { x: 39, z: -8 },
  { x: 48, z: -14 }, // Old Graveyard Clearing
  { x: 36, z: -26 },
  { x: 21, z: -32 },
  { x: 6, z: -26 },
  { x: 2, z: -18 },
];

/**
 * Winding «Чёрный ручей» (Black Stream) river centerline cutting West -> East across the forest.
 */
export const ACT1_RIVER_POINTS: readonly Vec2[] = [
  { x: -102, z: -4 },
  { x: -72, z: -1 },
  { x: -44, z: 5 },
  { x: -18, z: 10.2 }, // Rocky Ford crossing
  { x: 6, z: 7.5 },
  { x: 32, z: 10.6 }, // Wooden Bridge crossing
  { x: 58, z: 16 },
  { x: 102, z: 24 },
];

export const ACT1_RIVER_HALF_WIDTH = 3.85;

/**
 * 10 Universal Level-1 Spawn Zones placed strictly inside walkable winding corridors & pockets (>= 21m apart).
 */
export const ACT1_SPAWN_ZONES: readonly SpawnZoneConfig[] = [
  {
    id: 'sz_east_trail_1',
    x: 6,
    z: 42,
    spreadRadius: 3.2,
    minCount: 2,
    maxCount: 3,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_east_trail_2',
    x: 27,
    z: 29,
    spreadRadius: 3.6,
    minCount: 3,
    maxCount: 4,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_ford_south',
    x: -17,
    z: 25,
    spreadRadius: 3.4,
    minCount: 2,
    maxCount: 3,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_bridge_north',
    x: 26,
    z: -4,
    spreadRadius: 3.8,
    minCount: 3,
    maxCount: 4,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_east_graveyard',
    x: 48,
    z: -14,
    spreadRadius: 4.4,
    minCount: 3,
    maxCount: 4,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_mid_bend',
    x: 3,
    z: -18,
    spreadRadius: 3.8,
    minCount: 3,
    maxCount: 4,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_west_ruins_outer',
    x: -20,
    z: -16,
    spreadRadius: 3.6,
    minCount: 2,
    maxCount: 3,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_west_ruins_inner',
    x: -42,
    z: -13,
    spreadRadius: 4.2,
    minCount: 3,
    maxCount: 4,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_north_approach',
    x: -16,
    z: -37,
    spreadRadius: 3.6,
    minCount: 3,
    maxCount: 4,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
  {
    id: 'sz_east_upper_woods',
    x: 22,
    z: -32,
    spreadRadius: 3.8,
    minCount: 2,
    maxCount: 3,
    zoneLevel: 1,
    aggroRange: DEFAULT_SPAWN_AGGRO_RANGE,
    leashRange: DEFAULT_SPAWN_LEASH_RANGE,
    pool: [{ kind: 'zombie_basic', weight: 100 }],
  },
];

export function distToPolyline(px: number, pz: number, pts: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    let t = 0;
    if (lenSq > 1e-5) {
      t = Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / lenSq));
    }
    const cx = a.x + vx * t;
    const cz = a.z + vz * t;
    const d = Math.hypot(px - cx, pz - cz);
    if (d < best) best = d;
  }
  return best;
}

export function isOnAct1Bridge(x: number, z: number, pad = 0): boolean {
  return (
    Math.abs(x - ACT1_BRIDGE_CENTER.x) <= 2.45 + pad &&
    Math.abs(z - ACT1_BRIDGE_CENTER.z) <= 5.4 + pad
  );
}

export function isOnAct1Ford(x: number, z: number, pad = 0): boolean {
  return (
    Math.abs(x - ACT1_FORD_CENTER.x) <= 3.5 + pad &&
    Math.abs(z - ACT1_FORD_CENTER.z) <= 5.2 + pad
  );
}

export function isInDeepAct1River(x: number, z: number, pad = 0): boolean {
  if (isOnAct1Bridge(x, z, 0.2) || isOnAct1Ford(x, z, 0.2)) return false;
  return distToPolyline(x, z, ACT1_RIVER_POINTS) < ACT1_RIVER_HALF_WIDTH + pad;
}

export function isNearAct1Road(x: number, z: number, threshold = 3.8): boolean {
  return (
    distToPolyline(x, z, ACT1_MAIN_ROAD_POINTS) < threshold ||
    distToPolyline(x, z, ACT1_WEST_RUINS_ROAD) < threshold * 0.88 ||
    distToPolyline(x, z, ACT1_EAST_GRAVE_ROAD) < threshold * 0.88
  );
}

/**
 * Signed walkable region for the Winding S-Curve Forest:
 * returns negative inside walkable clearings/corridors, positive outside (dense forest & cliff ridges).
 */
export function signedDistanceOutsideWalkableAct1(x: number, z: number): number {
  const dRiftGlade = Math.hypot(x - ACT1_RIFT_POS.x, z - ACT1_RIFT_POS.z) - 12.2;
  const dBossArena = Math.hypot(x - ACT1_BOSS_ARENA_CENTER.x, z - ACT1_BOSS_ARENA_CENTER.z) - ACT1_BOSS_ARENA_RADIUS;
  const dRuinsClearing = Math.hypot(x - -40.0, z - -13.5) - 13.5;
  const dGraveClearing = Math.hypot(x - 48.0, z - -14.0) - 13.5;
  const dUpperPocket = Math.hypot(x - 22.0, z - -31.5) - 10.2;

  // Throat widths stay narrower at Glade exit & Boss Arena entrance for authentic framing
  const mainRoadHalfW =
    z > 50 && z < 56 && x < -10
      ? 3.4
      : z < -44 && z > -50 && Math.abs(x) < 6
        ? 4.0
        : isOnAct1Bridge(x, z, 0.5)
          ? 2.4
          : 7.4;

  const dMainCorr = distToPolyline(x, z, ACT1_MAIN_ROAD_POINTS) - mainRoadHalfW;
  const dWestCorr = distToPolyline(x, z, ACT1_WEST_RUINS_ROAD) - 5.8;
  const dEastCorr = distToPolyline(x, z, ACT1_EAST_GRAVE_ROAD) - 5.8;

  const dWalk = Math.min(
    dRiftGlade,
    dBossArena,
    dRuinsClearing,
    dGraveClearing,
    dUpperPocket,
    dMainCorr,
    dWestCorr,
    dEastCorr
  );

  // River blocks passage everywhere except Bridge & Rocky Ford
  const dRiver = distToPolyline(x, z, ACT1_RIVER_POINTS);
  if (!isOnAct1Bridge(x, z, 0.0) && !isOnAct1Ford(x, z, 0.0) && dRiver < ACT1_RIVER_HALF_WIDTH) {
    return Math.max(dWalk, ACT1_RIVER_HALF_WIDTH - dRiver);
  }
  return dWalk;
}

export function buildAct1StaticLayout(seed: number): Act1StaticLayout {
  const rng = new SeededRandom((seed ^ 0xac7202) >>> 0);
  const colliders: NavCollider[] = [];
  const flora: Act1FloraInstance[] = [];
  const rocks: Act1RockInstance[] = [];
  const corpses: Act1CorpseProp[] = [];
  const beacons: Act1LightBeacon[] = [];
  const landmarks: Act1LandmarkProp[] = [];

  // 1. World Outer Perimeter Box Safety Colliders
  colliders.push(
    { kind: 'box', id: 'bound_south', x: 0, z: ACT1_BOUNDS.maxZ + 2, halfWidth: 96, halfDepth: 2 },
    { kind: 'box', id: 'bound_north', x: 0, z: ACT1_BOUNDS.minZ - 2, halfWidth: 96, halfDepth: 2 },
    { kind: 'box', id: 'bound_west', x: ACT1_BOUNDS.minX - 2, z: 0, halfWidth: 2, halfDepth: 96 },
    { kind: 'box', id: 'bound_east', x: ACT1_BOUNDS.maxX + 2, z: 0, halfWidth: 2, halfDepth: 96 }
  );

  // 2. Dynamic Progression Gate 1: Prologue Sword Throat Gate (unlocked on picking up Fallen Soldier's sword)
  const prologueGateCollider: NavCollider = {
    kind: 'box',
    id: PROLOGUE_SWORD_GATE_ID,
    x: ACT1_PROLOGUE_GATE_POS.x,
    z: ACT1_PROLOGUE_GATE_POS.z,
    halfWidth: 3.4,
    halfDepth: 1.8,
  };
  colliders.push(prologueGateCollider);

  // 3. Dynamic Progression Gate 2: Northern Boss Arena Palisade Gate -> Village Hub transition
  const villageGateCollider: NavCollider = {
    kind: 'box',
    id: VILLAGE_MAIN_GATE_ID,
    x: ACT1_VILLAGE_GATE_POS.x,
    z: ACT1_VILLAGE_GATE_POS.z,
    halfWidth: 3.8,
    halfDepth: 0.9,
  };
  colliders.push(villageGateCollider);

  // 4. River Deep-Water Bank Colliders (everywhere along river except Wooden Bridge & Rocky Ford)
  let riverColIdx = 0;
  for (let i = 0; i < ACT1_RIVER_POINTS.length - 1; i++) {
    const a = ACT1_RIVER_POINTS[i]!;
    const b = ACT1_RIVER_POINTS[i + 1]!;
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(segLen / 3.0));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const rx = a.x + (b.x - a.x) * t;
      const rz = a.z + (b.z - a.z) * t;
      if (rx < ACT1_BOUNDS.minX - 2 || rx > ACT1_BOUNDS.maxX + 2) continue;
      if (isOnAct1Bridge(rx, rz, 0.9) || isOnAct1Ford(rx, rz, 0.6)) continue;
      colliders.push({
        kind: 'circle',
        id: `river_col_${riverColIdx++}`,
        x: rx,
        z: rz,
        radius: ACT1_RIVER_HALF_WIDTH - 0.35,
      });
    }
  }

  // Bridge side railing colliders (guide player smoothly onto the bridge deck!)
  colliders.push(
    { kind: 'box', id: 'bridge_rail_w', x: ACT1_BRIDGE_CENTER.x - 2.75, z: ACT1_BRIDGE_CENTER.z, halfWidth: 0.45, halfDepth: 5.0 },
    { kind: 'box', id: 'bridge_rail_e', x: ACT1_BRIDGE_CENTER.x + 2.75, z: ACT1_BRIDGE_CENTER.z, halfWidth: 0.45, halfDepth: 5.0 }
  );

  // 5. Organic Natural Canyon / Forest Rim Boundary Colliders + Cliff Outcrops + Rim Pines!
  // Sample a regular 4.2m grid over the map; cells right on the outside rim (0.5m..4.6m) form solid natural forest walls!
  let rimIdx = 0;
  for (let gz = ACT1_BOUNDS.minZ; gz <= ACT1_BOUNDS.maxZ; gz += 4.2) {
    for (let gx = ACT1_BOUNDS.minX; gx <= ACT1_BOUNDS.maxX; gx += 4.2) {
      const jx = gx + rng.range(-1.1, 1.1);
      const jz = gz + rng.range(-1.1, 1.1);
      if (distToPolyline(jx, jz, ACT1_RIVER_POINTS) < ACT1_RIVER_HALF_WIDTH + 1.2) continue;
      const dOut = signedDistanceOutsideWalkableAct1(jx, jz);
      if (dOut >= 0.9 && dOut <= 4.6) {
        // Keep northern gate exit portal clear
        if (Math.abs(jx - ACT1_VILLAGE_GATE_POS.x) < 4.2 && jz < -72.0 && jz > -81.0) continue;

        colliders.push({
          kind: 'circle',
          id: `rim_wall_${rimIdx++}`,
          x: jx,
          z: jz,
          radius: 2.35,
        });

        const roll = rng.next();
        if (roll < 0.56) {
          flora.push({
            kind: 'pine',
            x: jx,
            z: jz,
            scale: rng.range(1.15, 1.85),
            rotY: rng.range(0, Math.PI * 2),
            tiltZ: rng.range(-0.07, 0.07),
          });
        } else if (roll < 0.78) {
          rocks.push({
            kind: rng.chance(0.55) ? 'cliff_outcrop' : 'boulder',
            x: jx,
            z: jz,
            scaleX: rng.range(1.5, 2.5),
            scaleY: rng.range(1.4, 2.6),
            scaleZ: rng.range(1.5, 2.4),
            rotY: rng.range(0, Math.PI * 2),
          });
        } else {
          flora.push({
            kind: 'dead_oak',
            x: jx,
            z: jz,
            scale: rng.range(1.05, 1.65),
            rotY: rng.range(0, Math.PI * 2),
            tiltZ: rng.range(-0.1, 0.1),
          });
        }
        // Underbrush tucked right at the edge of the rim
        if (rng.chance(0.65)) {
          flora.push({
            kind: 'bush',
            x: jx + rng.range(-1.3, 1.3),
            z: jz + rng.range(-1.3, 1.3),
            scale: rng.range(0.9, 1.5),
            rotY: rng.range(0, Math.PI * 2),
            tiltZ: 0,
          });
        }
      }
    }
  }

  // 6. Deep Multi-Layer Canopy & Outer Rim Cliffs (extending 22m BEYOND playable bounds so edges are never bare!)
  for (let gz = ACT1_BOUNDS.minZ - 22; gz <= ACT1_BOUNDS.maxZ + 22; gz += 5.2) {
    for (let gx = ACT1_BOUNDS.minX - 22; gx <= ACT1_BOUNDS.maxX + 22; gx += 5.2) {
      const jx = gx + rng.range(-2.1, 2.1);
      const jz = gz + rng.range(-2.1, 2.1);
      if (distToPolyline(jx, jz, ACT1_RIVER_POINTS) < ACT1_RIVER_HALF_WIDTH + 1.4) continue;
      const dOut = signedDistanceOutsideWalkableAct1(jx, jz);
      if (dOut <= 4.4) continue;
      // Keep north gate vista slightly framed without blocking the palisade directly behind gate
      if (Math.abs(jx) < 4.5 && jz < -74 && jz > -84) continue;

      const roll = rng.next();
      if (roll < 0.72) {
        flora.push({
          kind: 'pine',
          x: jx,
          z: jz,
          scale: rng.range(1.15, 2.05),
          rotY: rng.range(0, Math.PI * 2),
          tiltZ: rng.range(-0.08, 0.08),
        });
      } else if (roll < 0.87) {
        flora.push({
          kind: 'dead_oak',
          x: jx,
          z: jz,
          scale: rng.range(1.0, 1.7),
          rotY: rng.range(0, Math.PI * 2),
          tiltZ: rng.range(-0.1, 0.1),
        });
      } else {
        rocks.push({
          kind: 'cliff_outcrop',
          x: jx,
          z: jz,
          scaleX: rng.range(1.8, 3.2),
          scaleY: rng.range(1.6, 3.4),
          scaleZ: rng.range(1.8, 3.0),
          rotY: rng.range(0, Math.PI * 2),
        });
      }
    }
  }

  // 7. Interior Atmospheric Forest Props (bushes, stumps, fallen logs, mossy boulders, dry branches) inside walkable flanks
  for (let i = 0; i < 240; i++) {
    const fx = rng.range(ACT1_BOUNDS.minX + 4, ACT1_BOUNDS.maxX - 4);
    const fz = rng.range(ACT1_BOUNDS.minZ + 6, ACT1_BOUNDS.maxZ - 4);
    const dOut = signedDistanceOutsideWalkableAct1(fx, fz);
    if (dOut > -0.8) continue;
    if (isNearAct1Road(fx, fz, 3.3)) continue;
    if (distToPolyline(fx, fz, ACT1_RIVER_POINTS) < ACT1_RIVER_HALF_WIDTH + 1.5) continue;
    if (Math.hypot(fx - ACT1_RIFT_POS.x, fz - ACT1_RIFT_POS.z) < 5.5) continue;
    if (Math.hypot(fx - ACT1_BOSS_ARENA_CENTER.x, fz - ACT1_BOSS_ARENA_CENTER.z) < ACT1_BOSS_ARENA_RADIUS - 2.2) continue;

    let nearSpawn = false;
    for (const sz of ACT1_SPAWN_ZONES) {
      if (Math.hypot(fx - sz.x, fz - sz.z) < 3.8) {
        nearSpawn = true;
        break;
      }
    }
    if (nearSpawn) continue;

    const roll = rng.next();
    if (roll < 0.24) {
      const s = rng.range(0.9, 1.35);
      flora.push({ kind: 'pine', x: fx, z: fz, scale: s, rotY: rng.range(0, Math.PI * 2), tiltZ: rng.range(-0.05, 0.05) });
      colliders.push({ kind: 'circle', id: `in_pine_${i}`, x: fx, z: fz, radius: 0.55 * s });
    } else if (roll < 0.48) {
      flora.push({ kind: 'bush', x: fx, z: fz, scale: rng.range(0.8, 1.35), rotY: rng.range(0, Math.PI * 2), tiltZ: 0 });
    } else if (roll < 0.65) {
      flora.push({ kind: 'stump', x: fx, z: fz, scale: rng.range(0.85, 1.25), rotY: rng.range(0, Math.PI * 2), tiltZ: rng.range(-0.05, 0.05) });
    } else if (roll < 0.8) {
      flora.push({ kind: 'fallen_log', x: fx, z: fz, scale: rng.range(0.85, 1.25), rotY: rng.range(0, Math.PI * 2), tiltZ: 0 });
    } else if (roll < 0.91) {
      flora.push({ kind: 'dry_branch', x: fx, z: fz, scale: rng.range(0.85, 1.3), rotY: rng.range(0, Math.PI * 2), tiltZ: 0 });
    } else {
      const rs = rng.range(0.85, 1.45);
      rocks.push({
        kind: rng.chance(0.55) ? 'moss_rock' : 'boulder',
        x: fx,
        z: fz,
        scaleX: rs,
        scaleY: rs * rng.range(0.7, 1.1),
        scaleZ: rs,
        rotY: rng.range(0, Math.PI * 2),
      });
      colliders.push({ kind: 'circle', id: `in_rock_${i}`, x: fx, z: fz, radius: 0.72 * rs });
    }
  }

  // Riverbank reeds & wet mossy stones lining both shores of Black Stream!
  for (let i = 0; i < ACT1_RIVER_POINTS.length - 1; i++) {
    const a = ACT1_RIVER_POINTS[i]!;
    const b = ACT1_RIVER_POINTS[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = -(b.z - a.z) / Math.max(0.01, len);
    const nz = (b.x - a.x) / Math.max(0.01, len);
    const count = Math.ceil(len / 2.6);
    for (let k = 0; k < count; k++) {
      const t = k / Math.max(1, count);
      const bx = a.x + (b.x - a.x) * t;
      const bz = a.z + (b.z - a.z) * t;
      for (const side of [-1, 1]) {
        const px = bx + nx * side * (ACT1_RIVER_HALF_WIDTH + rng.range(0.1, 1.1));
        const pz = bz + nz * side * (ACT1_RIVER_HALF_WIDTH + rng.range(0.1, 1.1));
        if (isOnAct1Bridge(px, pz, 0.7) || isOnAct1Ford(px, pz, 0.4)) continue;
        if (rng.chance(0.65)) {
          flora.push({ kind: 'reed', x: px, z: pz, scale: rng.range(0.85, 1.45), rotY: rng.range(0, Math.PI * 2), tiltZ: rng.range(-0.14, 0.14) });
        } else {
          rocks.push({
            kind: 'moss_rock',
            x: px,
            z: pz,
            scaleX: rng.range(0.6, 1.1),
            scaleY: rng.range(0.45, 0.75),
            scaleZ: rng.range(0.6, 1.1),
            rotY: rng.range(0, Math.PI * 2),
          });
        }
      }
    }
  }

  // Stepping stones inside the Rocky Ford
  for (let i = 0; i < 8; i++) {
    rocks.push({
      kind: 'moss_rock',
      x: ACT1_FORD_CENTER.x + rng.range(-2.6, 2.6),
      z: ACT1_FORD_CENTER.z + rng.range(-3.2, 3.2),
      scaleX: rng.range(0.55, 0.9),
      scaleY: 0.22,
      scaleZ: rng.range(0.55, 0.9),
      rotY: rng.range(0, Math.PI * 2),
    });
  }

  // Dry branches around Rift Glade
  for (let i = 0; i < 18; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rad = rng.range(4.2, 10.5);
    flora.push({
      kind: 'dry_branch',
      x: ACT1_RIFT_POS.x + Math.cos(a) * rad,
      z: ACT1_RIFT_POS.z + Math.sin(a) * rad,
      scale: rng.range(0.85, 1.35),
      rotY: rng.range(0, Math.PI * 2),
      tiltZ: 0,
    });
  }

  // 8. Western Ruined Chapel & Eastern Old Graveyard Architectural Props
  const ruinWalls = [
    { x: -42, z: -20.5, sx: 6.4, sy: 2.6, sz: 0.9, ry: 0.06 },
    { x: -49.5, z: -13.5, sx: 0.9, sy: 2.8, sz: 7.4, ry: -0.04 },
    { x: -40.5, z: -6.2, sx: 6.0, sy: 2.1, sz: 0.9, ry: 0.08 },
  ];
  for (let i = 0; i < ruinWalls.length; i++) {
    const rw = ruinWalls[i]!;
    rocks.push({ kind: 'ruin_wall', x: rw.x, z: rw.z, scaleX: rw.sx, scaleY: rw.sy, scaleZ: rw.sz, rotY: rw.ry });
    colliders.push({ kind: 'box', id: `ruin_wall_${i}`, x: rw.x, z: rw.z, halfWidth: rw.sx * 0.5, halfDepth: rw.sz * 0.5 });
  }
  const ruinPillars: Vec2[] = [
    { x: -34, z: -18.5 },
    { x: -34, z: -8.5 },
    { x: -45, z: -18.5 },
    { x: -45, z: -8.5 },
  ];
  for (let i = 0; i < ruinPillars.length; i++) {
    const rp = ruinPillars[i]!;
    rocks.push({ kind: 'ruin_pillar', x: rp.x, z: rp.z, scaleX: 1, scaleY: rng.range(0.85, 1.35), scaleZ: 1, rotY: rng.range(0, Math.PI * 2) });
    colliders.push({ kind: 'circle', id: `ruin_pil_${i}`, x: rp.x, z: rp.z, radius: 0.7 });
  }

  // Eastern Graveyard headstones
  for (let gx = 40; gx <= 56; gx += 4.5) {
    for (let gz = -21; gz <= -7; gz += 4.8) {
      if (Math.hypot(gx - 48, gz + 14) < 3.6) continue;
      rocks.push({
        kind: 'gravestone',
        x: gx + rng.range(-0.9, 0.9),
        z: gz + rng.range(-0.9, 0.9),
        scaleX: rng.range(0.85, 1.2),
        scaleY: rng.range(0.85, 1.35),
        scaleZ: 1,
        rotY: rng.range(-0.32, 0.32),
      });
    }
  }

  // 9. Hand-Placed Landmarks (broken refugee carts, signposts, crooked roadside fences)
  landmarks.push(
    { kind: 'broken_cart', x: 14.5, z: 40.5, rotY: 0.65, scale: 1.0 },
    { kind: 'broken_cart', x: 18.0, z: -16.5, rotY: -1.1, scale: 1.05 },
    { kind: 'broken_cart', x: -11.5, z: -43.5, rotY: 0.4, scale: 0.95 },
    { kind: 'signpost', x: -5.5, z: 44.5, rotY: 0.3, scale: 1.0 },
    { kind: 'signpost', x: 28.0, z: 2.5, rotY: -0.5, scale: 1.0 },
    { kind: 'signpost', x: -12.5, z: -23.5, rotY: 0.8, scale: 1.0 },
    { kind: 'fence_segment', x: 37.5, z: -19.5, rotY: 0.25, scale: 1.0 },
    { kind: 'fence_segment', x: 38.5, z: -9.0, rotY: -0.35, scale: 1.0 },
    { kind: 'fence_segment', x: 27.5, z: 17.5, rotY: 0.15, scale: 1.0 }
  );

  // 9b. Breakable Roadside Crates, Oak Barrels & Ancient Urns (smashable by melee, projectiles or dodge roll!)
  const destructibles: Act1DestructiblePlacement[] = [
    // Prologue clearing exit near fallen soldier
    { id: 'dest_01', kind: 'crate', x: -19.2, z: 57.6, rotY: 0.35, radius: 0.52 },
    { id: 'dest_02', kind: 'barrel', x: -18.2, z: 58.1, rotY: 1.1, radius: 0.44 },
    { id: 'dest_03', kind: 'crate', x: -12.6, z: 52.4, rotY: -0.4, radius: 0.52 },
    // Campfire fork
    { id: 'dest_04', kind: 'barrel', x: -2.4, z: 46.2, rotY: 0.8, radius: 0.44 },
    { id: 'dest_05', kind: 'crate', x: -1.5, z: 45.4, rotY: -0.25, radius: 0.52 },
    // First broken cart
    { id: 'dest_06', kind: 'crate', x: 12.6, z: 41.2, rotY: 0.55, radius: 0.52 },
    { id: 'dest_07', kind: 'barrel', x: 16.4, z: 39.2, rotY: 2.1, radius: 0.44 },
    // South & North Bridge approaches
    { id: 'dest_08', kind: 'barrel', x: 27.6, z: 16.8, rotY: 0.2, radius: 0.44 },
    { id: 'dest_09', kind: 'crate', x: 35.6, z: 16.0, rotY: -0.6, radius: 0.52 },
    { id: 'dest_10', kind: 'crate', x: 28.4, z: 3.4, rotY: 0.9, radius: 0.52 },
    // Rocky Ford west bank
    { id: 'dest_11', kind: 'urn', x: -14.8, z: 16.2, rotY: 0.4, radius: 0.38 },
    { id: 'dest_12', kind: 'barrel', x: -20.8, z: 15.8, rotY: 1.4, radius: 0.44 },
    // Western Ruined Chapel urns & crates
    { id: 'dest_13', kind: 'urn', x: -37.2, z: -11.8, rotY: 0.7, radius: 0.38 },
    { id: 'dest_14', kind: 'urn', x: -41.4, z: -14.8, rotY: 1.9, radius: 0.38 },
    { id: 'dest_15', kind: 'crate', x: -38.4, z: -16.2, rotY: -0.3, radius: 0.52 },
    // Eastern Graveyard urns & northern cart
    { id: 'dest_16', kind: 'urn', x: 46.2, z: -12.6, rotY: 1.2, radius: 0.38 },
    { id: 'dest_17', kind: 'crate', x: 16.2, z: -15.4, rotY: 0.3, radius: 0.52 },
    // Approach to Wolf Clearing Boss Arena
    { id: 'dest_18', kind: 'barrel', x: -9.8, z: -42.2, rotY: 0.6, radius: 0.44 },
  ];

  // 10. Static Corpses (Peasants, Rift Zombies, Fallen Soldier at Glade Exit)
  corpses.push(
    { kind: 'fallen_soldier', x: ACT1_SOLDIER_POS.x, z: ACT1_SOLDIER_POS.z, rotY: -0.75, poseVariant: 0 },
    { kind: 'peasant', x: -29.2, z: 64.5, rotY: 0.9, poseVariant: 0 },
    { kind: 'peasant', x: -18.8, z: 60.2, rotY: -1.4, poseVariant: 1 },
    { kind: 'zombie_rift', x: -21.5, z: 66.8, rotY: -0.4, poseVariant: 2 },
    { kind: 'zombie_rift', x: -29.8, z: 58.2, rotY: 1.25, poseVariant: 1 },
    { kind: 'peasant', x: 12.2, z: 39.2, rotY: 0.5, poseVariant: 1 },
    { kind: 'peasant', x: 29.0, z: 18.5, rotY: -0.9, poseVariant: 0 },
    { kind: 'zombie_rift', x: 12.0, z: -14.5, rotY: 1.7, poseVariant: 2 },
    { kind: 'peasant', x: -36.5, z: -11.0, rotY: 1.1, poseVariant: 1 },
    { kind: 'zombie_rift', x: -44.0, z: -16.0, rotY: -0.7, poseVariant: 0 },
    { kind: 'zombie_rift', x: 49.5, z: -11.5, rotY: 2.3, poseVariant: 2 },
    { kind: 'peasant', x: -5.5, z: -55.5, rotY: 0.4, poseVariant: 0 },
    { kind: 'zombie_rift', x: 6.2, z: -63.0, rotY: -1.1, poseVariant: 1 }
  );

  // 11. Light Navigation Beacons (guiding the player naturally along the winding S-curve!)
  beacons.push(
    { kind: 'rift_crater', x: ACT1_RIFT_POS.x, z: ACT1_RIFT_POS.z, colorHex: '#7F5AF0', intensity: 2.9, distance: 16 },
    { kind: 'sword_moonbeam', x: ACT1_SWORD_POS.x, z: ACT1_SWORD_POS.z, colorHex: '#E2E8F0', intensity: 2.4, distance: 10 },
    { kind: 'campfire', x: -4.2, z: 45.2, colorHex: '#ED8936', intensity: 2.5, distance: 16 },
    { kind: 'lantern_post', x: 16.5, z: 36.5, colorHex: '#F6AD55', intensity: 2.3, distance: 16 },
    { kind: 'lantern_post', x: 29.0, z: 16.2, colorHex: '#F6AD55', intensity: 2.4, distance: 17 }, // Bridge South
    { kind: 'lantern_post', x: 29.0, z: 4.5, colorHex: '#F6AD55', intensity: 2.3, distance: 17 }, // Bridge North
    { kind: 'campfire', x: -16.0, z: 17.0, colorHex: '#63B3ED', intensity: 2.0, distance: 15 }, // Rocky Ford mist light
    { kind: 'campfire', x: -39.0, z: -13.5, colorHex: '#DD6B20', intensity: 2.4, distance: 17 }, // Western Ruins
    { kind: 'lantern_post', x: 48.0, z: -14.0, colorHex: '#63B3ED', intensity: 2.2, distance: 17 }, // Eastern Graveyard
    { kind: 'campfire', x: -14.0, z: -26.0, colorHex: '#ED8936', intensity: 2.4, distance: 16 },
    { kind: 'lantern_post', x: -3.8, z: -47.2, colorHex: '#F6AD55', intensity: 2.4, distance: 17 }, // Boss Arena Entry
    { kind: 'gate_torch', x: -4.2, z: -75.4, colorHex: '#F97316', intensity: 3.4, distance: 24 }, // Boss Arena Gate West
    { kind: 'gate_torch', x: 4.2, z: -75.4, colorHex: '#F97316', intensity: 3.4, distance: 24 } // Boss Arena Gate East
  );

  // 12. Vector Contours for the [Tab] Semi-Transparent Overlay Map
  const bossArenaCirclePts: Vec2[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    bossArenaCirclePts.push({
      x: ACT1_BOSS_ARENA_CENTER.x + Math.sin(a) * ACT1_BOSS_ARENA_RADIUS,
      z: ACT1_BOSS_ARENA_CENTER.z + Math.cos(a) * ACT1_BOSS_ARENA_RADIUS,
    });
  }

  const riftGladePts: Vec2[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    riftGladePts.push({
      x: ACT1_RIFT_POS.x + Math.sin(a) * 12.2,
      z: ACT1_RIFT_POS.z + Math.cos(a) * 12.2,
    });
  }

  const mapContours: MapContourPolyline[] = [
    { kind: 'boundary', closed: true, points: riftGladePts },
    { kind: 'boundary', closed: true, points: bossArenaCirclePts },
    { kind: 'river', points: ACT1_RIVER_POINTS },
    {
      kind: 'bridge',
      closed: true,
      points: [
        { x: ACT1_BRIDGE_CENTER.x - 2.4, z: ACT1_BRIDGE_CENTER.z - 5.2 },
        { x: ACT1_BRIDGE_CENTER.x + 2.4, z: ACT1_BRIDGE_CENTER.z - 5.2 },
        { x: ACT1_BRIDGE_CENTER.x + 2.4, z: ACT1_BRIDGE_CENTER.z + 5.2 },
        { x: ACT1_BRIDGE_CENTER.x - 2.4, z: ACT1_BRIDGE_CENTER.z + 5.2 },
      ],
    },
    { kind: 'road', points: ACT1_MAIN_ROAD_POINTS },
    { kind: 'road', points: ACT1_WEST_RUINS_ROAD },
    { kind: 'road', points: ACT1_EAST_GRAVE_ROAD },
    {
      kind: 'ruins',
      closed: true,
      points: [
        { x: -50, z: -21 },
        { x: -33, z: -21 },
        { x: -33, z: -6 },
        { x: -50, z: -6 },
      ],
    },
    {
      kind: 'ruins',
      closed: true,
      points: [
        { x: 39, z: -22 },
        { x: 57, z: -22 },
        { x: 57, z: -6 },
        { x: 39, z: -6 },
      ],
    },
    {
      kind: 'village_wall',
      points: [
        { x: -10, z: -76.2 },
        { x: -3.8, z: -76.2 },
      ],
    },
    {
      kind: 'village_wall',
      points: [
        { x: 3.8, z: -76.2 },
        { x: 10, z: -76.2 },
      ],
    },
  ];

  return {
    bounds: { ...ACT1_BOUNDS },
    riftCenter: { ...ACT1_RIFT_POS },
    soldierCorpsePos: { ...ACT1_SOLDIER_POS },
    prologueSwordPos: { ...ACT1_SWORD_POS },
    prologueGateCollider,
    firstZombiePos: { ...ACT1_FIRST_ZOMBIE_POS },
    bossArenaCenter: { ...ACT1_BOSS_ARENA_CENTER },
    bossArenaRadius: ACT1_BOSS_ARENA_RADIUS,
    villageGatePos: { ...ACT1_VILLAGE_GATE_POS },
    villageGateCollider,
    hubTransitionPos: { ...ACT1_HUB_PORTAL_POS },
    bruteBossSpawnPos: { ...ACT1_BRUTE_SPAWN_POS },
    bridgeCenter: { ...ACT1_BRIDGE_CENTER },
    fordCenter: { ...ACT1_FORD_CENTER },
    colliders,
    flora,
    rocks,
    corpses,
    beacons,
    landmarks,
    destructibles,
    mapContours,
  };
}
