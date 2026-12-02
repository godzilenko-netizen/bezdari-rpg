import {
  SerializedCraftMeta,
  buildDefinitionFromCraftMeta,
  generateProceduralItem,
  hydrateCraftMetaFromJson,
  serializeCraftMeta,
} from '../crafting/craftingAndGenerator';
import { ItemInstance, SpatialItemGrid } from '../inventory/inventorySystem';
import {
  ArmorBaseArchetypeId,
  ITEM_DEFINITIONS,
  ItemRarity,
} from '../items/itemDefinitions';
import { SeededRandom } from '../math/random';
import { clamp } from '../math/vec2';
import {
  GAMBLER_CASINO_SLOTS,
  HubNpcId,
  computeGamblerSlotCost,
  computeItemVendorBuyGold,
} from './hubNpcSystem';

export interface SerializedVendorEntry {
  col: number;
  row: number;
  priceGold: number;
  instanceId: string;
  defId: string;
  name?: string;
  rarity: ItemRarity;
  craftMeta?: SerializedCraftMeta;
}

export interface SerializedVendorStockV1 {
  heroLevel: number;
  blacksmithTabs: SerializedVendorEntry[][];
  herbalistTabs: SerializedVendorEntry[][];
}

const ARCHETYPES_ALL: readonly ArmorBaseArchetypeId[] = [
  'str_armor',
  'dex_evasion',
  'int_es',
  'str_dex_hybrid',
  'dex_int_monk',
  'str_int_hybrid',
];

const ARCHETYPES_CASTER: readonly ArmorBaseArchetypeId[] = ['int_es', 'dex_int_monk', 'str_int_hybrid'];

const BS_TAB1_WEAPONS = [
  'main_sword',
  'main_mace',
  'main_greathammer',
  'main_dagger',
  'main_staff',
  'main_bow',
] as const;

const BS_TAB2_ARMOR = ['helm', 'chest', 'gloves', 'boots'] as const;

const BS_TAB3_OFFHAND_MIX = [
  'off_shield',
  'off_quiver',
  'belt',
  'main_sword',
  'main_dagger',
  'main_staff',
  'helm',
  'boots',
] as const;

const HB_TAB1_FLASKS_CASTER = [
  'flaskLife',
  'flaskMana',
  'main_wand',
  'main_mage_staff',
  'off_focus',
] as const;

const HB_TAB2_JEWELRY_ES = [
  'ring1',
  'amulet',
  'belt',
  'off_focus',
  'helm',
  'chest',
  'gloves',
  'boots',
] as const;

/**
 * Pure Core PoE 2 Spatial Grid Vendor Stock System:
 * - Blacksmith Brom: 3 tabs (12x6 grids) of randomly rolled Weapons, Armor, and Shields/Belts/Offhands.
 * - Herbalist Marfa: 2 tabs (12x6 grids) of randomly rolled Flasks, Caster Gear, Uncut Gems, and Jewelry/ES Gear.
 * - Stock automatically refreshes on EVERY Hero Level-Up!
 * - Gambler Voron: pure casino rolls by chosen slot into player backpack with random rarity/affixes/quality.
 */
export class VendorShopSystem {
  public static readonly GRID_COLS = 12;
  public static readonly GRID_ROWS = 6;

  private stockHeroLevel = 0;
  private itemSeq = 1;
  private readonly blacksmithGrids: SpatialItemGrid[] = [
    new SpatialItemGrid(VendorShopSystem.GRID_COLS, VendorShopSystem.GRID_ROWS),
    new SpatialItemGrid(VendorShopSystem.GRID_COLS, VendorShopSystem.GRID_ROWS),
    new SpatialItemGrid(VendorShopSystem.GRID_COLS, VendorShopSystem.GRID_ROWS),
  ];
  private readonly herbalistGrids: SpatialItemGrid[] = [
    new SpatialItemGrid(VendorShopSystem.GRID_COLS, VendorShopSystem.GRID_ROWS),
    new SpatialItemGrid(VendorShopSystem.GRID_COLS, VendorShopSystem.GRID_ROWS),
  ];
  private readonly prices = new Map<string, number>();

  public getStockHeroLevel(): number {
    return this.stockHeroLevel;
  }

  public getTabCount(npcId: HubNpcId): number {
    if (npcId === 'blacksmith') return this.blacksmithGrids.length;
    if (npcId === 'herbalist') return this.herbalistGrids.length;
    return 0;
  }

  public getTabGrid(npcId: 'blacksmith' | 'herbalist', tabIndex: number): SpatialItemGrid {
    const arr = npcId === 'blacksmith' ? this.blacksmithGrids : this.herbalistGrids;
    const idx = clamp(tabIndex, 0, arr.length - 1);
    return arr[idx]!;
  }

  public getItemPrice(instanceId: string): number {
    return this.prices.get(instanceId) ?? 20;
  }

  /**
   * Ensures vendor stock matches the player's current level.
   * Whenever heroLevel changes (e.g., Level 1 -> Level 2 -> Level 3...), all tabs reroll!
   */
  public ensureStockForHeroLevel(heroLevel: number, worldSeed: number): boolean {
    const lvl = clamp(Math.floor(heroLevel), 1, 100);
    if (this.stockHeroLevel === lvl) return false;
    this.regenerateAllStock(lvl, worldSeed);
    return true;
  }

  public regenerateAllStock(heroLevel: number, worldSeed: number): void {
    const lvl = clamp(Math.floor(heroLevel), 1, 100);
    this.stockHeroLevel = lvl;
    this.prices.clear();
    for (const g of this.blacksmithGrids) g.clearAll();
    for (const g of this.herbalistGrids) g.clearAll();

    const rng = new SeededRandom(((worldSeed ^ 0x51a9c3) + lvl * 2654435761) >>> 0);
    const ilvl = clamp(lvl, 1, 80);

    // Blacksmith Tab 1: Weapons (10-12 varied weapons: normal, magic, 1-2 rare)
    this.fillGridWithPool(this.blacksmithGrids[0]!, BS_TAB1_WEAPONS, ARCHETYPES_ALL, ilvl, 12, rng, false);
    // Blacksmith Tab 2: Armor (10-12 varied armor pieces across archetypes)
    this.fillGridWithPool(this.blacksmithGrids[1]!, BS_TAB2_ARMOR, ARCHETYPES_ALL, ilvl, 12, rng, false);
    // Blacksmith Tab 3: Shields, Quivers, Belts & Mixed Gear
    this.fillGridWithPool(this.blacksmithGrids[2]!, BS_TAB3_OFFHAND_MIX, ARCHETYPES_ALL, ilvl, 11, rng, false);

    // Herbalist Tab 1: Uncut Skill & Support Gems (1 each per level!) + Life/Mana Flasks & Caster Weapons
    this.placeGemInGrid(this.herbalistGrids[0]!, 'uncut_active');
    this.placeGemInGrid(this.herbalistGrids[0]!, 'uncut_support');
    this.fillGridWithPool(this.herbalistGrids[0]!, HB_TAB1_FLASKS_CASTER, ARCHETYPES_CASTER, ilvl, 12, rng, true);

    // Herbalist Tab 2: Jewelry (Rings, Amulets, Belts) + Focuses & ES Armor
    this.fillGridWithPool(this.herbalistGrids[1]!, HB_TAB2_JEWELRY_ES, ARCHETYPES_CASTER, ilvl, 14, rng, false);
  }

  private rollVendorRarity(rng: SeededRandom, index: number, isFlaskPool: boolean): ItemRarity {
    if (isFlaskPool) {
      return rng.chance(0.55) ? 'magic' : 'normal';
    }
    // Guarantee at least 2 Rares & several Magic items per tab for authentic PoE 2 browsing excitement!
    if (index < 2) return 'rare';
    const r = rng.next();
    if (r < 0.24) return 'rare';
    if (r < 0.74) return 'magic';
    return 'normal';
  }

  private placeGemInGrid(
    grid: SpatialItemGrid,
    kind: 'uncut_active' | 'uncut_support'
  ): void {
    const seq = this.itemSeq++;
    const defId = kind === 'uncut_active' ? 'uncut_skill_gem' : 'uncut_support_gem';
    const def = ITEM_DEFINITIONS[defId]!;
    const inst: ItemInstance = { instanceId: `vnd_item_${seq}`, defId, def };
    if (grid.putFirstFree(inst)) {
      this.prices.set(inst.instanceId, computeItemVendorBuyGold(def));
    }
  }

  private fillGridWithPool(
    grid: SpatialItemGrid,
    presets: readonly string[],
    archetypes: readonly ArmorBaseArchetypeId[],
    itemLevel: number,
    targetCount: number,
    rng: SeededRandom,
    allowFlasks: boolean
  ): void {
    for (let i = 0; i < targetCount; i++) {
      const preset = presets[i < presets.length ? i : Math.floor(rng.range(0, presets.length))]!;
      const isFlask = preset === 'flaskLife' || preset === 'flaskMana';
      const rarity = this.rollVendorRarity(rng, i, allowFlasks && isFlask);
      const arch = archetypes[Math.floor(rng.range(0, archetypes.length))]!;
      const seq = this.itemSeq++;
      const defId = `vnd_${preset}_${itemLevel}_${seq}`;
      const { def, craftMeta } = generateProceduralItem(defId, preset, itemLevel, rarity, rng, arch);
      const inst: ItemInstance = { instanceId: `vnd_item_${seq}`, defId, def, craftMeta };
      if (grid.putFirstFree(inst)) {
        this.prices.set(inst.instanceId, computeItemVendorBuyGold(def));
      }
    }
  }

  public removePurchasedItem(
    npcId: 'blacksmith' | 'herbalist',
    tabIndex: number,
    instanceId: string
  ): { item: ItemInstance; priceGold: number } | null {
    const grid = this.getTabGrid(npcId, tabIndex);
    const pl = grid.getPlacement(instanceId);
    if (!pl) return null;
    const priceGold = this.getItemPrice(instanceId);
    grid.remove(instanceId);
    this.prices.delete(instanceId);
    return { item: pl.item, priceGold };
  }

  /**
   * Gambler Voron Casino Roll: generates a brand-new surprise item of the chosen slot!
   * Rolls rarity (Magic ~58%, Rare ~36%, Jackpot high-tier Rare +2 iLvl ~6%) + random archetype & affixes.
   */
  public rollGamblerCasinoItem(
    slotId: string,
    heroLevel: number,
    rng: SeededRandom
  ): { ok: boolean; item?: ItemInstance; costGold?: number; jackpot?: boolean; error?: string } {
    const slot = GAMBLER_CASINO_SLOTS.find((s) => s.id === slotId);
    if (!slot) return { ok: false, error: 'Неизвестный тип предмета' };

    const costGold = computeGamblerSlotCost(slot, heroLevel);
    const r = rng.next();
    let rarity: ItemRarity = 'magic';
    let jackpot = false;
    let rollIlvl = clamp(Math.floor(heroLevel), 1, 80);

    if (r < 0.06) {
      rarity = 'rare';
      jackpot = true;
      rollIlvl = clamp(rollIlvl + 2, 1, 80);
    } else if (r < 0.42) {
      rarity = 'rare';
    } else {
      rarity = 'magic';
    }

    const arch = ARCHETYPES_ALL[Math.floor(rng.range(0, ARCHETYPES_ALL.length))]!;
    const seq = this.itemSeq++;
    const defId = `gamble_${slot.presetId}_${rollIlvl}_${seq}`;
    const { def, craftMeta } = generateProceduralItem(defId, slot.presetId, rollIlvl, rarity, rng, arch);
    if (jackpot) {
      def.name = `★ ${def.name}`;
    }

    const item: ItemInstance = {
      instanceId: `item_gamble_${seq}`,
      defId,
      def,
      craftMeta,
    };
    return { ok: true, item, costGold, jackpot };
  }

  public serialize(): SerializedVendorStockV1 {
    const dump = (grid: SpatialItemGrid): SerializedVendorEntry[] =>
      grid.getPlacements().map((pl) => ({
        col: pl.col,
        row: pl.row,
        priceGold: this.getItemPrice(pl.item.instanceId),
        instanceId: pl.item.instanceId,
        defId: pl.item.defId,
        name: pl.item.def.name,
        rarity: pl.item.def.rarity,
        craftMeta: pl.item.craftMeta ? serializeCraftMeta(pl.item.craftMeta) : undefined,
      }));
    return {
      heroLevel: this.stockHeroLevel,
      blacksmithTabs: this.blacksmithGrids.map(dump),
      herbalistTabs: this.herbalistGrids.map(dump),
    };
  }

  public hydrate(data: SerializedVendorStockV1 | undefined, fallbackLevel: number, worldSeed: number): void {
    if (!data || data.heroLevel <= 0 || data.blacksmithTabs.length !== 3 || data.herbalistTabs.length !== 2) {
      this.regenerateAllStock(fallbackLevel, worldSeed);
      return;
    }
    this.stockHeroLevel = data.heroLevel;
    this.prices.clear();
    const restore = (grids: SpatialItemGrid[], tabs: SerializedVendorEntry[][]) => {
      for (let t = 0; t < grids.length; t++) {
        const g = grids[t]!;
        g.clearAll();
        for (const entry of tabs[t] ?? []) {
          let inst: ItemInstance | null = null;
          if (entry.craftMeta) {
            const meta = hydrateCraftMetaFromJson(entry.craftMeta);
            const def = buildDefinitionFromCraftMeta(entry.defId, entry.rarity ?? 'normal', meta);
            if (entry.name) def.name = entry.name;
            inst = { instanceId: entry.instanceId, defId: entry.defId, def, craftMeta: meta };
          } else {
            const staticDef = ITEM_DEFINITIONS[entry.defId];
            if (staticDef) {
              inst = { instanceId: entry.instanceId, defId: entry.defId, def: staticDef };
            }
          }
          if (inst && g.putAt(inst, entry.col, entry.row)) {
            this.prices.set(inst.instanceId, entry.priceGold);
          }
        }
      }
    };
    restore(this.blacksmithGrids, data.blacksmithTabs);
    restore(this.herbalistGrids, data.herbalistTabs);
  }
}
