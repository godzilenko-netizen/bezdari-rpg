import { EquipmentStatBonuses, ResistanceType, WeaponAttackMode } from '../combat/arpgManualStats';
import {
  AffixSlotKind,
  ArmorBaseArchetypeId,
  ArmorVisualId,
  ArmorVisualSlot,
  EquipmentSlotId,
  FlaskSpec,
  ItemAffixDisplay,
  ItemAudioMaterial,
  ItemDefenseHeaderStats,
  ItemDefinition,
  ItemRarity,
  OffHandVisualKind,
  WeaponTier,
  WeaponVisualKind,
  resolveArmorBaseTemplate,
  resolveFlaskBaseForIlvl,
  resolveOffHandBaseForIlvl,
  resolveWeaponBaseForIlvl,
} from '../items/itemDefinitions';
import { SeededRandom } from '../math/random';
import { clamp } from '../math/vec2';

export type AffixTier = 1 | 2 | 3 | 4 | 5;

export type CraftingStoneId =
  | 'transmute'
  | 'augment_rare'
  | 'saturate'
  | 'distort'
  | 'sever'
  | 'calibrate';

export interface CraftingStoneSpec {
  id: CraftingStoneId;
  name: string;
  shortName: string;
  icon: string;
  accentHex: string;
  description: string;
}

/**
 * All 6 Canonical Crafting Stones updated to strict Path of Exile rarity mod limits:
 * - Normal (White): 0 mods (pure base defense/weapon stat)
 * - Magic (Blue): 1–2 mods max (up to 1 prefix + 1 suffix)
 * - Rare (Yellow): 3–6 mods (up to 3 prefixes + 3 suffixes; guaranteed >= 3 on creation/augment!)
 */
export const CRAFTING_STONES: readonly CraftingStoneSpec[] = [
  {
    id: 'transmute',
    name: 'Камень Преображения',
    shortName: 'Преображение',
    icon: '🔷',
    accentHex: '#4299E1',
    description:
      'Превращает Обычный (белый) предмет в Магический (синий), генерируя 1–2 свойства (макс. 1 преф. + 1 суфф.).',
  },
  {
    id: 'augment_rare',
    name: 'Камень Возвышения',
    shortName: 'Возвышение',
    icon: '🔶',
    accentHex: '#ECC94B',
    description:
      'Превращает Синий предмет в Редкий (жёлтый), гарантированно доводя число свойств минимум до 3–4 (потолок 6).',
  },
  {
    id: 'saturate',
    name: 'Камень Насыщения',
    shortName: 'Насыщение',
    icon: '🌟',
    accentHex: '#F6AD55',
    description:
      'Добавляет +1 свойство в свободный слот: до 2 свойств на Синей вещи и вплоть до 6 свойств (3П + 3С) на Жёлтой!',
  },
  {
    id: 'distort',
    name: 'Камень Искажения',
    shortName: 'Искажение',
    icon: '🌀',
    accentHex: '#9F7AEA',
    description:
      'Удаляет 1 случайное свойство и сразу добавляет 1 новое случайное свойство того же типа (префикс/суффикс).',
  },
  {
    id: 'sever',
    name: 'Камень Отсечения',
    shortName: 'Отсечение',
    icon: '✂️',
    accentHex: '#FC8181',
    description: 'Удаляет 1 случайное свойство с предмета, освобождая слот под крафт.',
  },
  {
    id: 'calibrate',
    name: 'Камень Калибровки',
    shortName: 'Калибровка',
    icon: '⚖️',
    accentHex: '#68D391',
    description:
      'Перебрасывает числовые значения (роллы) всех существующих свойств в рамках их текущих тиров [T5–T1].',
  },
];

export interface RolledAffixState {
  templateId: string;
  kind: 'prefix' | 'suffix';
  modGroup: string;
  tier: AffixTier;
  value: number;
  secondaryValue?: number;
}

export interface CraftableItemMeta {
  presetId: string;
  baseSlot: EquipmentSlotId;
  armorArchetype?: ArmorBaseArchetypeId;
  visualArmorId?: ArmorVisualId;
  armorTier?: 1 | 2 | 3 | 4 | 5;
  customFlavorText?: string;
  visualWeaponKind?: Exclude<WeaponVisualKind, 'none'>;
  weaponTier?: WeaponTier;
  offHandKind?: Exclude<OffHandVisualKind, 'none'>;
  offHandTier?: WeaponTier;
  isTwoHanded?: boolean;
  allowsQuiverOffHand?: boolean;
  weaponAttackMode?: WeaponAttackMode;
  flask?: FlaskSpec;
  baseTypeLine: string;
  baseName: string;
  iconGlyph: string;
  gridWidth: number;
  gridHeight: number;
  audioMaterial: ItemAudioMaterial;
  itemLevel: number;
  reqStr?: number;
  reqDex?: number;
  reqInt?: number;
  // Explicit PoE Base Numbers (visible even on a 0-affix White item!)
  baseArmor?: number;
  baseEvasion?: number;
  baseEnergyShield?: number;
  baseBlockChancePct?: number;
  baseWeaponDamage?: number;
  baseAttackSpeed?: number;
  baseCritChancePct?: number;
  weaponRange?: number;
  weaponArcDeg?: number;
  implicitAffix?: {
    modGroup: string;
    label: string;
    rangeLabel: string;
    apply: (b: EquipmentStatBonuses) => void;
  };
  rolledAffixes: RolledAffixState[];
}

interface TierRange {
  min: number;
  max: number;
  secMin?: number;
  secMax?: number;
}

interface LocalItemMods {
  addArmor: number;
  addEvasion: number;
  addEs: number;
  incDefPct: number;
  addBlockPct: number;
  incWeaponPhysPct: number;
}

interface AffixTemplate {
  id: string;
  kind: 'prefix' | 'suffix';
  modGroup: string;
  weight: number;
  allowedSlots: readonly EquipmentSlotId[];
  tiers: Record<AffixTier, TierRange>;
  isFloat?: boolean;
  formatLabel: (v: number, v2?: number) => string;
  formatRange: (r: TierRange) => string;
  applyLocal?: (loc: LocalItemMods, v: number, v2?: number) => void;
  applyGlobal?: (b: EquipmentStatBonuses, v: number, v2?: number) => void;
}

const ARMOR_SLOTS: readonly EquipmentSlotId[] = ['helm', 'chest', 'gloves', 'boots', 'offHand'];
const NON_CHEST_ARMOR: readonly EquipmentSlotId[] = ['helm', 'gloves', 'boots', 'offHand'];
const ALL_COMBAT_GEAR: readonly EquipmentSlotId[] = [
  'mainHand',
  'offHand',
  'helm',
  'chest',
  'gloves',
  'boots',
  'belt',
  'amulet',
  'ring1',
  'ring2',
];
const DEF_JEWELRY_BELT: readonly EquipmentSlotId[] = [
  'helm',
  'chest',
  'gloves',
  'boots',
  'offHand',
  'belt',
  'amulet',
  'ring1',
  'ring2',
];

function stdRangeFmt(suffix = ''): (r: TierRange) => string {
  return (r) => (r.min === r.max ? `${r.min}${suffix}` : `${r.min}–${r.max}${suffix}`);
}

const AFFIX_POOL: readonly AffixTemplate[] = [
  // === PREFIXES ===
  {
    id: 'pref_flat_hp_major',
    kind: 'prefix',
    modGroup: 'flat_hp',
    weight: 1000,
    allowedSlots: ['chest', 'belt'],
    tiers: {
      5: { min: 8, max: 14 },
      4: { min: 15, max: 24 },
      3: { min: 25, max: 36 },
      2: { min: 37, max: 50 },
      1: { min: 51, max: 65 },
    },
    formatLabel: (v) => `+${v} к максимуму Здоровья`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.flatHp += v;
    },
  },
  {
    id: 'pref_flat_hp_minor',
    kind: 'prefix',
    modGroup: 'flat_hp',
    weight: 1000,
    allowedSlots: ['helm', 'gloves', 'boots', 'offHand', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 5, max: 9 },
      4: { min: 10, max: 16 },
      3: { min: 17, max: 24 },
      2: { min: 25, max: 32 },
      1: { min: 33, max: 42 },
    },
    formatLabel: (v) => `+${v} к максимуму Здоровья`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.flatHp += v;
    },
  },
  {
    id: 'pref_inc_hp_pct',
    kind: 'prefix',
    modGroup: 'inc_hp_pct',
    weight: 300,
    allowedSlots: ['helm', 'chest', 'gloves', 'boots'],
    tiers: {
      5: { min: 2, max: 3 },
      4: { min: 4, max: 5 },
      3: { min: 6, max: 7 },
      2: { min: 8, max: 9 },
      1: { min: 10, max: 12 },
    },
    formatLabel: (v) => `+${v}% к максимуму Здоровья`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.incHpPct += v;
    },
  },
  {
    id: 'pref_flat_mana',
    kind: 'prefix',
    modGroup: 'flat_mana',
    weight: 800,
    allowedSlots: ['helm', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 6, max: 10 },
      4: { min: 11, max: 18 },
      3: { min: 19, max: 26 },
      2: { min: 27, max: 35 },
      1: { min: 36, max: 45 },
    },
    formatLabel: (v) => `+${v} к максимуму Маны`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.flatMana += v;
    },
  },
  {
    id: 'pref_flat_armor_chest',
    kind: 'prefix',
    modGroup: 'flat_armor',
    weight: 1000,
    allowedSlots: ['chest'],
    tiers: {
      5: { min: 15, max: 30 },
      4: { min: 31, max: 60 },
      3: { min: 61, max: 110 },
      2: { min: 111, max: 180 },
      1: { min: 181, max: 260 },
    },
    formatLabel: (v) => `+${v} к локальной Броне`,
    formatRange: stdRangeFmt(),
    applyLocal: (loc, v) => {
      loc.addArmor += v;
    },
  },
  {
    id: 'pref_flat_evasion_chest',
    kind: 'prefix',
    modGroup: 'flat_evasion',
    weight: 1000,
    allowedSlots: ['chest'],
    tiers: {
      5: { min: 22, max: 45 },
      4: { min: 46, max: 90 },
      3: { min: 91, max: 165 },
      2: { min: 166, max: 270 },
      1: { min: 271, max: 390 },
    },
    formatLabel: (v) => `+${v} к локальному Уклонению`,
    formatRange: stdRangeFmt(),
    applyLocal: (loc, v) => {
      loc.addEvasion += v;
    },
  },
  {
    id: 'pref_flat_es_chest',
    kind: 'prefix',
    modGroup: 'flat_es',
    weight: 900,
    allowedSlots: ['chest'],
    tiers: {
      5: { min: 12, max: 22 },
      4: { min: 23, max: 42 },
      3: { min: 43, max: 75 },
      2: { min: 76, max: 120 },
      1: { min: 121, max: 175 },
    },
    formatLabel: (v) => `+${v} к локальному Энергетическому щиту`,
    formatRange: stdRangeFmt(),
    applyLocal: (loc, v) => {
      loc.addEs += v;
    },
  },
  {
    id: 'pref_flat_armor_minor',
    kind: 'prefix',
    modGroup: 'flat_armor',
    weight: 1000,
    allowedSlots: NON_CHEST_ARMOR,
    tiers: {
      5: { min: 7, max: 14 },
      4: { min: 15, max: 28 },
      3: { min: 29, max: 50 },
      2: { min: 51, max: 80 },
      1: { min: 81, max: 115 },
    },
    formatLabel: (v) => `+${v} к локальной Броне`,
    formatRange: stdRangeFmt(),
    applyLocal: (loc, v) => {
      loc.addArmor += v;
    },
  },
  {
    id: 'pref_flat_evasion_minor',
    kind: 'prefix',
    modGroup: 'flat_evasion',
    weight: 1000,
    allowedSlots: ['helm', 'gloves', 'boots', 'offHand'],
    tiers: {
      5: { min: 10, max: 20 },
      4: { min: 21, max: 40 },
      3: { min: 41, max: 75 },
      2: { min: 76, max: 120 },
      1: { min: 121, max: 175 },
    },
    formatLabel: (v) => `+${v} к локальному Уклонению`,
    formatRange: stdRangeFmt(),
    applyLocal: (loc, v) => {
      loc.addEvasion += v;
    },
  },
  {
    id: 'pref_flat_es_minor',
    kind: 'prefix',
    modGroup: 'flat_es',
    weight: 850,
    allowedSlots: ['helm', 'gloves', 'boots', 'offHand'],
    tiers: {
      5: { min: 6, max: 10 },
      4: { min: 11, max: 19 },
      3: { min: 20, max: 34 },
      2: { min: 35, max: 55 },
      1: { min: 56, max: 80 },
    },
    formatLabel: (v) => `+${v} к локальному Энергетическому щиту`,
    formatRange: stdRangeFmt(),
    applyLocal: (loc, v) => {
      loc.addEs += v;
    },
  },
  {
    id: 'pref_inc_local_def_pct',
    kind: 'prefix',
    modGroup: 'inc_def_pct',
    weight: 650,
    allowedSlots: ARMOR_SLOTS,
    tiers: {
      5: { min: 14, max: 24 },
      4: { min: 25, max: 42 },
      3: { min: 43, max: 64 },
      2: { min: 65, max: 90 },
      1: { min: 91, max: 120 },
    },
    formatLabel: (v) => `+${v}% к локальной защите предмета`,
    formatRange: stdRangeFmt('%'),
    applyLocal: (loc, v) => {
      loc.incDefPct += v;
    },
  },
  {
    id: 'pref_shield_block',
    kind: 'prefix',
    modGroup: 'inc_block',
    weight: 700,
    allowedSlots: ['offHand'],
    tiers: {
      5: { min: 3, max: 4 },
      4: { min: 5, max: 6 },
      3: { min: 7, max: 8 },
      2: { min: 9, max: 10 },
      1: { min: 11, max: 12 },
    },
    formatLabel: (v) => `+${v}% к шансу блока щитом`,
    formatRange: stdRangeFmt('%'),
    applyLocal: (loc, v) => {
      loc.addBlockPct += v;
    },
  },
  {
    id: 'pref_move_speed',
    kind: 'prefix',
    modGroup: 'move_speed',
    weight: 750,
    allowedSlots: ['boots'],
    tiers: {
      5: { min: 10, max: 14 },
      4: { min: 15, max: 19 },
      3: { min: 20, max: 24 },
      2: { min: 25, max: 29 },
      1: { min: 30, max: 35 },
    },
    formatLabel: (v) => `+${v}% к скорости передвижения`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.moveSpeedPct += v;
    },
  },
  {
    id: 'pref_local_phys_pct',
    kind: 'prefix',
    modGroup: 'local_phys_pct',
    weight: 900,
    allowedSlots: ['mainHand'],
    tiers: {
      5: { min: 15, max: 25 },
      4: { min: 26, max: 45 },
      3: { min: 46, max: 70 },
      2: { min: 71, max: 100 },
      1: { min: 101, max: 130 },
    },
    formatLabel: (v) => `+${v}% к физическому урону оружия`,
    formatRange: stdRangeFmt('%'),
    applyLocal: (loc, v) => {
      loc.incWeaponPhysPct += v;
    },
  },
  {
    id: 'pref_wpn_flat_phys',
    kind: 'prefix',
    modGroup: 'wpn_flat_phys',
    weight: 1000,
    allowedSlots: ['mainHand'],
    tiers: {
      5: { min: 2, max: 4 },
      4: { min: 5, max: 9 },
      3: { min: 10, max: 16 },
      2: { min: 17, max: 25 },
      1: { min: 26, max: 36 },
    },
    formatLabel: (v) => `+${v} к физическому урону`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.physical += v;
    },
  },
  {
    id: 'pref_wpn_flat_fire',
    kind: 'prefix',
    modGroup: 'wpn_flat_fire',
    weight: 700,
    allowedSlots: ['mainHand'],
    tiers: {
      5: { min: 2, max: 4 },
      4: { min: 5, max: 9 },
      3: { min: 10, max: 16 },
      2: { min: 17, max: 25 },
      1: { min: 26, max: 36 },
    },
    formatLabel: (v) => `+${v} к урону Огнём`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.fire += v;
    },
  },
  {
    id: 'pref_wpn_flat_cold',
    kind: 'prefix',
    modGroup: 'wpn_flat_cold',
    weight: 700,
    allowedSlots: ['mainHand'],
    tiers: {
      5: { min: 2, max: 4 },
      4: { min: 5, max: 9 },
      3: { min: 10, max: 16 },
      2: { min: 17, max: 25 },
      1: { min: 26, max: 36 },
    },
    formatLabel: (v) => `+${v} к урону Льдом`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.cold += v;
    },
  },
  {
    id: 'pref_wpn_flat_light',
    kind: 'prefix',
    modGroup: 'wpn_flat_light',
    weight: 700,
    allowedSlots: ['mainHand'],
    tiers: {
      5: { min: 2, max: 4 },
      4: { min: 5, max: 9 },
      3: { min: 10, max: 16 },
      2: { min: 17, max: 25 },
      1: { min: 26, max: 36 },
    },
    formatLabel: (v) => `+${v} к урону Молнией`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.lightning += v;
    },
  },
  {
    id: 'pref_wpn_flat_holy',
    kind: 'prefix',
    modGroup: 'wpn_flat_holy',
    weight: 350,
    allowedSlots: ['mainHand'],
    tiers: {
      5: { min: 1, max: 3 },
      4: { min: 4, max: 7 },
      3: { min: 8, max: 13 },
      2: { min: 14, max: 20 },
      1: { min: 21, max: 29 },
    },
    formatLabel: (v) => `+${v} к Святому урону`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.holy += v;
    },
  },
  {
    id: 'pref_wpn_flat_chaos',
    kind: 'prefix',
    modGroup: 'wpn_flat_chaos',
    weight: 350,
    allowedSlots: ['mainHand'],
    tiers: {
      5: { min: 1, max: 3 },
      4: { min: 4, max: 7 },
      3: { min: 8, max: 13 },
      2: { min: 14, max: 20 },
      1: { min: 21, max: 29 },
    },
    formatLabel: (v) => `+${v} к урону Хаосом`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.chaos += v;
    },
  },
  {
    id: 'pref_acc_added_light',
    kind: 'prefix',
    modGroup: 'added_atk_light',
    weight: 600,
    allowedSlots: ['gloves', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 1, max: 2 },
      4: { min: 2, max: 4 },
      3: { min: 5, max: 7 },
      2: { min: 8, max: 11 },
      1: { min: 12, max: 16 },
    },
    formatLabel: (v) => `+${v} к урону Молнией к атакам`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.lightning += v;
    },
  },
  {
    id: 'pref_acc_added_holy',
    kind: 'prefix',
    modGroup: 'added_atk_holy',
    weight: 350,
    allowedSlots: ['gloves', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 1, max: 2 },
      4: { min: 2, max: 4 },
      3: { min: 5, max: 7 },
      2: { min: 8, max: 11 },
      1: { min: 12, max: 16 },
    },
    formatLabel: (v) => `+${v} к Святому урону к атакам`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.addedFlatDamage.holy += v;
    },
  },

  // === SUFFIXES ===
  {
    id: 'suf_attack_speed',
    kind: 'suffix',
    modGroup: 'inc_as',
    weight: 600,
    allowedSlots: ['mainHand', 'gloves', 'ring1', 'ring2'],
    tiers: {
      5: { min: 5, max: 8 },
      4: { min: 9, max: 12 },
      3: { min: 13, max: 17 },
      2: { min: 18, max: 22 },
      1: { min: 23, max: 28 },
    },
    formatLabel: (v) => `+${v}% к скорости атаки`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.incAttackSpeedPct += v;
    },
  },
  {
    id: 'suf_accuracy',
    kind: 'suffix',
    modGroup: 'flat_accuracy',
    weight: 1000,
    allowedSlots: ['helm', 'gloves', 'ring1', 'ring2'],
    tiers: {
      5: { min: 30, max: 50 },
      4: { min: 51, max: 85 },
      3: { min: 86, max: 130 },
      2: { min: 131, max: 185 },
      1: { min: 186, max: 250 },
    },
    formatLabel: (v) => `+${v} к Меткости`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.flatAccuracy += v;
    },
  },
  {
    id: 'suf_crit_chance',
    kind: 'suffix',
    modGroup: 'inc_crit',
    weight: 600,
    allowedSlots: ['mainHand', 'offHand', 'helm', 'gloves', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 10, max: 15 },
      4: { min: 16, max: 24 },
      3: { min: 25, max: 35 },
      2: { min: 36, max: 48 },
      1: { min: 49, max: 65 },
    },
    formatLabel: (v) => `+${v}% к шансу критического удара`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.incCritChancePct += v;
    },
  },
  {
    id: 'suf_crit_mult',
    kind: 'suffix',
    modGroup: 'crit_mult',
    weight: 500,
    allowedSlots: ['mainHand', 'gloves', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 10, max: 15 },
      4: { min: 16, max: 22 },
      3: { min: 23, max: 30 },
      2: { min: 31, max: 40 },
      1: { min: 41, max: 50 },
    },
    formatLabel: (v) => `+${v}% к множителю критического урона`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.critMultiplierBonusPct += v;
    },
  },
  {
    id: 'suf_mana_on_hit',
    kind: 'suffix',
    modGroup: 'mana_on_hit',
    weight: 300,
    allowedSlots: ['gloves', 'ring1', 'ring2'],
    tiers: {
      5: { min: 1, max: 1 },
      4: { min: 1, max: 1 },
      3: { min: 2, max: 2 },
      2: { min: 3, max: 3 },
      1: { min: 4, max: 4 },
    },
    formatLabel: (v) => `+${v} к Мане при попадании атакой`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.manaOnHit += v;
    },
  },
  {
    id: 'suf_hp_regen',
    kind: 'suffix',
    modGroup: 'hp_regen',
    weight: 800,
    allowedSlots: DEF_JEWELRY_BELT,
    isFloat: true,
    tiers: {
      5: { min: 1.5, max: 3.0 },
      4: { min: 3.5, max: 6.0 },
      3: { min: 6.5, max: 10.0 },
      2: { min: 10.5, max: 14.0 },
      1: { min: 14.5, max: 20.0 },
    },
    formatLabel: (v) => `+${v.toFixed(1)} регенерации Здоровья в сек.`,
    formatRange: (r) => `${r.min.toFixed(1)}–${r.max.toFixed(1)}`,
    applyGlobal: (b, v) => {
      b.hpRegenPerSec += v;
    },
  },
  {
    id: 'suf_res_fire',
    kind: 'suffix',
    modGroup: 'res_fire',
    weight: 1000,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 8, max: 12 },
      4: { min: 13, max: 18 },
      3: { min: 19, max: 24 },
      2: { min: 25, max: 30 },
      1: { min: 31, max: 36 },
    },
    formatLabel: (v) => `+${v}% к сопротивлению Огню`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.resistances.fire += v;
    },
  },
  {
    id: 'suf_res_cold',
    kind: 'suffix',
    modGroup: 'res_cold',
    weight: 1000,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 8, max: 12 },
      4: { min: 13, max: 18 },
      3: { min: 19, max: 24 },
      2: { min: 25, max: 30 },
      1: { min: 31, max: 36 },
    },
    formatLabel: (v) => `+${v}% к сопротивлению Льду`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.resistances.cold += v;
    },
  },
  {
    id: 'suf_res_lightning',
    kind: 'suffix',
    modGroup: 'res_lightning',
    weight: 1000,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 8, max: 12 },
      4: { min: 13, max: 18 },
      3: { min: 19, max: 24 },
      2: { min: 25, max: 30 },
      1: { min: 31, max: 36 },
    },
    formatLabel: (v) => `+${v}% к сопротивлению Молнии`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.resistances.lightning += v;
    },
  },
  {
    id: 'suf_res_chaos',
    kind: 'suffix',
    modGroup: 'res_chaos',
    weight: 300,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 4, max: 7 },
      4: { min: 8, max: 12 },
      3: { min: 13, max: 17 },
      2: { min: 18, max: 22 },
      1: { min: 23, max: 28 },
    },
    formatLabel: (v) => `+${v}% к сопротивлению Хаосу`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.resistances.chaos += v;
    },
  },
  {
    id: 'suf_res_holy',
    kind: 'suffix',
    modGroup: 'res_holy',
    weight: 300,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 4, max: 7 },
      4: { min: 8, max: 12 },
      3: { min: 13, max: 17 },
      2: { min: 18, max: 22 },
      1: { min: 23, max: 28 },
    },
    formatLabel: (v) => `+${v}% к Святому сопротивлению`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.resistances.holy += v;
    },
  },
  {
    id: 'suf_attr_str',
    kind: 'suffix',
    modGroup: 'attr_str',
    weight: 900,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 3, max: 5 },
      4: { min: 6, max: 9 },
      3: { min: 10, max: 14 },
      2: { min: 15, max: 20 },
      1: { min: 21, max: 28 },
    },
    formatLabel: (v) => `+${v} к Силе (STR)`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.flatStr += v;
    },
  },
  {
    id: 'suf_attr_dex',
    kind: 'suffix',
    modGroup: 'attr_dex',
    weight: 1000,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 3, max: 5 },
      4: { min: 6, max: 9 },
      3: { min: 10, max: 14 },
      2: { min: 15, max: 20 },
      1: { min: 21, max: 28 },
    },
    formatLabel: (v) => `+${v} к Ловкости (DEX)`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.flatDex += v;
    },
  },
  {
    id: 'suf_attr_int',
    kind: 'suffix',
    modGroup: 'attr_int',
    weight: 1000,
    allowedSlots: DEF_JEWELRY_BELT,
    tiers: {
      5: { min: 3, max: 5 },
      4: { min: 6, max: 9 },
      3: { min: 10, max: 14 },
      2: { min: 15, max: 20 },
      1: { min: 21, max: 28 },
    },
    formatLabel: (v) => `+${v} к Интеллекту (INT)`,
    formatRange: stdRangeFmt(),
    applyGlobal: (b, v) => {
      b.flatInt += v;
    },
  },
  {
    id: 'suf_cdr_mobility',
    kind: 'suffix',
    modGroup: 'cdr_mobility',
    weight: 200,
    allowedSlots: ['boots', 'belt', 'amulet'],
    tiers: {
      5: { min: 4, max: 6 },
      4: { min: 7, max: 9 },
      3: { min: 10, max: 12 },
      2: { min: 13, max: 15 },
      1: { min: 16, max: 18 },
    },
    formatLabel: (v) => `+${v}% к ускорению перезарядки переката и регена бега`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.cdrPct += v;
    },
  },
  {
    id: 'suf_conv_lightning',
    kind: 'suffix',
    modGroup: 'phys_conv',
    weight: 200,
    allowedSlots: ['mainHand', 'gloves'],
    tiers: {
      5: { min: 10, max: 13 },
      4: { min: 14, max: 17 },
      3: { min: 18, max: 21 },
      2: { min: 22, max: 25 },
      1: { min: 26, max: 30 },
    },
    formatLabel: (v) => `${v}% физ. урона конвертируется в Молнию`,
    formatRange: stdRangeFmt('%'),
    applyGlobal: (b, v) => {
      b.physConversionPct.lightning += v;
    },
  },
];

const TEMPLATE_BY_ID = new Map<string, AffixTemplate>(AFFIX_POOL.map((t) => [t.id, t]));

export interface GeneratorSlotPreset {
  id: string;
  slot: EquipmentSlotId;
  buttonLabel: string;
  baseName: string;
  typeLine: string;
  iconGlyph: string;
  visualWeaponKind?: Exclude<WeaponVisualKind, 'none'>;
  weaponTier?: WeaponTier;
  offHandKind?: Exclude<OffHandVisualKind, 'none'>;
  offHandTier?: WeaponTier;
  isTwoHanded?: boolean;
  allowsQuiverOffHand?: boolean;
  gridWidth: number;
  gridHeight: number;
  audioMaterial: ItemAudioMaterial;
}

export const GENERATOR_SLOT_PRESETS: readonly GeneratorSlotPreset[] = [
  {
    id: 'main_sword',
    slot: 'mainHand',
    buttonLabel: '🗡 Меч (1H)',
    baseName: 'Клинок Безднаря',
    typeLine: 'Одноручный меч (STR / DEX)',
    iconGlyph: '🗡',
    visualWeaponKind: 'sword',
    gridWidth: 1,
    gridHeight: 3,
    audioMaterial: 'iron',
  },
  {
    id: 'main_mace',
    slot: 'mainHand',
    buttonLabel: '🔨 Булава (1H)',
    baseName: 'Шипастая Булава',
    typeLine: 'Одноручная булава (STR)',
    iconGlyph: '🔨',
    visualWeaponKind: 'mace',
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'iron',
  },
  {
    id: 'main_greathammer',
    slot: 'mainHand',
    buttonLabel: '⚒ Молот (2H)',
    baseName: 'Кузнечный Боевой Молот',
    typeLine: 'Двуручный молот (STR • 2H)',
    iconGlyph: '⚒',
    visualWeaponKind: 'greathammer',
    isTwoHanded: true,
    gridWidth: 2,
    gridHeight: 4,
    audioMaterial: 'iron',
  },
  {
    id: 'main_dagger',
    slot: 'mainHand',
    buttonLabel: '🔪 Кинжал (1H)',
    baseName: 'Ржавый Стилет',
    typeLine: 'Кинжал (DEX / INT)',
    iconGlyph: '🔪',
    visualWeaponKind: 'dagger',
    gridWidth: 1,
    gridHeight: 3,
    audioMaterial: 'iron',
  },
  {
    id: 'main_staff',
    slot: 'mainHand',
    buttonLabel: '🥢 Шест (2H)',
    baseName: 'Боевой Шест Монаха',
    typeLine: 'Боевой посох (DEX / INT • 2H)',
    iconGlyph: '🥢',
    visualWeaponKind: 'quarterstaff',
    isTwoHanded: true,
    gridWidth: 2,
    gridHeight: 4,
    audioMaterial: 'wood',
  },
  {
    id: 'main_bow',
    slot: 'mainHand',
    buttonLabel: '🏹 Лук (2H)',
    baseName: 'Ясеневый Охотничий Лук',
    typeLine: 'Лук (DEX • 2H + Колчан)',
    iconGlyph: '🏹',
    visualWeaponKind: 'bow',
    isTwoHanded: true,
    allowsQuiverOffHand: true,
    gridWidth: 2,
    gridHeight: 4,
    audioMaterial: 'wood',
  },
  {
    id: 'main_wand',
    slot: 'mainHand',
    buttonLabel: '🪄 Жезл (1H)',
    baseName: 'Резной Костяной Жезл',
    typeLine: 'Жезл (INT • Дальний бой)',
    iconGlyph: '🪄',
    visualWeaponKind: 'wand',
    gridWidth: 1,
    gridHeight: 3,
    audioMaterial: 'wood',
  },
  {
    id: 'main_mage_staff',
    slot: 'mainHand',
    buttonLabel: '🔮 Посох Мага (2H)',
    baseName: 'Витой Посох Чародея',
    typeLine: 'Магический посох (INT • 2H)',
    iconGlyph: '🔮',
    visualWeaponKind: 'staff',
    isTwoHanded: true,
    gridWidth: 2,
    gridHeight: 4,
    audioMaterial: 'wood',
  },
  {
    id: 'off_shield',
    slot: 'offHand',
    buttonLabel: '🛡 Щит',
    baseName: 'Окованный Щит',
    typeLine: 'Щит (STR)',
    iconGlyph: '🛡',
    offHandKind: 'shield',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'wood',
  },
  {
    id: 'off_focus',
    slot: 'offHand',
    buttonLabel: '💠 Фокус',
    baseName: 'Рунический Фокус',
    typeLine: 'Фокус (INT • Энерг. щит)',
    iconGlyph: '💠',
    offHandKind: 'focus',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'jewelry',
  },
  {
    id: 'off_quiver',
    slot: 'offHand',
    buttonLabel: '🎯 Колчан',
    baseName: 'Кожаный Колчан',
    typeLine: 'Колчан (DEX • с Луком)',
    iconGlyph: '🎯',
    offHandKind: 'quiver',
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'leather',
  },
  {
    id: 'helm',
    slot: 'helm',
    buttonLabel: '🪖 Шлем',
    baseName: 'Боевой Наголовник',
    typeLine: 'Шлем',
    iconGlyph: '🪖',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'iron',
  },
  {
    id: 'chest',
    slot: 'chest',
    buttonLabel: '🥋 Нагрудник',
    baseName: 'Доспех Святилища',
    typeLine: 'Нагрудник',
    iconGlyph: '🥋',
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'leather',
  },
  {
    id: 'gloves',
    slot: 'gloves',
    buttonLabel: '🧤 Перчатки',
    baseName: 'Боевые Обмотки',
    typeLine: 'Перчатки',
    iconGlyph: '🧤',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
  },
  {
    id: 'boots',
    slot: 'boots',
    buttonLabel: '🥾 Сапоги',
    baseName: 'Походные Сапоги',
    typeLine: 'Сапоги',
    iconGlyph: '🥾',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
  },
  {
    id: 'belt',
    slot: 'belt',
    buttonLabel: '🪢 Пояс',
    baseName: 'Потёртый кожаный ремень',
    typeLine: 'Пояс',
    iconGlyph: '🪢',
    gridWidth: 2,
    gridHeight: 1,
    audioMaterial: 'leather',
  },
  {
    id: 'amulet',
    slot: 'amulet',
    buttonLabel: '📿 Амулет',
    baseName: 'Рунический Оберег',
    typeLine: 'Амулет',
    iconGlyph: '📿',
    gridWidth: 1,
    gridHeight: 1,
    audioMaterial: 'jewelry',
  },
  {
    id: 'ring1',
    slot: 'ring1',
    buttonLabel: '💍 Кольцо',
    baseName: 'Печатка Пепла',
    typeLine: 'Кольцо',
    iconGlyph: '💍',
    gridWidth: 1,
    gridHeight: 1,
    audioMaterial: 'jewelry',
  },
  {
    id: 'cosmeticCloak',
    slot: 'cosmeticCloak',
    buttonLabel: '🧣 Накидка',
    baseName: 'Багровый Плащ',
    typeLine: 'Косметическая накидка',
    iconGlyph: '🧣',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'cloth',
  },
  {
    id: 'flaskLife',
    slot: 'flaskLife',
    buttonLabel: '🧪 Флакон HP',
    baseName: 'Малый флакон жизни',
    typeLine: 'Флакон жизни',
    iconGlyph: '🧪',
    gridWidth: 1,
    gridHeight: 2,
    audioMaterial: 'jewelry',
  },
  {
    id: 'flaskMana',
    slot: 'flaskMana',
    buttonLabel: '⚗ Флакон MP',
    baseName: 'Малый флакон маны',
    typeLine: 'Флакон маны',
    iconGlyph: '⚗',
    gridWidth: 1,
    gridHeight: 2,
    audioMaterial: 'jewelry',
  },
];

const RARE_TITLE_A = [
  'Пепельный',
  'Кровавый',
  'Рунический',
  'Северный',
  'Мрачный',
  'Грозовой',
  'Священный',
  'Расколотый',
];
const RARE_TITLE_B = [
  'Бастион',
  'Приговор',
  'Обет',
  'Вихрь',
  'Страж',
  'Коготь',
  'Рубеж',
  'Зов',
];

export function maxUnlockedTierForIlvl(itemLevel: number): AffixTier {
  if (itemLevel >= 65) return 1;
  if (itemLevel >= 49) return 2;
  if (itemLevel >= 33) return 3;
  if (itemLevel >= 17) return 4;
  return 5;
}

function rollAllowedTier(itemLevel: number, rng: SeededRandom): AffixTier {
  const best = maxUnlockedTierForIlvl(itemLevel);
  const candidates: AffixTier[] = [];
  for (let t = best; t <= 5; t++) {
    candidates.push(t as AffixTier);
  }
  if (rng.chance(0.55)) return best;
  const idx = Math.floor(rng.range(0, candidates.length));
  return candidates[clamp(idx, 0, candidates.length - 1)]!;
}

function rollValueInRange(
  range: TierRange,
  isFloat: boolean | undefined,
  rng: SeededRandom
): { val: number; sec?: number } {
  let val: number;
  if (range.min === range.max) {
    val = range.min;
  } else if (isFloat) {
    val = Math.round(rng.range(range.min, range.max) * 10) / 10;
  } else {
    val = Math.floor(rng.range(range.min, range.max + 0.999));
  }

  let sec: number | undefined;
  if (range.secMin !== undefined && range.secMax !== undefined) {
    sec = Math.floor(rng.range(range.secMin, range.secMax + 0.999));
  }
  return { val, sec };
}

function pickWeightedAffix(
  meta: CraftableItemMeta,
  kind: 'prefix' | 'suffix',
  existingModGroups: Set<string>,
  rng: SeededRandom
): AffixTemplate | null {
  const slot = meta.baseSlot;
  const normalizedSlot: EquipmentSlotId = slot === 'ring2' ? 'ring1' : slot;

  // Match flat defense prefixes to the item's defense archetype so armor doesn't roll weird off-type local mods unless hybrid!
  const pool = AFFIX_POOL.filter((a) => {
    if (a.kind !== kind) return false;
    if (!a.allowedSlots.includes(slot) && !a.allowedSlots.includes(normalizedSlot)) return false;
    if (existingModGroups.has(a.modGroup)) return false;

    if (meta.armorArchetype) {
      const hasAr =
        meta.armorArchetype === 'str_armor' ||
        meta.armorArchetype === 'str_dex_hybrid' ||
        meta.armorArchetype === 'str_int_hybrid';
      const hasEv =
        meta.armorArchetype === 'dex_evasion' ||
        meta.armorArchetype === 'str_dex_hybrid' ||
        meta.armorArchetype === 'dex_int_monk';
      const hasEs =
        meta.armorArchetype === 'int_es' ||
        meta.armorArchetype === 'dex_int_monk' ||
        meta.armorArchetype === 'str_int_hybrid';

      if (a.modGroup === 'flat_armor' && !hasAr) return false;
      if (a.modGroup === 'flat_evasion' && !hasEv) return false;
      if (a.modGroup === 'flat_es' && !hasEs) return false;
    }
    return true;
  });

  if (pool.length === 0) return null;

  const totalW = pool.reduce((s, a) => s + a.weight, 0);
  let r = rng.range(0, totalW);
  for (const cand of pool) {
    r -= cand.weight;
    if (r <= 0) return cand;
  }
  return pool[pool.length - 1]!;
}

function rollSingleNewAffix(
  meta: CraftableItemMeta,
  kind: 'prefix' | 'suffix',
  rng: SeededRandom
): RolledAffixState | null {
  const usedGroups = new Set<string>(meta.rolledAffixes.map((a) => a.modGroup));
  if (meta.implicitAffix) usedGroups.add(meta.implicitAffix.modGroup);

  const tpl = pickWeightedAffix(meta, kind, usedGroups, rng);
  if (!tpl) return null;

  const tier = rollAllowedTier(meta.itemLevel, rng);
  const range = tpl.tiers[tier];
  const rolled = rollValueInRange(range, tpl.isFloat, rng);

  return {
    templateId: tpl.id,
    kind,
    modGroup: tpl.modGroup,
    tier,
    value: rolled.val,
    secondaryValue: rolled.sec,
  };
}

/**
 * Compiles a dynamic CraftableItemMeta + rarity into a complete live ItemDefinition,
 * computing local PoE base + augmented defense/weapon header values!
 */
export function buildDefinitionFromCraftMeta(
  defId: string,
  rarity: ItemRarity,
  meta: CraftableItemMeta,
  rng?: SeededRandom
): ItemDefinition {
  const displayAffixes: ItemAffixDisplay[] = [];
  if (meta.implicitAffix) {
    displayAffixes.push({
      kind: 'implicit',
      tier: 5,
      modGroup: meta.implicitAffix.modGroup,
      label: meta.implicitAffix.label,
      rangeLabel: meta.implicitAffix.rangeLabel,
    });
  }

  const localMods: LocalItemMods = {
    addArmor: 0,
    addEvasion: 0,
    addEs: 0,
    incDefPct: 0,
    addBlockPct: 0,
    incWeaponPhysPct: 0,
  };

  for (const r of meta.rolledAffixes) {
    const tpl = TEMPLATE_BY_ID.get(r.templateId);
    if (!tpl) continue;
    tpl.applyLocal?.(localMods, r.value, r.secondaryValue);
    displayAffixes.push({
      kind: r.kind as AffixSlotKind,
      tier: r.tier,
      modGroup: r.modGroup,
      label: tpl.formatLabel(r.value, r.secondaryValue),
      rangeLabel: tpl.formatRange(tpl.tiers[r.tier]),
    });
  }

  // Compute PoE-style local effective defense numbers!
  const defMult = 1 + localMods.incDefPct / 100;
  const effArmor =
    meta.baseArmor !== undefined || localMods.addArmor > 0
      ? Math.round(((meta.baseArmor ?? 0) + localMods.addArmor) * defMult)
      : undefined;
  const effEvasion =
    meta.baseEvasion !== undefined || localMods.addEvasion > 0
      ? Math.round(((meta.baseEvasion ?? 0) + localMods.addEvasion) * defMult)
      : undefined;
  const effEs =
    meta.baseEnergyShield !== undefined || localMods.addEs > 0
      ? Math.round(((meta.baseEnergyShield ?? 0) + localMods.addEs) * defMult)
      : undefined;
  const effBlock =
    meta.baseBlockChancePct !== undefined || localMods.addBlockPct > 0
      ? (meta.baseBlockChancePct ?? 0) + localMods.addBlockPct
      : undefined;

  const hasDefenseHeader =
    effArmor !== undefined ||
    effEvasion !== undefined ||
    effEs !== undefined ||
    effBlock !== undefined;

  const defenseHeader: ItemDefenseHeaderStats | undefined = hasDefenseHeader
    ? {
        baseArmor: meta.baseArmor,
        effectiveArmor: effArmor,
        baseEvasion: meta.baseEvasion,
        effectiveEvasion: effEvasion,
        baseEnergyShield: meta.baseEnergyShield,
        effectiveEnergyShield: effEs,
        baseBlockChancePct: meta.baseBlockChancePct,
        effectiveBlockChancePct: effBlock,
      }
    : undefined;

  let finalName = meta.baseName;
  if (rarity === 'magic') {
    finalName = `Зачарованный: ${meta.baseName}`;
  } else if (rarity === 'rare') {
    const seedVal =
      meta.itemLevel * 31 + meta.rolledAffixes.length * 17 + defId.charCodeAt(defId.length - 1);
    const a = RARE_TITLE_A[seedVal % RARE_TITLE_A.length]!;
    const b =
      RARE_TITLE_B[
        (rng ? Math.floor(rng.range(0, RARE_TITLE_B.length)) : seedVal >> 2) % RARE_TITLE_B.length
      ]!;
    finalName = `${a} ${b} (${meta.baseName})`;
  }

  const effWeaponDamage =
    meta.baseWeaponDamage !== undefined
      ? Math.round(meta.baseWeaponDamage * (1 + localMods.incWeaponPhysPct / 100))
      : undefined;

  const weapon =
    effWeaponDamage !== undefined
      ? {
          baseDamage: effWeaponDamage,
          baseAttackSpeed: meta.baseAttackSpeed ?? 1.5,
          baseCritChancePct: meta.baseCritChancePct ?? 6.5,
          range: meta.weaponRange ?? 2.18,
          cleaveArcDeg: meta.weaponArcDeg ?? 112,
          addedDamageEffectiveness:
            meta.visualWeaponKind === 'greathammer'
              ? 1.5
              : meta.visualWeaponKind === 'quarterstaff' ||
                  meta.visualWeaponKind === 'staff' ||
                  meta.visualWeaponKind === 'bow'
                ? 1.25
                : 1.0,
          isUnarmed: false,
          attackMode: meta.weaponAttackMode ?? 'melee',
        }
      : undefined;

  return {
    id: defId,
    name: finalName,
    typeLine: meta.baseTypeLine,
    slot: meta.baseSlot,
    rarity,
    itemLevel: meta.itemLevel,
    gridWidth: meta.gridWidth,
    gridHeight: meta.gridHeight,
    audioMaterial: meta.audioMaterial,
    iconGlyph: meta.iconGlyph,
    visualWeaponKind: meta.visualWeaponKind,
    weaponTier: meta.weaponTier,
    offHandKind: meta.offHandKind,
    offHandTier: meta.offHandTier,
    isTwoHanded: meta.isTwoHanded,
    allowsQuiverOffHand: meta.allowsQuiverOffHand,
    visualArmorId: meta.visualArmorId,
    armorTier: meta.armorTier,
    reqStr: meta.reqStr,
    reqDex: meta.reqDex,
    reqInt: meta.reqInt,
    weapon,
    flask: meta.flask,
    defenseHeader,
    affixes: displayAffixes,
    applyBonuses: (b) => {
      meta.implicitAffix?.apply(b);
      if (effArmor) b.flatArmor += effArmor;
      if (effEvasion) b.flatEvasion += effEvasion;
      if (effEs) b.flatEnergyShield += effEs;
      if (effBlock && meta.baseSlot === 'offHand') b.blockChancePct += effBlock;

      for (const r of meta.rolledAffixes) {
        const tpl = TEMPLATE_BY_ID.get(r.templateId);
        tpl?.applyGlobal?.(b, r.value, r.secondaryValue);
      }
    },
    flavorText: (() => {
      if (meta.customFlavorText) return meta.customFlavorText;
      if (meta.baseSlot === 'cosmeticCloak') {
        return 'Потёртый походный плащ, защищающий плечи от сырого ветра руин.';
      }
      if (meta.baseSlot === 'mainHand') {
        switch (meta.visualWeaponKind) {
          case 'quarterstaff':
            return 'Окованный бронзой ясень, послушный любому движению кисти.';
          case 'mace':
            return 'Тяжёлые стальные грани проминают доспех даже без заточки.';
          case 'greathammer':
            return 'Двуручный кузнечный молот — медленный замах, но сокрушительный удар.';
          case 'dagger':
            return 'Узкое жало, созданное находить слабые сочленения брони.';
          case 'bow':
            return 'Упругий тисовый лук с вощёной тетивой, бьющий без промаха сквозь туман.';
          case 'wand':
            return 'Вырезанный из выбеленной кости жезл, искрящий на конце тайным светом.';
          case 'staff':
            return 'Древний чародейский посох, сжимающий в бронзовых когтях синий кристалл.';
          default:
            return 'Закалённый клинок, не раз выручавший в темноте подземелий.';
        }
      }
      if (meta.baseSlot === 'offHand') {
        if (meta.offHandKind === 'focus') {
          return 'Парящий бронзовый обод вокруг кристалла, плетущий вокруг хозяина Энергетический щит.';
        }
        if (meta.offHandKind === 'quiver') {
          return 'Жёсткий охотничий колчан с тяжёлыми оперенными стрелами за спиной.';
        }
        return 'Обитый железом щит со следами старых ударов.';
      }
      const slotFlavors: Record<EquipmentSlotId, string> = {
        mainHand: 'Закалённое оружие, не раз выручавшее в темноте подземелий.',
        offHand: 'Обитый железом щит со следами старых ударов.',
        helm: 'Бережёт голову от шального клинка и обломков свода.',
        chest: 'Сшито из выделанной кожи и проковано для долгих скитаний по руинам.',
        gloves: 'Плотная выделка бережёт кисти в ожесточённой схватке.',
        boots: 'Прошитая подошва держит шаг на мокром камне.',
        belt: 'Крепкий ремень с бронзовой пряжкой и петлями под снаряжение.',
        amulet: 'Тёмный амулет с еле заметной гравировкой.',
        ring1: 'Потускневшее кольцо, хранящее отголосок древних чар.',
        ring2: 'Потускневшее кольцо, хранящее отголосок древних чар.',
        cosmeticCloak: 'Потёртый походный плащ, защищающий плечи от сырого ветра руин.',
        flaskLife: 'Густой багровый отвар, быстро затягивающий раны в разгаре боя.',
        flaskMana: 'Холодная лазурная настойка, возвращающая ясность ума и поток маны.',
        skillGem: 'Самоцвет с заключённой внутри силой умения. Используется в окне Огранки [K].',
      };
      return slotFlavors[meta.baseSlot];
    })(),
  };
}

/**
 * Generates a fresh item for any preset/slot, itemLevel (1..85), initial rarity (normal/magic/rare),
 * and explicit Armor Base Archetype ('str_armor' | 'dex_evasion' | 'int_es' | 'dex_int_monk')!
 */
export function generateProceduralItem(
  uniqueDefId: string,
  presetOrSlot: string,
  itemLevel: number,
  rarity: ItemRarity,
  rng: SeededRandom,
  armorArchetype: ArmorBaseArchetypeId = 'dex_int_monk'
): { def: ItemDefinition; craftMeta: CraftableItemMeta } {
  const preset =
    GENERATOR_SLOT_PRESETS.find((p) => p.id === presetOrSlot || p.slot === presetOrSlot) ??
    GENERATOR_SLOT_PRESETS[0]!;
  const slot = preset.slot;
  const ilvl = clamp(Math.floor(itemLevel), 1, 85);

  if (slot === 'cosmeticCloak') {
    const cloakMeta: CraftableItemMeta = {
      presetId: preset.id,
      baseSlot: 'cosmeticCloak',
      baseTypeLine: preset.typeLine,
      baseName: preset.baseName,
      iconGlyph: preset.iconGlyph,
      gridWidth: preset.gridWidth,
      gridHeight: preset.gridHeight,
      audioMaterial: preset.audioMaterial,
      itemLevel: 1,
      implicitAffix: {
        modGroup: 'cosmetic_only',
        label: 'Не занимает боевой слот (Чистый стиль попаданца)',
        rangeLabel: 'Косметика',
        apply: () => {},
      },
      rolledAffixes: [],
    };
    return {
      def: buildDefinitionFromCraftMeta(uniqueDefId, 'unique', cloakMeta, rng),
      craftMeta: cloakMeta,
    };
  }

  if (slot === 'flaskLife' || slot === 'flaskMana') {
    const kind = slot === 'flaskLife' ? 'life' : 'mana';
    const base = resolveFlaskBaseForIlvl(kind, ilvl);
    // PoE 2 flasks drop Normal (White, 0 mods) or Magic (Blue, 1-2 local flask mods)
    const finalRarity: ItemRarity = rarity === 'normal' ? 'normal' : 'magic';

    let recoverAmount = base.recoverAmount;
    let durationSec = base.durationSec;
    let maxCharges = base.maxCharges;
    let namePrefix = '';
    let nameSuffix = '';
    const extraNotes: string[] = [];

    if (finalRarity === 'magic') {
      // Prefix: Increased Recovery (+15..35%) OR Faster Recovery (-15..25% duration)
      if (rng.chance(0.75)) {
        if (rng.chance(0.55)) {
          const pct = Math.floor(rng.range(15, 36));
          recoverAmount = Math.round(recoverAmount * (1 + pct / 100));
          namePrefix = 'Насыщенный ';
          extraNotes.push(`+${pct}% к объёму восстановления`);
        } else {
          const spd = Math.floor(rng.range(15, 28));
          durationSec = Math.max(1.5, Math.round((durationSec / (1 + spd / 100)) * 10) / 10);
          namePrefix = 'Скорый ';
          extraNotes.push(`+${spd}% к скорости восстановления`);
        }
      }
      // Suffix: Extra Max Charges (+1..2)
      if (rng.chance(0.65) || extraNotes.length === 0) {
        const bonusCharges = ilvl >= 40 && rng.chance(0.45) ? 2 : 1;
        maxCharges += bonusCharges;
        nameSuffix = ' запаса';
        extraNotes.push(`+${bonusCharges} к максимуму зарядов`);
      }
    }

    const displayName = `${namePrefix}${base.baseName}${nameSuffix}`.trim();
    const flaskMeta: CraftableItemMeta = {
      presetId: preset.id,
      baseSlot: slot,
      baseTypeLine: base.typeLine,
      baseName: displayName,
      customFlavorText: base.flavorText,
      iconGlyph: preset.iconGlyph,
      gridWidth: 1,
      gridHeight: 2,
      audioMaterial: 'jewelry',
      itemLevel: ilvl,
      flask: {
        kind,
        tier: base.tier,
        sizeLabel: base.sizeLabel,
        recoverAmount,
        durationSec,
        maxCharges,
        chargeCost: base.chargeCost,
      },
      implicitAffix: {
        modGroup: kind === 'life' ? 'implicit_life_flask' : 'implicit_mana_flask',
        label: '+1 заряд при убийстве врага',
        rangeLabel: '1 заряд',
        apply: () => {},
      },
      rolledAffixes: [],
    };
    const built = buildDefinitionFromCraftMeta(uniqueDefId, finalRarity, flaskMeta, rng);
    // Append rolled magic flask mod lines so tooltip reflects exact local bonuses
    for (const note of extraNotes) {
      built.affixes.push({
        kind: note.includes('заряд') ? 'suffix' : 'prefix',
        tier: base.tier,
        modGroup: note.includes('заряд') ? 'flask_max_charges' : 'flask_recovery',
        label: note,
        rangeLabel: `T${base.tier}`,
      });
    }
    return {
      def: built,
      craftMeta: flaskMeta,
    };
  }

  const reqVal = ilvl <= 5 ? 6 : Math.min(110, 6 + Math.floor(ilvl * 1.1));
  const offHandKind = preset.offHandKind;
  const isArmorOrShield =
    ARMOR_SLOTS.includes(slot) && (slot !== 'offHand' || offHandKind === 'shield' || !offHandKind);

  const archLabels: Record<ArmorBaseArchetypeId, string> = {
    str_armor: 'Броня',
    dex_evasion: 'Уклонение',
    int_es: 'Энерг. щит',
    str_dex_hybrid: 'Броня / Уклонение',
    dex_int_monk: 'Уклонение / ЭЩ',
    str_int_hybrid: 'Броня / ЭЩ',
  };

  const isVisualArmorSlot =
    slot === 'helm' || slot === 'chest' || slot === 'gloves' || slot === 'boots';
  const armorBase = isVisualArmorSlot
    ? resolveArmorBaseTemplate(slot as ArmorVisualSlot, armorArchetype, ilvl)
    : null;
  const weaponBase =
    slot === 'mainHand'
      ? resolveWeaponBaseForIlvl(preset.visualWeaponKind ?? 'sword', ilvl)
      : null;
  const offHandBase =
    slot === 'offHand'
      ? resolveOffHandBaseForIlvl(offHandKind ?? 'shield', ilvl)
      : null;

  const meta: CraftableItemMeta = {
    presetId: preset.id,
    baseSlot: slot,
    armorArchetype: isArmorOrShield
      ? armorArchetype
      : offHandKind === 'focus'
        ? 'int_es'
        : undefined,
    visualArmorId: armorBase?.visualArmorId,
    armorTier: armorBase?.tier,
    customFlavorText:
      armorBase?.flavorText ?? weaponBase?.flavorText ?? offHandBase?.flavorText,
    visualWeaponKind: preset.visualWeaponKind,
    weaponTier: weaponBase?.tier,
    offHandKind,
    offHandTier: offHandBase?.tier,
    isTwoHanded: weaponBase ? weaponBase.isTwoHanded : preset.isTwoHanded,
    allowsQuiverOffHand: weaponBase
      ? weaponBase.allowsQuiverOffHand
      : preset.allowsQuiverOffHand,
    baseTypeLine: armorBase
      ? armorBase.typeLine
      : weaponBase
        ? weaponBase.typeLine
        : offHandBase
          ? offHandKind === 'shield' || !offHandKind
            ? `${offHandBase.typeLine} (${archLabels[armorArchetype]})`
            : offHandBase.typeLine
          : isArmorOrShield
            ? `${preset.typeLine} (${archLabels[armorArchetype]})`
            : preset.typeLine,
    baseName:
      armorBase?.baseName ?? weaponBase?.baseName ?? offHandBase?.baseName ?? preset.baseName,
    iconGlyph: armorBase ? armorBase.iconGlyph : preset.iconGlyph,
    gridWidth: preset.gridWidth,
    gridHeight: preset.gridHeight,
    audioMaterial:
      armorBase?.audioMaterial ??
      weaponBase?.audioMaterial ??
      offHandBase?.audioMaterial ??
      preset.audioMaterial,
    itemLevel: ilvl,
    rolledAffixes: [],
  };

  // Explicit PoE Base Numbers & Attribute Requirements for Armor / Shield / Focus / Quiver!
  if (slot === 'offHand' && offHandKind === 'focus' && offHandBase) {
    const focusEs = Math.round((24 + ilvl * 2.1) * offHandBase.defenseMult);
    const critSpellPct = offHandBase.implicitValue;
    meta.baseEnergyShield = focusEs;
    meta.reqInt = reqVal;
    meta.implicitAffix = {
      modGroup: 'implicit_focus_crit',
      label: `+${critSpellPct}% к шансу крита заклинаний и атак (Встроенное)`,
      rangeLabel: `${critSpellPct}%`,
      apply: (b) => {
        b.incCritChancePct += critSpellPct;
      },
    };
  } else if (slot === 'offHand' && offHandKind === 'quiver' && offHandBase) {
    const quiverDmg = offHandBase.implicitValue;
    const quiverAs = offHandBase.implicitSecondary ?? 6;
    meta.reqDex = reqVal;
    meta.implicitAffix = {
      modGroup: 'implicit_quiver_bow',
      label: `+${quiverDmg} к физ. урону и +${quiverAs}% к скорости атаки (Встроенное)`,
      rangeLabel: `${quiverDmg} / ${quiverAs}%`,
      apply: (b) => {
        b.addedFlatDamage.physical += quiverDmg;
        b.incAttackSpeedPct += quiverAs;
      },
    };
  } else if (isArmorOrShield) {
    const shieldTierMult = slot === 'offHand' && offHandBase ? offHandBase.defenseMult : 1.0;
    const slotFactor = slot === 'chest' ? 1.65 : slot === 'offHand' ? 1.15 * shieldTierMult : 1.0;
    const rawAr = Math.round((16 + ilvl * 2.2) * slotFactor);
    const rawEv = Math.round((20 + ilvl * 2.5) * slotFactor);
    const rawEs = Math.round((10 + ilvl * 1.25) * slotFactor);

    if (armorArchetype === 'str_armor') {
      meta.baseArmor = rawAr;
      meta.reqStr = reqVal;
    } else if (armorArchetype === 'dex_evasion') {
      meta.baseEvasion = rawEv;
      meta.reqDex = reqVal;
    } else if (armorArchetype === 'int_es') {
      meta.baseEnergyShield = rawEs;
      meta.reqInt = reqVal;
    } else if (armorArchetype === 'str_dex_hybrid') {
      meta.baseArmor = Math.max(8, Math.round(rawAr * 0.62));
      meta.baseEvasion = Math.max(8, Math.round(rawEv * 0.62));
      meta.reqStr = Math.max(6, Math.round(reqVal * 0.75));
      meta.reqDex = Math.max(6, Math.round(reqVal * 0.75));
    } else if (armorArchetype === 'str_int_hybrid') {
      meta.baseArmor = Math.max(8, Math.round(rawAr * 0.62));
      meta.baseEnergyShield = Math.max(5, Math.round(rawEs * 0.62));
      meta.reqStr = Math.max(6, Math.round(reqVal * 0.75));
      meta.reqInt = Math.max(6, Math.round(reqVal * 0.75));
    } else {
      // Monk Hybrid DEX/INT: Evasion + Energy Shield!
      meta.baseEvasion = Math.max(8, Math.round(rawEv * 0.62));
      meta.baseEnergyShield = Math.max(5, Math.round(rawEs * 0.62));
      meta.reqDex = Math.max(6, Math.round(reqVal * 0.75));
      meta.reqInt = Math.max(6, Math.round(reqVal * 0.75));
    }

    if (slot === 'offHand') {
      meta.baseBlockChancePct = offHandBase?.baseBlockChancePct ?? 24;
    }
  } else if (slot === 'mainHand' && weaponBase) {
    const wKind = weaponBase.kind;
    const withinTierSteps = Math.max(0, ilvl - weaponBase.minIlvl);
    meta.baseWeaponDamage = Math.round(
      weaponBase.baseDamage + withinTierSteps * weaponBase.damagePerIlvl
    );
    meta.baseAttackSpeed = weaponBase.baseAttackSpeed;
    meta.baseCritChancePct = weaponBase.baseCritChancePct;
    meta.weaponRange = weaponBase.range;
    meta.weaponArcDeg = weaponBase.cleaveArcDeg;
    meta.weaponAttackMode = weaponBase.attackMode;

    if (wKind === 'quarterstaff') {
      meta.reqDex = reqVal;
      meta.reqInt = Math.max(6, Math.round(reqVal * 0.8));
      const blk = weaponBase.implicitValue;
      meta.baseBlockChancePct = blk;
      meta.implicitAffix = {
        modGroup: 'implicit_staff_block',
        label: `+${blk}% шанс блока боевым посохом (Встроенное)`,
        rangeLabel: `${blk}%`,
        apply: (b) => {
          b.blockChancePct += blk;
        },
      };
    } else if (wKind === 'mace') {
      meta.reqStr = reqVal;
      const impPhys = weaponBase.implicitValue;
      meta.implicitAffix = {
        modGroup: 'implicit_mace_phys',
        label: `+${impPhys}% к физическому урону (Встроенное)`,
        rangeLabel: `${impPhys}%`,
        apply: (b) => {
          b.incDamagePct.physical += impPhys;
        },
      };
    } else if (wKind === 'greathammer') {
      meta.reqStr = Math.round(reqVal * 1.15);
      const impPhys = weaponBase.implicitValue;
      meta.implicitAffix = {
        modGroup: 'implicit_hammer_phys',
        label: `+${impPhys}% к физическому урону (Встроенное)`,
        rangeLabel: `${impPhys}%`,
        apply: (b) => {
          b.incDamagePct.physical += impPhys;
        },
      };
    } else if (wKind === 'dagger') {
      meta.reqDex = reqVal;
      meta.reqInt = Math.max(6, Math.round(reqVal * 0.65));
      const impCrit = weaponBase.implicitValue;
      meta.implicitAffix = {
        modGroup: 'implicit_dagger_crit',
        label: `+${impCrit}% к шансу критического удара (Встроенное)`,
        rangeLabel: `${impCrit}%`,
        apply: (b) => {
          b.incCritChancePct += impCrit;
        },
      };
    } else if (wKind === 'bow') {
      meta.reqDex = reqVal;
      const impAcc = weaponBase.implicitValue;
      meta.implicitAffix = {
        modGroup: 'implicit_bow_acc',
        label: `+${impAcc} к Меткости стрельбы (Встроенное)`,
        rangeLabel: `${impAcc}`,
        apply: (b) => {
          b.flatAccuracy += impAcc;
        },
      };
    } else if (wKind === 'wand') {
      meta.reqInt = reqVal;
      const impLight = weaponBase.implicitValue;
      meta.implicitAffix = {
        modGroup: 'implicit_wand_arcane',
        label: `+${impLight} к урону Молнией (Встроенное)`,
        rangeLabel: `${impLight}`,
        apply: (b) => {
          b.addedFlatDamage.lightning += impLight;
        },
      };
    } else if (wKind === 'staff') {
      meta.reqInt = Math.round(reqVal * 1.1);
      const impEs = weaponBase.implicitValue;
      const impEle = weaponBase.implicitSecondary ?? 14;
      meta.implicitAffix = {
        modGroup: 'implicit_mage_staff',
        label: `+${impEs} к Энерг. щиту и +${impEle}% к урону стихиями (Встроенное)`,
        rangeLabel: `${impEs} / ${impEle}%`,
        apply: (b) => {
          b.flatEnergyShield += impEs;
          b.incDamagePct.fire += impEle;
          b.incDamagePct.cold += impEle;
          b.incDamagePct.lightning += impEle;
        },
      };
    } else {
      meta.reqStr = Math.max(6, Math.round(reqVal * 0.7));
      meta.reqDex = reqVal;
      const impAcc = weaponBase.implicitValue;
      meta.implicitAffix = {
        modGroup: 'implicit_sword_acc',
        label: `+${impAcc} к Меткости (Встроенное)`,
        rangeLabel: `${impAcc}`,
        apply: (b) => {
          b.flatAccuracy += impAcc;
        },
      };
    }
  } else if (slot === 'belt') {
    const beltHp = clamp(10 + Math.floor(ilvl * 0.2), 10, 26);
    meta.implicitAffix = {
      modGroup: 'implicit_belt_hp',
      label: `+${beltHp} к максимуму Здоровья (Встроенное)`,
      rangeLabel: '10–26',
      apply: (b) => {
        b.flatHp += beltHp;
      },
    };
  } else if (slot === 'amulet') {
    const allRes = clamp(4 + Math.floor(ilvl / 18), 4, 10);
    meta.implicitAffix = {
      modGroup: 'implicit_amulet_res',
      label: `+${allRes}% ко всем стихийным резистам (Встроенное)`,
      rangeLabel: '4–10%',
      apply: (b) => {
        b.resistances.fire += allRes;
        b.resistances.cold += allRes;
        b.resistances.lightning += allRes;
      },
    };
  } else if (slot === 'ring1' || slot === 'ring2') {
    const resKeys: ResistanceType[] = ['fire', 'cold', 'lightning', 'holy', 'chaos'];
    const picked = resKeys[Math.floor(rng.range(0, resKeys.length))]!;
    const names: Record<ResistanceType, string> = {
      fire: 'Огню',
      cold: 'Льду',
      lightning: 'Молнии',
      holy: 'Святому',
      chaos: 'Хаосу',
    };
    const amt = picked === 'holy' || picked === 'chaos' ? 5 : 9;
    meta.implicitAffix = {
      modGroup: 'implicit_ring_res',
      label: `+${amt}% к сопротивлению ${names[picked]} (Встроенное)`,
      rangeLabel: `${amt}%`,
      apply: (b) => {
        b.resistances[picked] += amt;
      },
    };
  }

  // Strict PoE Affix Counts!
  // - Normal (White): 0 mods
  // - Magic (Blue): 1–2 mods MAX (max 1 prefix + max 1 suffix)
  // - Rare (Yellow): 3–6 mods (3–5 rolled on drop, expandable up to 3P + 3S = 6!)
  const actualRarity: ItemRarity = rarity === 'unique' ? 'rare' : rarity;
  if (actualRarity === 'magic') {
    const rollTwo = rng.chance(meta.itemLevel <= 4 ? 0.3 : 0.55);
    if (rollTwo) {
      const p = rollSingleNewAffix(meta, 'prefix', rng);
      const s = rollSingleNewAffix(meta, 'suffix', rng);
      if (p) meta.rolledAffixes.push(p);
      if (s) meta.rolledAffixes.push(s);
    } else {
      const firstKind: 'prefix' | 'suffix' = rng.chance(0.55) ? 'prefix' : 'suffix';
      const a = rollSingleNewAffix(meta, firstKind, rng);
      if (a) meta.rolledAffixes.push(a);
    }
  } else if (actualRarity === 'rare') {
    const targetTotal = rollRareAffixCount(meta.itemLevel, rng);
    let prefCount = 0;
    let sufCount = 0;
    for (let i = 0; i < targetTotal; i++) {
      const canP = prefCount < 3;
      const canS = sufCount < 3;
      if (!canP && !canS) break;
      let kind: 'prefix' | 'suffix' =
        canP && canS ? (rng.chance(0.5) ? 'prefix' : 'suffix') : canP ? 'prefix' : 'suffix';
      let added = rollSingleNewAffix(meta, kind, rng);
      if (!added && canP && canS) {
        kind = kind === 'prefix' ? 'suffix' : 'prefix';
        added = rollSingleNewAffix(meta, kind, rng);
      }
      if (added) {
        meta.rolledAffixes.push(added);
        if (kind === 'prefix') prefCount++;
        else sufCount++;
      }
    }
    // Guarantee at least 3 affixes on every Rare item!
    while (meta.rolledAffixes.length < 3) {
      const pCount = meta.rolledAffixes.filter((x) => x.kind === 'prefix').length;
      const fallbackKind: 'prefix' | 'suffix' = pCount < 3 ? 'prefix' : 'suffix';
      const extra = rollSingleNewAffix(meta, fallbackKind, rng);
      if (!extra) break;
      meta.rolledAffixes.push(extra);
    }
  }

  return {
    def: buildDefinitionFromCraftMeta(uniqueDefId, actualRarity, meta, rng),
    craftMeta: meta,
  };
}

/**
 * Rolls Rare item affix count (3–6): early iLvl 1–4 drops skew toward 3–4 mods
 * with a rare (~5%) jackpot chance for 5 or 6 mods right from the start.
 */
export function rollRareAffixCount(itemLevel: number, rng: SeededRandom): 3 | 4 | 5 | 6 {
  const r = rng.next();
  if (itemLevel <= 4) {
    if (r < 0.74) return 3;
    if (r < 0.96) return 4;
    if (r < 0.992) return 5;
    return 6;
  }
  if (r < 0.42) return 3;
  if (r < 0.8) return 4;
  if (r < 0.95) return 5;
  return 6;
}

/**
 * Applies one of the 6 Crafting Stones strictly respecting PoE Rarity Limits:
 * - Magic (Blue): MAX 2 mods (1 prefix + 1 suffix)
 * - Rare (Yellow): 3 to 6 mods (up to 3 prefixes + 3 suffixes)
 */
export type SerializedCraftMeta = Omit<CraftableItemMeta, 'implicitAffix'>;

export function serializeCraftMeta(meta: CraftableItemMeta): SerializedCraftMeta {
  const { implicitAffix: _ignored, ...rest } = meta;
  return {
    ...rest,
    flask: rest.flask ? { ...rest.flask } : undefined,
    rolledAffixes: rest.rolledAffixes.map((a) => ({ ...a })),
  };
}

export function hydrateCraftMetaFromJson(raw: SerializedCraftMeta): CraftableItemMeta {
  // Reconstruct canonical implicitAffix closure via generateProceduralItem without duplicating tables
  const dummyRng = new SeededRandom(0x5a7e123);
  const template = generateProceduralItem(
    'hydrate_tmp',
    raw.presetId || raw.baseSlot,
    raw.itemLevel || 1,
    'normal',
    dummyRng,
    raw.armorArchetype
  );
  return {
    ...raw,
    flask: raw.flask ? { ...raw.flask } : undefined,
    rolledAffixes: Array.isArray(raw.rolledAffixes)
      ? raw.rolledAffixes.map((a) => ({ ...a }))
      : [],
    implicitAffix: template.craftMeta.implicitAffix,
  };
}

export function applyCraftingStone(
  currentDef: ItemDefinition,
  meta: CraftableItemMeta,
  stone: CraftingStoneId,
  rng: SeededRandom
): { ok: boolean; message: string; nextDef?: ItemDefinition } {
  if (meta.baseSlot === 'cosmeticCloak' || !ALL_COMBAT_GEAR.includes(meta.baseSlot)) {
    return {
      ok: false,
      message: 'Косметическую накидку нельзя изменять валютными камнями крафта.',
    };
  }

  let nextRarity: ItemRarity = currentDef.rarity;
  const prefixes = () => meta.rolledAffixes.filter((a) => a.kind === 'prefix');
  const suffixes = () => meta.rolledAffixes.filter((a) => a.kind === 'suffix');

  switch (stone) {
    case 'transmute': {
      if (nextRarity !== 'normal') {
        return {
          ok: false,
          message: 'Камень Преображения применяется только к Белым (Обычным) предметам!',
        };
      }
      meta.rolledAffixes = [];
      if (rng.chance(0.6)) {
        const p = rollSingleNewAffix(meta, 'prefix', rng);
        const s = rollSingleNewAffix(meta, 'suffix', rng);
        if (p) meta.rolledAffixes.push(p);
        if (s) meta.rolledAffixes.push(s);
      } else {
        const kind: 'prefix' | 'suffix' = rng.chance(0.55) ? 'prefix' : 'suffix';
        const one = rollSingleNewAffix(meta, kind, rng);
        if (one) meta.rolledAffixes.push(one);
      }
      nextRarity = 'magic';
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta, rng);
      return {
        ok: true,
        message: `Преображение: Белая база стала Синей (${meta.rolledAffixes.length}/2 свойств).`,
        nextDef,
      };
    }

    case 'augment_rare': {
      if (nextRarity !== 'magic') {
        return {
          ok: false,
          message: 'Камень Возвышения применяется только к Синим (Магическим) предметам!',
        };
      }
      // Guarantee upgrading to Rare produces 3–4 total affixes (never < 3!)
      const targetMods = rng.chance(0.45) ? 4 : 3;
      while (meta.rolledAffixes.length < targetMods) {
        const canP = prefixes().length < 3;
        const canS = suffixes().length < 3;
        if (!canP && !canS) break;
        const kind: 'prefix' | 'suffix' =
          canP && canS ? (rng.chance(0.5) ? 'prefix' : 'suffix') : canP ? 'prefix' : 'suffix';
        const added = rollSingleNewAffix(meta, kind, rng);
        if (!added) break;
        meta.rolledAffixes.push(added);
      }
      nextRarity = 'rare';
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta, rng);
      return {
        ok: true,
        message: `Возвышение: Синий предмет стал Жёлтым (${meta.rolledAffixes.length} свойств: ${prefixes().length}П + ${suffixes().length}С)!`,
        nextDef,
      };
    }

    case 'saturate': {
      if (nextRarity === 'normal') {
        return {
          ok: false,
          message: 'Сначала превратите Белую болванку в Синюю (Камень Преображения)!',
        };
      }
      // Strict PoE Caps: Magic = 1P + 1S (max 2); Rare = 3P + 3S (max 6)!
      const maxPref = nextRarity === 'magic' ? 1 : 3;
      const maxSuf = nextRarity === 'magic' ? 1 : 3;
      const canPref = prefixes().length < maxPref;
      const canSuf = suffixes().length < maxSuf;

      if (!canPref && !canSuf) {
        return {
          ok: false,
          message:
            nextRarity === 'magic'
              ? 'У магического предмета предел 2 свойства (1 префикс и 1 суффикс). Используйте Камень Возвышения.'
              : 'Достигнут предел редкого предмета: 6 свойств (3 префикса и 3 суффикса).',
        };
      }

      const chosenKind: 'prefix' | 'suffix' =
        canPref && canSuf ? (rng.chance(0.5) ? 'prefix' : 'suffix') : canPref ? 'prefix' : 'suffix';

      let added = rollSingleNewAffix(meta, chosenKind, rng);
      if (!added) {
        const fallbackKind = chosenKind === 'prefix' ? 'suffix' : 'prefix';
        if ((fallbackKind === 'prefix' && canPref) || (fallbackKind === 'suffix' && canSuf)) {
          added = rollSingleNewAffix(meta, fallbackKind, rng);
        }
      }
      if (!added) {
        return { ok: false, message: 'В пуле больше нет доступных уникальных групп свойств.' };
      }

      meta.rolledAffixes.push(added);
      const tpl = TEMPLATE_BY_ID.get(added.templateId);
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta, rng);
      return {
        ok: true,
        message: `Насыщение [+T${added.tier}]: ${tpl ? tpl.formatLabel(added.value, added.secondaryValue) : added.modGroup} (всего ${meta.rolledAffixes.length})`,
        nextDef,
      };
    }

    case 'distort': {
      if (meta.rolledAffixes.length === 0) {
        return { ok: false, message: 'На предмете нет добавленных свойств для искажения!' };
      }
      const rmIdx = Math.floor(rng.range(0, meta.rolledAffixes.length));
      const removed = meta.rolledAffixes.splice(rmIdx, 1)[0]!;
      const replacement = rollSingleNewAffix(meta, removed.kind, rng);
      if (replacement) {
        meta.rolledAffixes.push(replacement);
      }
      const addTpl = replacement ? TEMPLATE_BY_ID.get(replacement.templateId) : null;
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta);
      return {
        ok: true,
        message: `Искажение → [T${replacement?.tier ?? '?'}] ${addTpl && replacement ? addTpl.formatLabel(replacement.value, replacement.secondaryValue) : ''}`,
        nextDef,
      };
    }

    case 'sever': {
      if (meta.rolledAffixes.length === 0) {
        return { ok: false, message: 'На предмете нет не-встроенных свойств для удаления!' };
      }
      const rmIdx = Math.floor(rng.range(0, meta.rolledAffixes.length));
      const removed = meta.rolledAffixes.splice(rmIdx, 1)[0]!;
      if (meta.rolledAffixes.length === 0) {
        nextRarity = 'normal';
      }
      const rmTpl = TEMPLATE_BY_ID.get(removed.templateId);
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta);
      return {
        ok: true,
        message: `Отсечение: удалено «${rmTpl ? rmTpl.formatLabel(removed.value, removed.secondaryValue) : removed.modGroup}».`,
        nextDef,
      };
    }

    case 'calibrate': {
      if (meta.rolledAffixes.length === 0) {
        return { ok: false, message: 'Нет числовых свойств для калибровки!' };
      }
      for (const af of meta.rolledAffixes) {
        const tpl = TEMPLATE_BY_ID.get(af.templateId);
        if (!tpl) continue;
        const range = tpl.tiers[af.tier];
        const nextRoll = rollValueInRange(range, tpl.isFloat, rng);
        af.value = nextRoll.val;
        af.secondaryValue = nextRoll.sec;
      }
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta);
      return {
        ok: true,
        message: `Калибровка завершена: переброшены роллы всех (${meta.rolledAffixes.length}) свойств в их тирах!`,
        nextDef,
      };
    }
  }
}
