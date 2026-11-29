import {
  EquipmentStatBonuses,
  WeaponBaseTemplate,
  createZeroBonuses,
} from '../combat/arpgManualStats';

/**
 * 10 Canonical Combat Equipment Slots from Manual Section 6
 * + 1 Cosmetic Appearance Slot for the 3D Cloak.
 */
export type EquipmentSlotId =
  | 'mainHand'
  | 'offHand'
  | 'helm'
  | 'chest'
  | 'gloves'
  | 'boots'
  | 'belt'
  | 'amulet'
  | 'ring1'
  | 'ring2'
  | 'cosmeticCloak';

export type ItemRarity = 'normal' | 'magic' | 'rare' | 'unique';

export type ArmorBaseArchetypeId = 'str_armor' | 'dex_evasion' | 'int_es' | 'dex_int_monk';

export type ItemAudioMaterial =
  | 'wood'
  | 'leather'
  | 'iron'
  | 'cloth'
  | 'lantern_chain'
  | 'jewelry';

export type AffixSlotKind = 'implicit' | 'prefix' | 'suffix';

export interface ItemAffixDisplay {
  kind: AffixSlotKind;
  tier: 1 | 2 | 3 | 4 | 5;
  modGroup: string;
  label: string;
  rangeLabel: string;
}

/**
 * Explicit Path of Exile-style Local Defense Base shown directly in the header of every
 * Normal (White), Magic (Blue), and Rare (Yellow) armor/shield piece!
 */
export interface ItemDefenseHeaderStats {
  baseArmor?: number;
  effectiveArmor?: number;
  baseEvasion?: number;
  effectiveEvasion?: number;
  baseEnergyShield?: number;
  effectiveEnergyShield?: number;
  baseBlockChancePct?: number;
  effectiveBlockChancePct?: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  typeLine: string;
  slot: EquipmentSlotId;
  rarity: ItemRarity;
  itemLevel: number;
  gridWidth: number;
  gridHeight: number;
  audioMaterial: ItemAudioMaterial;
  iconGlyph: string;
  visualWeaponKind?: 'sword' | 'quarterstaff';
  reqStr?: number;
  reqDex?: number;
  reqInt?: number;
  weapon?: WeaponBaseTemplate;
  defenseHeader?: ItemDefenseHeaderStats;
  affixes: ItemAffixDisplay[];
  applyBonuses?: (b: EquipmentStatBonuses) => void;
  flavorText: string;
}

export const ITEM_DEFINITIONS: Record<string, ItemDefinition> = {
  wooden_sword: {
    id: 'wooden_sword',
    name: 'Тренировочный деревянный меч',
    typeLine: 'Одноручный меч',
    slot: 'mainHand',
    rarity: 'magic',
    itemLevel: 3,
    gridWidth: 1,
    gridHeight: 3,
    audioMaterial: 'wood',
    iconGlyph: '🗡',
    visualWeaponKind: 'sword',
    reqStr: 6,
    reqDex: 8,
    weapon: {
      baseDamage: 11,
      baseAttackSpeed: 1.5,
      baseCritChancePct: 6.5,
      range: 2.15,
      cleaveArcDeg: 112,
      addedDamageEffectiveness: 1.0,
      isUnarmed: false,
    },
    affixes: [
      {
        kind: 'implicit',
        tier: 5,
        modGroup: 'implicit_sword_acc',
        label: '+35 к Меткости (Встроенное)',
        rangeLabel: '30–40',
      },
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_phys_wpn',
        label: '+3 к физическому урону',
        rangeLabel: '2–4',
      },
    ],
    applyBonuses: (b) => {
      b.flatAccuracy += 35;
      b.addedFlatDamage.physical += 3;
    },
    flavorText: 'Грубо отёсанный ясеневый клинок. Палка, с которой начинается путь каждого безднаря.',
  },

  monk_quarterstaff: {
    id: 'monk_quarterstaff',
    name: 'Окованный боевой шест послушника',
    typeLine: 'Боевой посох Монаха (DEX / INT)',
    slot: 'mainHand',
    rarity: 'magic',
    itemLevel: 5,
    gridWidth: 2,
    gridHeight: 4,
    audioMaterial: 'wood',
    iconGlyph: '🥢',
    visualWeaponKind: 'quarterstaff',
    reqDex: 12,
    reqInt: 10,
    weapon: {
      baseDamage: 16,
      baseAttackSpeed: 1.42,
      baseCritChancePct: 7.5,
      range: 2.48,
      cleaveArcDeg: 128,
      addedDamageEffectiveness: 1.25,
      isUnarmed: false,
    },
    defenseHeader: {
      baseBlockChancePct: 20,
      effectiveBlockChancePct: 20,
    },
    affixes: [
      {
        kind: 'implicit',
        tier: 5,
        modGroup: 'implicit_staff_block',
        label: '+20% шанс блока боевым посохом (Встроенное)',
        rangeLabel: '20%',
      },
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'wpn_flat_light',
        label: '+4 к урону Молнией',
        rangeLabel: '2–4',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'inc_as',
        label: '+8% к скорости атаки',
        rangeLabel: '5–8%',
      },
    ],
    applyBonuses: (b) => {
      b.blockChancePct += 20;
      b.addedFlatDamage.lightning += 4;
      b.incAttackSpeedPct += 8;
    },
    flavorText: 'Ясеневый шест с бронзовыми набалдашниками — гудит при каждом вращении.',
  },

  oak_buckler: {
    id: 'oak_buckler',
    name: 'Окованный щит дозорного',
    typeLine: 'Малый щит (Броня)',
    slot: 'offHand',
    rarity: 'magic',
    itemLevel: 4,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'wood',
    iconGlyph: '🛡',
    reqStr: 6,
    defenseHeader: {
      baseBlockChancePct: 24,
      effectiveBlockChancePct: 28,
      baseArmor: 16,
      effectiveArmor: 28,
    },
    affixes: [
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_armor_shield',
        label: '+12 к Броне',
        rangeLabel: '7–14',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'res_fire',
        label: '+10% к сопротивлению Огню',
        rangeLabel: '8–12%',
      },
    ],
    applyBonuses: (b) => {
      b.blockChancePct += 28;
      b.flatArmor += 28;
      b.resistances.fire += 10;
    },
    flavorText: 'Принимает на себя и ржавые стрелы, и неловкие оправдания.',
  },

  quilted_brigandine: {
    id: 'quilted_brigandine',
    name: 'Поношенная стёганая куртка',
    typeLine: 'Нагрудник (Уклонение / Энерг. щит)',
    slot: 'chest',
    rarity: 'rare',
    itemLevel: 5,
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'leather',
    iconGlyph: '🥋',
    reqDex: 10,
    reqInt: 8,
    defenseHeader: {
      baseEvasion: 28,
      effectiveEvasion: 52,
      baseEnergyShield: 12,
      effectiveEnergyShield: 22,
    },
    affixes: [
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_evasion',
        label: '+24 к Увороту',
        rangeLabel: '22–45',
      },
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_hp_chest',
        label: '+14 к максимуму Здоровья',
        rangeLabel: '8–14',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'res_fire',
        label: '+12% к сопротивлению Огню',
        rangeLabel: '8–12%',
      },
    ],
    applyBonuses: (b) => {
      b.flatEvasion += 52;
      b.flatEnergyShield += 22;
      b.flatHp += 14;
      b.resistances.fire += 12;
    },
    flavorText: 'Пахнет дублёной кожей, костром и чужими ошибками.',
  },

  iron_nasal_helm: {
    id: 'iron_nasal_helm',
    name: 'Кованый стальной шлем',
    typeLine: 'Шлем (Броня)',
    slot: 'helm',
    rarity: 'magic',
    itemLevel: 4,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'iron',
    iconGlyph: '🪖',
    reqStr: 6,
    defenseHeader: {
      baseArmor: 18,
      effectiveArmor: 30,
    },
    affixes: [
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_armor',
        label: '+12 к Броне',
        rangeLabel: '7–14',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'res_cold',
        label: '+11% к сопротивлению Льду',
        rangeLabel: '8–12%',
      },
    ],
    applyBonuses: (b) => {
      b.flatArmor += 30;
      b.resistances.cold += 11;
    },
    flavorText: 'Холодное северное железо с рунической подкладкой под куполом.',
  },

  leather_vambraces: {
    id: 'leather_vambraces',
    name: 'Кожаные наручи странника',
    typeLine: 'Перчатки (Уклонение)',
    slot: 'gloves',
    rarity: 'rare',
    itemLevel: 4,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
    iconGlyph: '🧤',
    reqDex: 10,
    defenseHeader: {
      baseEvasion: 16,
      effectiveEvasion: 34,
    },
    affixes: [
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_ev_gloves',
        label: '+18 к Увороту',
        rangeLabel: '10–20',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'inc_as',
        label: '+8% к скорости атаки',
        rangeLabel: '5–8%',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'res_lightning',
        label: '+10% к сопротивлению Молнии',
        rangeLabel: '8–12%',
      },
    ],
    applyBonuses: (b) => {
      b.flatEvasion += 34;
      b.incAttackSpeedPct += 8;
      b.resistances.lightning += 10;
    },
    flavorText: 'Берегут костяшки пальцев и слегка искрят в сырую погоду.',
  },

  traveler_boots: {
    id: 'traveler_boots',
    name: 'Подкованные походные сапоги',
    typeLine: 'Сапоги (Уклонение)',
    slot: 'boots',
    rarity: 'rare',
    itemLevel: 4,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
    iconGlyph: '🥾',
    reqDex: 8,
    defenseHeader: {
      baseEvasion: 16,
      effectiveEvasion: 16,
    },
    affixes: [
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'move_speed',
        label: '+14% к скорости передвижения',
        rangeLabel: '10–14%',
      },
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_hp',
        label: '+8 к максимуму Здоровья',
        rangeLabel: '5–9',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'cdr_mobility',
        label: '+6% к ускорению перезарядки переката и регена бега',
        rangeLabel: '4–6%',
      },
    ],
    applyBonuses: (b) => {
      b.flatEvasion += 16;
      b.moveSpeedPct += 14;
      b.flatHp += 8;
      b.cdrPct += 6;
    },
    flavorText: 'Прощайте, отбитые об холодную брусчатку пятки.',
  },

  lantern_belt: {
    id: 'lantern_belt',
    name: 'Ремень с железным фонарём',
    typeLine: 'Пояс',
    slot: 'belt',
    rarity: 'rare',
    itemLevel: 5,
    gridWidth: 2,
    gridHeight: 1,
    audioMaterial: 'lantern_chain',
    iconGlyph: '🏮',
    affixes: [
      {
        kind: 'implicit',
        tier: 5,
        modGroup: 'implicit_lantern',
        label: 'Озаряет тьму и разгоняет туман вокруг владельца',
        rangeLabel: 'Light Radius',
      },
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_hp_belt',
        label: '+12 к максимуму Здоровья',
        rangeLabel: '8–14',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'res_holy',
        label: '+7% к Святому сопротивлению',
        rangeLabel: '4–7%',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'hp_regen',
        label: '+2.4 регенерации Здоровья в сек.',
        rangeLabel: '1.5–3.0',
      },
    ],
    applyBonuses: (b) => {
      b.grantsLightRadius = true;
      b.flatHp += 12;
      b.resistances.holy += 7;
      b.hpRegenPerSec += 2.4;
    },
    flavorText: 'Тёплый янтарный огонёк — лучший друг попаданца в густом тумане.',
  },

  ashlight_amulet: {
    id: 'ashlight_amulet',
    name: 'Оберег Пепельного Света',
    typeLine: 'Амулет',
    slot: 'amulet',
    rarity: 'rare',
    itemLevel: 5,
    gridWidth: 1,
    gridHeight: 1,
    audioMaterial: 'jewelry',
    iconGlyph: '📿',
    affixes: [
      {
        kind: 'implicit',
        tier: 5,
        modGroup: 'implicit_all_ele_res',
        label: '+5% ко всем стихийным сопротивлениям (Встроенное)',
        rangeLabel: '4–6%',
      },
      {
        kind: 'prefix',
        tier: 5,
        modGroup: 'flat_holy_dmg',
        label: '+2 к Святому урону к атакам и заклинаниям',
        rangeLabel: '1–2',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'all_attrs',
        label: '+3 ко всем атрибутам (STR, DEX, INT)',
        rangeLabel: '2–3',
      },
      {
        kind: 'suffix',
        tier: 5,
        modGroup: 'res_chaos',
        label: '+6% к сопротивлению Хаосу',
        rangeLabel: '4–7%',
      },
    ],
    applyBonuses: (b) => {
      b.resistances.fire += 5;
      b.resistances.cold += 5;
      b.resistances.lightning += 5;
      b.addedFlatDamage.holy += 2;
      b.flatStr += 3;
      b.flatDex += 3;
      b.flatInt += 3;
      b.resistances.chaos += 6;
    },
    flavorText: 'Хранит кроху рассвета там, где солнце забыло дорогу.',
  },

  crimson_cloak: {
    id: 'crimson_cloak',
    name: 'Багровый походный плащ',
    typeLine: 'Косметическая накидка (Внешность)',
    slot: 'cosmeticCloak',
    rarity: 'unique',
    itemLevel: 1,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'cloth',
    iconGlyph: '🧣',
    affixes: [
      {
        kind: 'implicit',
        tier: 1,
        modGroup: 'cosmetic_only',
        label: 'Не занимает боевой слот (Чистый стиль попаданца)',
        rangeLabel: 'Косметика',
      },
    ],
    flavorText: 'Даже в одних трусах человек в плаще выглядит так, будто у него есть план.',
  },
};

export const STARTER_CHEST_LOOT_IDS: readonly string[] = [
  'wooden_sword',
  'oak_buckler',
  'quilted_brigandine',
  'iron_nasal_helm',
  'leather_vambraces',
  'traveler_boots',
  'lantern_belt',
  'ashlight_amulet',
  'crimson_cloak',
];

export function accumulateEquipmentBonuses(
  equippedDefs: Iterable<ItemDefinition>
): EquipmentStatBonuses {
  const bonuses = createZeroBonuses();
  for (const d of equippedDefs) {
    d.applyBonuses?.(bonuses);
  }
  return bonuses;
}
