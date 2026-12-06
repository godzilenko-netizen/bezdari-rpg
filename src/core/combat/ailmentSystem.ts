import { DamageType, ResistanceType } from './arpgManualStats';
import { SeededRandom } from '../math/random';
import { clamp } from '../math/vec2';

export type AilmentType = 'ignite' | 'chill' | 'freeze' | 'shock' | 'bleed' | 'poison';

export const ALL_AILMENT_TYPES: readonly AilmentType[] = [
  'ignite',
  'chill',
  'freeze',
  'shock',
  'bleed',
  'poison',
];

export interface AilmentMeta {
  id: AilmentType;
  nameRu: string;
  shortIcon: string;
  colorHex: string;
  glowHex: string;
  category: 'dot' | 'control';
  bypassesEs: boolean;
}

export const AILMENT_META: Record<AilmentType, AilmentMeta> = {
  ignite: {
    id: 'ignite',
    nameRu: 'Поджог',
    shortIcon: '🔥',
    colorHex: '#f97316',
    glowHex: '#fb923c',
    category: 'dot',
    bypassesEs: false,
  },
  chill: {
    id: 'chill',
    nameRu: 'Охлаждение',
    shortIcon: '❄️',
    colorHex: '#38bdf8',
    glowHex: '#7dd3fc',
    category: 'control',
    bypassesEs: false,
  },
  freeze: {
    id: 'freeze',
    nameRu: 'Заморозка',
    shortIcon: '🧊',
    colorHex: '#60a5fa',
    glowHex: '#bfdbfe',
    category: 'control',
    bypassesEs: false,
  },
  shock: {
    id: 'shock',
    nameRu: 'Шок',
    shortIcon: '⚡',
    colorHex: '#facc15',
    glowHex: '#fef08a',
    category: 'control',
    bypassesEs: false,
  },
  bleed: {
    id: 'bleed',
    nameRu: 'Кровотечение',
    shortIcon: '🩸',
    colorHex: '#ef4444',
    glowHex: '#f87171',
    category: 'dot',
    bypassesEs: true,
  },
  poison: {
    id: 'poison',
    nameRu: 'Яд',
    shortIcon: '☠',
    colorHex: '#22c55e',
    glowHex: '#86efac',
    category: 'dot',
    bypassesEs: true,
  },
};

export interface DotStackInstance {
  dps: number;
  remainingSec: number;
  maxDuration: number;
}

export interface AilmentEntityState {
  buildup: Record<AilmentType, number>;
  buildupDecayDelay: Record<AilmentType, number>;
  ignite: DotStackInstance | null;
  bleedStacks: DotStackInstance[];
  poisonStacks: DotStackInstance[];
  chill: { slowPct: number; remainingSec: number; maxDuration: number } | null;
  freeze: { remainingSec: number; maxDuration: number } | null;
  shock: { increasedDmgPct: number; remainingSec: number; maxDuration: number } | null;
  hardControlAdaptSec: number;
  softControlAdaptStacks: number;
  softControlAdaptSec: number;
  /** Accumulator for throttled floating DoT damage numbers */
  dotNumberAccumSec: number;
  dotNumberAccumDmg: number;
  dotNumberDominant: AilmentType | null;
}

export interface ApplyHitAilmentParams {
  ailment: AilmentType;
  /** Pre-crit base damage of the matching damage type(s) */
  baseHitDamage: number;
  /** Actual post-mitigation damage dealt to target */
  dealtDamage: number;
  targetMaxHp: number;
  targetMaxEs: number;
  targetTier: 'normal' | 'magic' | 'rare' | 'boss' | 'player';
  isCrit: boolean;
  /** Explicit chance (0..100) from skill/mod/affix; crit guarantees 100% if > 0 */
  chancePct: number;
  /** Combined status efficiency % (including INT * 0.2%) */
  statusEfficiencyPct: number;
  /** Whether to fill 0..100 Buildup Orbs (true for Elites & Bosses) */
  useBuildupOrbs: boolean;
  rng?: SeededRandom;
}

export interface ApplyHitAilmentResult {
  applied: boolean;
  procced: boolean;
  buildupAfter: number;
}

export interface AilmentTickResult {
  totalDotDamage: number;
  esBypassDamage: number;
  fireDot: number;
  bleedDot: number;
  poisonDot: number;
  moveSpeedMult: number;
  attackSpeedMult: number;
  isFrozen: boolean;
  damageTakenMult: number;
  /** Emitted every ~0.5s when DoT is ticking */
  floatingDotPopup: { damage: number; ailment: AilmentType; colorHex: string } | null;
}

export interface ActiveAilmentBadge {
  type: AilmentType;
  icon: string;
  colorHex: string;
  remainingSec: number;
  maxDuration: number;
  stacks: number;
  label: string;
}

export interface ActiveBuildupOrb {
  type: AilmentType;
  icon: string;
  colorHex: string;
  pct: number;
}

const BASE_AILMENT_DURATION_SEC = 4.0;
const MAX_BLEED_STACKS = 3;
const BUILDUP_DECAY_DELAY_SEC = 3.5;
const BUILDUP_DECAY_RATE_PER_SEC = 18.0;

export function createEmptyAilmentState(): AilmentEntityState {
  return {
    buildup: {
      ignite: 0,
      chill: 0,
      freeze: 0,
      shock: 0,
      bleed: 0,
      poison: 0,
    },
    buildupDecayDelay: {
      ignite: 0,
      chill: 0,
      freeze: 0,
      shock: 0,
      bleed: 0,
      poison: 0,
    },
    ignite: null,
    bleedStacks: [],
    poisonStacks: [],
    chill: null,
    freeze: null,
    shock: null,
    hardControlAdaptSec: 0,
    softControlAdaptStacks: 0,
    softControlAdaptSec: 0,
    dotNumberAccumSec: 0,
    dotNumberAccumDmg: 0,
    dotNumberDominant: null,
  };
}

export function resetAilmentState(state: AilmentEntityState): void {
  for (const t of ALL_AILMENT_TYPES) {
    state.buildup[t] = 0;
    state.buildupDecayDelay[t] = 0;
  }
  state.ignite = null;
  state.bleedStacks.length = 0;
  state.poisonStacks.length = 0;
  state.chill = null;
  state.freeze = null;
  state.shock = null;
  state.hardControlAdaptSec = 0;
  state.softControlAdaptStacks = 0;
  state.softControlAdaptSec = 0;
  state.dotNumberAccumSec = 0;
  state.dotNumberAccumDmg = 0;
  state.dotNumberDominant = null;
}

/** Reference mapping from damage element to status ailment; not applied implicitly to basic weapon strikes. */
export function defaultAilmentForDamageType(dmgType: DamageType): AilmentType | null {
  switch (dmgType) {
    case 'fire':
      return 'ignite';
    case 'cold':
      return 'chill';
    case 'lightning':
      return 'shock';
    case 'physical':
      return 'bleed';
    case 'chaos':
      return 'poison';
    default:
      return null;
  }
}

function computeControlThreshold(
  targetMaxHp: number,
  targetMaxEs: number,
  targetTier: ApplyHitAilmentParams['targetTier']
): number {
  const safeHp = Math.max(1, targetMaxHp);
  if (targetTier === 'boss') {
    return safeHp * 0.5;
  }
  if (targetTier === 'rare') {
    return safeHp * 0.85 + targetMaxEs * 0.5;
  }
  if (targetTier === 'magic') {
    return safeHp * 0.92 + targetMaxEs * 0.5;
  }
  return safeHp + targetMaxEs * 0.5;
}

function procAilmentEffect(
  state: AilmentEntityState,
  params: ApplyHitAilmentParams,
  thresholdRatio: number
): void {
  const effMult = 1 + (params.statusEfficiencyPct + (params.isCrit ? 25 : 0)) / 100;
  const baseDmg = Math.max(1, params.baseHitDamage);

  switch (params.ailment) {
    case 'ignite': {
      // COMBAT_MANUAL.md: 25% of fire base per sec for 4.0s; strongest active wins
      const dps = baseDmg * 0.25 * effMult;
      if (!state.ignite || dps >= state.ignite.dps) {
        state.ignite = {
          dps,
          remainingSec: BASE_AILMENT_DURATION_SEC,
          maxDuration: BASE_AILMENT_DURATION_SEC,
        };
      }
      break;
    }

    case 'bleed': {
      // COMBAT_MANUAL.md: 12% of phys base per sec per stack, max 3 stacks, 4.0s
      const dps = baseDmg * 0.12 * effMult;
      const entry: DotStackInstance = {
        dps,
        remainingSec: BASE_AILMENT_DURATION_SEC,
        maxDuration: BASE_AILMENT_DURATION_SEC,
      };
      if (state.bleedStacks.length < MAX_BLEED_STACKS) {
        state.bleedStacks.push(entry);
      } else {
        // Replace weakest stack if stronger, else refresh oldest
        let weakestIdx = 0;
        for (let i = 1; i < state.bleedStacks.length; i++) {
          if (state.bleedStacks[i]!.dps < state.bleedStacks[weakestIdx]!.dps) {
            weakestIdx = i;
          }
        }
        if (dps >= state.bleedStacks[weakestIdx]!.dps) {
          state.bleedStacks[weakestIdx] = entry;
        } else {
          state.bleedStacks[weakestIdx]!.remainingSec = BASE_AILMENT_DURATION_SEC;
        }
      }
      break;
    }

    case 'poison': {
      // COMBAT_MANUAL.md: 8% of (phys+chaos) base per sec per stack, unlimited stacks, 4.0s
      const dps = baseDmg * 0.08 * effMult;
      state.poisonStacks.push({
        dps,
        remainingSec: BASE_AILMENT_DURATION_SEC,
        maxDuration: BASE_AILMENT_DURATION_SEC,
      });
      break;
    }

    case 'chill': {
      // COMBAT_MANUAL.md: 10% (at 5% threshold) -> 50% (at 40% threshold)
      const norm = clamp((thresholdRatio - 0.05) / 0.35, 0, 1);
      const rawSlow = (10 + norm * 40) * effMult;
      const slowPct = clamp(rawSlow, 10, 50);
      if (!state.chill || slowPct >= state.chill.slowPct) {
        state.chill = {
          slowPct,
          remainingSec: BASE_AILMENT_DURATION_SEC,
          maxDuration: BASE_AILMENT_DURATION_SEC,
        };
      } else {
        state.chill.remainingSec = Math.max(state.chill.remainingSec, BASE_AILMENT_DURATION_SEC);
      }
      if (params.targetTier === 'boss' || params.targetTier === 'rare') {
        state.softControlAdaptStacks = Math.min(4, state.softControlAdaptStacks + 1);
        state.softControlAdaptSec = 6.0;
      }
      break;
    }

    case 'freeze': {
      // COMBAT_MANUAL.md: 0.06s per 1% of threshold (0.3s at 5%, 2.4s at 40%), must exceed 0.3s
      const pctRemoved = Math.max(5, thresholdRatio * 100);
      const rawDur = pctRemoved * 0.06 * effMult;
      const dur = clamp(rawDur, 0.35, 2.4);
      state.freeze = {
        remainingSec: Math.max(state.freeze?.remainingSec ?? 0, dur),
        maxDuration: dur,
      };
      break;
    }

    case 'shock': {
      // COMBAT_MANUAL.md: +10% (at 5% threshold) -> +45% (at 50% threshold)
      const norm = clamp((thresholdRatio - 0.05) / 0.45, 0, 1);
      const rawInc = (10 + norm * 35) * effMult;
      const increasedDmgPct = clamp(rawInc, 10, 45);
      if (!state.shock || increasedDmgPct >= state.shock.increasedDmgPct) {
        state.shock = {
          increasedDmgPct,
          remainingSec: BASE_AILMENT_DURATION_SEC,
          maxDuration: BASE_AILMENT_DURATION_SEC,
        };
      } else {
        state.shock.remainingSec = Math.max(state.shock.remainingSec, BASE_AILMENT_DURATION_SEC);
      }
      if (params.targetTier === 'boss' || params.targetTier === 'rare') {
        state.softControlAdaptStacks = Math.min(4, state.softControlAdaptStacks + 1);
        state.softControlAdaptSec = 6.0;
      }
      break;
    }
  }
}

export function applyHitAilment(
  state: AilmentEntityState,
  params: ApplyHitAilmentParams
): ApplyHitAilmentResult {
  if (params.dealtDamage <= 0 || params.chancePct <= 0) {
    return { applied: false, procced: false, buildupAfter: state.buildup[params.ailment] };
  }

  let threshold = computeControlThreshold(
    params.targetMaxHp,
    params.targetMaxEs,
    params.targetTier
  );

  // Boss/Elite control adaptation from COMBAT_MANUAL.md
  if (params.ailment === 'freeze' && state.hardControlAdaptSec > 0) {
    threshold *= 4.0; // +300% threshold
  } else if (
    (params.ailment === 'shock' || params.ailment === 'chill') &&
    state.softControlAdaptStacks > 0
  ) {
    threshold *= 1 + state.softControlAdaptStacks * 0.5;
  }

  const thresholdRatio = clamp(params.dealtDamage / Math.max(1, threshold), 0, 1.5);

  if (params.useBuildupOrbs) {
    // Elite (magic/rare) and Boss enemies fill visible circular Buildup Orbs (0 -> 100%)
    const effMult = 1 + (params.statusEfficiencyPct + (params.isCrit ? 25 : 0)) / 100;
    const chanceWeight = clamp(params.chancePct / 100, 0.25, 1.5);
    const critMult = params.isCrit ? 1.45 : 1.0;
    const gain = clamp(
      (16 + thresholdRatio * 145) * chanceWeight * effMult * critMult,
      10,
      100
    );

    const next = state.buildup[params.ailment] + gain;
    state.buildupDecayDelay[params.ailment] = BUILDUP_DECAY_DELAY_SEC;

    if (next >= 100) {
      state.buildup[params.ailment] = 0;
      procAilmentEffect(state, params, Math.max(thresholdRatio, 0.28));
      return { applied: true, procced: true, buildupAfter: 0 };
    }

    state.buildup[params.ailment] = next;
    return { applied: true, procced: false, buildupAfter: next };
  }

  // Normal enemies & player: direct proc check (Crit = 100% chance when ailment is eligible)
  const effectiveChance = params.isCrit ? 100 : clamp(params.chancePct, 0, 100);
  const rolled =
    effectiveChance >= 100
      ? true
      : params.rng
        ? params.rng.chance(effectiveChance / 100)
        : true;

  if (!rolled) {
    return { applied: false, procced: false, buildupAfter: 0 };
  }

  // Control ailments require at least 5% threshold unless crit or explicit high-chance skill
  if (
    (params.ailment === 'chill' || params.ailment === 'freeze' || params.ailment === 'shock') &&
    thresholdRatio < 0.05 &&
    !params.isCrit &&
    params.chancePct < 60
  ) {
    return { applied: false, procced: false, buildupAfter: 0 };
  }

  procAilmentEffect(state, params, Math.max(thresholdRatio, 0.12));
  return { applied: true, procced: true, buildupAfter: 0 };
}

export function tickAilmentState(
  state: AilmentEntityState,
  dt: number,
  isMoving: boolean,
  resistances: Partial<Record<ResistanceType, number>>
): AilmentTickResult {
  const safeDt = Math.max(0, dt);

  // Decay buildup orbs after inactivity
  for (const t of ALL_AILMENT_TYPES) {
    if (state.buildupDecayDelay[t] > 0) {
      state.buildupDecayDelay[t] = Math.max(0, state.buildupDecayDelay[t] - safeDt);
    } else if (state.buildup[t] > 0) {
      state.buildup[t] = Math.max(0, state.buildup[t] - BUILDUP_DECAY_RATE_PER_SEC * safeDt);
    }
  }

  // Adaptation timers
  if (state.hardControlAdaptSec > 0) {
    state.hardControlAdaptSec = Math.max(0, state.hardControlAdaptSec - safeDt);
  }
  if (state.softControlAdaptSec > 0) {
    state.softControlAdaptSec = Math.max(0, state.softControlAdaptSec - safeDt);
    if (state.softControlAdaptSec <= 0) {
      state.softControlAdaptStacks = 0;
    }
  }

  // 1. Ignite (Fire DoT, mitigated by Fire Res, absorbed by ES first)
  let fireDot = 0;
  if (state.ignite) {
    const fireRes = clamp(resistances.fire ?? 0, -50, 85);
    fireDot = state.ignite.dps * (1 - fireRes / 100) * safeDt;
    state.ignite.remainingSec -= safeDt;
    if (state.ignite.remainingSec <= 0) {
      state.ignite = null;
    }
  }

  // 2. Bleed (Physical DoT, ignores Armor & bypasses ES, +50% while moving)
  let bleedDot = 0;
  for (let i = state.bleedStacks.length - 1; i >= 0; i--) {
    const st = state.bleedStacks[i]!;
    bleedDot += st.dps * (isMoving ? 1.5 : 1.0) * safeDt;
    st.remainingSec -= safeDt;
    if (st.remainingSec <= 0) {
      state.bleedStacks.splice(i, 1);
    }
  }

  // 3. Poison (Chaos DoT, mitigated by Chaos Res, bypasses ES)
  let poisonDot = 0;
  const chaosRes = clamp(resistances.chaos ?? 0, -50, 85);
  for (let i = state.poisonStacks.length - 1; i >= 0; i--) {
    const st = state.poisonStacks[i]!;
    poisonDot += st.dps * (1 - chaosRes / 100) * safeDt;
    st.remainingSec -= safeDt;
    if (st.remainingSec <= 0) {
      state.poisonStacks.splice(i, 1);
    }
  }

  // 4. Chill
  let moveSpeedMult = 1.0;
  let attackSpeedMult = 1.0;
  if (state.chill) {
    const slowMult = clamp(1 - state.chill.slowPct / 100, 0.5, 1.0);
    moveSpeedMult *= slowMult;
    attackSpeedMult *= slowMult;
    state.chill.remainingSec -= safeDt;
    if (state.chill.remainingSec <= 0) {
      state.chill = null;
    }
  }

  // 5. Freeze
  let isFrozen = false;
  if (state.freeze) {
    isFrozen = true;
    moveSpeedMult = 0;
    attackSpeedMult = 0;
    state.freeze.remainingSec -= safeDt;
    if (state.freeze.remainingSec <= 0) {
      state.freeze = null;
      state.hardControlAdaptSec = 5.0;
    }
  }

  // 6. Shock
  let damageTakenMult = 1.0;
  if (state.shock) {
    damageTakenMult = 1 + state.shock.increasedDmgPct / 100;
    state.shock.remainingSec -= safeDt;
    if (state.shock.remainingSec <= 0) {
      state.shock = null;
    }
  }

  const totalDotDamage = fireDot + bleedDot + poisonDot;
  const esBypassDamage = bleedDot + poisonDot;

  let floatingDotPopup: AilmentTickResult['floatingDotPopup'] = null;
  if (totalDotDamage > 0) {
    state.dotNumberAccumSec += safeDt;
    state.dotNumberAccumDmg += totalDotDamage;
    if (bleedDot >= fireDot && bleedDot >= poisonDot) {
      state.dotNumberDominant = 'bleed';
    } else if (poisonDot >= fireDot && poisonDot >= bleedDot) {
      state.dotNumberDominant = 'poison';
    } else {
      state.dotNumberDominant = 'ignite';
    }
    if (state.dotNumberAccumSec >= 0.5 && state.dotNumberAccumDmg >= 0.6) {
      const dom = state.dotNumberDominant ?? 'ignite';
      floatingDotPopup = {
        damage: Math.max(1, Math.round(state.dotNumberAccumDmg)),
        ailment: dom,
        colorHex: AILMENT_META[dom].colorHex,
      };
      state.dotNumberAccumSec = 0;
      state.dotNumberAccumDmg = 0;
    }
  } else {
    state.dotNumberAccumSec = 0;
    state.dotNumberAccumDmg = 0;
    state.dotNumberDominant = null;
  }

  return {
    totalDotDamage,
    esBypassDamage,
    fireDot,
    bleedDot,
    poisonDot,
    moveSpeedMult,
    attackSpeedMult,
    isFrozen,
    damageTakenMult,
    floatingDotPopup,
  };
}

export function getActiveAilmentBadges(state: AilmentEntityState): ActiveAilmentBadge[] {
  const badges: ActiveAilmentBadge[] = [];
  if (state.freeze) {
    badges.push({
      type: 'freeze',
      icon: AILMENT_META.freeze.shortIcon,
      colorHex: AILMENT_META.freeze.colorHex,
      remainingSec: state.freeze.remainingSec,
      maxDuration: state.freeze.maxDuration,
      stacks: 1,
      label: AILMENT_META.freeze.nameRu,
    });
  }
  if (state.chill) {
    badges.push({
      type: 'chill',
      icon: AILMENT_META.chill.shortIcon,
      colorHex: AILMENT_META.chill.colorHex,
      remainingSec: state.chill.remainingSec,
      maxDuration: state.chill.maxDuration,
      stacks: 1,
      label: `${AILMENT_META.chill.nameRu} -${Math.round(state.chill.slowPct)}%`,
    });
  }
  if (state.shock) {
    badges.push({
      type: 'shock',
      icon: AILMENT_META.shock.shortIcon,
      colorHex: AILMENT_META.shock.colorHex,
      remainingSec: state.shock.remainingSec,
      maxDuration: state.shock.maxDuration,
      stacks: 1,
      label: `${AILMENT_META.shock.nameRu} +${Math.round(state.shock.increasedDmgPct)}%`,
    });
  }
  if (state.ignite) {
    badges.push({
      type: 'ignite',
      icon: AILMENT_META.ignite.shortIcon,
      colorHex: AILMENT_META.ignite.colorHex,
      remainingSec: state.ignite.remainingSec,
      maxDuration: state.ignite.maxDuration,
      stacks: 1,
      label: AILMENT_META.ignite.nameRu,
    });
  }
  if (state.bleedStacks.length > 0) {
    let maxRem = 0;
    for (const s of state.bleedStacks) {
      if (s.remainingSec > maxRem) maxRem = s.remainingSec;
    }
    badges.push({
      type: 'bleed',
      icon: AILMENT_META.bleed.shortIcon,
      colorHex: AILMENT_META.bleed.colorHex,
      remainingSec: maxRem,
      maxDuration: BASE_AILMENT_DURATION_SEC,
      stacks: state.bleedStacks.length,
      label: AILMENT_META.bleed.nameRu,
    });
  }
  if (state.poisonStacks.length > 0) {
    let maxRem = 0;
    for (const s of state.poisonStacks) {
      if (s.remainingSec > maxRem) maxRem = s.remainingSec;
    }
    badges.push({
      type: 'poison',
      icon: AILMENT_META.poison.shortIcon,
      colorHex: AILMENT_META.poison.colorHex,
      remainingSec: maxRem,
      maxDuration: BASE_AILMENT_DURATION_SEC,
      stacks: state.poisonStacks.length,
      label: AILMENT_META.poison.nameRu,
    });
  }
  return badges;
}

export function getActiveBuildupOrbs(state: AilmentEntityState): ActiveBuildupOrb[] {
  const orbs: ActiveBuildupOrb[] = [];
  for (const t of ALL_AILMENT_TYPES) {
    const pct = state.buildup[t];
    if (pct > 0.5) {
      orbs.push({
        type: t,
        icon: AILMENT_META[t].shortIcon,
        colorHex: AILMENT_META[t].colorHex,
        pct: clamp(pct, 0, 100),
      });
    }
  }
  return orbs;
}

export function getDominantVisualAilment(state: AilmentEntityState): AilmentType | null {
  if (state.freeze) return 'freeze';
  if (state.shock) return 'shock';
  if (state.ignite) return 'ignite';
  if (state.bleedStacks.length > 0) return 'bleed';
  if (state.poisonStacks.length > 0) return 'poison';
  if (state.chill) return 'chill';
  return null;
}
