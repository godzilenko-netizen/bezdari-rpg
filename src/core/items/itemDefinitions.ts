export type EquipmentSlotId =
  | 'mainHand'
  | 'offHand'
  | 'helm'
  | 'chest'
  | 'gloves'
  | 'boots'
  | 'belt'
  | 'cloak'
  | 'amulet'
  | 'ringLeft'
  | 'ringRight';

export type ItemRarity = 'normal' | 'magic' | 'rare' | 'unique';

export type ItemAudioMaterial =
  | 'wood'
  | 'leather'
  | 'iron'
  | 'cloth'
  | 'lantern_chain'
  | 'jewelry';

export interface WeaponCombatStats {
  minDamage: number;
  maxDamage: number;
  /** Attacks per second */
  attackSpeed: number;
  /** Reach in meters */
  range: number;
  /** Total horizontal arc in degrees */
  cleaveArcDeg: number;
  critChance: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  typeLine: string;
  slot: EquipmentSlotId;
  rarity: ItemRarity;
  gridWidth: number;
  gridHeight: number;
  audioMaterial: ItemAudioMaterial;
  iconGlyph: string;
  accentColor: string;
  armor?: number;
  bonusMaxHp?: number;
  bonusMaxMana?: number;
  moveSpeedPct?: number;
  grantsLightRadius?: boolean;
  weapon?: WeaponCombatStats;
  statLines: string[];
  flavorText: string;
}

export const ITEM_DEFINITIONS: Record<string, ItemDefinition> = {
  wooden_sword: {
    id: 'wooden_sword',
    name: 'Тренировочный деревянный меч',
    typeLine: 'Одноручный меч',
    slot: 'mainHand',
    rarity: 'normal',
    gridWidth: 1,
    gridHeight: 3,
    audioMaterial: 'wood',
    iconGlyph: '🗡',
    accentColor: '#b98952',
    weapon: {
      minDamage: 8,
      maxDamage: 13,
      attackSpeed: 1.55,
      range: 2.15,
      cleaveArcDeg: 112,
      critChance: 0.16,
    },
    statLines: [
      'Физический урон: 8–13',
      'Шанс критического удара: 16%',
      'Скорость атаки: 1.55 уд./сек',
      'Дальность ближнего боя: 2.15 м',
    ],
    flavorText: 'Грубо отёсанный ясеневый клинок. Палка, с которой начинается путь каждого безднаря.',
  },

  quilted_brigandine: {
    id: 'quilted_brigandine',
    name: 'Поношенная стёганая куртка',
    typeLine: 'Нагрудный доспех (Лёгкий)',
    slot: 'chest',
    rarity: 'magic',
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'leather',
    iconGlyph: '🥋',
    accentColor: '#6b8fd6',
    armor: 18,
    bonusMaxHp: 25,
    statLines: ['Броня: 18', '+25 к максимуму здоровья', 'Защищает от сквозняка катакомб'],
    flavorText: 'Пахнет дублёной кожей, костром и чужими ошибками.',
  },

  iron_nasal_helm: {
    id: 'iron_nasal_helm',
    name: 'Кованый стальной шлем',
    typeLine: 'Шлем (Тяжёлый)',
    slot: 'helm',
    rarity: 'magic',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'iron',
    iconGlyph: '🪖',
    accentColor: '#6b8fd6',
    armor: 12,
    bonusMaxHp: 10,
    statLines: ['Броня: 12', '+10 к максимуму здоровья'],
    flavorText: 'Холодное северное железо с бронзовым наносником.',
  },

  leather_vambraces: {
    id: 'leather_vambraces',
    name: 'Кожаные наручи странника',
    typeLine: 'Перчатки',
    slot: 'gloves',
    rarity: 'normal',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
    iconGlyph: '🧤',
    accentColor: '#a89f91',
    armor: 6,
    statLines: ['Броня: 6', 'Уверенный хват рукояти'],
    flavorText: 'Берегут костяшки пальцев при знакомстве с местной фауной.',
  },

  traveler_boots: {
    id: 'traveler_boots',
    name: 'Подкованные походные сапоги',
    typeLine: 'Обувь',
    slot: 'boots',
    rarity: 'magic',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
    iconGlyph: '🥾',
    accentColor: '#6b8fd6',
    armor: 8,
    moveSpeedPct: 12,
    statLines: ['Броня: 8', '+12% к скорости передвижения'],
    flavorText: 'Прощайте, отбитые об холодную брусчатку пятки.',
  },

  crimson_cloak: {
    id: 'crimson_cloak',
    name: 'Багровый походный плащ',
    typeLine: 'Накидка',
    slot: 'cloak',
    rarity: 'rare',
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'cloth',
    iconGlyph: '🧣',
    accentColor: '#e0b956',
    armor: 5,
    bonusMaxMana: 15,
    statLines: ['Броня: 5', '+15 к максимуму маны', '+100% к драматичности перекатов'],
    flavorText: 'Даже в одних трусах человек в плаще выглядит так, будто у него есть план.',
  },

  lantern_belt: {
    id: 'lantern_belt',
    name: 'Ремень с железным фонарём',
    typeLine: 'Пояс',
    slot: 'belt',
    rarity: 'rare',
    gridWidth: 2,
    gridHeight: 1,
    audioMaterial: 'lantern_chain',
    iconGlyph: '🏮',
    accentColor: '#e0b956',
    bonusMaxHp: 10,
    bonusMaxMana: 10,
    grantsLightRadius: true,
    statLines: [
      '+10 к максимуму здоровья',
      '+10 к максимуму маны',
      'Озаряет тьму вокруг владельца (Light Radius)',
    ],
    flavorText: 'Тёплый янтарный огонёк — лучший друг попаданца в темноте.',
  },
};

export const STARTER_CHEST_LOOT_IDS: readonly string[] = [
  'wooden_sword',
  'quilted_brigandine',
  'traveler_boots',
  'iron_nasal_helm',
  'leather_vambraces',
  'crimson_cloak',
  'lantern_belt',
];
