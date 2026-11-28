import { SeededRandom } from '../math/random';
import { clamp } from '../math/vec2';

/**
 * Official 6 Damage Types & 5 Resistance Types from the Bezdari ARPG Combat Manual.
 */
export type DamageType = 'physical' | 'fire' | 'cold' | 'lightning' | 'holy' | 'chaos';
export type ResistanceType = Exclude<DamageType, 'physical'>;

export interface DamageTypeMeta {
  id: DamageType;
  label: string;
  hexColor: string;
  icon: string;
  /** Mean multiplier (1.0 for standard, 0.8 for Holy & Chaos per Manual Section 3) */
  baseMeanFactor: number;
  /** Variance spread around mean (e.g. 0.15 => 85%..115%; 0.0 => fixed 80% for Holy) */
  varianceSpread: number;
}

export const DAMAGE_TYPE_META: Record<DamageType, DamageTypeMeta> = {
  physical: {
    id: 'physical',
    label: 'Физический',
    hexColor: '#A0AEC0',
    icon: '🗡',
    baseMeanFactor: 1.0,
    varianceSpread: 0.15,
  },
  fire: {
    id: 'fire',
    label: 'Огонь',
    hexColor: '#DD6B20',
    icon: '🔥',
    baseMeanFactor: 1.0,
    varianceSpread: 0.1,
  },
  cold: {
    id: 'cold',
    label: 'Лёд',
    hexColor: '#319795',
    icon: '❄',
    baseMeanFactor: 1.0,
    varianceSpread: 0.25,
  },
  lightning: {
    id: 'lightning',
    label: 'Молния',
    hexColor: '#F6E05E',
    icon: '⚡',
    baseMeanFactor: 1.0,
    varianceSpread: 0.5,
  },
  holy: {
    id: 'holy',
    label: 'Святой',
    hexColor: '#D69E2E',
    icon: '☀',
    baseMeanFactor: 0.8,
    varianceSpread: 0.0,
  },
  chaos: {
    id: 'chaos',
    label: 'Хаос',
    hexColor: '#805AD5',
    icon: '🌀',
    baseMeanFactor: 0.8,
    varianceSpread: 0.5,
  },
};

export const ALL_DAMAGE_TYPES: readonly DamageType[] = [
  'physical',
  'fire',
  'cold',
  'lightning',
  'holy',
  'chaos',
];

export const ALL_RESISTANCE_TYPES: readonly ResistanceType[] = [
  'fire',
  'cold',
  'lightning',
  'chaos',
  'holy',
];

export interface BaseAttributes {
  str: number;
  dex: number;
  int: number;
}

export interface DamageRange {
  min: number;
  max: number;
  average: number;
}

/**
 * Aggregated raw bonuses collected from equipped items & passives.
 */
export interface EquipmentStatBonuses {
  flatStr: number;
  flatDex: number;
  flatInt: number;
  flatHp: number;
  incHpPct: number;
  hpRegenPerSec: number;
  flatMana: number;
  manaOnHit: number;
  flatArmor: number;
  incArmorPct: number;
  flatEvasion: number;
  incEvasionPct: number;
  flatEnergyShield: number;
  incEnergyShieldPct: number;
  esRechargeDelayRedPct: number;
  esRechargeRateIncPct: number;
  blockChancePct: number;
  flatAccuracy: number;
  moveSpeedPct: number;
  cdrPct: number;
  incAttackSpeedPct: number;
  incCritChancePct: number;
  critMultiplierBonusPct: number;
  statusEffectivenessPct: number;
  itemRarityPct: number;
  grantsLightRadius: boolean;

  resistances: Record<ResistanceType, number>;
  /** Flat added damage to attacks per type */
  addedFlatDamage: Record<DamageType, number>;
  /** Physical -> Elemental/Chaos/Holy conversion % */
  physConversionPct: Record<ResistanceType, number>;
  /** % Increased damage per type */
  incDamagePct: Record<DamageType, number>;
}

export function createZeroBonuses(): EquipmentStatBonuses {
  return {
    flatStr: 0,
    flatDex: 0,
    flatInt: 0,
    flatHp: 0,
    incHpPct: 0,
    hpRegenPerSec: 0,
    flatMana: 0,
    manaOnHit: 0,
    flatArmor: 0,
    incArmorPct: 0,
    flatEvasion: 0,
    incEvasionPct: 0,
    flatEnergyShield: 0,
    incEnergyShieldPct: 0,
    esRechargeDelayRedPct: 0,
    esRechargeRateIncPct: 0,
    blockChancePct: 0,
    flatAccuracy: 0,
    moveSpeedPct: 0,
    cdrPct: 0,
    incAttackSpeedPct: 0,
    incCritChancePct: 0,
    critMultiplierBonusPct: 0,
    statusEffectivenessPct: 0,
    itemRarityPct: 0,
    grantsLightRadius: false,
    resistances: { fire: 0, cold: 0, lightning: 0, chaos: 0, holy: 0 },
    addedFlatDamage: { physical: 0, fire: 0, cold: 0, lightning: 0, holy: 0, chaos: 0 },
    physConversionPct: { fire: 0, cold: 0, lightning: 0, chaos: 0, holy: 0 },
    incDamagePct: { physical: 0, fire: 0, cold: 0, lightning: 0, holy: 0, chaos: 0 },
  };
}

export interface WeaponBaseTemplate {
  baseDamage: number;
  baseAttackSpeed: number;
  baseCritChancePct: number;
  range: number;
  cleaveArcDeg: number;
  addedDamageEffectiveness: number;
  isUnarmed: boolean;
}

export const UNARMED_WEAPON_TEMPLATE: WeaponBaseTemplate = {
  baseDamage: 4,
  baseAttackSpeed: 1.75,
  baseCritChancePct: 5.0,
  range: 1.32,
  cleaveArcDeg: 72,
  addedDamageEffectiveness: 1.0,
  isUnarmed: true,
};

export interface ComputedManualSheet {
  level: number;
  attributes: BaseAttributes;
  unallocatedPoints: number;

  // Vitals (float internal, floored for UI & deductions per Section 2)
  maxHp: number;
  hpRegenPerSec: number;
  maxMana: number;
  manaRegenPerSec: number;
  maxEnergyShield: number;
  esRechargeDelaySec: number;
  esRechargePerSec: number;
  manaOnHit: number;

  // Defenses (Section 4)
  armor: number;
  /** Armor / (Armor + 500) */
  physDamageReductionPct: number;
  evasion: number;
  /** Estimated evade chance against same-level baseline accuracy */
  estimatedEvadeChancePct: number;
  blockChancePct: number;
  resistances: Record<ResistanceType, { current: number; uncapped: number; cap: number }>;
  controlThreshold: number;

  // Mobility (Section 5)
  moveSpeedBonusPct: number;
  moveSpeedMultiplier: number;
  dodgeCooldownSec: number;
  sprintRegenPerSec: number;
  grantsLightRadius: boolean;

  // Offense (Section 3)
  accuracy: number;
  attackSpeed: number;
  critChancePct: number;
  critMultiplierPct: number;
  statusEffectivenessPct: number;
  channelRanges: Record<DamageType, DamageRange>;
  averageHitDamage: number;
  estimatedDps: number;
  weapon: WeaponBaseTemplate;
}

/**
 * Armor Physical Mitigation formula (Manual Section 4):
 * Reduction = Armor / (Armor + 500)
 */
export function computeArmorMitigationRatio(armor: number): number {
  if (armor <= 0) return 0;
  return clamp(armor / (armor + 500), 0, 0.9);
}

/**
 * Hit Chance formula against Evasion (Manual Section 4):
 * HitChance = clamp(0.05, 1.0, Accuracy / (Accuracy + 0.55 * Evasion))
 */
export function computeHitChanceRatio(attackerAccuracy: number, defenderEvasion: number): number {
  if (attackerAccuracy <= 0) return 0.05;
  const denom = attackerAccuracy + 0.55 * Math.max(0, defenderEvasion);
  return clamp(attackerAccuracy / denom, 0.05, 1.0);
}

/**
 * Deterministic PoE-style Evasion Entropy check (counter 0..99).
 * Eliminates streaks of unlucky hits.
 */
export function stepEvasionEntropy(
  currentEntropy: number,
  attackerAccuracy: number,
  defenderEvasion: number
): { hit: boolean; nextEntropy: number } {
  const hitChancePct = computeHitChanceRatio(attackerAccuracy, defenderEvasion) * 100;
  const next = currentEntropy + hitChancePct;
  if (next >= 100) {
    return { hit: true, nextEntropy: next - 100 };
  }
  return { hit: false, nextEntropy: next };
}

/**
 * Cooldown Reduction formula (Manual Section 5):
 * EffectiveCD = BaseCD / (1 + cdrPct / 100)
 */
export function computeCooldownWithCdr(baseSec: number, cdrPct: number): number {
  return baseSec / Math.max(0.2, 1 + cdrPct / 100);
}

/**
 * Full Character Sheet calculation strictly following Sections 1–6 of the Manual.
 */
export function computeManualCharacterSheet(
  level: number,
  allocatedAttrs: BaseAttributes,
  unallocatedPoints: number,
  bonuses: EquipmentStatBonuses,
  weapon: WeaponBaseTemplate
): ComputedManualSheet {
  const lvl = clamp(Math.floor(level), 1, 100);
  const lvlUps = lvl - 1;

  const str = Math.max(1, allocatedAttrs.str + bonuses.flatStr);
  const dex = Math.max(1, allocatedAttrs.dex + bonuses.flatDex);
  const int = Math.max(1, allocatedAttrs.int + bonuses.flatInt);

  // Section 1 & 2: Base constants + Auto-growth + Float Attribute Scaling
  const rawBaseHp = 100 + lvlUps * 4 + str * 3 + bonuses.flatHp;
  const maxHp = Math.max(1, Math.floor(rawBaseHp * (1 + bonuses.incHpPct / 100)));
  const hpRegenPerSec = str * 0.1 + bonuses.hpRegenPerSec;

  const rawBaseMana = 50 + lvlUps * 1 + int * 1 + bonuses.flatMana;
  const maxMana = Math.max(0, Math.floor(rawBaseMana));
  const manaRegenPerSec = 1.5 + int * 0.08;

  // Energy Shield: available when wearing ES gear (+1 flat ES & +0.2% max ES per 1 INT)
  const rawEs =
    bonuses.flatEnergyShield > 0 ? bonuses.flatEnergyShield + int * 1 : 0;
  const incEsPct = bonuses.incEnergyShieldPct + int * 0.2;
  const maxEnergyShield = Math.floor(rawEs * (1 + incEsPct / 100));
  const esRechargeDelaySec = computeCooldownWithCdr(3.0, bonuses.esRechargeDelayRedPct);
  const esRechargePerSec = maxEnergyShield * 0.2 * (1 + bonuses.esRechargeRateIncPct / 100);

  // Accuracy & Evasion & Armor
  const accuracy = Math.floor(100 + lvlUps * 12 + dex * 2 + bonuses.flatAccuracy);
  const armor = Math.floor(bonuses.flatArmor * (1 + bonuses.incArmorPct / 100));
  const evasion = Math.floor((20 + dex * 2 + bonuses.flatEvasion) * (1 + bonuses.incEvasionPct / 100));

  const physDamageReductionPct = computeArmorMitigationRatio(armor) * 100;
  const monsterBaselineAcc = 100 + lvlUps * 12;
  const estimatedEvadeChancePct =
    (1 - computeHitChanceRatio(monsterBaselineAcc, evasion)) * 100;

  const blockChancePct = clamp(bonuses.blockChancePct, 0, 60);

  // 5 Resistances (Base cap 75%)
  const resCap = 75;
  const resistances = {} as ComputedManualSheet['resistances'];
  for (const rType of ALL_RESISTANCE_TYPES) {
    const uncapped = bonuses.resistances[rType];
    resistances[rType] = {
      current: clamp(uncapped, -100, resCap),
      uncapped,
      cap: resCap,
    };
  }

  // Mobility (Cap +40% move speed from boots/passives per Section 5)
  const moveSpeedBonusPct = clamp(bonuses.moveSpeedPct, -50, 40);
  const moveSpeedMultiplier = 1 + moveSpeedBonusPct / 100;
  const dodgeCooldownSec = computeCooldownWithCdr(4.0, bonuses.cdrPct);
  const sprintRegenPerSec = 25 * (1 + bonuses.cdrPct / 100);

  // Step 1: Base damage + flat added damage * effectiveness
  const eff = weapon.addedDamageEffectiveness;
  const rawByType: Record<DamageType, number> = {
    physical: weapon.baseDamage + bonuses.addedFlatDamage.physical * eff,
    fire: bonuses.addedFlatDamage.fire * eff,
    cold: bonuses.addedFlatDamage.cold * eff,
    lightning: bonuses.addedFlatDamage.lightning * eff,
    holy: bonuses.addedFlatDamage.holy * eff,
    chaos: bonuses.addedFlatDamage.chaos * eff,
  };

  // Step 2: Physical Conversion (capped & normalized at 100%)
  let totalConvPct = 0;
  for (const rType of ALL_RESISTANCE_TYPES) {
    totalConvPct += Math.max(0, bonuses.physConversionPct[rType]);
  }
  const convNorm = totalConvPct > 100 ? 100 / totalConvPct : 1;
  const convertedPhysRatio = Math.min(1, (totalConvPct * convNorm) / 100);
  const physPool = rawByType.physical;
  rawByType.physical = physPool * (1 - convertedPhysRatio);
  for (const rType of ALL_RESISTANCE_TYPES) {
    const share = (Math.max(0, bonuses.physConversionPct[rType]) * convNorm) / 100;
    rawByType[rType] += physPool * share;
  }

  // Step 3 & 4: Apply % increased (STR scales melee physical +0.2%/pt; INT scales elemental/magic +0.2%/pt) & variance corridors
  const channelRanges = {} as Record<DamageType, DamageRange>;
  let sumAvgHit = 0;

  for (const dType of ALL_DAMAGE_TYPES) {
    const meta = DAMAGE_TYPE_META[dType];
    const attrScalePct = dType === 'physical' ? str * 0.2 : int * 0.2;
    const totalIncPct = attrScalePct + bonuses.incDamagePct[dType];
    const scaledBase = rawByType[dType] * (1 + totalIncPct / 100);

    if (scaledBase <= 0.001) {
      channelRanges[dType] = { min: 0, max: 0, average: 0 };
      continue;
    }

    const avg = scaledBase * meta.baseMeanFactor;
    const min = Math.max(1, scaledBase * (meta.baseMeanFactor - meta.varianceSpread));
    const max = Math.max(min, scaledBase * (meta.baseMeanFactor + meta.varianceSpread));
    channelRanges[dType] = { min, max, average: avg };
    sumAvgHit += avg;
  }

  // Step 5: Crit & Attack Speed
  const totalIncCritPct = dex * 0.6 + bonuses.incCritChancePct;
  const critChancePct = clamp(weapon.baseCritChancePct * (1 + totalIncCritPct / 100), 0, 95);
  const critMultiplierPct = 150 + bonuses.critMultiplierBonusPct;
  const attackSpeed = weapon.baseAttackSpeed * (1 + bonuses.incAttackSpeedPct / 100);
  const statusEffectivenessPct = int * 0.2 + bonuses.statusEffectivenessPct;

  const critFactor = 1 + (critChancePct / 100) * ((critMultiplierPct - 100) / 100);
  const estimatedDps = sumAvgHit * critFactor * attackSpeed;

  // Base weapon attack restores 4 mana on hit (+ affixes) per Section 5
  const manaOnHit = (weapon.isUnarmed ? 2 : 4) + bonuses.manaOnHit;

  return {
    level: lvl,
    attributes: { str, dex, int },
    unallocatedPoints,
    maxHp,
    hpRegenPerSec,
    maxMana,
    manaRegenPerSec,
    maxEnergyShield,
    esRechargeDelaySec,
    esRechargePerSec,
    manaOnHit,
    armor,
    physDamageReductionPct,
    evasion,
    estimatedEvadeChancePct,
    blockChancePct,
    resistances,
    controlThreshold: maxHp + maxEnergyShield * 0.5,
    moveSpeedBonusPct,
    moveSpeedMultiplier,
    dodgeCooldownSec,
    sprintRegenPerSec,
    grantsLightRadius: bonuses.grantsLightRadius,
    accuracy,
    attackSpeed,
    critChancePct,
    critMultiplierPct,
    statusEffectivenessPct,
    channelRanges,
    averageHitDamage: sumAvgHit,
    estimatedDps,
    weapon,
  };
}

/**
 * Executes Steps 4–6 of the Hit Pipeline for a single strike against a target.
 */
export function rollStrikeDamage(
  sheet: ComputedManualSheet,
  rng: SeededRandom,
  targetArmor = 0,
  targetRes: Partial<Record<ResistanceType, number>> = {}
): {
  totalDamage: number;
  isCrit: boolean;
  dominantType: DamageType;
  breakdown: Partial<Record<DamageType, number>>;
} {
  const isCrit = rng.chance(sheet.critChancePct / 100);
  const critMult = isCrit ? sheet.critMultiplierPct / 100 : 1.0;

  let total = 0;
  let dominantType: DamageType = 'physical';
  let dominantAmt = -1;
  const breakdown: Partial<Record<DamageType, number>> = {};

  for (const dType of ALL_DAMAGE_TYPES) {
    const r = sheet.channelRanges[dType];
    if (r.average <= 0) continue;

    const rolled = r.min === r.max ? r.min : rng.range(r.min, r.max);
    let afterCrit = rolled * critMult;

    if (dType === 'physical') {
      afterCrit *= 1 - computeArmorMitigationRatio(targetArmor);
    } else {
      const resPct = clamp(targetRes[dType] ?? 0, -100, 85);
      afterCrit *= 1 - resPct / 100;
    }

    breakdown[dType] = afterCrit;
    total += afterCrit;
    if (afterCrit > dominantAmt) {
      dominantAmt = afterCrit;
      dominantType = dType;
    }
  }

  // Minimum damage rule (Section 2 & 4): every successful hit deals at least 1 damage
  const finalDamage = Math.max(1, Math.floor(total));
  return {
    totalDamage: finalDamage,
    isCrit,
    dominantType,
    breakdown,
  };
}
