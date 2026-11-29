import { DamageType } from '../combat/arpgManualStats';
import { SkillTreeClassId } from './classSkillTree';

export type HotbarSlotId =
  | 'LMB'
  | 'MMB'
  | 'RMB'
  | 'KeyQ'
  | 'KeyE'
  | 'KeyR'
  | 'KeyT'
  | 'KeyV';

export const ALL_HOTBAR_SLOTS: ReadonlyArray<{ slot: HotbarSlotId; label: string }> = [
  { slot: 'LMB', label: 'ЛКМ' },
  { slot: 'MMB', label: 'СКМ' },
  { slot: 'RMB', label: 'ПКМ' },
  { slot: 'KeyQ', label: 'Q' },
  { slot: 'KeyE', label: 'E' },
  { slot: 'KeyR', label: 'R' },
  { slot: 'KeyT', label: 'T' },
  { slot: 'KeyV', label: 'V' },
];

export type SupportGemId =
  | 'sup_heavy_impact'
  | 'sup_martial_tempo'
  | 'sup_lightning_infusion'
  | 'sup_holy_attunement'
  | 'sup_magnified_area'
  | 'sup_profuse_qi';

export interface SupportGemDefinition {
  id: SupportGemId;
  name: string;
  shortName: string;
  icon: string;
  colorHex: string;
  manaCostMultiplier: number;
  description: string;
  moreDamagePct?: number;
  attackSpeedPct?: number;
  extraLightningFromBasePct?: number;
  addedFlatHoly?: number;
  areaRadiusPct?: number;
  extraQiChance?: number;
}

/**
 * WINDOW 3 ([G]): Path of Exile 2 Support Gems socketable into any Active Skill's 1–4 sockets!
 */
export const SUPPORT_GEM_DEFINITIONS: Record<SupportGemId, SupportGemDefinition> = {
  sup_heavy_impact: {
    id: 'sup_heavy_impact',
    name: 'Камень поддержки: Тяжёлый Импульс',
    shortName: 'Тяж. Импульс',
    icon: '🔴',
    colorHex: '#E53E3E',
    manaCostMultiplier: 1.2,
    description: 'Усиленное умение наносит на +25% БОЛЬШЕ прямого урона.',
    moreDamagePct: 25,
  },
  sup_martial_tempo: {
    id: 'sup_martial_tempo',
    name: 'Камень поддержки: Боевой Темп',
    shortName: 'Боевой Темп',
    icon: '🟢',
    colorHex: '#38A169',
    manaCostMultiplier: 1.15,
    description: '+22% к скорости выполнения усиленного умения.',
    attackSpeedPct: 22,
  },
  sup_lightning_infusion: {
    id: 'sup_lightning_infusion',
    name: 'Камень поддержки: Насыщение Молнией',
    shortName: 'Молния',
    icon: '⚡',
    colorHex: '#ECC94B',
    manaCostMultiplier: 1.2,
    description: 'Дарует +25% урона умения как дополнительный урон Молнией.',
    extraLightningFromBasePct: 25,
  },
  sup_holy_attunement: {
    id: 'sup_holy_attunement',
    name: 'Камень поддержки: Святое Озарение',
    shortName: 'Святой Свет',
    icon: '☀',
    colorHex: '#D69E2E',
    manaCostMultiplier: 1.15,
    description: 'Добавляет +8 плоского Святого урона (80% ± 0% фикс.) к ударам умения.',
    addedFlatHoly: 8,
  },
  sup_magnified_area: {
    id: 'sup_magnified_area',
    name: 'Камень поддержки: Широкий Резонанс',
    shortName: 'Область +30%',
    icon: '🟣',
    colorHex: '#9F7AEA',
    manaCostMultiplier: 1.2,
    description: '+30% к радиусу и дальности поражения умения.',
    areaRadiusPct: 30,
  },
  sup_profuse_qi: {
    id: 'sup_profuse_qi',
    name: 'Камень поддержки: Избыток Ци',
    shortName: 'Избыток Ци',
    icon: '💠',
    colorHex: '#63B3ED',
    manaCostMultiplier: 1.15,
    description: '+50% шанс получить дополнительную Сферу Резонанса при попадании.',
    extraQiChance: 0.5,
  },
};

export const ALL_SUPPORT_GEM_IDS = Object.keys(SUPPORT_GEM_DEFINITIONS) as SupportGemId[];

export type ActiveSkillEffectPattern =
  | 'basic_combo'
  | 'dash_palm'
  | 'thunder_cone'
  | 'qi_nova'
  | 'frost_whirl'
  | 'seven_strikes';

export interface ActiveSkillDefinition {
  id: string;
  classId: SkillTreeClassId;
  name: string;
  icon: string;
  accentHex: string;
  pattern: ActiveSkillEffectPattern;
  /** Position in Window 2: Active Skill Tree [K] (Diablo II style rows & prerequisites!) */
  xPct: number;
  yPct: number;
  reqLevel: number;
  maxRank: number;
  prerequisites: readonly string[];
  defaultHotbarSlot?: HotbarSlotId;
  baseManaCost: number;
  baseCooldownSec: number;
  /** Base multiplier of character's weapon/unarmed strike damage (1.0 = 100%) */
  baseDamageMultiplier: number;
  damagePerRankPct: number;
  baseRadius: number;
  dashDistance?: number;
  forcedDominantElement?: DamageType;
  consumesAllQiForBonus?: boolean;
  grantsGuaranteedQiOnHit?: boolean;
  summary: string;
}

/**
 * WINDOW 2 ([K]): Active Skill Tree for "Лёва младший" (Монах) & Wanderer!
 * Unlocking/ranking skills here makes them available in Window 3 ([G] Skills & Sockets) and on the Hotbar!
 */
export const ACTIVE_SKILLS_BY_CLASS: Record<SkillTreeClassId, readonly ActiveSkillDefinition[]> = {
  leva_junior: [
    {
      id: 'monk_combo_strike',
      classId: 'leva_junior',
      name: 'Серия Монаха',
      icon: '👊',
      accentHex: '#F6AD55',
      pattern: 'basic_combo',
      xPct: 33,
      yPct: 36,
      reqLevel: 1,
      maxRank: 10,
      prerequisites: [],
      defaultHotbarSlot: 'LMB',
      baseManaCost: 0,
      baseCooldownSec: 0,
      baseDamageMultiplier: 1.0,
      damagePerRankPct: 8,
      baseRadius: 1.9,
      summary:
        'Базовая универсальная 3-ударная серия (0 маны, восполняет ману при ударе). На 3-м ударе накапливает или разряжает Сферы Ци.',
    },
    {
      id: 'wind_palm_dash',
      classId: 'leva_junior',
      name: 'Выпад Ветра',
      icon: '💨',
      accentHex: '#68D391',
      pattern: 'dash_palm',
      xPct: 67,
      yPct: 36,
      reqLevel: 1,
      maxRank: 10,
      prerequisites: [],
      defaultHotbarSlot: 'RMB',
      baseManaCost: 7,
      baseCooldownSec: 0.9,
      baseDamageMultiplier: 1.35,
      damagePerRankPct: 11,
      baseRadius: 2.2,
      dashDistance: 3.1,
      grantsGuaranteedQiOnHit: true,
      summary:
        'Стремительный рывок к курсору с пробивным ударом открытой ладонью. Гарантированно зажигает +1 Сферу Резонанса при попадании!',
    },
  ],

  wanderer: [
    {
      id: 'wanderer_strike',
      classId: 'wanderer',
      name: 'Рубящая Серия',
      icon: '🗡',
      accentHex: '#E53E3E',
      pattern: 'basic_combo',
      xPct: 33,
      yPct: 36,
      reqLevel: 1,
      maxRank: 10,
      prerequisites: [],
      defaultHotbarSlot: 'LMB',
      baseManaCost: 0,
      baseCooldownSec: 0,
      baseDamageMultiplier: 1.0,
      damagePerRankPct: 8,
      baseRadius: 2.1,
      summary: 'Базовая 3-ударная серия атак странника (0 маны, восполняет ману за попадание).',
    },
    {
      id: 'heavy_cleave',
      classId: 'wanderer',
      name: 'Рассекающий Взмах',
      icon: '🪓',
      accentHex: '#F6AD55',
      pattern: 'thunder_cone',
      xPct: 67,
      yPct: 36,
      reqLevel: 1,
      maxRank: 10,
      prerequisites: [],
      defaultHotbarSlot: 'RMB',
      baseManaCost: 8,
      baseCooldownSec: 0.8,
      baseDamageMultiplier: 1.5,
      damagePerRankPct: 11,
      baseRadius: 2.9,
      forcedDominantElement: 'physical',
      summary: 'Тяжёлый широкий взмах по дуге перед героем.',
    },
  ],
};

export interface SkillSocketInstanceState {
  skillId: string;
  rank: number;
  /** Number of Support Gem sockets (1..4 per Manual Section 6!) */
  socketCount: 1 | 2 | 3 | 4;
  sockets: Array<SupportGemId | null>;
}

export interface ComputedActiveSkillStats {
  def: ActiveSkillDefinition;
  rank: number;
  finalManaCost: number;
  finalCooldownSec: number;
  totalDamageMultiplier: number;
  speedMultiplier: number;
  effectiveRadius: number;
  extraLightningPct: number;
  addedFlatHoly: number;
  extraQiChance: number;
}

export function computeActiveSkillWithSockets(
  def: ActiveSkillDefinition,
  state: SkillSocketInstanceState
): ComputedActiveSkillStats {
  const r = Math.max(1, state.rank);
  let manaMult = 1.0;
  let moreDmgMult = 1.0;
  let speedPct = 0;
  let areaPct = 0;
  let extraLightPct = 0;
  let flatHoly = 0;
  let extraQi = 0;

  for (let i = 0; i < state.socketCount; i++) {
    const supId = state.sockets[i];
    if (!supId) continue;
    const sup = SUPPORT_GEM_DEFINITIONS[supId];
    if (!sup) continue;
    manaMult *= sup.manaCostMultiplier;
    if (sup.moreDamagePct) moreDmgMult *= 1 + sup.moreDamagePct / 100;
    if (sup.attackSpeedPct) speedPct += sup.attackSpeedPct;
    if (sup.areaRadiusPct) areaPct += sup.areaRadiusPct;
    if (sup.extraLightningFromBasePct) extraLightPct += sup.extraLightningFromBasePct;
    if (sup.addedFlatHoly) flatHoly += sup.addedFlatHoly;
    if (sup.extraQiChance) extraQi += sup.extraQiChance;
  }

  const rankMult = 1 + ((r - 1) * def.damagePerRankPct) / 100;
  const finalManaCost =
    def.baseManaCost <= 0 ? 0 : Math.max(1, Math.round(def.baseManaCost * manaMult));

  return {
    def,
    rank: r,
    finalManaCost,
    finalCooldownSec: def.baseCooldownSec,
    totalDamageMultiplier: def.baseDamageMultiplier * rankMult * moreDmgMult,
    speedMultiplier: 1 + speedPct / 100,
    effectiveRadius: def.baseRadius * (1 + areaPct / 100),
    extraLightningPct: extraLightPct,
    addedFlatHoly: flatHoly,
    extraQiChance: extraQi,
  };
}