import { ItemDefinition } from '../items/itemDefinitions';

export type HubNpcId = 'blacksmith' | 'herbalist' | 'gambler';
export type StarterQuestId = 'quest_cold_steel' | 'quest_black_rot' | 'quest_beyond_edge';

export interface StarterQuestDef {
  id: StarterQuestId;
  npcId: HubNpcId;
  title: string;
  giverName: string;
  introDialogue: string;
  objectiveSummary: string;
  rewardGold: number;
}

export interface GamblerSlotDef {
  id: string;
  label: string;
  icon: string;
  presetId: string;
  baseCostGold: number;
}

export interface HubNpcDefinition {
  id: HubNpcId;
  name: string;
  roleTitle: string;
  icon: string;
  accentHex: string;
  x: number;
  z: number;
  facingAngle: number;
  greeting: string;
  questId: StarterQuestId;
  shopMode: 'poe2_tabs' | 'gambler_casino';
  tabLabels?: readonly string[];
}

export const STARTER_QUESTS: Record<StarterQuestId, StarterQuestDef> = {
  quest_cold_steel: {
    id: 'quest_cold_steel',
    npcId: 'blacksmith',
    title: 'Холодная сталь',
    giverName: 'Кузнец Бром',
    introDialogue:
      '«С пустыми руками за частокол не ходи. В разрушенной часовне за Чёрным ручьём остались ящики гарнизонного железа — зачисти мертвецов у камней и проверь клинок в деле.»',
    objectiveSummary: 'Зачистить западные руины за Чёрным ручьём',
    rewardGold: 35,
  },
  quest_black_rot: {
    id: 'quest_black_rot',
    npcId: 'herbalist',
    title: 'Чёрная гниль',
    giverName: 'Травница Марфа',
    introDialogue:
      '«Трупы у Разлома сочатся сизой сукровицей. Если не выжечь заразу у старого погоста за мостом на востоке, вода в ручье протухнет к утру. Возьми флакон и ступай осторожно.»',
    objectiveSummary: 'Осмотреть восточный погост за деревянным мостом',
    rewardGold: 35,
  },
  quest_beyond_edge: {
    id: 'quest_beyond_edge',
    npcId: 'gambler',
    title: 'След за кромкой',
    giverName: 'Скупщик Ворон',
    introDialogue:
      '«Ты ведь тоже выпал из той трещины в небе? Вдоль ручья и у руин полно диковинных трофеев. Тащи всё лишнее — заплачу монетой, а захочешь рискнуть — крутанём мой закрытый сундук!»',
    objectiveSummary: 'Добыть трофеи на Пепельном тракте и испытать удачу у Ворона',
    rewardGold: 30,
  },
};

/**
 * 16 distinct mystery slot choices for Gambler Voron's Casino (PoE 2 Alva/Finn-style gamble!).
 */
export const GAMBLER_CASINO_SLOTS: readonly GamblerSlotDef[] = [
  { id: 'gamble_sword', label: 'Меч (1H)', icon: '🗡', presetId: 'main_sword', baseCostGold: 26 },
  { id: 'gamble_mace', label: 'Булава (1H)', icon: '🏏', presetId: 'main_mace', baseCostGold: 26 },
  { id: 'gamble_greathammer', label: 'Молот (2H)', icon: '🔨', presetId: 'main_greathammer', baseCostGold: 30 },
  { id: 'gamble_dagger', label: 'Кинжал (1H)', icon: '🔪', presetId: 'main_dagger', baseCostGold: 26 },
  { id: 'gamble_quarterstaff', label: 'Шест Монаха (2H)', icon: '🥢', presetId: 'main_staff', baseCostGold: 30 },
  { id: 'gamble_bow', label: 'Лук (2H)', icon: '🏹', presetId: 'main_bow', baseCostGold: 30 },
  { id: 'gamble_wand', label: 'Жезл (1H)', icon: '🪄', presetId: 'main_wand', baseCostGold: 26 },
  { id: 'gamble_mage_staff', label: 'Посох Мага (2H)', icon: '🔮', presetId: 'main_mage_staff', baseCostGold: 30 },
  { id: 'gamble_shield', label: 'Щит', icon: '🛡', presetId: 'off_shield', baseCostGold: 24 },
  { id: 'gamble_focus', label: 'Фокус', icon: '✨', presetId: 'off_focus', baseCostGold: 24 },
  { id: 'gamble_quiver', label: 'Колчан', icon: '🎯', presetId: 'off_quiver', baseCostGold: 24 },
  { id: 'gamble_helm', label: 'Шлем', icon: '🪖', presetId: 'helm', baseCostGold: 24 },
  { id: 'gamble_chest', label: 'Нагрудник', icon: '🥋', presetId: 'chest', baseCostGold: 28 },
  { id: 'gamble_gloves', label: 'Перчатки', icon: '🧤', presetId: 'gloves', baseCostGold: 22 },
  { id: 'gamble_boots', label: 'Сапоги', icon: '🥾', presetId: 'boots', baseCostGold: 22 },
  { id: 'gamble_belt', label: 'Пояс', icon: '🪢', presetId: 'belt', baseCostGold: 24 },
  { id: 'gamble_amulet', label: 'Амулет', icon: '📿', presetId: 'amulet', baseCostGold: 28 },
  { id: 'gamble_ring', label: 'Кольцо', icon: '💍', presetId: 'ring1', baseCostGold: 26 },
];

export function computeGamblerSlotCost(slot: GamblerSlotDef, heroLevel: number): number {
  const lvl = Math.max(1, Math.floor(heroLevel));
  return Math.round(slot.baseCostGold + (lvl - 1) * 14);
}

/**
 * Separate Cozy Village Hub NPCs (positioned inside the dedicated 40x34m Village Hub scene).
 */
export const HUB_NPC_DEFINITIONS: Record<HubNpcId, HubNpcDefinition> = {
  blacksmith: {
    id: 'blacksmith',
    name: 'Кузнец Бром',
    roleTitle: 'Оружейник и Бронник',
    icon: '⚒',
    accentHex: '#F6AD55',
    x: -10.2,
    z: -2.4,
    facingAngle: 1.25,
    greeting:
      '«Ворота еле выдержали этого громилу. Выбирай кованую сталь по руке — с каждым твоим уровнем я перебираю свежую партию!»',
    questId: 'quest_cold_steel',
    shopMode: 'poe2_tabs',
    tabLabels: ['1', '2', '3'],
  },

  herbalist: {
    id: 'herbalist',
    name: 'Травница Марфа',
    roleTitle: 'Лекарка и Огранщица',
    icon: '🌿',
    accentHex: '#68D391',
    x: 10.2,
    z: -2.2,
    facingAngle: -1.25,
    greeting:
      '«Кровь на тебе чужая — и то ладно. Бери флаконы, обереги и самоцветы; как окрепнешь уровнем, поднесу свежий отвар и находки.»',
    questId: 'quest_black_rot',
    shopMode: 'poe2_tabs',
    tabLabels: ['1', '2'],
  },

  gambler: {
    id: 'gambler',
    name: 'Скупщик Ворон',
    roleTitle: 'Тайный Торг (Казино)',
    icon: '🎲',
    accentHex: '#B794F4',
    x: 0.0,
    z: -10.2,
    facingAngle: 0.0,
    greeting:
      '«Выбирай любой тип снаряжения, клади золото на стол — а там уж как кости лягут: синька, жёлтый или настоящий самородок!»',
    questId: 'quest_beyond_edge',
    shopMode: 'gambler_casino',
  },
};

export const ALL_HUB_NPCS: readonly HubNpcDefinition[] = [
  HUB_NPC_DEFINITIONS.blacksmith,
  HUB_NPC_DEFINITIONS.herbalist,
  HUB_NPC_DEFINITIONS.gambler,
];

/**
 * Balanced Gold buy price for PoE 2 Vendor Grid items.
 */
export function computeItemVendorBuyGold(def: ItemDefinition): number {
  if (def.skillGem) {
    return def.skillGem.kind === 'uncut' ? 32 : 24;
  }
  const lvl = Math.max(1, def.itemLevel);
  const lvlScale = 1 + (lvl - 1) * 0.24;
  const baseByRarity =
    def.rarity === 'unique'
      ? 140
      : def.rarity === 'rare'
        ? 54
        : def.rarity === 'magic'
          ? 28
          : 15;
  const affixExtra = def.affixes.length * 4;
  return Math.max(10, Math.round((baseByRarity + affixExtra) * lvlScale));
}

/**
 * Balanced Gold sell price for unwanted gear sold to Village Hub NPCs via right-click.
 */
export function computeItemVendorSellGold(def: ItemDefinition): number {
  if (def.skillGem) return 10;
  if (def.slot === 'cosmeticCloak') return 5;
  const ilvlBonus = Math.floor(Math.max(0, def.itemLevel - 1) * 0.8);
  switch (def.rarity) {
    case 'unique':
      return 38 + ilvlBonus;
    case 'rare':
      return 18 + ilvlBonus;
    case 'magic':
      return 10 + ilvlBonus;
    default:
      return 5 + ilvlBonus;
  }
}
