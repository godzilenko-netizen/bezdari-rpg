import { clamp } from '../math/vec2';
import type { DamageType } from './arpgManualStats';
import type { WeaponVisualKind } from '../items/itemDefinitions';
import type { EnemyKind } from '../world/polygonWorld';

export type WeaponImpactWeight = 'light' | 'medium' | 'heavy';
export type EnemySurfaceKind = 'flesh' | 'ichor' | 'bone' | 'armor';
export type DeathStyle =
  | 'standard'
  | 'dot_collapse'
  | 'heavy_launch'
  | 'freeze_shatter'
  | 'ignite_char';

export interface HitImpactRecord {
  seq: number;
  angle: number;
  power: number;
  weaponWeight: WeaponImpactWeight;
  damageType: DamageType;
  isCrit: boolean;
  isKill: boolean;
  isArrow: boolean;
  isDot: boolean;
  overkillRatio: number;
  hitHeightRatio: number;
}

export interface EnemyBodyPhysicsProfile {
  kind: EnemyKind;
  mass: number;
  surfaceKind: EnemySurfaceKind;
  standingPelvisY: number;
  corpseFloorY: number;
  corpseMinClearance: number;
  corpseRadius: number;
  allowWounds: boolean;
  allowStuckArrows: boolean;
  bloodColorHex: string;
  hitReactScale: number;
}

export const ENEMY_PHYSICS_PROFILES: Record<EnemyKind, EnemyBodyPhysicsProfile> = {
  goblin: {
    kind: 'goblin',
    mass: 0.78,
    surfaceKind: 'flesh',
    standingPelvisY: 0.625,
    corpseFloorY: 0.2,
    corpseMinClearance: 0.038,
    corpseRadius: 0.42,
    allowWounds: true,
    allowStuckArrows: true,
    bloodColorHex: '#7f1d1d',
    hitReactScale: 1.05,
  },
  skeleton_archer: {
    kind: 'skeleton_archer',
    mass: 0.72,
    surfaceKind: 'bone',
    standingPelvisY: 0.84,
    corpseFloorY: 0.22,
    corpseMinClearance: 0.04,
    corpseRadius: 0.44,
    allowWounds: false,
    allowStuckArrows: true,
    bloodColorHex: '#d6cfc2',
    hitReactScale: 1.1,
  },
  zombie_basic: {
    kind: 'zombie_basic',
    mass: 1.05,
    surfaceKind: 'ichor',
    standingPelvisY: 0.88,
    corpseFloorY: 0.24,
    corpseMinClearance: 0.045,
    corpseRadius: 0.46,
    allowWounds: true,
    allowStuckArrows: true,
    bloodColorHex: '#3f2029',
    hitReactScale: 0.95,
  },
  zombie_brute: {
    kind: 'zombie_brute',
    mass: 2.85,
    surfaceKind: 'ichor',
    standingPelvisY: 1.24,
    corpseFloorY: 0.36,
    corpseMinClearance: 0.065,
    corpseRadius: 0.92,
    allowWounds: true,
    allowStuckArrows: true,
    bloodColorHex: '#351b26',
    hitReactScale: 0.42,
  },
};

export function getEnemyPhysicsProfile(kind: EnemyKind): EnemyBodyPhysicsProfile {
  return ENEMY_PHYSICS_PROFILES[kind];
}

export function resolveWeaponImpactWeight(
  weaponKind: WeaponVisualKind | 'none',
  isHeavySkill: boolean
): WeaponImpactWeight {
  if (isHeavySkill || weaponKind === 'greathammer' || weaponKind === 'staff') {
    return 'heavy';
  }
  if (weaponKind === 'sword' || weaponKind === 'mace' || weaponKind === 'quarterstaff') {
    return 'medium';
  }
  return 'light';
}

export function computeImpactPower(
  weight: WeaponImpactWeight,
  isCrit: boolean,
  overkillRatio: number,
  isDot: boolean
): number {
  if (isDot) return 0.25;
  const base = weight === 'heavy' ? 1.38 : weight === 'medium' ? 0.95 : 0.65;
  const critMult = isCrit ? 1.32 : 1.0;
  const overkillBonus = clamp(overkillRatio, 0, 1.5) * 0.42;
  return clamp(base * critMult + overkillBonus, 0.35, 2.4);
}

export function computeHitstopSec(
  weight: WeaponImpactWeight,
  isCrit: boolean,
  isKill: boolean
): number {
  const base = weight === 'heavy' ? 0.038 : weight === 'medium' ? 0.026 : 0.016;
  const bonus = (isCrit ? 0.008 : 0) + (isKill ? 0.008 : 0);
  return clamp(base + bonus, 0.014, 0.052);
}

export function computeCameraKickStrength(
  weight: WeaponImpactWeight,
  isCrit: boolean,
  isKill: boolean
): number {
  const base = weight === 'heavy' ? 0.135 : weight === 'medium' ? 0.08 : 0.045;
  const bonus = (isCrit ? 0.04 : 0) + (isKill ? 0.035 : 0);
  return clamp(base + bonus, 0.04, 0.22);
}

export function computeRagdollLaunchSpeed(impact: HitImpactRecord, mass: number): number {
  const safeMass = Math.max(0.5, mass);
  if (impact.isDot) {
    return 0.45 / Math.sqrt(safeMass);
  }
  const raw =
    (3.1 + impact.power * 2.15 + clamp(impact.overkillRatio, 0, 1.5) * 1.45) /
    Math.pow(safeMass, 0.72);
  return clamp(raw, 1.4, 8.6);
}

export function resolveDeathStyle(
  impact: HitImpactRecord,
  isFrozen: boolean,
  isIgnited: boolean
): DeathStyle {
  if (
    isFrozen ||
    (impact.damageType === 'cold' && (impact.isCrit || impact.overkillRatio >= 0.45))
  ) {
    return 'freeze_shatter';
  }
  if (
    (impact.isDot && isIgnited) ||
    (impact.damageType === 'fire' && isIgnited && impact.isKill)
  ) {
    return 'ignite_char';
  }
  if (impact.isDot) {
    return 'dot_collapse';
  }
  if (
    impact.weaponWeight === 'heavy' ||
    impact.overkillRatio >= 0.55 ||
    (impact.isCrit && impact.power >= 1.35)
  ) {
    return 'heavy_launch';
  }
  return 'standard';
}
