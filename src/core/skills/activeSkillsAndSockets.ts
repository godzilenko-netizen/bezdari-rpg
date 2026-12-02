import { AilmentType } from '../combat/ailmentSystem';
import { DamageType } from '../combat/arpgManualStats';
import { SeededRandom } from '../math/random';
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

export type SupportGemAttribute = 'str' | 'dex' | 'int';
export type SupportGemTier = 1 | 2 | 3 | 4 | 5;
export type JewellerOrbKind = 'lesser' | 'greater' | 'perfect';

export const MAX_SKILL_SOCKETS = 5;

export const JEWELLER_ORB_META: Record<
  JewellerOrbKind,
  {
    id: string;
    name: string;
    icon: string;
    colorHex: string;
    reqCurrentSockets: number;
    targetSockets: 3 | 4 | 5;
    minZoneLevel: number;
  }
> = {
  lesser: {
    id: 'jeweller_orb_lesser',
    name: 'Малая сфера ювелира',
    icon: '🔘',
    colorHex: '#63B3ED',
    reqCurrentSockets: 2,
    targetSockets: 3,
    minZoneLevel: 1,
  },
  greater: {
    id: 'jeweller_orb_greater',
    name: 'Большая сфера ювелира',
    icon: '🪩',
    colorHex: '#C084FC',
    reqCurrentSockets: 3,
    targetSockets: 4,
    minZoneLevel: 18,
  },
  perfect: {
    id: 'jeweller_orb_perfect',
    name: 'Совершенная сфера ювелира',
    icon: '🌟',
    colorHex: '#F6AD55',
    reqCurrentSockets: 4,
    targetSockets: 5,
    minZoneLevel: 42,
  },
};

export interface SupportGemTierDef {
  tier: SupportGemTier;
  reqLevel: number;
  title: string;
}

export const SUPPORT_GEM_TIERS: readonly SupportGemTierDef[] = [
  { tier: 1, reqLevel: 1, title: 'Тир I • Базовые' },
  { tier: 2, reqLevel: 19, title: 'Тир II • Закалённые' },
  { tier: 3, reqLevel: 38, title: 'Тир III • Продвинутые' },
  { tier: 4, reqLevel: 56, title: 'Тир IV • Мастерские' },
  { tier: 5, reqLevel: 75, title: 'Тир V • Высшие' },
];

export type SupportGemId =
  | 'sup_heavy_impact'
  | 'sup_brutal_force'
  | 'sup_bloodlust_edge'
  | 'sup_seismic_slam'
  | 'sup_colossus_might'
  | 'sup_martial_tempo'
  | 'sup_swift_precision'
  | 'sup_venom_frenzy'
  | 'sup_quicksilver_cdr'
  | 'sup_phantom_flurry'
  | 'sup_lightning_infusion'
  | 'sup_holy_attunement'
  | 'sup_magnified_area'
  | 'sup_profuse_qi'
  | 'sup_arcane_focus'
  | 'sup_astral_convergence'
  | 'sup_primordial_nova';

export interface SupportGemDefinition {
  id: SupportGemId;
  attribute: SupportGemAttribute;
  tier: SupportGemTier;
  reqLevel: number;
  name: string;
  shortName: string;
  icon: string;
  colorHex: string;
  manaCostMultiplier: number;
  description: string;
  moreDamagePct?: number;
  attackSpeedPct?: number;
  cooldownRecoveryPct?: number;
  extraLightningFromBasePct?: number;
  addedFlatHoly?: number;
  areaRadiusPct?: number;
  extraQiChance?: number;
}

/**
 * Path of Exile 2 Support Gems grouped by Attribute (STR Red, DEX Green, INT Blue/Purple)
 * and 5 Tiers (I at Lv 1 -> V at Lv 75). Unlocking requires Hero Level + Uncut Support Gem;
 * equipping consumes 1 capacity slot per every 5 points of STR / DEX / INT.
 */
export const SUPPORT_GEM_DEFINITIONS: Record<SupportGemId, SupportGemDefinition> = {
  // === СИЛА (КРАСНЫЕ) ===
  sup_heavy_impact: {
    id: 'sup_heavy_impact',
    attribute: 'str',
    tier: 1,
    reqLevel: 1,
    name: 'Тяжёлый Импульс',
    shortName: 'Тяж. Импульс',
    icon: '🔴',
    colorHex: '#E53E3E',
    manaCostMultiplier: 1.2,
    description: '+25% БОЛЬШЕ прямого урона умения.',
    moreDamagePct: 25,
  },
  sup_brutal_force: {
    id: 'sup_brutal_force',
    attribute: 'str',
    tier: 2,
    reqLevel: 19,
    name: 'Сокрушительный Натиск',
    shortName: 'Натиск',
    icon: '🔴',
    colorHex: '#DC2626',
    manaCostMultiplier: 1.24,
    description: '+35% БОЛЬШЕ урона, +15% к области поражения.',
    moreDamagePct: 35,
    areaRadiusPct: 15,
  },
  sup_bloodlust_edge: {
    id: 'sup_bloodlust_edge',
    attribute: 'str',
    tier: 3,
    reqLevel: 38,
    name: 'Ярость Разрушения',
    shortName: 'Ярость',
    icon: '🔴',
    colorHex: '#B91C1C',
    manaCostMultiplier: 1.28,
    description: '+45% БОЛЬШЕ прямого урона умения.',
    moreDamagePct: 45,
  },
  sup_seismic_slam: {
    id: 'sup_seismic_slam',
    attribute: 'str',
    tier: 4,
    reqLevel: 56,
    name: 'Сейсмический Удар',
    shortName: 'Сейсмика',
    icon: '🔴',
    colorHex: '#991B1B',
    manaCostMultiplier: 1.3,
    description: '+48% БОЛЬШЕ урона и +30% к области поражения.',
    moreDamagePct: 48,
    areaRadiusPct: 30,
  },
  sup_colossus_might: {
    id: 'sup_colossus_might',
    attribute: 'str',
    tier: 5,
    reqLevel: 75,
    name: 'Мощь Колосса',
    shortName: 'Колосс',
    icon: '🔴',
    colorHex: '#F87171',
    manaCostMultiplier: 1.35,
    description: '+65% БОЛЬШЕ прямого урона умения.',
    moreDamagePct: 65,
  },

  // === ЛОВКОСТЬ (ЗЕЛЁНЫЕ) ===
  sup_martial_tempo: {
    id: 'sup_martial_tempo',
    attribute: 'dex',
    tier: 1,
    reqLevel: 1,
    name: 'Боевой Темп',
    shortName: 'Боевой Темп',
    icon: '🟢',
    colorHex: '#38A169',
    manaCostMultiplier: 1.15,
    description: '+22% к скорости выполнения умения.',
    attackSpeedPct: 22,
  },
  sup_swift_precision: {
    id: 'sup_swift_precision',
    attribute: 'dex',
    tier: 2,
    reqLevel: 19,
    name: 'Стремительный Выпад',
    shortName: 'Выпад',
    icon: '🟢',
    colorHex: '#16A34A',
    manaCostMultiplier: 1.2,
    description: '+18% к скорости и +16% БОЛЬШЕ урона.',
    attackSpeedPct: 18,
    moreDamagePct: 16,
  },
  sup_venom_frenzy: {
    id: 'sup_venom_frenzy',
    attribute: 'dex',
    tier: 3,
    reqLevel: 38,
    name: 'Шквал Клинков',
    shortName: 'Шквал',
    icon: '🟢',
    colorHex: '#15803D',
    manaCostMultiplier: 1.25,
    description: '+32% к скорости и +22% БОЛЬШЕ урона.',
    attackSpeedPct: 32,
    moreDamagePct: 22,
  },
  sup_quicksilver_cdr: {
    id: 'sup_quicksilver_cdr',
    attribute: 'dex',
    tier: 4,
    reqLevel: 56,
    name: 'Неуловимый Рывок',
    shortName: 'Неуловимость',
    icon: '🟢',
    colorHex: '#22C55E',
    manaCostMultiplier: 1.22,
    description: '+25% к скорости, +25% ускорения перезарядки и +15% к области.',
    attackSpeedPct: 25,
    cooldownRecoveryPct: 25,
    areaRadiusPct: 15,
  },
  sup_phantom_flurry: {
    id: 'sup_phantom_flurry',
    attribute: 'dex',
    tier: 5,
    reqLevel: 75,
    name: 'Призрачный Вихрь',
    shortName: 'Призр. Вихрь',
    icon: '🟢',
    colorHex: '#4ADE80',
    manaCostMultiplier: 1.3,
    description: '+45% к скорости выполнения и +36% БОЛЬШЕ урона.',
    attackSpeedPct: 45,
    moreDamagePct: 36,
  },

  // === ИНТЕЛЛЕКТ (СИНИЕ / ФИОЛЕТОВЫЕ) ===
  sup_lightning_infusion: {
    id: 'sup_lightning_infusion',
    attribute: 'int',
    tier: 1,
    reqLevel: 1,
    name: 'Насыщение Молнией',
    shortName: 'Молния',
    icon: '🔵',
    colorHex: '#3B82F6',
    manaCostMultiplier: 1.2,
    description: '+25% урона умения как дополнительный урон Молнией.',
    extraLightningFromBasePct: 25,
  },
  sup_holy_attunement: {
    id: 'sup_holy_attunement',
    attribute: 'int',
    tier: 1,
    reqLevel: 1,
    name: 'Святое Озарение',
    shortName: 'Святой Свет',
    icon: '🔵',
    colorHex: '#60A5FA',
    manaCostMultiplier: 1.15,
    description: '+8 плоского Святого урона к ударам умения.',
    addedFlatHoly: 8,
  },
  sup_magnified_area: {
    id: 'sup_magnified_area',
    attribute: 'int',
    tier: 2,
    reqLevel: 19,
    name: 'Широкий Резонанс',
    shortName: 'Область +30%',
    icon: '🟣',
    colorHex: '#9F7AEA',
    manaCostMultiplier: 1.2,
    description: '+30% к радиусу и дальности поражения умения.',
    areaRadiusPct: 30,
  },
  sup_profuse_qi: {
    id: 'sup_profuse_qi',
    attribute: 'int',
    tier: 2,
    reqLevel: 19,
    name: 'Избыток Ци',
    shortName: 'Избыток Ци',
    icon: '🟣',
    colorHex: '#8B5CF6',
    manaCostMultiplier: 1.15,
    description: '+50% шанс получить дополнительную Сферу Резонанса при попадании.',
    extraQiChance: 0.5,
  },
  sup_arcane_focus: {
    id: 'sup_arcane_focus',
    attribute: 'int',
    tier: 3,
    reqLevel: 38,
    name: 'Средоточие Стихий',
    shortName: 'Средоточие',
    icon: '🟣',
    colorHex: '#7C3AED',
    manaCostMultiplier: 1.28,
    description: '+32% БОЛЬШЕ урона и +25% к области поражения.',
    moreDamagePct: 32,
    areaRadiusPct: 25,
  },
  sup_astral_convergence: {
    id: 'sup_astral_convergence',
    attribute: 'int',
    tier: 4,
    reqLevel: 56,
    name: 'Астральный Поток',
    shortName: 'Астрал',
    icon: '🔵',
    colorHex: '#6366F1',
    manaCostMultiplier: 1.25,
    description: '+40% доп. урона Молнией и +20% ускорения перезарядки.',
    extraLightningFromBasePct: 40,
    cooldownRecoveryPct: 20,
  },
  sup_primordial_nova: {
    id: 'sup_primordial_nova',
    attribute: 'int',
    tier: 5,
    reqLevel: 75,
    name: 'Первородная Вспышка',
    shortName: 'Вспышка',
    icon: '🟣',
    colorHex: '#A78BFA',
    manaCostMultiplier: 1.35,
    description: '+45% БОЛЬШЕ урона, +35% к области и +22 Святого урона.',
    moreDamagePct: 45,
    areaRadiusPct: 35,
    addedFlatHoly: 22,
  },
};

export const ALL_SUPPORT_GEM_IDS = Object.keys(SUPPORT_GEM_DEFINITIONS) as SupportGemId[];

export function computeSupportGemCapacity(attrs: {
  str: number;
  dex: number;
  int: number;
}): Record<SupportGemAttribute, number> {
  return {
    str: Math.max(0, Math.floor(attrs.str / 5)),
    dex: Math.max(0, Math.floor(attrs.dex / 5)),
    int: Math.max(0, Math.floor(attrs.int / 5)),
  };
}

export function countEquippedSupportGemsByAttribute(
  skills: Iterable<SkillSocketInstanceState>
): Record<SupportGemAttribute, number> {
  const used: Record<SupportGemAttribute, number> = { str: 0, dex: 0, int: 0 };
  for (const sk of skills) {
    for (let i = 0; i < sk.socketCount; i++) {
      const id = sk.sockets[i];
      if (!id) continue;
      const def = SUPPORT_GEM_DEFINITIONS[id];
      if (def) used[def.attribute]++;
    }
  }
  return used;
}

export function canExpandSkillSocketsWithOrb(
  currentSockets: number,
  orbKind: JewellerOrbKind
): { ok: boolean; nextSockets: 1 | 2 | 3 | 4 | 5; reason?: string } {
  const meta = JEWELLER_ORB_META[orbKind];
  if (currentSockets >= meta.targetSockets) {
    return {
      ok: false,
      nextSockets: Math.min(MAX_SKILL_SOCKETS, Math.max(1, currentSockets)) as 1 | 2 | 3 | 4 | 5,
      reason: `Уже ${currentSockets} гнёзд`,
    };
  }
  if (orbKind === 'greater' && currentSockets < 3) {
    return {
      ok: false,
      nextSockets: Math.max(1, currentSockets) as 1 | 2 | 3 | 4 | 5,
      reason: 'Сначала расширьте до 3 гнёзд Малой сферой',
    };
  }
  if (orbKind === 'perfect' && currentSockets < 4) {
    return {
      ok: false,
      nextSockets: Math.max(1, currentSockets) as 1 | 2 | 3 | 4 | 5,
      reason: 'Сначала расширьте до 4 гнёзд Большой сферой',
    };
  }
  return { ok: true, nextSockets: meta.targetSockets };
}

export type ActiveSkillEffectPattern =
  | 'basic_combo'
  | 'dash_palm'
  | 'thunder_cone'
  | 'qi_nova'
  | 'frost_whirl'
  | 'seven_strikes';

export const MAX_SKILL_GEM_LEVEL = 15;

export type SkillGemSectorId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface SkillGemSectorDef {
  sector: SkillGemSectorId;
  reqLevel: number;
  title: string;
  subtitle: string;
}

/**
 * 8 Authentic PoE 2 Skill Gem Circles spanning Lv 1 -> Lv 74
 * (aligned with COMBAT_MANUAL.md: content ceiling Lv 80, max hero Lv 100).
 */
export const SKILL_GEM_CIRCLES: readonly SkillGemSectorDef[] = [
  {
    sector: 1,
    reqLevel: 1,
    title: 'Круг I • Порог',
    subtitle: 'Ур. 1+',
  },
  {
    sector: 2,
    reqLevel: 6,
    title: 'Круг II • Закалка',
    subtitle: 'Ур. 6+',
  },
  {
    sector: 3,
    reqLevel: 14,
    title: 'Круг III • Разлом',
    subtitle: 'Ур. 14+',
  },
  {
    sector: 4,
    reqLevel: 24,
    title: 'Круг IV • Искусность',
    subtitle: 'Ур. 24+',
  },
  {
    sector: 5,
    reqLevel: 36,
    title: 'Круг V • Горнило',
    subtitle: 'Ур. 36+',
  },
  {
    sector: 6,
    reqLevel: 48,
    title: 'Круг VI • Владычество',
    subtitle: 'Ур. 48+',
  },
  {
    sector: 7,
    reqLevel: 62,
    title: 'Круг VII • Затмение',
    subtitle: 'Ур. 62+',
  },
  {
    sector: 8,
    reqLevel: 74,
    title: 'Круг VIII • Вершина',
    subtitle: 'Ур. 74+',
  },
];

export const SKILL_GEM_SECTORS = SKILL_GEM_CIRCLES;

export interface ActiveSkillDefinition {
  id: string;
  classId: SkillTreeClassId;
  sector: SkillGemSectorId;
  name: string;
  icon: string;
  accentHex: string;
  pattern: ActiveSkillEffectPattern;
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
  ailmentTag?: AilmentType;
  ailmentChancePct?: number;
  consumesAllQiForBonus?: boolean;
  grantsGuaranteedQiOnHit?: boolean;
  summary: string;
}

/**
 * COMBAT_MANUAL.md Section 6:
 * Roll initial Support Gem socket count on a newly cut Skill Gem:
 * 55% -> 1 socket, 33% -> 2 sockets, 11% -> 3 sockets, 1% -> 4 sockets.
 */
export function rollInitialSkillSocketCount(rng: SeededRandom): 1 | 2 | 3 | 4 {
  const roll = rng.next() * 100;
  if (roll < 55) return 1;
  if (roll < 88) return 2;
  if (roll < 99) return 3;
  return 4;
}

/**
 * WINDOW 2 ([K]): Path of Exile 2 Active Skill Gem Pool partitioned into 4 Level Sectors.
 * Players cut new skills using Uncut Skill Gems and level them up using Skill Level Gems.
 */
export const ACTIVE_SKILLS_BY_CLASS: Record<SkillTreeClassId, readonly ActiveSkillDefinition[]> = {
  leva_junior: [
    // === SECTOR I (Ур. 1+) ===
    {
      id: 'monk_combo_strike',
      classId: 'leva_junior',
      sector: 1,
      name: 'Серия Монаха',
      icon: '👊',
      accentHex: '#F6AD55',
      pattern: 'basic_combo',
      xPct: 25,
      yPct: 20,
      reqLevel: 1,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'LMB',
      baseManaCost: 0,
      baseCooldownSec: 0,
      baseDamageMultiplier: 1.0,
      damagePerRankPct: 12,
      baseRadius: 1.9,
      summary:
        'Базовая универсальная 3-ударная серия (0 маны, восполняет ману при ударе). На 3-м ударе накапливает или разряжает Сферы Ци.',
    },
    {
      id: 'wind_palm_dash',
      classId: 'leva_junior',
      sector: 1,
      name: 'Выпад Ветра',
      icon: '💨',
      accentHex: '#68D391',
      pattern: 'dash_palm',
      xPct: 75,
      yPct: 20,
      reqLevel: 1,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'RMB',
      baseManaCost: 7,
      baseCooldownSec: 0.9,
      baseDamageMultiplier: 1.35,
      damagePerRankPct: 15,
      baseRadius: 2.2,
      dashDistance: 3.1,
      forcedDominantElement: 'lightning',
      ailmentTag: 'shock',
      ailmentChancePct: 45,
      grantsGuaranteedQiOnHit: true,
      summary:
        'Стремительный рывок к курсору с пробивным ударом ладонью. Гарантированно даёт +1 Сферу Ци и накладывает Шок.',
    },
    // === CIRCLE II (Ур. 6+) ===
    {
      id: 'glacial_palm',
      classId: 'leva_junior',
      sector: 2,
      name: 'Ледяная Ладонь',
      icon: '❄️',
      accentHex: '#38BDF8',
      pattern: 'frost_whirl',
      xPct: 25,
      yPct: 45,
      reqLevel: 6,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyQ',
      baseManaCost: 11,
      baseCooldownSec: 2.2,
      baseDamageMultiplier: 1.45,
      damagePerRankPct: 16,
      baseRadius: 3.1,
      forcedDominantElement: 'cold',
      ailmentTag: 'freeze',
      ailmentChancePct: 70,
      summary:
        'Круговой выброс ледяного вихря вокруг монаха. Охлаждает и быстро заполняет шкалу Заморозки элитных врагов.',
    },
    {
      id: 'searing_palm',
      classId: 'leva_junior',
      sector: 2,
      name: 'Обжигающая Печать',
      icon: '🔥',
      accentHex: '#F97316',
      pattern: 'thunder_cone',
      xPct: 75,
      yPct: 45,
      reqLevel: 6,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyE',
      baseManaCost: 10,
      baseCooldownSec: 1.8,
      baseDamageMultiplier: 1.55,
      damagePerRankPct: 16,
      baseRadius: 2.8,
      forcedDominantElement: 'fire',
      ailmentTag: 'ignite',
      ailmentChancePct: 75,
      summary:
        'Конусный удар раскалённой ладонью, воспламеняющий врагов сильным Поджогом (25% урона огнём в сек.).',
    },
    // === CIRCLE III (Ур. 14+) ===
    {
      id: 'qi_nova_release',
      classId: 'leva_junior',
      sector: 3,
      name: 'Всплеск Резонанса',
      icon: '⚡',
      accentHex: '#FACC15',
      pattern: 'qi_nova',
      xPct: 50,
      yPct: 70,
      reqLevel: 14,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyR',
      baseManaCost: 16,
      baseCooldownSec: 3.5,
      baseDamageMultiplier: 1.85,
      damagePerRankPct: 18,
      baseRadius: 3.7,
      forcedDominantElement: 'lightning',
      ailmentTag: 'shock',
      ailmentChancePct: 85,
      consumesAllQiForBonus: true,
      summary:
        'Разряжает все Сферы Ци в грозовую волну (+40% больше урона за каждую Сферу) и накладывает мощный Шок.',
    },
    // === CIRCLE IV (Ур. 24+) ===
    {
      id: 'seven_sided_barrage',
      classId: 'leva_junior',
      sector: 4,
      name: 'Семь Ударов Пустоты',
      icon: '☠',
      accentHex: '#A855F7',
      pattern: 'seven_strikes',
      xPct: 50,
      yPct: 90,
      reqLevel: 24,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyT',
      baseManaCost: 22,
      baseCooldownSec: 5.0,
      baseDamageMultiplier: 2.35,
      damagePerRankPct: 20,
      baseRadius: 4.1,
      forcedDominantElement: 'chaos',
      ailmentTag: 'poison',
      ailmentChancePct: 90,
      consumesAllQiForBonus: true,
      summary:
        'Вихрь ударов хаоса по области, накладывающий Яд (пробивает Энергетический щит) и поглощающий Сферы Ци.',
    },
  ],

  wanderer: [
    // === SECTOR I (Ур. 1+) ===
    {
      id: 'wanderer_strike',
      classId: 'wanderer',
      sector: 1,
      name: 'Рубящая Серия',
      icon: '🗡',
      accentHex: '#E53E3E',
      pattern: 'basic_combo',
      xPct: 25,
      yPct: 20,
      reqLevel: 1,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'LMB',
      baseManaCost: 0,
      baseCooldownSec: 0,
      baseDamageMultiplier: 1.0,
      damagePerRankPct: 12,
      baseRadius: 2.1,
      summary: 'Базовая 3-ударная серия атак странника (0 маны, восполняет ману за попадание).',
    },
    {
      id: 'heavy_cleave',
      classId: 'wanderer',
      sector: 1,
      name: 'Рассекающий Взмах',
      icon: '🩸',
      accentHex: '#EF4444',
      pattern: 'thunder_cone',
      xPct: 75,
      yPct: 20,
      reqLevel: 1,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'RMB',
      baseManaCost: 8,
      baseCooldownSec: 0.85,
      baseDamageMultiplier: 1.5,
      damagePerRankPct: 15,
      baseRadius: 2.9,
      forcedDominantElement: 'physical',
      ailmentTag: 'bleed',
      ailmentChancePct: 55,
      summary:
        'Тяжёлый широкий взмах по дуге. Накладывает Кровотечение (игнорирует Броню и ЭЩ, +50% урона по движущейся цели).',
    },
    // === CIRCLE II (Ур. 6+) ===
    {
      id: 'ember_slash',
      classId: 'wanderer',
      sector: 2,
      name: 'Пылающий Разрез',
      icon: '🔥',
      accentHex: '#F97316',
      pattern: 'dash_palm',
      xPct: 25,
      yPct: 45,
      reqLevel: 6,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyQ',
      baseManaCost: 11,
      baseCooldownSec: 1.6,
      baseDamageMultiplier: 1.6,
      damagePerRankPct: 16,
      baseRadius: 2.7,
      dashDistance: 2.6,
      forcedDominantElement: 'fire',
      ailmentTag: 'ignite',
      ailmentChancePct: 75,
      summary:
        'Огненный выпад с широким разрезом, поджигающий врагов (Поджог: 25% огненного урона в секунду).',
    },
    {
      id: 'frost_cyclone',
      classId: 'wanderer',
      sector: 2,
      name: 'Ледяной Вихрь',
      icon: '❄️',
      accentHex: '#38BDF8',
      pattern: 'frost_whirl',
      xPct: 75,
      yPct: 45,
      reqLevel: 6,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyE',
      baseManaCost: 12,
      baseCooldownSec: 2.2,
      baseDamageMultiplier: 1.45,
      damagePerRankPct: 16,
      baseRadius: 3.2,
      forcedDominantElement: 'cold',
      ailmentTag: 'freeze',
      ailmentChancePct: 70,
      summary:
        'Вращение оружия с ледяным шквалом вокруг героя. Замедляет врагов Охлаждением и быстро накапливает Заморозку.',
    },
    // === CIRCLE III (Ур. 14+) ===
    {
      id: 'storm_breaker',
      classId: 'wanderer',
      sector: 3,
      name: 'Громовой Пробой',
      icon: '⚡',
      accentHex: '#FACC15',
      pattern: 'qi_nova',
      xPct: 50,
      yPct: 70,
      reqLevel: 14,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyR',
      baseManaCost: 16,
      baseCooldownSec: 3.4,
      baseDamageMultiplier: 1.9,
      damagePerRankPct: 18,
      baseRadius: 3.7,
      forcedDominantElement: 'lightning',
      ailmentTag: 'shock',
      ailmentChancePct: 85,
      summary:
        'Удар по земле, высвобождающий кольцо молний. Накладывает Шок (увеличивает весь входящий урон по врагам).',
    },
    // === CIRCLE IV (Ур. 24+) ===
    {
      id: 'venom_flurry',
      classId: 'wanderer',
      sector: 4,
      name: 'Вихрь Чумных Клинков',
      icon: '☠',
      accentHex: '#22C55E',
      pattern: 'seven_strikes',
      xPct: 50,
      yPct: 90,
      reqLevel: 24,
      maxRank: MAX_SKILL_GEM_LEVEL,
      prerequisites: [],
      defaultHotbarSlot: 'KeyT',
      baseManaCost: 20,
      baseCooldownSec: 4.5,
      baseDamageMultiplier: 2.25,
      damagePerRankPct: 20,
      baseRadius: 4.0,
      forcedDominantElement: 'chaos',
      ailmentTag: 'poison',
      ailmentChancePct: 90,
      summary:
        'Шквал отравленных ударов по области. Складывает неограниченные стаки Яда, обходящие Энергетический щит.',
    },
  ],
};

export interface SkillSocketInstanceState {
  skillId: string;
  rank: number;
  /** Number of Support Gem sockets (2 base -> expandable up to 5 via Jeweller's Orbs!) */
  socketCount: 1 | 2 | 3 | 4 | 5;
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

function clampRank(rank: number): number {
  return Math.max(1, Math.min(MAX_SKILL_GEM_LEVEL, Math.floor(rank)));
}

export function computeActiveSkillWithSockets(
  def: ActiveSkillDefinition,
  state: SkillSocketInstanceState
): ComputedActiveSkillStats {
  const r = clampRank(state.rank);
  let manaMult = 1.0;
  let moreDmgMult = 1.0;
  let speedPct = 0;
  let cdrPct = 0;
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
    if (sup.cooldownRecoveryPct) cdrPct += sup.cooldownRecoveryPct;
    if (sup.areaRadiusPct) areaPct += sup.areaRadiusPct;
    if (sup.extraLightningFromBasePct) extraLightPct += sup.extraLightningFromBasePct;
    if (sup.addedFlatHoly) flatHoly += sup.addedFlatHoly;
    if (sup.extraQiChance) extraQi += sup.extraQiChance;
  }

  const rankMult = 1 + ((r - 1) * def.damagePerRankPct) / 100;
  const rankManaMult = 1 + (r - 1) * 0.05;
  const finalManaCost =
    def.baseManaCost <= 0 ? 0 : Math.max(1, Math.round(def.baseManaCost * rankManaMult * manaMult));
  const finalCooldownSec =
    def.baseCooldownSec <= 0
      ? 0
      : +(def.baseCooldownSec / (1 + Math.max(0, cdrPct) / 100)).toFixed(2);

  return {
    def,
    rank: r,
    finalManaCost,
    finalCooldownSec,
    totalDamageMultiplier: def.baseDamageMultiplier * rankMult * moreDmgMult,
    speedMultiplier: 1 + speedPct / 100,
    effectiveRadius: def.baseRadius * (1 + areaPct / 100),
    extraLightningPct: extraLightPct,
    addedFlatHoly: flatHoly,
    extraQiChance: extraQi,
  };
}
