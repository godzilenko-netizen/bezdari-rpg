import {
  EquipmentStatBonuses,
  WeaponBaseTemplate,
  createZeroBonuses,
} from '../combat/arpgManualStats';
import { MAX_SKILL_GEM_LEVEL } from '../skills/activeSkillsAndSockets';
import type { WeaponTier } from './weaponBaseCatalog';

export {
  OFFHAND_BASE_CATALOG,
  WEAPON_BASE_CATALOG,
  resolveOffHandBaseForIlvl,
  resolveWeaponBaseForIlvl,
  type OffHandBaseCatalogEntry,
  type WeaponBaseCatalogEntry,
  type WeaponTier,
} from './weaponBaseCatalog';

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
  | 'cosmeticCloak'
  | 'flaskLife'
  | 'flaskMana'
  | 'skillGem';

export interface SkillGemItemSpec {
  kind: 'uncut' | 'level' | 'uncut_support' | 'jeweller_orb';
  gemLevel?: number;
  orbKind?: 'lesser' | 'greater' | 'perfect';
}

export type FlaskTier = 5 | 4 | 3 | 2 | 1;

export interface FlaskSpec {
  kind: 'life' | 'mana';
  tier: FlaskTier;
  sizeLabel: string;
  recoverAmount: number;
  durationSec: number;
  maxCharges: number;
  chargeCost: number;
}

export interface FlaskBaseCatalogEntry {
  kind: 'life' | 'mana';
  tier: FlaskTier;
  minIlvl: number;
  sizeLabel: string;
  baseName: string;
  typeLine: string;
  recoverAmount: number;
  durationSec: number;
  maxCharges: number;
  chargeCost: number;
  flavorText: string;
}

/**
 * 5 Canonical Flask Sizes (T5 Small -> T1 Sacred) scaled to match the ARPG Manual HP/MP curve by zone iLvl.
 */
export const FLASK_BASE_CATALOG: readonly FlaskBaseCatalogEntry[] = [
  // === LIFE FLASKS ===
  {
    kind: 'life',
    tier: 5,
    minIlvl: 1,
    sizeLabel: 'Малый',
    baseName: 'Малый флакон жизни',
    typeLine: 'Флакон жизни • Малый (T5)',
    recoverAmount: 75,
    durationSec: 3.0,
    maxCharges: 4,
    chargeCost: 1,
    flavorText: 'Узкая дорожная склянка с горьким багровым отваром лесных трав.',
  },
  {
    kind: 'life',
    tier: 4,
    minIlvl: 17,
    sizeLabel: 'Средний',
    baseName: 'Средний флакон жизни',
    typeLine: 'Флакон жизни • Средний (T4)',
    recoverAmount: 165,
    durationSec: 3.0,
    maxCharges: 5,
    chargeCost: 1,
    flavorText: 'Пузатая гарнизонная фляга — проверенное средство для затяжных стычек.',
  },
  {
    kind: 'life',
    tier: 3,
    minIlvl: 33,
    sizeLabel: 'Большой',
    baseName: 'Большой флакон жизни',
    typeLine: 'Флакон жизни • Большой (T3)',
    recoverAmount: 310,
    durationSec: 3.0,
    maxCharges: 6,
    chargeCost: 1,
    flavorText: 'Гранёный алхимический сосуд с густым эликсиром, затягивающим глубокие раны.',
  },
  {
    kind: 'life',
    tier: 2,
    minIlvl: 49,
    sizeLabel: 'Огромный',
    baseName: 'Огромный флакон жизни',
    typeLine: 'Флакон жизни • Огромный (T2)',
    recoverAmount: 520,
    durationSec: 3.0,
    maxCharges: 7,
    chargeCost: 1,
    flavorText: 'Тяжёлый графин окованного стекла, способный вернуть бойца с самого края.',
  },
  {
    kind: 'life',
    tier: 1,
    minIlvl: 65,
    sizeLabel: 'Священный',
    baseName: 'Священный флакон жизни',
    typeLine: 'Флакон жизни • Священный (T1)',
    recoverAmount: 820,
    durationSec: 3.0,
    maxCharges: 8,
    chargeCost: 1,
    flavorText: 'Храмовый реликварий в золочёной оплётке, хранящий чистый жизненный жар.',
  },
  // === MANA FLASKS ===
  {
    kind: 'mana',
    tier: 5,
    minIlvl: 1,
    sizeLabel: 'Малый',
    baseName: 'Малый флакон маны',
    typeLine: 'Флакон маны • Малый (T5)',
    recoverAmount: 45,
    durationSec: 3.0,
    maxCharges: 4,
    chargeCost: 1,
    flavorText: 'Прохладная лазурная настойка в скромной склянке, проясняющая разум.',
  },
  {
    kind: 'mana',
    tier: 4,
    minIlvl: 17,
    sizeLabel: 'Средний',
    baseName: 'Средний флакон маны',
    typeLine: 'Флакон маны • Средний (T4)',
    recoverAmount: 85,
    durationSec: 3.0,
    maxCharges: 5,
    chargeCost: 1,
    flavorText: 'Родниковая эссенция, настоянная на толчёном кварце и полыни.',
  },
  {
    kind: 'mana',
    tier: 3,
    minIlvl: 33,
    sizeLabel: 'Большой',
    baseName: 'Большой флакон маны',
    typeLine: 'Флакон маны • Большой (T3)',
    recoverAmount: 145,
    durationSec: 3.0,
    maxCharges: 6,
    chargeCost: 1,
    flavorText: 'Гранёный флакон с мерцающим настоем, питающим поток умений.',
  },
  {
    kind: 'mana',
    tier: 2,
    minIlvl: 49,
    sizeLabel: 'Огромный',
    baseName: 'Огромный флакон маны',
    typeLine: 'Флакон маны • Огромный (T2)',
    recoverAmount: 225,
    durationSec: 3.0,
    maxCharges: 7,
    chargeCost: 1,
    flavorText: 'Вместительный сосуд из дымчатого хрусталя, полный ледяного эфира.',
  },
  {
    kind: 'mana',
    tier: 1,
    minIlvl: 65,
    sizeLabel: 'Священный',
    baseName: 'Священный флакон маны',
    typeLine: 'Флакон маны • Священный (T1)',
    recoverAmount: 340,
    durationSec: 3.0,
    maxCharges: 8,
    chargeCost: 1,
    flavorText: 'Освящённый фиал высшей очистки, дарующий неиссякаемую ясность духа.',
  },
];

export function resolveFlaskBaseForIlvl(
  kind: 'life' | 'mana',
  itemLevel: number
): FlaskBaseCatalogEntry {
  const candidates = FLASK_BASE_CATALOG.filter((e) => e.kind === kind && itemLevel >= e.minIlvl);
  if (candidates.length === 0) {
    return FLASK_BASE_CATALOG.find((e) => e.kind === kind && e.tier === 5)!;
  }
  candidates.sort((a, b) => b.minIlvl - a.minIlvl);
  return candidates[0]!;
}

export type ItemRarity = 'normal' | 'magic' | 'rare' | 'unique';

export type WeaponVisualKind =
  | 'none'
  | 'sword'
  | 'quarterstaff'
  | 'mace'
  | 'greathammer'
  | 'dagger'
  | 'bow'
  | 'wand'
  | 'staff';

export type OffHandVisualKind = 'none' | 'shield' | 'focus' | 'quiver';

export type ArmorBaseArchetypeId =
  | 'str_armor'
  | 'dex_evasion'
  | 'int_es'
  | 'str_dex_hybrid'
  | 'dex_int_monk'
  | 'str_int_hybrid';

export type ArmorVisualSlot = 'helm' | 'chest' | 'gloves' | 'boots';

export type ArmorVisualId =
  | 'none'
  | 't5_str'
  | 't5_dex'
  | 't5_int'
  | 't5_str_dex'
  | 't5_dex_int'
  | 't5_str_int'
  | 't4_str';

export interface ArmorBaseCatalogEntry {
  tier: 4 | 5;
  archetype: ArmorBaseArchetypeId;
  slot: ArmorVisualSlot;
  visualArmorId: Exclude<ArmorVisualId, 'none'>;
  baseName: string;
  typeLine: string;
  iconGlyph: string;
  audioMaterial: ItemAudioMaterial;
  flavorText: string;
}

/**
 * Canonical Base Armor Catalog:
 * - Tier 5 (Act 1: Dark Forest -> Undead Village -> Border Fort): 6 archetypes x 4 visual slots = 24 humble, worn, muted bases
 * - Tier 4 STR (Reserved Garrison Set): 4 forged-iron & quilted-leather bases
 */
export const ARMOR_BASE_CATALOG: readonly ArmorBaseCatalogEntry[] = [
  // === TIER 5: STR (Чистая Броня — Сельский ополченец) ===
  {
    tier: 5,
    archetype: 'str_armor',
    slot: 'helm',
    visualArmorId: 't5_str',
    baseName: 'Помятый железный колпак',
    typeLine: 'Шлем (Броня)',
    iconGlyph: '🪖',
    audioMaterial: 'iron',
    flavorText: 'Криво выкованная сельская мисюрка со следами ржавчины и старой вмятиной на темени.',
  },
  {
    tier: 5,
    archetype: 'str_armor',
    slot: 'chest',
    visualArmorId: 't5_str',
    baseName: 'Клёпаный жилет ополченца',
    typeLine: 'Нагрудник (Броня)',
    iconGlyph: '🛡',
    audioMaterial: 'iron',
    flavorText: 'Грубая дерюга с приклёпанными побитыми пластинами — всё, что нашли в кузнице перед налётом нежити.',
  },
  {
    tier: 5,
    archetype: 'str_armor',
    slot: 'gloves',
    visualArmorId: 't5_str',
    baseName: 'Грубые клёпаные рукавицы',
    typeLine: 'Перчатки (Броня)',
    iconGlyph: '🧤',
    audioMaterial: 'iron',
    flavorText: 'Толстая выцветшая кожа и полоса ржавого железа на костяшках.',
  },
  {
    tier: 5,
    archetype: 'str_armor',
    slot: 'boots',
    visualArmorId: 't5_str',
    baseName: 'Подбитые сапоги лесоруба',
    typeLine: 'Сапоги (Броня)',
    iconGlyph: '🥾',
    audioMaterial: 'iron',
    flavorText: 'Тяжёлые грязно-серые сапоги с железным мыском, не боящиеся лесной грязи и костей под ногами.',
  },

  // === TIER 5: DEX (Чистый Уворот — Лесной охотник / браконьер) ===
  {
    tier: 5,
    archetype: 'dex_evasion',
    slot: 'helm',
    visualArmorId: 't5_dex',
    baseName: 'Потёртый кожаный чепец',
    typeLine: 'Шлем (Уклонение)',
    iconGlyph: '🧢',
    audioMaterial: 'leather',
    flavorText: 'Мягкая сшитая внахлёст шапка лесного охотника, выцветшая от дождей и дыма.',
  },
  {
    tier: 5,
    archetype: 'dex_evasion',
    slot: 'chest',
    visualArmorId: 't5_dex',
    baseName: 'Латаная куртка охотника',
    typeLine: 'Нагрудник (Уклонение)',
    iconGlyph: '🦺',
    audioMaterial: 'leather',
    flavorText: 'Узкая безрукавка из дублёных шкур, стянутая пеньковым шнуром — не сковывает шаг в чаще.',
  },
  {
    tier: 5,
    archetype: 'dex_evasion',
    slot: 'gloves',
    visualArmorId: 't5_dex',
    baseName: 'Охотничьи обмотки',
    typeLine: 'Перчатки (Уклонение)',
    iconGlyph: '🧤',
    audioMaterial: 'leather',
    flavorText: 'Потёртые кожаные щитки на запястьях и обмотка без пальцев для верного хвата.',
  },
  {
    tier: 5,
    archetype: 'dex_evasion',
    slot: 'boots',
    visualArmorId: 't5_dex',
    baseName: 'Мягкие поршни следопыта',
    typeLine: 'Сапоги (Уклонение)',
    iconGlyph: '🥾',
    audioMaterial: 'leather',
    flavorText: 'Низкие кожаные поршни с верёвочной обмоткой голени для бесшумного бега по хвое.',
  },

  // === TIER 5: INT (Чистый ЭЩ — Беглый сельский книжник / послушник) ===
  {
    tier: 5,
    archetype: 'int_es',
    slot: 'helm',
    visualArmorId: 't5_int',
    baseName: 'Драный суконный капюшон',
    typeLine: 'Шлем (Энерг. щит)',
    iconGlyph: '🧥',
    audioMaterial: 'cloth',
    flavorText: 'Пыльно-серый капюшон из грубого сукна с обтрёпанным краем.',
  },
  {
    tier: 5,
    archetype: 'int_es',
    slot: 'chest',
    visualArmorId: 't5_int',
    baseName: 'Поношенная ряса из дерюги',
    typeLine: 'Нагрудник (Энерг. щит)',
    iconGlyph: '👘',
    audioMaterial: 'cloth',
    flavorText: 'Простая домотканая ряса пепельного цвета, подвязанная пеньковой верёвкой.',
  },
  {
    tier: 5,
    archetype: 'int_es',
    slot: 'gloves',
    visualArmorId: 't5_int',
    baseName: 'Тряпичные обмотки послушника',
    typeLine: 'Перчатки (Энерг. щит)',
    iconGlyph: '🧤',
    audioMaterial: 'cloth',
    flavorText: 'Вылинявшие льняные бинты, которыми перевязывают озябшие кисти переписчики.',
  },
  {
    tier: 5,
    archetype: 'int_es',
    slot: 'boots',
    visualArmorId: 't5_int',
    baseName: 'Стоптанные башмаки странника',
    typeLine: 'Сапоги (Энерг. щит)',
    iconGlyph: '👞',
    audioMaterial: 'cloth',
    flavorText: 'Тонкие матерчатые башмаки со стёртой подошвой и серыми онучами.',
  },

  // === TIER 5: STR/DEX (Броня + Уворот — Сторож заставы / дозорный села) ===
  {
    tier: 5,
    archetype: 'str_dex_hybrid',
    slot: 'helm',
    visualArmorId: 't5_str_dex',
    baseName: 'Кожаная шапка с железным ободом',
    typeLine: 'Шлем (Броня / Уклонение)',
    iconGlyph: '🪖',
    audioMaterial: 'iron',
    flavorText: 'Сшитая кожаная шапка, стянутая крест-накрест тусклыми железными полосами заставы.',
  },
  {
    tier: 5,
    archetype: 'str_dex_hybrid',
    slot: 'chest',
    visualArmorId: 't5_str_dex',
    baseName: 'Стёганый камзол с чешуёй',
    typeLine: 'Нагрудник (Броня / Уклонение)',
    iconGlyph: '🥋',
    audioMaterial: 'leather',
    flavorText: 'Потёртый камзол дозорного с нашитыми рядами мелкой тусклой чешуи на груди.',
  },
  {
    tier: 5,
    archetype: 'str_dex_hybrid',
    slot: 'gloves',
    visualArmorId: 't5_str_dex',
    baseName: 'Наручи дозорного',
    typeLine: 'Перчатки (Броня / Уклонение)',
    iconGlyph: '🧤',
    audioMaterial: 'leather',
    flavorText: 'Жёсткие кожаные наручи с узкой железной шиной вдоль предплечья.',
  },
  {
    tier: 5,
    archetype: 'str_dex_hybrid',
    slot: 'boots',
    visualArmorId: 't5_str_dex',
    baseName: 'Походные сапоги сторожа',
    typeLine: 'Сапоги (Броня / Уклонение)',
    iconGlyph: '🥾',
    audioMaterial: 'leather',
    flavorText: 'Крепкие сапоги лесного дозора с простой железной накладкой на голень.',
  },

  // === TIER 5: DEX/INT (Уворот + ЭЩ — Лесной отшельник / бродячий монах) ===
  {
    tier: 5,
    archetype: 'dex_int_monk',
    slot: 'helm',
    visualArmorId: 't5_dex_int',
    baseName: 'Выцветший капюшон с повязкой',
    typeLine: 'Шлем (Уклонение / ЭЩ)',
    iconGlyph: '🧣',
    audioMaterial: 'cloth',
    flavorText: 'Серая налобная повязка с узким воротом-капюшоном — ничего лишнего для ясного взора.',
  },
  {
    tier: 5,
    archetype: 'dex_int_monk',
    slot: 'chest',
    visualArmorId: 't5_dex_int',
    baseName: 'Латаная туника скитальца',
    typeLine: 'Нагрудник (Уклонение / ЭЩ)',
    iconGlyph: '🥋',
    audioMaterial: 'cloth',
    flavorText: 'Запашная туника из выцветшего серого льна с одной кожаной накладкой на левом плече.',
  },
  {
    tier: 5,
    archetype: 'dex_int_monk',
    slot: 'gloves',
    visualArmorId: 't5_dex_int',
    baseName: 'Боевые бинты скитальца',
    typeLine: 'Перчатки (Уклонение / ЭЩ)',
    iconGlyph: '🧤',
    audioMaterial: 'cloth',
    flavorText: 'Туго намотанные серые бинты, сберегающие суставы при серии ударов.',
  },
  {
    tier: 5,
    archetype: 'dex_int_monk',
    slot: 'boots',
    visualArmorId: 't5_dex_int',
    baseName: 'Обмотанные сандалии путника',
    typeLine: 'Сапоги (Уклонение / ЭЩ)',
    iconGlyph: '🥾',
    audioMaterial: 'cloth',
    flavorText: 'Плоские кожаные колодки со спиральными суконными обмотками до колена.',
  },

  // === TIER 5: STR/INT (Броня + ЭЩ — Привратник сельской часовни) ===
  {
    tier: 5,
    archetype: 'str_int_hybrid',
    slot: 'helm',
    visualArmorId: 't5_str_int',
    baseName: 'Суконный чепец с железным обручем',
    typeLine: 'Шлем (Броня / ЭЩ)',
    iconGlyph: '🪖',
    audioMaterial: 'iron',
    flavorText: 'Плотный тёмно-серый чепец часовни, стянутый кованым тусклым обручем.',
  },
  {
    tier: 5,
    archetype: 'str_int_hybrid',
    slot: 'chest',
    visualArmorId: 't5_str_int',
    baseName: 'Суконный кафтан с ржавой пластиной',
    typeLine: 'Нагрудник (Броня / ЭЩ)',
    iconGlyph: '🧥',
    audioMaterial: 'iron',
    flavorText: 'Пепельный шерстяной кафтан, поверх которого пристёгнут побитый железный нагрудник.',
  },
  {
    tier: 5,
    archetype: 'str_int_hybrid',
    slot: 'gloves',
    visualArmorId: 't5_str_int',
    baseName: 'Рукавицы привратника',
    typeLine: 'Перчатки (Броня / ЭЩ)',
    iconGlyph: '🧤',
    audioMaterial: 'iron',
    flavorText: 'Толстые суконные рукавицы с угловатой тусклой пластиной поверх кисти.',
  },
  {
    tier: 5,
    archetype: 'str_int_hybrid',
    slot: 'boots',
    visualArmorId: 't5_str_int',
    baseName: 'Окованные полусапоги привратника',
    typeLine: 'Сапоги (Броня / ЭЩ)',
    iconGlyph: '🥾',
    audioMaterial: 'iron',
    flavorText: 'Суконные полусапоги с простым железным окладом на лодыжке и мыске.',
  },

  // === TIER 4: STR (Reserved Existing Garrison Armor Set) ===
  {
    tier: 4,
    archetype: 'str_armor',
    slot: 'helm',
    visualArmorId: 't4_str',
    baseName: 'Кованый стальной шлем',
    typeLine: 'Шлем (Броня)',
    iconGlyph: '🪖',
    audioMaterial: 'iron',
    flavorText: 'Добротный шлем гарнизона форта с заострённым куполом и бронзовым наносником.',
  },
  {
    tier: 4,
    archetype: 'str_armor',
    slot: 'chest',
    visualArmorId: 't4_str',
    baseName: 'Гарнизонный стёганый доспех',
    typeLine: 'Нагрудник (Броня)',
    iconGlyph: '🥋',
    audioMaterial: 'iron',
    flavorText: 'Прошитая кожаная бригантина с кованым горжетом и наплечниками с бронзовой каймой.',
  },
  {
    tier: 4,
    archetype: 'str_armor',
    slot: 'gloves',
    visualArmorId: 't4_str',
    baseName: 'Кованые наручи гарнизона',
    typeLine: 'Перчатки (Броня)',
    iconGlyph: '🧤',
    audioMaterial: 'iron',
    flavorText: 'Плотные кожаные рукавицы с коваными стальными манжетами.',
  },
  {
    tier: 4,
    archetype: 'str_armor',
    slot: 'boots',
    visualArmorId: 't4_str',
    baseName: 'Окованные сапоги гарнизона',
    typeLine: 'Сапоги (Броня)',
    iconGlyph: '🥾',
    audioMaterial: 'iron',
    flavorText: 'Высокие гарнизонные сапоги из тёмной кожи со стальными наколенниками.',
  },
];

export function resolveArmorBaseTemplate(
  slot: ArmorVisualSlot,
  archetype: ArmorBaseArchetypeId,
  itemLevel: number
): ArmorBaseCatalogEntry {
  // Reserved STR Tier 4 garrison set unlocks at iLvl >= 17 (T4+); all other bases currently use Tier 5
  const wantTier: 4 | 5 = archetype === 'str_armor' && itemLevel >= 17 ? 4 : 5;
  const exact = ARMOR_BASE_CATALOG.find(
    (e) => e.tier === wantTier && e.archetype === archetype && e.slot === slot
  );
  if (exact) return exact;
  return (
    ARMOR_BASE_CATALOG.find((e) => e.tier === 5 && e.archetype === archetype && e.slot === slot) ??
    ARMOR_BASE_CATALOG[0]!
  );
}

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
  visualWeaponKind?: Exclude<WeaponVisualKind, 'none'>;
  weaponTier?: WeaponTier;
  offHandKind?: Exclude<OffHandVisualKind, 'none'>;
  offHandTier?: WeaponTier;
  isTwoHanded?: boolean;
  allowsQuiverOffHand?: boolean;
  visualArmorId?: ArmorVisualId;
  armorTier?: 1 | 2 | 3 | 4 | 5;
  reqStr?: number;
  reqDex?: number;
  reqInt?: number;
  weapon?: WeaponBaseTemplate;
  flask?: FlaskSpec;
  skillGem?: SkillGemItemSpec;
  defenseHeader?: ItemDefenseHeaderStats;
  affixes: ItemAffixDisplay[];
  applyBonuses?: (b: EquipmentStatBonuses) => void;
  flavorText: string;
}

export function createSkillGemItemDefinition(
  kind: 'uncut' | 'level',
  gemLevel = 2
): ItemDefinition {
  if (kind === 'uncut') {
    return {
      id: 'uncut_skill_gem',
      name: 'Неогранённый камень умения',
      typeLine: 'Камень умения • Огранка [K]',
      slot: 'skillGem',
      rarity: 'unique',
      itemLevel: 1,
      gridWidth: 1,
      gridHeight: 1,
      audioMaterial: 'jewelry',
      iconGlyph: '💎',
      skillGem: { kind: 'uncut' },
      affixes: [
        {
          kind: 'implicit',
          tier: 1,
          modGroup: 'gem_uncut_use',
          label: 'Вырезает новое активное умение из открытого Круга [K]',
          rangeLabel: '1–4 гнезда',
        },
      ],
      flavorText: 'Холодный самоцвет с пульсирующей жилой эфира. Ждёт руки мастера на Алтаре Огранки.',
    };
  }
  const lvl = Math.max(2, Math.min(MAX_SKILL_GEM_LEVEL, Math.floor(gemLevel)));
  return {
    id: `skill_level_gem_${lvl}`,
    name: `Камень уровня умения (Ур. ${lvl})`,
    typeLine: `Камень повышения • До Ур. ${lvl} (макс. ${MAX_SKILL_GEM_LEVEL})`,
    slot: 'skillGem',
    rarity: 'rare',
    itemLevel: lvl,
    gridWidth: 1,
    gridHeight: 1,
    audioMaterial: 'jewelry',
    iconGlyph: '⬆',
    skillGem: { kind: 'level', gemLevel: lvl },
    affixes: [
      {
        kind: 'implicit',
        tier: 1,
        modGroup: 'gem_level_use',
        label: `Повышает уровень вырезанного умения до Ур. ${lvl} в окне [K]`,
        rangeLabel: `Ур. ${lvl}`,
      },
    ],
    flavorText: 'Гранёный кристалл силы, усиливающий уже изученный камень умения.',
  };
}

export function createSupportGemItemDefinition(): ItemDefinition {
  return {
    id: 'uncut_support_gem',
    name: 'Неогранённый камень поддержки',
    typeLine: 'Камень поддержки • Огранка [K]',
    slot: 'skillGem',
    rarity: 'magic',
    itemLevel: 1,
    gridWidth: 1,
    gridHeight: 1,
    audioMaterial: 'jewelry',
    iconGlyph: '💠',
    skillGem: { kind: 'uncut_support' },
    affixes: [
      {
        kind: 'implicit',
        tier: 1,
        modGroup: 'gem_uncut_support_use',
        label: 'Открывает новый камень поддержки Силы, Ловкости или Интеллекта',
        rangeLabel: '1 / 5 статов',
      },
    ],
    flavorText: 'Чистая заготовка самоцвета, способная усилить любое активное умение.',
  };
}

export function createJewellerOrbDefinition(
  orbKind: 'lesser' | 'greater' | 'perfect'
): ItemDefinition {
  const cfg =
    orbKind === 'lesser'
      ? {
          id: 'jeweller_orb_lesser',
          name: 'Малая сфера ювелира',
          typeLine: 'Сфера гнёзд • 2 → 3 гнезда',
          rarity: 'magic' as ItemRarity,
          glyph: '🔘',
          desc: 'Увеличивает число гнёзд поддержки на камне умения до 3 в окне [G]',
          range: '3 гнезда',
          ilvl: 1,
        }
      : orbKind === 'greater'
        ? {
            id: 'jeweller_orb_greater',
            name: 'Большая сфера ювелира',
            typeLine: 'Сфера гнёзд • 3 → 4 гнезда',
            rarity: 'rare' as ItemRarity,
            glyph: '🪩',
            desc: 'Увеличивает число гнёзд поддержки на камне умения до 4 в окне [G]',
            range: '4 гнезда',
            ilvl: 18,
          }
        : {
            id: 'jeweller_orb_perfect',
            name: 'Совершенная сфера ювелира',
            typeLine: 'Сфера гнёзд • 4 → 5 гнёзд',
            rarity: 'unique' as ItemRarity,
            glyph: '🌟',
            desc: 'Увеличивает число гнёзд поддержки на камне умения до максимума 5 в окне [G]',
            range: '5 гнёзд',
            ilvl: 42,
          };

  return {
    id: cfg.id,
    name: cfg.name,
    typeLine: cfg.typeLine,
    slot: 'skillGem',
    rarity: cfg.rarity,
    itemLevel: cfg.ilvl,
    gridWidth: 1,
    gridHeight: 1,
    audioMaterial: 'jewelry',
    iconGlyph: cfg.glyph,
    skillGem: { kind: 'jeweller_orb', orbKind },
    affixes: [
      {
        kind: 'implicit',
        tier: 1,
        modGroup: `jeweller_orb_${orbKind}`,
        label: cfg.desc,
        rangeLabel: cfg.range,
      },
    ],
    flavorText: 'Редкая ремесленная сфера, прорезающая дополнительную грань в камне умения.',
  };
}

export const ITEM_DEFINITIONS: Record<string, ItemDefinition> = {
  uncut_skill_gem: createSkillGemItemDefinition('uncut'),
  uncut_support_gem: createSupportGemItemDefinition(),
  jeweller_orb_lesser: createJewellerOrbDefinition('lesser'),
  jeweller_orb_greater: createJewellerOrbDefinition('greater'),
  jeweller_orb_perfect: createJewellerOrbDefinition('perfect'),
  ...Object.fromEntries(
    Array.from({ length: MAX_SKILL_GEM_LEVEL - 1 }, (_, idx) => {
      const lvl = idx + 2;
      return [`skill_level_gem_${lvl}`, createSkillGemItemDefinition('level', lvl)];
    })
  ),
  rusty_prologue_sword: {
    id: 'rusty_prologue_sword',
    name: 'Ржавый меч павшего солдата',
    typeLine: 'Одноручный меч (T5)',
    slot: 'mainHand',
    rarity: 'normal',
    itemLevel: 1,
    gridWidth: 1,
    gridHeight: 3,
    audioMaterial: 'iron',
    iconGlyph: '🗡',
    visualWeaponKind: 'sword',
    weaponTier: 5,
    weapon: {
      baseDamage: 12,
      baseAttackSpeed: 1.48,
      baseCritChancePct: 6.2,
      range: 2.18,
      cleaveArcDeg: 114,
      addedDamageEffectiveness: 1.0,
      isUnarmed: false,
    },
    affixes: [],
    flavorText: 'Зазубренный строевой клинок с засохшей грязью на гарде. Ещё послужит живому.',
  },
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
    weaponTier: 5,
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
    weaponTier: 5,
    isTwoHanded: true,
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
    offHandKind: 'shield',
    offHandTier: 5,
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
    name: 'Латаная туника скитальца',
    typeLine: 'Нагрудник (Уклонение / Энерг. щит)',
    slot: 'chest',
    rarity: 'rare',
    itemLevel: 5,
    gridWidth: 2,
    gridHeight: 3,
    audioMaterial: 'cloth',
    iconGlyph: '🥋',
    visualArmorId: 't5_dex_int',
    armorTier: 5,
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
    flavorText: 'Запашная туника из выцветшего серого льна с одной кожаной накладкой на левом плече.',
  },

  iron_nasal_helm: {
    id: 'iron_nasal_helm',
    name: 'Помятый железный колпак',
    typeLine: 'Шлем (Броня)',
    slot: 'helm',
    rarity: 'magic',
    itemLevel: 4,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'iron',
    iconGlyph: '🪖',
    visualArmorId: 't5_str',
    armorTier: 5,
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
    flavorText: 'Криво выкованная сельская мисюрка со следами ржавчины и старой вмятиной на темени.',
  },

  leather_vambraces: {
    id: 'leather_vambraces',
    name: 'Охотничьи обмотки',
    typeLine: 'Перчатки (Уклонение)',
    slot: 'gloves',
    rarity: 'rare',
    itemLevel: 4,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
    iconGlyph: '🧤',
    visualArmorId: 't5_dex',
    armorTier: 5,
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
    flavorText: 'Потёртые кожаные щитки на запястьях и обмотка без пальцев для верного хвата.',
  },

  traveler_boots: {
    id: 'traveler_boots',
    name: 'Мягкие поршни следопыта',
    typeLine: 'Сапоги (Уклонение)',
    slot: 'boots',
    rarity: 'rare',
    itemLevel: 4,
    gridWidth: 2,
    gridHeight: 2,
    audioMaterial: 'leather',
    iconGlyph: '🥾',
    visualArmorId: 't5_dex',
    armorTier: 5,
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
    flavorText: 'Низкие кожаные поршни с верёвочной обмоткой голени для бесшумного бега по хвое.',
  },

  lantern_belt: {
    id: 'lantern_belt',
    name: 'Потёртый кожаный ремень',
    typeLine: 'Пояс',
    slot: 'belt',
    rarity: 'rare',
    itemLevel: 5,
    gridWidth: 2,
    gridHeight: 1,
    audioMaterial: 'leather',
    iconGlyph: '🪢',
    affixes: [
      {
        kind: 'implicit',
        tier: 5,
        modGroup: 'implicit_belt_hp',
        label: '+10 к максимуму Здоровья (Встроенное)',
        rangeLabel: '8–12',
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
      b.flatHp += 22;
      b.resistances.holy += 7;
      b.hpRegenPerSec += 2.4;
    },
    flavorText: 'Грубый сыромятный ремень с потёртой железной пряжкой.',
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

  starter_life_flask: {
    id: 'starter_life_flask',
    name: 'Малый флакон жизни',
    typeLine: 'Флакон жизни • Малый (T5)',
    slot: 'flaskLife',
    rarity: 'normal',
    itemLevel: 1,
    gridWidth: 1,
    gridHeight: 2,
    audioMaterial: 'jewelry',
    iconGlyph: '🧪',
    flask: {
      kind: 'life',
      tier: 5,
      sizeLabel: 'Малый',
      recoverAmount: 75,
      durationSec: 3.0,
      maxCharges: 4,
      chargeCost: 1,
    },
    affixes: [
      {
        kind: 'implicit',
        tier: 5,
        modGroup: 'implicit_life_flask',
        label: '+1 заряд при убийстве врага',
        rangeLabel: '1 заряд',
      },
    ],
    flavorText: 'Узкая дорожная склянка с горьким багровым отваром лесных трав.',
  },

  starter_mana_flask: {
    id: 'starter_mana_flask',
    name: 'Малый флакон маны',
    typeLine: 'Флакон маны • Малый (T5)',
    slot: 'flaskMana',
    rarity: 'normal',
    itemLevel: 1,
    gridWidth: 1,
    gridHeight: 2,
    audioMaterial: 'jewelry',
    iconGlyph: '⚗',
    flask: {
      kind: 'mana',
      tier: 5,
      sizeLabel: 'Малый',
      recoverAmount: 45,
      durationSec: 3.0,
      maxCharges: 4,
      chargeCost: 1,
    },
    affixes: [
      {
        kind: 'implicit',
        tier: 5,
        modGroup: 'implicit_mana_flask',
        label: '+1 заряд при убийстве врага',
        rangeLabel: '1 заряд',
      },
    ],
    flavorText: 'Прохладная лазурная настойка в скромной склянке, проясняющая разум.',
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
