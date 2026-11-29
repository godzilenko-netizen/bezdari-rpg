import { EquipmentStatBonuses } from '../combat/arpgManualStats';

export type SkillTreeClassId = 'wanderer' | 'leva_junior';

/**
 * 3 Node Tiers in the Passive Skill Tree Window [P]:
 * - 'small': Малый пассивный узел (круглый)
 * - 'notable': Большой значимый узел (крупный в золотой оправе)
 * - 'keystone': Особый ключевой талант (крупный алмаз, определяющий механику билда)
 */
export type PassiveNodeTierKind = 'small' | 'notable' | 'keystone';

export interface SkillSynergySpec {
  sourceNodeId: string;
  sourceName: string;
  bonusPerRankPct: number;
  description: string;
}

export interface ComputedSkillModifiers {
  qiFlowEnabled: boolean;
  maxQiCharges: number;
  qiDurationSec: number;
  qiAttackSpeedPerChargePct: number;
  qiMoveSpeedPerChargePct: number;
  qiCritGainChance: number;
  qiDoubleChargeChance: number;
  qiWaveDamageMultiplier: number;
  qiWaveRadius: number;
  qiWaveHealFlat: number;

  hollowPalmBaseCritPct: number;
  hollowPalmFlatPhys: number;
  hollowPalmDexPerFlatPhys: number;
  hollowPalmAttackSpeedPct: number;

  windStepAttackSpeedPct: number;
  evasionToEsRatio: number;
  esRestoreOnDodgePct: number;

  physGainedAsExtraChaosPct: number;
  lifeLeechPct: number;
  moreAttackDamagePct: number;
}

export function createZeroSkillModifiers(): ComputedSkillModifiers {
  return {
    qiFlowEnabled: false,
    maxQiCharges: 0,
    qiDurationSec: 8.0,
    qiAttackSpeedPerChargePct: 0,
    qiMoveSpeedPerChargePct: 0,
    qiCritGainChance: 0,
    qiDoubleChargeChance: 0,
    qiWaveDamageMultiplier: 1.0,
    qiWaveRadius: 3.1,
    qiWaveHealFlat: 0,

    hollowPalmBaseCritPct: 5.0,
    hollowPalmFlatPhys: 0,
    hollowPalmDexPerFlatPhys: 0,
    hollowPalmAttackSpeedPct: 0,

    windStepAttackSpeedPct: 0,
    evasionToEsRatio: 0,
    esRestoreOnDodgePct: 0,

    physGainedAsExtraChaosPct: 0,
    lifeLeechPct: 0,
    moreAttackDamagePct: 0,
  };
}

export interface SkillNodeDefinition {
  id: string;
  name: string;
  icon: string;
  nodeSize: PassiveNodeTierKind;
  branchColor: string;
  /** X (0..100%) and Y (0..100%) coordinates on the unified Passive Tree board [P] */
  xPct: number;
  yPct: number;
  reqLevel: number;
  maxRank: number;
  prerequisites: readonly string[];
  synergies?: readonly SkillSynergySpec[];
  summary: string;
  describeAtRank: (rank: number, allocated: Readonly<Record<string, number>>) => string[];
  applyEffect: (
    rank: number,
    allocated: Readonly<Record<string, number>>,
    bonuses: EquipmentStatBonuses,
    mods: ComputedSkillModifiers,
    isUnarmed: boolean
  ) => void;
}

export interface ClassSkillTreeSpec {
  classId: SkillTreeClassId;
  treeTitle: string;
  treeSubtitle: string;
  ascendancyPreviewTitle: string;
  ascendancyUnlockLevel: number;
  nodes: readonly SkillNodeDefinition[];
}

/**
 * WINDOW 1 ([P]): Passive Talent Tree for "Лёва младший" (Монах)
 * Features Small (Малые), Notable (Большие) and Keystone (Особые) nodes on one branching board!
 */
export const LEVA_MONK_SKILL_TREE: ClassSkillTreeSpec = {
  classId: 'leva_junior',
  treeTitle: 'Древо Пассивных Талантов [P] — Лёва младший (Монах)',
  treeSubtitle:
    'Малые узлы (круглые), Большие значимые пассивки (золотые) и Особые ключевые механики (алмазы)',
  ascendancyPreviewTitle: 'Возвышение Монаха (Откроется на 25 ур.)',
  ascendancyUnlockLevel: 25,
  nodes: [
    // === STEMS FROM CLASS ORIGIN (SMALL PASSIVES) ===
    {
      id: 'sm_nimble_hands',
      name: 'Быстрые Кисти',
      icon: '⚡',
      nodeSize: 'small',
      branchColor: '#F6AD55',
      xPct: 44,
      yPct: 36,
      reqLevel: 1,
      maxRank: 3,
      prerequisites: [],
      summary: 'Малый узел: базовая скорость атак и меткость монаха.',
      describeAtRank: (r) => [`+${4 * r}% к скорости атаки`, `+${16 * r} к Меткости`],
      applyEffect: (r, _a, b) => {
        b.incAttackSpeedPct += 4 * r;
        b.flatAccuracy += 16 * r;
      },
    },
    {
      id: 'sm_calm_mind',
      name: 'Ясность Ума',
      icon: '💧',
      nodeSize: 'small',
      branchColor: '#63B3ED',
      xPct: 56,
      yPct: 36,
      reqLevel: 1,
      maxRank: 3,
      prerequisites: [],
      summary: 'Малый узел: запас маны и начальный уворот.',
      describeAtRank: (r) => [`+${8 * r} к максимуму Маны`, `+${8 * r} к плоскому Увороту`],
      applyEffect: (r, _a, b) => {
        b.flatMana += 8 * r;
        b.flatEvasion += 8 * r;
      },
    },

    // === CORE TIER 1 NOTABLE & KEYSTONE (HOLLOW PALM + QI FLOW) ===
    {
      id: 'hollow_palm',
      name: 'Пустая Ладонь',
      icon: '✋',
      nodeSize: 'notable',
      branchColor: '#F6AD55',
      xPct: 37,
      yPct: 50,
      reqLevel: 1,
      maxRank: 5,
      prerequisites: ['sm_nimble_hands'],
      summary:
        'Большой узел: превращает голые руки Лёвы в смертельное оружие с базовым критом 7.5% и скейлом от Ловкости.',
      describeAtRank: (r) => [
        `Без оружия: базовый шанс крита кулаков 7.5%`,
        `Без оружия: +${6 * r} плоского физ. урона (+1 за каждые 4 DEX)`,
        `Без оружия: +${5 * r}% к скорости атаки`,
      ],
      applyEffect: (r, _a, b, mods, isUnarmed) => {
        if (isUnarmed) {
          mods.hollowPalmBaseCritPct = 7.5;
          mods.hollowPalmFlatPhys += 6 * r;
          mods.hollowPalmDexPerFlatPhys = 4;
          b.incAttackSpeedPct += 5 * r;
        }
        mods.qiWaveDamageMultiplier += 0.08 * r;
      },
    },
    {
      id: 'qi_flow',
      name: 'Поток Ци: Сферы Резонанса',
      icon: '💠',
      nodeSize: 'keystone',
      branchColor: '#63B3ED',
      xPct: 50,
      yPct: 50,
      reqLevel: 1,
      maxRank: 1,
      prerequisites: ['sm_nimble_hands', 'sm_calm_mind'],
      summary:
        'Открывает Сферы Резонанса (до 3). Каждый 3-й удар серии и критические удары (35%) создают вращающуюся сферу Ци (+5% скорости атаки и +3% скорости бега за сферу). При полных сферах 3-й удар выпускает взрывную Волну Ци.',
      describeAtRank: () => [
        `Максимум 3 Сферы Резонанса (длительность 8 сек)`,
        `Каждая сфера: +5% скорости атаки и +3% скорости бега`,
        `При полных сферах 3-й удар серии вызывает взрыв Волны Ци`,
      ],
      applyEffect: (_r, _a, _b, mods) => {
        mods.qiFlowEnabled = true;
        mods.maxQiCharges += 3;
        mods.qiAttackSpeedPerChargePct += 5;
        mods.qiMoveSpeedPerChargePct += 3;
        mods.qiCritGainChance = 0.35;
        mods.qiWaveDamageMultiplier += 0.45;
      },
    },
    {
      id: 'monk_breath',
      name: 'Дыхание Монаха',
      icon: '🧘',
      nodeSize: 'notable',
      branchColor: '#90CDF4',
      xPct: 63,
      yPct: 50,
      reqLevel: 2,
      maxRank: 5,
      prerequisites: ['sm_calm_mind'],
      summary: 'Большой узел: восстанавливает ману ударами и ускоряет регенерацию здоровья.',
      describeAtRank: (r) => [
        `+${r} к восполнению Маны при ударе`,
        `+${(1.6 * r).toFixed(1)} регенерации Здоровья в сек.`,
      ],
      applyEffect: (r, _a, b) => {
        b.manaOnHit += r;
        b.hpRegenPerSec += 1.6 * r;
      },
    },

  ],
};

export const WANDERER_SKILL_TREE: ClassSkillTreeSpec = {
  classId: 'wanderer',
  treeTitle: 'Древо Пассивных Талантов [P] — Базовый Попаданец',
  treeSubtitle: 'Базовые малые, большие и особые пассивки Странника',
  ascendancyPreviewTitle: 'Возвышение Странника (Откроется на 25 ур.)',
  ascendancyUnlockLevel: 25,
  nodes: [
    {
      id: 'w_sm_str',
      name: 'Закалка Тела',
      icon: '❤',
      nodeSize: 'small',
      branchColor: '#E53E3E',
      xPct: 44,
      yPct: 36,
      reqLevel: 1,
      maxRank: 3,
      prerequisites: [],
      summary: 'Малый узел: запас здоровья и броня.',
      describeAtRank: (r) => [`+${10 * r} к Здоровью`, `+${10 * r} к Броне`],
      applyEffect: (r, _a, b) => {
        b.flatHp += 10 * r;
        b.flatArmor += 10 * r;
      },
    },
    {
      id: 'w_notable_arms',
      name: 'Выучка Ополченца',
      icon: '🗡',
      nodeSize: 'notable',
      branchColor: '#ECC94B',
      xPct: 56,
      yPct: 36,
      reqLevel: 1,
      maxRank: 5,
      prerequisites: [],
      summary: 'Большой узел: увеличивает физический урон и меткость.',
      describeAtRank: (r) => [`+${10 * r}% к физическому урону`, `+${20 * r} к Меткости`],
      applyEffect: (r, _a, b) => {
        b.incDamagePct.physical += 10 * r;
        b.flatAccuracy += 20 * r;
      },
    },
  ],
};

export function getSkillTreeForClass(classId: SkillTreeClassId): ClassSkillTreeSpec {
  return classId === 'leva_junior' ? LEVA_MONK_SKILL_TREE : WANDERER_SKILL_TREE;
}