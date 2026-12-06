import { clamp } from '../math/vec2';
import {
  ACT1_BRIDGE_CENTER,
  ACT1_RIVER_HALF_WIDTH,
  ACT1_RIVER_POINTS,
  WorldMode,
  distToPolyline,
  isOnAct1Bridge,
  isOnAct1Ford,
} from './act1Data';

export type GroundSurfaceKind = 'stone' | 'dirt' | 'mud' | 'wood' | 'shallow_water';

export function resolveGroundSurface(
  worldMode: WorldMode,
  x: number,
  z: number
): GroundSurfaceKind {
  if (worldMode === 'sandbox') {
    return 'stone';
  }

  if (worldMode === 'village_hub') {
    const onCentralPlaza = Math.hypot(x, z - 1.5) < 9.2;
    const onCrossRoad =
      (Math.abs(x) < 2.4 && z > -11 && z < 17) ||
      (Math.abs(z + 2.0) < 2.1 && Math.abs(x) < 11.5);
    return onCentralPlaza || onCrossRoad ? 'stone' : 'dirt';
  }

  // act1_prologue
  if (isOnAct1Bridge(x, z)) {
    return 'wood';
  }

  const riverDist = distToPolyline(x, z, ACT1_RIVER_POINTS);
  if (isOnAct1Ford(x, z) && riverDist < ACT1_RIVER_HALF_WIDTH + 0.4) {
    return 'shallow_water';
  }
  if (riverDist < ACT1_RIVER_HALF_WIDTH + 2.4) {
    return 'mud';
  }

  // Western Ruined Chapel cobblestone courtyard
  if (Math.hypot(x + 40.0, z + 13.0) < 11.0) {
    return 'stone';
  }

  return 'dirt';
}

export function resolveGroundHeight(worldMode: WorldMode, x: number, z: number): number {
  if (worldMode !== 'act1_prologue') return 0;
  if (isOnAct1Bridge(x, z)) {
    const dz = Math.abs(z - ACT1_BRIDGE_CENTER.z);
    const ramp = clamp((5.4 - dz) / 0.8, 0, 1);
    return 0.115 * ramp;
  }
  return 0;
}

export function distanceToAct1River(x: number, z: number): number {
  return distToPolyline(x, z, ACT1_RIVER_POINTS);
}
