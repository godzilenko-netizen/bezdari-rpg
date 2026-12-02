import { NavCollider } from '../navigation/navMeshSystem';
import { SeededRandom } from '../math/random';
import { Vec2 } from '../math/vec2';
import { Act1FloraInstance, Act1RockInstance, MapContourPolyline } from './act1Data';

export interface VillageHubStaticLayout {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  arrivalPos: Vec2;
  waypointPos: Vec2;
  stashChestPos: Vec2;
  bonfirePos: Vec2;
  exitToAct1Pos: Vec2;
  colliders: NavCollider[];
  outerFlora: Act1FloraInstance[];
  outerRocks: Act1RockInstance[];
  mapContours: MapContourPolyline[];
}

export const VILLAGE_HUB_BOUNDS = {
  minX: -20,
  maxX: 20,
  minZ: -17,
  maxZ: 17,
} as const;

export const VILLAGE_HUB_ARRIVAL_POS: Vec2 = { x: 0, z: 11.2 };
export const VILLAGE_HUB_WAYPOINT_POS: Vec2 = { x: 0, z: 0.0 };
export const VILLAGE_HUB_STASH_POS: Vec2 = { x: -4.8, z: 2.8 };
export const VILLAGE_HUB_BONFIRE_POS: Vec2 = { x: 0, z: 4.8 };
export const VILLAGE_HUB_EXIT_POS: Vec2 = { x: 0, z: 15.8 };

export function buildVillageHubLayout(seed: number): VillageHubStaticLayout {
  const rng = new SeededRandom((seed ^ 0x4b0b01) >>> 0);
  const colliders: NavCollider[] = [];
  const outerFlora: Act1FloraInstance[] = [];
  const outerRocks: Act1RockInstance[] = [];

  // Compact Palisade Perimeter (with 5.6m south gate opening at X in [-2.8..+2.8], Z = +16.4)
  colliders.push(
    { kind: 'box', id: 'hub_north_wall', x: 0, z: -16.6, halfWidth: 21, halfDepth: 1.0 },
    { kind: 'box', id: 'hub_west_wall', x: -19.6, z: 0, halfWidth: 1.0, halfDepth: 17.5 },
    { kind: 'box', id: 'hub_east_wall', x: 19.6, z: 0, halfWidth: 1.0, halfDepth: 17.5 },
    { kind: 'box', id: 'hub_south_w', x: -11.4, z: 16.6, halfWidth: 8.6, halfDepth: 1.0 },
    { kind: 'box', id: 'hub_south_e', x: 11.4, z: 16.6, halfWidth: 8.6, halfDepth: 1.0 },
    // Soft stop right behind southern exit archway
    { kind: 'box', id: 'hub_south_stop', x: 0, z: 17.6, halfWidth: 4.0, halfDepth: 0.6 }
  );

  // Interactive Landmark & Stall Colliders inside the cozy Hub
  colliders.push(
    { kind: 'circle', id: 'hub_waypoint', x: VILLAGE_HUB_WAYPOINT_POS.x, z: VILLAGE_HUB_WAYPOINT_POS.z, radius: 1.15 },
    { kind: 'circle', id: 'hub_bonfire', x: VILLAGE_HUB_BONFIRE_POS.x, z: VILLAGE_HUB_BONFIRE_POS.z, radius: 1.1 },
    { kind: 'box', id: 'hub_stash', x: VILLAGE_HUB_STASH_POS.x, z: VILLAGE_HUB_STASH_POS.z, halfWidth: 0.72, halfDepth: 0.52 },
    // Blacksmith Brom forge canopy, furnace & anvil
    { kind: 'box', id: 'hub_forge_house', x: -13.6, z: -4.2, halfWidth: 2.8, halfDepth: 2.1 },
    { kind: 'circle', id: 'hub_npc_blacksmith', x: -10.2, z: -2.4, radius: 0.72 },
    // Herbalist Marfa tent, cauldron & alchemy table
    { kind: 'box', id: 'hub_herb_tent', x: 13.4, z: -4.0, halfWidth: 2.6, halfDepth: 2.1 },
    { kind: 'circle', id: 'hub_npc_herbalist', x: 10.2, z: -2.2, radius: 0.72 },
    // Gambler Voron covered wagon & crates (North Plaza)
    { kind: 'box', id: 'hub_gambler_wagon', x: 0.0, z: -13.2, halfWidth: 3.1, halfDepth: 1.6 },
    { kind: 'circle', id: 'hub_npc_gambler', x: 0.0, z: -10.2, radius: 0.72 },
    // Cozy Village Props: Well, Woodpile, Supply Barrels & Watchtower Bases
    { kind: 'circle', id: 'hub_well', x: 6.4, z: 6.8, radius: 1.05 },
    { kind: 'box', id: 'hub_woodpile', x: -12.8, z: 8.8, halfWidth: 1.8, halfDepth: 1.1 },
    { kind: 'box', id: 'hub_barrels_ne', x: 13.5, z: 8.4, halfWidth: 1.5, halfDepth: 1.2 },
    { kind: 'box', id: 'hub_tower_nw', x: -17.5, z: -14.5, halfWidth: 1.5, halfDepth: 1.5 },
    { kind: 'box', id: 'hub_tower_ne', x: 17.5, z: -14.5, halfWidth: 1.5, halfDepth: 1.5 },
    { kind: 'box', id: 'hub_tower_sw', x: -17.5, z: 14.5, halfWidth: 1.5, halfDepth: 1.5 },
    { kind: 'box', id: 'hub_tower_se', x: 17.5, z: 14.5, halfWidth: 1.5, halfDepth: 1.5 }
  );

  // Dense Dark Pine Forest & Rocks framing OUTSIDE the Village Palisade so edges look lush and natural!
  for (let gz = -36; gz <= 36; gz += 4.2) {
    for (let gx = -38; gx <= 38; gx += 4.2) {
      if (Math.abs(gx) < 21.5 && Math.abs(gz) < 18.2) continue;
      // Leave narrow forest road vista out of south gate
      if (Math.abs(gx) < 4.4 && gz > 16 && gz < 26) continue;
      const jx = gx + rng.range(-1.4, 1.4);
      const jz = gz + rng.range(-1.4, 1.4);
      const roll = rng.next();
      if (roll < 0.72) {
        outerFlora.push({
          kind: 'pine',
          x: jx,
          z: jz,
          scale: rng.range(1.1, 1.9),
          rotY: rng.range(0, Math.PI * 2),
          tiltZ: rng.range(-0.07, 0.07),
        });
      } else if (roll < 0.88) {
        outerFlora.push({
          kind: 'bush',
          x: jx,
          z: jz,
          scale: rng.range(0.95, 1.55),
          rotY: rng.range(0, Math.PI * 2),
          tiltZ: 0,
        });
      } else {
        outerRocks.push({
          kind: 'cliff_outcrop',
          x: jx,
          z: jz,
          scaleX: rng.range(1.4, 2.5),
          scaleY: rng.range(1.2, 2.3),
          scaleZ: rng.range(1.4, 2.4),
          rotY: rng.range(0, Math.PI * 2),
        });
      }
    }
  }

  const mapContours: MapContourPolyline[] = [
    {
      kind: 'village_wall',
      points: [
        { x: -3.0, z: 16.4 },
        { x: -19.5, z: 16.4 },
        { x: -19.5, z: -16.4 },
        { x: 19.5, z: -16.4 },
        { x: 19.5, z: 16.4 },
        { x: 3.0, z: 16.4 },
      ],
    },
    {
      kind: 'road',
      points: [
        { x: 0, z: 16.0 },
        { x: 0, z: 0 },
        { x: 0, z: -10 },
      ],
    },
    {
      kind: 'road',
      points: [
        { x: -10, z: -2.4 },
        { x: 0, z: 0 },
        { x: 10, z: -2.2 },
      ],
    },
  ];

  return {
    bounds: { ...VILLAGE_HUB_BOUNDS },
    arrivalPos: { ...VILLAGE_HUB_ARRIVAL_POS },
    waypointPos: { ...VILLAGE_HUB_WAYPOINT_POS },
    stashChestPos: { ...VILLAGE_HUB_STASH_POS },
    bonfirePos: { ...VILLAGE_HUB_BONFIRE_POS },
    exitToAct1Pos: { ...VILLAGE_HUB_EXIT_POS },
    colliders,
    outerFlora,
    outerRocks,
    mapContours,
  };
}
