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
      xPct: 36,
      yPct: 12,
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
      xPct: 64,
      yPct: 12,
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
      xPct: 26,
      yPct: 28,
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
      yPct: 28,
      reqLevel: 1,
      maxRank: 1,
      prerequisites: ['sm_nimble_hands', 'sm_calm_mind'],
      summary:
        'ОСОБЫЙ УЗЕЛ: открывает Сферы Резонанса (макс. 3). Каждый 3-й удар ЛКМ и криты (35%) создают вращающуюся 3D-сферу Ци (+5% скор. атаки и +3% бега за сферу). При полных сферах 3-й удар выпускает взрывную Волну Ци!',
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
      xPct: 74,
      yPct: 28,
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

    // === TIER 2 SMALL BRIDGES ===
    {
      id: 'sm_crit_nerves',
      name: 'Точки Боли',
      icon: '🎯',
      nodeSize: 'small',
      branchColor: '#F6E05E',
      xPct: 20,
      yPct: 46,
      reqLevel: 4,
      maxRank: 3,
      prerequisites: ['hollow_palm'],
      summary: 'Малый узел: усиливает критические удары монаха.',
      describeAtRank: (r) => [
        `+${10 * r}% к шансу критического удара`,
        `+${8 * r}% к множителю крит-урона`,
      ],
      applyEffect: (r, _a, b) => {
        b.incCritChancePct += 10 * r;
        b.critMultiplierBonusPct += 8 * r;
      },
    },
    {
      id: 'sm_light_step',
      name: 'Лёгкая Стопа',
      icon: '🍃',
      nodeSize: 'small',
      branchColor: '#68D391',
      xPct: 50,
      yPct: 46,
      reqLevel: 4,
      maxRank: 3,
      prerequisites: ['qi_flow'],
      summary: 'Малый узел: ускорение бега и отката переката.',
      describeAtRank: (r) => [
        `+${4 * r}% к скорости передвижения`,
        `+${5 * r}% к CDR Переката и Спринта`,
      ],
      applyEffect: (r, _a, b) => {
        b.moveSpeedPct += 4 * r;
        b.cdrPct += 5 * r;
      },
    },
    {
      id: 'sm_spirit_ward',
      name: 'Духовный Покров',
      icon: '✨',
      nodeSize: 'small',
      branchColor: '#D69E2E',
      xPct: 80,
      yPct: 46,
      reqLevel: 4,
      maxRank: 3,
      prerequisites: ['monk_breath'],
      summary: 'Малый узел: сопротивления всем стихиям и энергощит.',
      describeAtRank: (r) => [
        `+${5 * r}% ко всем стихийным резистам`,
        `+${6 * r} к плоскому Энергетическому щиту`,
      ],
      applyEffect: (r, _a, b) => {
        b.resistances.fire += 5 * r;
        b.resistances.cold += 5 * r;
        b.resistances.lightning += 5 * r;
        b.flatEnergyShield += 6 * r;
      },
    },

    // === TIER 3 NOTABLES ===
    {
      id: 'staff_and_storm',
      name: 'Громовые Меридианы',
      icon: '⚡',
      nodeSize: 'notable',
      branchColor: '#F6E05E',
      xPct: 20,
      yPct: 66,
      reqLevel: 8,
      maxRank: 5,
      prerequisites: ['sm_crit_nerves'],
      summary:
        'Большой узел: конвертирует часть физического урона в Молнию, усиливает посохи и кулаки и расширяет запас Сфер Ци.',
      describeAtRank: (r) => [
        `Конвертирует ${10 * r}% физ. урона в Молнию`,
        `+${3 * r} плоского урона Молнией к атакам`,
        r >= 3 ? `+1 к максимуму Сфер Резонанса (с 3-го ранга)` : `На 3-м ранге: +1 Сфера Резонанса`,
      ],
      applyEffect: (r, _a, b, mods) => {
        b.physConversionPct.lightning += 10 * r;
        b.addedFlatDamage.lightning += 3 * r;
        if (r >= 3) mods.maxQiCharges += 1;
      },
    },
    {
      id: 'silk_armor',
      name: 'Шёлковый Доспех и Ветер',
      icon: '🥋',
      nodeSize: 'notable',
      branchColor: '#4FD1C5',
      xPct: 50,
      yPct: 66,
      reqLevel: 8,
      maxRank: 5,
      prerequisites: ['sm_light_step'],
      summary:
        'Большой узел: повышает Уворот и Энергетический щит, а выход из Переката ускоряет следующую атаку.',
      describeAtRank: (r) => [
        `+${12 * r}% к Увороту и максимуму Энергетического щита`,
        `После переката (1.2с): +${8 * r}% к скорости атаки`,
      ],
      applyEffect: (r, _a, b, mods) => {
        b.incEvasionPct += 12 * r;
        b.incEnergyShieldPct += 12 * r;
        mods.windStepAttackSpeedPct += 8 * r;
      },
    },
    {
      id: 'diamond_soul',
      name: 'Алмазная Душа',
      icon: '💎',
      nodeSize: 'notable',
      branchColor: '#81E6D9',
      xPct: 80,
      yPct: 66,
      reqLevel: 8,
      maxRank: 5,
      prerequisites: ['sm_spirit_ward'],
      summary: 'Большой узел: укрепляет редкие сопротивления Святому и Хаосу и максимум ХП.',
      describeAtRank: (r) => [
        `+${4 * r}% к сопротивлениям Святому и Хаосу`,
        `+${3 * r}% к максимуму Здоровья`,
      ],
      applyEffect: (r, _a, b) => {
        b.resistances.holy += 4 * r;
        b.resistances.chaos += 4 * r;
        b.incHpPct += 3 * r;
      },
    },

    // === TIER 4 CAPSTONE KEYSTONES (ОСОБЫЕ УЗЛЫ) ===
    {
      id: 'keystone_storm_avatar',
      name: 'Сверхрезонанс Бури',
      icon: '🌩',
      nodeSize: 'keystone',
      branchColor: '#F6E05E',
      xPct: 20,
      yPct: 86,
      reqLevel: 12,
      maxRank: 1,
      prerequisites: ['staff_and_storm'],
      summary:
        'ОСОБЫЙ УЗЕЛ: даёт +1 к максимуму Сфер Резонанса, 25% шанс получить сразу 2 сферы за удар и на 25% БОЛЬШЕ урона Волны Ци.',
      describeAtRank: () => [
        `+1 к максимуму Сфер Резонанса`,
        `25% шанс зажечь сразу 2 Сферы Ци при попадании`,
        `На 25% БОЛЬШЕ урона Волны Резонанса`,
      ],
      applyEffect: (_r, _a, _b, mods) => {
        mods.maxQiCharges += 1;
        mods.qiDoubleChargeChance += 0.25;
        mods.qiWaveDamageMultiplier += 0.25;
      },
    },
    {
      id: 'reed_dance',
      name: 'Танец Тростника',
      icon: '🛡',
      nodeSize: 'keystone',
      branchColor: '#68D391',
      xPct: 50,
      yPct: 86,
      reqLevel: 12,
      maxRank: 1,
      prerequisites: ['silk_armor'],
      summary:
        'ОСОБЫЙ УЗЕЛ (в духе Ghost Dance из PoE 2): даёт плоский Энергетический щит в размере 15% от итогового Уворота, а каждый Перекат мгновенно восстанавливает 10% макс. ЭЩ!',
      describeAtRank: () => [
        `Максимум Энерг. щита увеличен на 15% от итогового Уворота`,
        `Каждый Перекат мгновенно восстанавливает 10% макс. ЭЩ`,
      ],
      applyEffect: (_r, _a, _b, mods) => {
        mods.evasionToEsRatio += 0.15;
        mods.esRestoreOnDodgePct += 10;
      },
    },
    {
      id: 'void_or_light',
      name: 'Длань Света и Бездны',
      icon: '🌀',
      nodeSize: 'keystone',
      branchColor: '#9F7AEA',
      xPct: 80,
      yPct: 86,
      reqLevel: 12,
      maxRank: 1,
      prerequisites: ['diamond_soul'],
      summary:
        'ОСОБЫЙ УЗЕЛ: добавляет +6 Святого урона (80% фикс.), 15% физ. урона как доп. урон Хаосом и 4% Вампиризма здоровья от ударов!',
      describeAtRank: () => [
        `+6 к плоскому Святому урону (нулевой разброс)`,
        `Получить 15% физ. урона как доп. урон Хаосом`,
        `4% прямого урона похищается в Здоровье (Leech)`,
      ],
      applyEffect: (_r, _a, b, mods) => {
        b.addedFlatDamage.holy += 6;
        mods.physGainedAsExtraChaosPct += 15;
        mods.lifeLeechPct += 4;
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
      xPct: 38,
      yPct: 18,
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
      xPct: 62,
      yPct: 18,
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
    {
      id: 'w_key_bastion',
      name: 'Несокрушимый Бастион',
      icon: '🛡',
      nodeSize: 'keystone',
      branchColor: '#63B3ED',
      xPct: 50,
      yPct: 52,
      reqLevel: 4,
      maxRank: 1,
      prerequisites: ['w_sm_str', 'w_notable_arms'],
      summary: 'ОСОБЫЙ УЗЕЛ: +10% к шансу Блока и +10% ко всем стихийным резистам.',
      describeAtRank: () => [`+10% к шансу Блока`, `+10% ко всем стихийным резистам`],
      applyEffect: (_r, _a, b) => {
        b.blockChancePct += 10;
        b.resistances.fire += 10;
        b.resistances.cold += 10;
        b.resistances.lightning += 10;
      },
    },
  ],
};

export function getSkillTreeForClass(classId: SkillTreeClassId): ClassSkillTreeSpec {
  return classId === 'leva_junior' ? LEVA_MONK_SKILL_TREE : WANDERER_SKILL_TREE;
}
