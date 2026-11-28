import { EquipmentStatBonuses, ResistanceType } from '../combat/arpgManualStats';
import {
  AffixSlotKind,
  EquipmentSlotId,
  ItemAffixDisplay,
  ItemAudioMaterial,
  ItemDefinition,
  ItemRarity,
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
 * All 6 Canonical Crafting Stones from Manual Section 6 (Infinite Supply on Test Workbench).
 */
export const CRAFTING_STONES: readonly CraftingStoneSpec[] = [
  {
    id: 'transmute',
    name: 'Камень Преображения',
    shortName: 'Преображение',
    icon: '🔷',
    accentHex: '#4299E1',
    description:
      'Превращает Обычный (белый) предмет в Магический (синий), генерируя от 1 до 2 случайных префиксов.',
  },
  {
    id: 'augment_rare',
    name: 'Камень Возвышения',
    shortName: 'Возвышение',
    icon: '🔶',
    accentHex: '#ECC94B',
    description:
      'Превращает Магический (синий) предмет в Редкий (жёлтый), заполняя структуру до 2 префиксов + 1 суффикса.',
  },
  {
    id: 'saturate',
    name: 'Камень Насыщения',
    shortName: 'Насыщение',
    icon: '🌟',
    accentHex: '#F6AD55',
    description:
      'Добавляет +1 случайный аффикс в свободный слот (открывает вплоть до 2 префиксов + 4 суффиксов на Редком предмете).',
  },
  {
    id: 'distort',
    name: 'Камень Искажения',
    shortName: 'Искажение',
    icon: '🌀',
    accentHex: '#9F7AEA',
    description:
      'Удаляет 1 случайный аффикс и сразу добавляет 1 новый случайный аффикс того же типа (префикс или суффикс).',
  },
  {
    id: 'sever',
    name: 'Камень Отсечения',
    shortName: 'Отсечение',
    icon: '✂️',
    accentHex: '#FC8181',
    description: 'Удаляет 1 случайный префикс или суффикс с предмета, освобождая слот под крафт.',
  },
  {
    id: 'calibrate',
    name: 'Камень Калибровки',
    shortName: 'Калибровка',
    icon: '⚖️',
    accentHex: '#68D391',
    description:
      'Перебрасывает числовые значения (роллы) всех существующих аффиксов в рамках их текущих тиров [T5–T1].',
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
  baseSlot: EquipmentSlotId;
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
  baseWeaponDamage?: number;
  baseAttackSpeed?: number;
  baseCritChancePct?: number;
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
  apply: (b: EquipmentStatBonuses, v: number, v2?: number) => void;
  isLocalWeaponPhysPct?: boolean;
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

/**
 * Canonical Affix Pool from Manual Section 6 (T5..T1).
 */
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    formatLabel: (v) => `+${v} к Броне`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.flatArmor += v;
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
    formatLabel: (v) => `+${v} к Увороту`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.flatEvasion += v;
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
    formatLabel: (v) => `+${v} к Энергетическому щиту`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.flatEnergyShield += v;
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
    formatLabel: (v) => `+${v} к Броне`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.flatArmor += v;
    },
  },
  {
    id: 'pref_flat_evasion_minor',
    kind: 'prefix',
    modGroup: 'flat_evasion',
    weight: 1000,
    allowedSlots: ['helm', 'gloves', 'boots'],
    tiers: {
      5: { min: 10, max: 20 },
      4: { min: 21, max: 40 },
      3: { min: 41, max: 75 },
      2: { min: 76, max: 120 },
      1: { min: 121, max: 175 },
    },
    formatLabel: (v) => `+${v} к Увороту`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.flatEvasion += v;
    },
  },
  {
    id: 'pref_flat_es_minor',
    kind: 'prefix',
    modGroup: 'flat_es',
    weight: 850,
    allowedSlots: ['helm', 'gloves', 'boots'],
    tiers: {
      5: { min: 6, max: 10 },
      4: { min: 11, max: 19 },
      3: { min: 20, max: 34 },
      2: { min: 35, max: 55 },
      1: { min: 56, max: 80 },
    },
    formatLabel: (v) => `+${v} к Энергетическому щиту`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.flatEnergyShield += v;
    },
  },
  {
    id: 'pref_hybrid_ar_ev',
    kind: 'prefix',
    modGroup: 'hybrid_def',
    weight: 500,
    allowedSlots: ['chest'],
    tiers: {
      5: { min: 10, max: 20, secMin: 15, secMax: 30 },
      4: { min: 20, max: 39, secMin: 30, secMax: 58 },
      3: { min: 40, max: 72, secMin: 60, secMax: 108 },
      2: { min: 72, max: 117, secMin: 108, secMax: 175 },
      1: { min: 118, max: 169, secMin: 176, secMax: 254 },
    },
    formatLabel: (v, v2 = 0) => `+${v} к Броне / +${v2} к Увороту`,
    formatRange: (r) => `${r.min}–${r.max} / ${r.secMin}–${r.secMax}`,
    apply: (b, v, v2 = 0) => {
      b.flatArmor += v;
      b.flatEvasion += v2;
    },
  },
  {
    id: 'pref_inc_def_pct',
    kind: 'prefix',
    modGroup: 'inc_def_pct',
    weight: 300,
    allowedSlots: ARMOR_SLOTS,
    tiers: {
      5: { min: 4, max: 6 },
      4: { min: 7, max: 9 },
      3: { min: 10, max: 13 },
      2: { min: 14, max: 17 },
      1: { min: 18, max: 22 },
    },
    formatLabel: (v) => `+${v}% к Броне, Увороту и ЭЩ`,
    formatRange: stdRangeFmt('%'),
    apply: (b, v) => {
      b.incArmorPct += v;
      b.incEvasionPct += v;
      b.incEnergyShieldPct += v;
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
    apply: (b, v) => {
      b.blockChancePct += v;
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
    apply: (b, v) => {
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
    isLocalWeaponPhysPct: true,
    formatLabel: (v) => `+${v}% к физическому урону оружия`,
    formatRange: stdRangeFmt('%'),
    apply: (b, v) => {
      b.incDamagePct.physical += v;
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
      b.addedFlatDamage.chaos += v;
    },
  },
  {
    id: 'pref_acc_added_fire',
    kind: 'prefix',
    modGroup: 'added_atk_fire',
    weight: 600,
    allowedSlots: ['gloves', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 1, max: 2 },
      4: { min: 2, max: 4 },
      3: { min: 5, max: 7 },
      2: { min: 8, max: 11 },
      1: { min: 12, max: 16 },
    },
    formatLabel: (v) => `+${v} к урону Огнём к атакам`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.addedFlatDamage.fire += v;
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
    apply: (b, v) => {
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
    apply: (b, v) => {
      b.addedFlatDamage.holy += v;
    },
  },
  {
    id: 'pref_item_rarity',
    kind: 'prefix',
    modGroup: 'item_rarity',
    weight: 600,
    allowedSlots: ['helm', 'gloves', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 5, max: 8 },
      4: { min: 9, max: 13 },
      3: { min: 14, max: 18 },
      2: { min: 19, max: 24 },
      1: { min: 25, max: 30 },
    },
    formatLabel: (v) => `+${v}% к редкости находимых предметов`,
    formatRange: stdRangeFmt('%'),
    apply: (b, v) => {
      b.itemRarityPct += v;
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
      b.resistances.holy += v;
    },
  },
  {
    id: 'suf_all_ele_res',
    kind: 'suffix',
    modGroup: 'res_all_ele',
    weight: 350,
    allowedSlots: ['amulet', 'offHand'],
    tiers: {
      5: { min: 4, max: 6 },
      4: { min: 7, max: 9 },
      3: { min: 10, max: 12 },
      2: { min: 13, max: 15 },
      1: { min: 16, max: 18 },
    },
    formatLabel: (v) => `+${v}% ко всем стихийным сопротивлениям`,
    formatRange: stdRangeFmt('%'),
    apply: (b, v) => {
      b.resistances.fire += v;
      b.resistances.cold += v;
      b.resistances.lightning += v;
    },
  },
  {
    id: 'suf_attr_str',
    kind: 'suffix',
    modGroup: 'attr_str',
    weight: 1000,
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
    apply: (b, v) => {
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
    apply: (b, v) => {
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
    apply: (b, v) => {
      b.flatInt += v;
    },
  },
  {
    id: 'suf_all_attrs',
    kind: 'suffix',
    modGroup: 'attr_all',
    weight: 350,
    allowedSlots: ['amulet'],
    tiers: {
      5: { min: 2, max: 3 },
      4: { min: 4, max: 6 },
      3: { min: 7, max: 9 },
      2: { min: 10, max: 12 },
      1: { min: 13, max: 16 },
    },
    formatLabel: (v) => `+${v} ко всем атрибутам`,
    formatRange: stdRangeFmt(),
    apply: (b, v) => {
      b.flatStr += v;
      b.flatDex += v;
      b.flatInt += v;
    },
  },
  // Special Rare Suffixes (Weight 150 per Manual Section 6)
  {
    id: 'suf_cdr_mobility',
    kind: 'suffix',
    modGroup: 'cdr_mobility',
    weight: 150,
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
    apply: (b, v) => {
      b.cdrPct += v;
    },
  },
  {
    id: 'suf_conv_holy',
    kind: 'suffix',
    modGroup: 'phys_conv',
    weight: 150,
    allowedSlots: ['mainHand', 'gloves'],
    tiers: {
      5: { min: 10, max: 13 },
      4: { min: 14, max: 17 },
      3: { min: 18, max: 21 },
      2: { min: 22, max: 25 },
      1: { min: 26, max: 30 },
    },
    formatLabel: (v) => `${v}% физ. урона конвертируется в Святой`,
    formatRange: stdRangeFmt('%'),
    apply: (b, v) => {
      b.physConversionPct.holy += v;
    },
  },
  {
    id: 'suf_conv_lightning',
    kind: 'suffix',
    modGroup: 'phys_conv',
    weight: 150,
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
    apply: (b, v) => {
      b.physConversionPct.lightning += v;
    },
  },
  {
    id: 'suf_item_rarity',
    kind: 'suffix',
    modGroup: 'item_rarity',
    weight: 600,
    allowedSlots: ['helm', 'gloves', 'amulet', 'ring1', 'ring2'],
    tiers: {
      5: { min: 5, max: 8 },
      4: { min: 9, max: 13 },
      3: { min: 14, max: 18 },
      2: { min: 19, max: 24 },
      1: { min: 25, max: 30 },
    },
    formatLabel: (v) => `+${v}% к редкости находимых предметов`,
    formatRange: stdRangeFmt('%'),
    apply: (b, v) => {
      b.itemRarityPct += v;
    },
  },
];

const TEMPLATE_BY_ID = new Map<string, AffixTemplate>(AFFIX_POOL.map((t) => [t.id, t]));

export interface GeneratorSlotPreset {
  slot: EquipmentSlotId;
  buttonLabel: string;
  baseName: string;
  typeLine: string;
  iconGlyph: string;
  gridWidth: number;
  gridHeight: number;
  audioMaterial: ItemAudioMaterial;
}

export const GENERATOR_SLOT_PRESETS: readonly GeneratorSlotPreset[] = [
  {
    slot: 'mainHand',
    buttonLabel: '🗡 Оружие',
    baseName: 'Клинок Безднаря',
    typeLine: 'Одноручный меч',
    iconGlyph: '🗡',
    gridWidth: 1,
    gridHeight: 3,
    audioMaterial: 'wood',
  },
  {
    slot: 'offHand',
    buttonLabel: '🛡 Щит',
    baseName: 'Окованный Щит',
    typeLine: 'Щит (Броня / Блок)',
    iconGlyph: '🛡',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'wood',
  },
  {
    slot: 'helm',
    buttonLabel: '🪖 Шлем',
    baseName: 'Стальной Шлем',
    typeLine: 'Шлем',
    iconGlyph: '🪖',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'iron',
  },
  {
    slot: 'chest',
    buttonLabel: '🥋 Нагрудник',
    baseName: 'Бригантина Дозора',
    typeLine: 'Нагрудник',
    iconGlyph: '🥋',
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'leather',
  },
  {
    slot: 'gloves',
    buttonLabel: '🧤 Перчатки',
    baseName: 'Боевые Наручи',
    typeLine: 'Перчатки',
    iconGlyph: '🧤',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
  },
  {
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
    slot: 'belt',
    buttonLabel: '🏮 Пояс-фонарь',
    baseName: 'Ремень с Фонарём',
    typeLine: 'Пояс',
    iconGlyph: '🏮',
    gridWidth: 2,
    gridHeight: 1,
    audioMaterial: 'lantern_chain',
  },
  {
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
    slot: 'cosmeticCloak',
    buttonLabel: '🧣 Накидка',
    baseName: 'Багровый Плащ',
    typeLine: 'Косметическая накидка',
    iconGlyph: '🧣',
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'cloth',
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
  // Bias slightly toward higher tiers appropriate for itemLevel while keeping ARPG roll excitement
  const candidates: AffixTier[] = [];
  for (let t = best; t <= 5; t++) {
    candidates.push(t as AffixTier);
  }
  if (rng.chance(0.55)) return best;
  const idx = Math.floor(rng.range(0, candidates.length));
  return candidates[clamp(idx, 0, candidates.length - 1)]!;
}

function rollValueInRange(range: TierRange, isFloat: boolean | undefined, rng: SeededRandom): {
  val: number;
  sec?: number;
} {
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
  slot: EquipmentSlotId,
  kind: 'prefix' | 'suffix',
  existingModGroups: Set<string>,
  rng: SeededRandom
): AffixTemplate | null {
  const normalizedSlot: EquipmentSlotId = slot === 'ring2' ? 'ring1' : slot;
  const pool = AFFIX_POOL.filter(
    (a) =>
      a.kind === kind &&
      (a.allowedSlots.includes(slot) || a.allowedSlots.includes(normalizedSlot)) &&
      !existingModGroups.has(a.modGroup)
  );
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

  const tpl = pickWeightedAffix(meta.baseSlot, kind, usedGroups, rng);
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
 * Compiles a dynamic CraftableItemMeta + rarity into a complete live ItemDefinition.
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

  for (const r of meta.rolledAffixes) {
    const tpl = TEMPLATE_BY_ID.get(r.templateId);
    if (!tpl) continue;
    displayAffixes.push({
      kind: r.kind as AffixSlotKind,
      tier: r.tier,
      modGroup: r.modGroup,
      label: tpl.formatLabel(r.value, r.secondaryValue),
      rangeLabel: tpl.formatRange(tpl.tiers[r.tier]),
    });
  }

  let finalName = meta.baseName;
  if (rarity === 'magic') {
    finalName = `Зачарованный: ${meta.baseName}`;
  } else if (rarity === 'rare') {
    const seedVal =
      meta.itemLevel * 31 + meta.rolledAffixes.length * 17 + defId.charCodeAt(defId.length - 1);
    const a = RARE_TITLE_A[seedVal % RARE_TITLE_A.length]!;
    const b =
      RARE_TITLE_B[
        (rng ? Math.floor(rng.range(0, RARE_TITLE_B.length)) : (seedVal >> 2)) % RARE_TITLE_B.length
      ]!;
    finalName = `${a} ${b} (${meta.baseName})`;
  }

  const weapon =
    meta.baseWeaponDamage !== undefined
      ? {
          baseDamage: meta.baseWeaponDamage,
          baseAttackSpeed: meta.baseAttackSpeed ?? 1.5,
          baseCritChancePct: meta.baseCritChancePct ?? 6.5,
          range: 2.18,
          cleaveArcDeg: 112,
          addedDamageEffectiveness: 1.0,
          isUnarmed: false,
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
    reqStr: meta.reqStr,
    reqDex: meta.reqDex,
    reqInt: meta.reqInt,
    weapon,
    affixes: displayAffixes,
    applyBonuses: (b) => {
      meta.implicitAffix?.apply(b);
      // Base implicit defense scaling by itemLevel for generated armor/shield
      const lvlScale = 1 + (meta.itemLevel - 1) * 0.14;
      if (meta.baseSlot === 'chest') {
        b.flatArmor += Math.round(14 * lvlScale);
        b.flatEvasion += Math.round(14 * lvlScale);
      } else if (meta.baseSlot === 'helm') {
        b.flatArmor += Math.round(8 * lvlScale);
        b.flatEnergyShield += Math.round(6 * lvlScale);
      } else if (meta.baseSlot === 'gloves' || meta.baseSlot === 'boots') {
        b.flatEvasion += Math.round(9 * lvlScale);
      }
      for (const r of meta.rolledAffixes) {
        const tpl = TEMPLATE_BY_ID.get(r.templateId);
        tpl?.apply(b, r.value, r.secondaryValue);
      }
    },
    flavorText:
      meta.baseSlot === 'cosmeticCloak'
        ? 'Косметическая накидка попаданца: развевается на ветру без влияния на баланс.'
        : 'Выковано на тестовом алтаре Святилища по канонам Боевого Мануала.',
  };
}

/**
 * Generates a fresh item for any slot, itemLevel (1..85), and initial rarity (normal/magic/rare).
 */
export function generateProceduralItem(
  uniqueDefId: string,
  slot: EquipmentSlotId,
  itemLevel: number,
  rarity: ItemRarity,
  rng: SeededRandom
): { def: ItemDefinition; craftMeta: CraftableItemMeta } {
  const preset =
    GENERATOR_SLOT_PRESETS.find((p) => p.slot === slot) ?? GENERATOR_SLOT_PRESETS[0]!;
  const ilvl = clamp(Math.floor(itemLevel), 1, 85);

  if (slot === 'cosmeticCloak') {
    const cloakMeta: CraftableItemMeta = {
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

  const reqBase = ilvl <= 5 ? 8 : Math.min(110, 8 + Math.floor(ilvl * 1.15));
  const meta: CraftableItemMeta = {
    baseSlot: slot,
    baseTypeLine: preset.typeLine,
    baseName: preset.baseName,
    iconGlyph: preset.iconGlyph,
    gridWidth: preset.gridWidth,
    gridHeight: preset.gridHeight,
    audioMaterial: preset.audioMaterial,
    itemLevel: ilvl,
    reqStr: ['mainHand', 'offHand', 'helm', 'chest', 'boots'].includes(slot) ? reqBase : undefined,
    reqDex: ['mainHand', 'chest', 'gloves', 'boots'].includes(slot) ? reqBase : undefined,
    reqInt: slot === 'helm' ? reqBase : undefined,
    rolledAffixes: [],
  };

  // Slot-specific canonical implicits
  if (slot === 'mainHand') {
    meta.baseWeaponDamage = Math.round(11 + (ilvl - 1) * 1.35);
    meta.baseAttackSpeed = 1.5;
    meta.baseCritChancePct = 6.5;
    const impAcc = 30 + Math.floor(ilvl * 1.5);
    meta.implicitAffix = {
      modGroup: 'implicit_sword_acc',
      label: `+${impAcc} к Меткости (Встроенное)`,
      rangeLabel: `${impAcc}`,
      apply: (b) => {
        b.flatAccuracy += impAcc;
      },
    };
  } else if (slot === 'offHand') {
    meta.implicitAffix = {
      modGroup: 'implicit_shield_block',
      label: '24% базовый шанс блока щитом (Встроенное)',
      rangeLabel: '24%',
      apply: (b) => {
        b.blockChancePct += 24;
      },
    };
  } else if (slot === 'belt') {
    meta.implicitAffix = {
      modGroup: 'implicit_lantern',
      label: 'Озаряет тьму и разгоняет живой туман вокруг героя',
      rangeLabel: 'Фонарь',
      apply: (b) => {
        b.grantsLightRadius = true;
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

  const actualRarity: ItemRarity = rarity === 'unique' ? 'rare' : rarity;
  if (actualRarity === 'magic') {
    const pCount = rng.chance(0.55) ? 2 : 1;
    for (let i = 0; i < pCount; i++) {
      const a = rollSingleNewAffix(meta, 'prefix', rng);
      if (a) meta.rolledAffixes.push(a);
    }
    if (rng.chance(0.45)) {
      const s = rollSingleNewAffix(meta, 'suffix', rng);
      if (s) meta.rolledAffixes.push(s);
    }
  } else if (actualRarity === 'rare') {
    // Base rare structure per Manual Section 6: 2 prefixes + 1 suffix + cascading chance for 2nd..4th suffix!
    for (let i = 0; i < 2; i++) {
      const p = rollSingleNewAffix(meta, 'prefix', rng);
      if (p) meta.rolledAffixes.push(p);
    }
    const s1 = rollSingleNewAffix(meta, 'suffix', rng);
    if (s1) meta.rolledAffixes.push(s1);

    const highIlvl = ilvl >= 49;
    const chances = highIlvl ? [0.65, 0.4, 0.3] : [0.45, 0.25, 0.2];
    for (const ch of chances) {
      if (!rng.chance(ch)) break;
      const extraSuf = rollSingleNewAffix(meta, 'suffix', rng);
      if (extraSuf) meta.rolledAffixes.push(extraSuf);
    }
  }

  return {
    def: buildDefinitionFromCraftMeta(uniqueDefId, actualRarity, meta, rng),
    craftMeta: meta,
  };
}

/**
 * Applies one of the 6 Manual Crafting Stones to a craftable item!
 * Max slots:
 * - Magic: up to 2 prefixes + 1 suffix
 * - Rare: up to 2 prefixes + 4 suffixes (6 affixes total per Manual Section 6!)
 */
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
          message: 'Камень Преображения применяется только к Обычным (белым) предметам!',
        };
      }
      meta.rolledAffixes = [];
      const count = rng.chance(0.55) ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const p = rollSingleNewAffix(meta, 'prefix', rng);
        if (p) meta.rolledAffixes.push(p);
      }
      nextRarity = 'magic';
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta, rng);
      return {
        ok: true,
        message: `Преображение успешно: предмет стал Магическим (${meta.rolledAffixes.length} преф.).`,
        nextDef,
      };
    }

    case 'augment_rare': {
      if (nextRarity !== 'magic') {
        return {
          ok: false,
          message: 'Камень Возвышения применяется только к Магическим (синим) предметам!',
        };
      }
      while (prefixes().length < 2) {
        const p = rollSingleNewAffix(meta, 'prefix', rng);
        if (!p) break;
        meta.rolledAffixes.push(p);
      }
      if (suffixes().length < 1) {
        const s = rollSingleNewAffix(meta, 'suffix', rng);
        if (s) meta.rolledAffixes.push(s);
      }
      nextRarity = 'rare';
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta, rng);
      return {
        ok: true,
        message: `Возвышение успешно: предмет стал Редким (${prefixes().length} преф. / ${suffixes().length} суфф.).`,
        nextDef,
      };
    }

    case 'saturate': {
      if (nextRarity === 'normal') {
        return {
          ok: false,
          message: 'Сначала превратите Обычный предмет в Магический или Редкий!',
        };
      }
      const maxPref = 2;
      const maxSuf = nextRarity === 'rare' ? 4 : 1;
      const canPref = prefixes().length < maxPref;
      const canSuf = suffixes().length < maxSuf;

      if (!canPref && !canSuf) {
        return {
          ok: false,
          message:
            nextRarity === 'magic'
              ? 'На Магическом предмете заняты все слоты (2 преф. + 1 суфф.). Примените Камень Возвышения!'
              : 'Достигнут абсолютный максимум Редкого предмета (2 префикса + 4 суффикса)!',
        };
      }

      const chosenKind: 'prefix' | 'suffix' =
        canPref && canSuf ? (rng.chance(0.45) ? 'prefix' : 'suffix') : canPref ? 'prefix' : 'suffix';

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
        message: `Насыщение [+T${added.tier}]: ${tpl ? tpl.formatLabel(added.value, added.secondaryValue) : added.modGroup}`,
        nextDef,
      };
    }

    case 'distort': {
      if (meta.rolledAffixes.length === 0) {
        return { ok: false, message: 'На предмете нет аффиксов для искажения!' };
      }
      const rmIdx = Math.floor(rng.range(0, meta.rolledAffixes.length));
      const removed = meta.rolledAffixes.splice(rmIdx, 1)[0]!;
      const replacement = rollSingleNewAffix(meta, removed.kind, rng);
      if (replacement) {
        meta.rolledAffixes.push(replacement);
      }
      const rmTpl = TEMPLATE_BY_ID.get(removed.templateId);
      const addTpl = replacement ? TEMPLATE_BY_ID.get(replacement.templateId) : null;
      const nextDef = buildDefinitionFromCraftMeta(currentDef.id, nextRarity, meta);
      return {
        ok: true,
        message: `Искажение: убрано «${rmTpl?.modGroup ?? removed.modGroup}» → получено [T${replacement?.tier ?? '?'}] ${addTpl && replacement ? addTpl.formatLabel(replacement.value, replacement.secondaryValue) : ''}`,
        nextDef,
      };
    }

    case 'sever': {
      if (meta.rolledAffixes.length === 0) {
        return { ok: false, message: 'На предмете больше нет не-встроенных свойств для удаления!' };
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
        message: `Отсечение: удалено свойство «${rmTpl ? rmTpl.formatLabel(removed.value, removed.secondaryValue) : removed.modGroup}».`,
        nextDef,
      };
    }

    case 'calibrate': {
      if (meta.rolledAffixes.length === 0) {
        return { ok: false, message: 'Нет числовых аффиксов для калибровки!' };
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
        message: `Калибровка завершена: переброшены числовые значения всех (${meta.rolledAffixes.length}) свойств в их тирах!`,
        nextDef,
      };
    }
  }
}
