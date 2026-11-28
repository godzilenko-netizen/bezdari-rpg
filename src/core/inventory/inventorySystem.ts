import {
  BaseAttributes,
  ComputedManualSheet,
  UNARMED_WEAPON_TEMPLATE,
  computeManualCharacterSheet,
} from '../combat/arpgManualStats';
import {
  CraftableItemMeta,
  CraftingStoneId,
  applyCraftingStone,
  generateProceduralItem,
} from '../crafting/craftingAndGenerator';
import {
  EquipmentSlotId,
  ITEM_DEFINITIONS,
  ItemAudioMaterial,
  ItemDefinition,
  ItemRarity,
  STARTER_CHEST_LOOT_IDS,
  accumulateEquipmentBonuses,
} from '../items/itemDefinitions';
import { SeededRandom } from '../math/random';
import { clamp } from '../math/vec2';

export interface ItemInstance {
  instanceId: string;
  defId: string;
  def: ItemDefinition;
  craftMeta?: CraftableItemMeta;
}

export interface GridPlacement {
  item: ItemInstance;
  col: number;
  row: number;
}

export interface CharacterVisualEquipment {
  hasHelm: boolean;
  hasChest: boolean;
  hasGloves: boolean;
  hasBoots: boolean;
  hasCloak: boolean;
  hasBeltLantern: boolean;
  hasShield: boolean;
  mainHandDefId: string | null;
}

export class SpatialItemGrid {
  private readonly placements = new Map<string, GridPlacement>();

  constructor(
    public readonly cols: number,
    public readonly rows: number
  ) {}

  public getPlacements(): GridPlacement[] {
    return Array.from(this.placements.values());
  }

  public getPlacement(instanceId: string): GridPlacement | null {
    return this.placements.get(instanceId) ?? null;
  }

  public clearAll(): void {
    this.placements.clear();
  }

  public findByDefId(defId: string): GridPlacement | null {
    for (const p of this.placements.values()) {
      if (p.item.defId === defId) return p;
    }
    return null;
  }

  public isWithinBounds(col: number, row: number, width: number, height: number): boolean {
    return col >= 0 && row >= 0 && col + width <= this.cols && row + height <= this.rows;
  }

  public getOverlappingItems(
    col: number,
    row: number,
    width: number,
    height: number,
    ignoreInstanceId?: string
  ): GridPlacement[] {
    const hits: GridPlacement[] = [];
    const newRight = col + width;
    const newBottom = row + height;

    for (const entry of this.placements.values()) {
      if (entry.item.instanceId === ignoreInstanceId) continue;
      const eRight = entry.col + entry.item.def.gridWidth;
      const eBottom = entry.row + entry.item.def.gridHeight;
      if (col < eRight && newRight > entry.col && row < eBottom && newBottom > entry.row) {
        hits.push(entry);
      }
    }
    return hits;
  }

  public canPlace(
    col: number,
    row: number,
    width: number,
    height: number,
    ignoreInstanceId?: string
  ): boolean {
    if (!this.isWithinBounds(col, row, width, height)) return false;
    return this.getOverlappingItems(col, row, width, height, ignoreInstanceId).length === 0;
  }

  public inspectFootprint(
    col: number,
    row: number,
    width: number,
    height: number,
    ignoreInstanceId?: string,
    allowSingleSwap = true
  ): { valid: boolean; swapTarget: GridPlacement | null } {
    if (!this.isWithinBounds(col, row, width, height)) {
      return { valid: false, swapTarget: null };
    }
    const overlaps = this.getOverlappingItems(col, row, width, height, ignoreInstanceId);
    if (overlaps.length === 0) {
      return { valid: true, swapTarget: null };
    }
    if (allowSingleSwap && overlaps.length === 1) {
      return { valid: true, swapTarget: overlaps[0]! };
    }
    return { valid: false, swapTarget: null };
  }

  public findFirstFreeSlot(
    width: number,
    height: number,
    ignoreInstanceId?: string
  ): { col: number; row: number } | null {
    for (let col = 0; col <= this.cols - width; col++) {
      for (let row = 0; row <= this.rows - height; row++) {
        if (this.canPlace(col, row, width, height, ignoreInstanceId)) {
          return { col, row };
        }
      }
    }
    return null;
  }

  public putAt(item: ItemInstance, col: number, row: number): boolean {
    if (!this.canPlace(col, row, item.def.gridWidth, item.def.gridHeight, item.instanceId)) {
      return false;
    }
    this.placements.set(item.instanceId, { item, col, row });
    return true;
  }

  public putFirstFree(item: ItemInstance): boolean {
    const spot = this.findFirstFreeSlot(item.def.gridWidth, item.def.gridHeight, item.instanceId);
    if (!spot) return false;
    this.placements.set(item.instanceId, { item, col: spot.col, row: spot.row });
    return true;
  }

  public remove(instanceId: string): ItemInstance | null {
    const existing = this.placements.get(instanceId);
    if (!existing) return null;
    this.placements.delete(instanceId);
    return existing.item;
  }

  public placeOrSwap(
    item: ItemInstance,
    col: number,
    row: number
  ): { ok: boolean; swappedOut: ItemInstance | null } {
    const check = this.inspectFootprint(
      col,
      row,
      item.def.gridWidth,
      item.def.gridHeight,
      item.instanceId,
      true
    );
    if (!check.valid) {
      return { ok: false, swappedOut: null };
    }

    let swappedOut: ItemInstance | null = null;
    if (check.swapTarget) {
      swappedOut = check.swapTarget.item;
      this.placements.delete(swappedOut.instanceId);
    }

    this.placements.set(item.instanceId, { item, col, row });
    return { ok: true, swappedOut };
  }
}

export class InventorySystem {
  public static readonly COLS = 12;
  public static readonly ROWS = 5;
  public static readonly CHEST_COLS = 8;
  public static readonly CHEST_ROWS = 6;

  public readonly bag = new SpatialItemGrid(InventorySystem.COLS, InventorySystem.ROWS);
  private readonly equipped = new Map<EquipmentSlotId, ItemInstance>();
  private craftSlotItem: ItemInstance | null = null;

  // Manual Section 1: 30 base points (10/10/10) + +3 points per level gained
  private characterLevel = 1;
  private allocatedAttrs: BaseAttributes = { str: 10, dex: 10, int: 10 };
  private unallocatedAttrPoints = 3;

  private readonly craftRng = new SeededRandom(0x7a11ce);
  private nextIdCounter = 1;
  private version = 0;

  public bumpVersion(): void {
    this.version++;
  }

  public getVersion(): number {
    return this.version;
  }

  public getLevel(): number {
    return this.characterLevel;
  }

  /**
   * Adjusts character level (1..100) per Manual Section 1, granting +3 attribute points per level up!
   */
  public setCharacterLevel(targetLevel: number): void {
    const nextLvl = clamp(Math.floor(targetLevel), 1, 100);
    if (nextLvl === this.characterLevel) return;
    const diff = nextLvl - this.characterLevel;
    this.characterLevel = nextLvl;
    if (diff > 0) {
      this.unallocatedAttrPoints += diff * 3;
    } else {
      // On level reset to 1, reset attributes cleanly to baseline + 3 test points
      if (nextLvl === 1) {
        this.allocatedAttrs = { str: 10, dex: 10, int: 10 };
        this.unallocatedAttrPoints = 3;
      } else {
        const totalExpected = 3 + (nextLvl - 1) * 3;
        const spent =
          this.allocatedAttrs.str -
          10 +
          (this.allocatedAttrs.dex - 10) +
          (this.allocatedAttrs.int - 10);
        if (spent > totalExpected) {
          this.allocatedAttrs = { str: 10, dex: 10, int: 10 };
          this.unallocatedAttrPoints = totalExpected;
        } else {
          this.unallocatedAttrPoints = Math.max(0, totalExpected - spent);
        }
      }
    }
    this.version++;
  }

  public addLevels(delta: number): void {
    this.setCharacterLevel(this.characterLevel + delta);
  }

  public getBagPlacements(): GridPlacement[] {
    return this.bag.getPlacements();
  }

  public getEquipped(slot: EquipmentSlotId): ItemInstance | null {
    return this.equipped.get(slot) ?? null;
  }

  public getCraftSlotItem(): ItemInstance | null {
    return this.craftSlotItem;
  }

  public setCraftSlotItem(next: ItemInstance | null): ItemInstance | null {
    const prev = this.craftSlotItem;
    this.craftSlotItem = next;
    this.version++;
    return prev;
  }

  public moveBagToCraftSlot(instanceId: string): { ok: boolean; audioMaterial?: ItemAudioMaterial } {
    const entry = this.bag.getPlacement(instanceId);
    if (!entry) return { ok: false };
    const item = entry.item;
    this.bag.remove(instanceId);
    const prevCraft = this.craftSlotItem;
    if (prevCraft) {
      const placedPrev =
        this.bag.putAt(prevCraft, entry.col, entry.row) || this.bag.putFirstFree(prevCraft);
      if (!placedPrev) {
        this.bag.putAt(item, entry.col, entry.row);
        return { ok: false };
      }
    }
    this.craftSlotItem = item;
    this.version++;
    return { ok: true, audioMaterial: item.def.audioMaterial };
  }

  public returnCraftSlotToBag(): { ok: boolean; audioMaterial?: ItemAudioMaterial } {
    if (!this.craftSlotItem) return { ok: false };
    const item = this.craftSlotItem;
    if (!this.bag.putFirstFree(item)) return { ok: false };
    this.craftSlotItem = null;
    this.version++;
    return { ok: true, audioMaterial: item.def.audioMaterial };
  }

  /**
   * Generates a procedural test item for any slot/iLvl/rarity and places it into
   * the Crafting Altar Slot (if empty and requested) or into the Backpack!
   */
  public generateTestItem(
    slot: EquipmentSlotId,
    itemLevel: number,
    rarity: ItemRarity,
    preferCraftSlot = false
  ): { ok: boolean; item?: ItemInstance; placedIn?: 'craft' | 'bag' } {
    const seq = this.nextIdCounter++;
    const defId = `proc_${slot}_${seq}`;
    const { def, craftMeta } = generateProceduralItem(
      defId,
      slot,
      itemLevel,
      rarity,
      this.craftRng
    );
    const instance: ItemInstance = {
      instanceId: `item_${seq}`,
      defId,
      def,
      craftMeta,
    };

    if (preferCraftSlot && !this.craftSlotItem) {
      this.craftSlotItem = instance;
      this.version++;
      return { ok: true, item: instance, placedIn: 'craft' };
    }

    if (this.bag.putFirstFree(instance)) {
      this.version++;
      return { ok: true, item: instance, placedIn: 'bag' };
    }

    if (!this.craftSlotItem) {
      this.craftSlotItem = instance;
      this.version++;
      return { ok: true, item: instance, placedIn: 'craft' };
    }

    return { ok: false };
  }

  /**
   * Ensures static starter items can ALSO be crafted on the workbench by lazily deriving CraftableItemMeta!
   */
  private ensureItemCraftMeta(item: ItemInstance): CraftableItemMeta {
    if (item.craftMeta) return item.craftMeta;
    const d = item.def;
    const generated = generateProceduralItem(
      d.id,
      d.slot,
      d.itemLevel,
      d.rarity,
      this.craftRng
    );
    item.craftMeta = generated.craftMeta;
    return item.craftMeta;
  }

  public applyStoneToCraftSlot(stone: CraftingStoneId): { ok: boolean; message: string } {
    const item = this.craftSlotItem;
    if (!item) {
      return {
        ok: false,
        message: 'Поместите предмет в центральное гнездо Стола Крафта (перетащите или ПКМ)!',
      };
    }
    const meta = this.ensureItemCraftMeta(item);
    const res = applyCraftingStone(item.def, meta, stone, this.craftRng);
    if (res.ok && res.nextDef) {
      item.def = res.nextDef;
      this.version++;
    }
    return { ok: res.ok, message: res.message };
  }

  /**
   * Deletes an item from Bag, Craft Slot, Equipped Slot, or Chest (for the Test Item Disintegrator!).
   */
  public deleteItemById(instanceId: string, chestGrid?: SpatialItemGrid): boolean {
    if (this.bag.remove(instanceId)) {
      this.version++;
      return true;
    }
    if (this.craftSlotItem?.instanceId === instanceId) {
      this.craftSlotItem = null;
      this.version++;
      return true;
    }
    if (chestGrid?.remove(instanceId)) {
      this.version++;
      return true;
    }
    for (const [slot, eq] of this.equipped.entries()) {
      if (eq.instanceId === instanceId) {
        this.equipped.delete(slot);
        this.version++;
        return true;
      }
    }
    return false;
  }

  public clearBackpack(): number {
    const count = this.bag.getPlacements().length;
    this.bag.clearAll();
    this.version++;
    return count;
  }

  public allocateAttribute(attr: keyof BaseAttributes): boolean {
    if (this.unallocatedAttrPoints <= 0) return false;
    this.allocatedAttrs[attr] += 1;
    this.unallocatedAttrPoints -= 1;
    this.version++;
    return true;
  }

  public grantSandboxPoint(): void {
    this.unallocatedAttrPoints += 3;
    this.version++;
  }

  public respecAttributes(): void {
    const spentOverBase =
      this.allocatedAttrs.str -
      10 +
      (this.allocatedAttrs.dex - 10) +
      (this.allocatedAttrs.int - 10);
    this.allocatedAttrs = { str: 10, dex: 10, int: 10 };
    this.unallocatedAttrPoints += Math.max(0, spentOverBase);
    this.version++;
  }

  public createInstance(defId: string): ItemInstance {
    const def = ITEM_DEFINITIONS[defId];
    if (!def) {
      throw new Error(`Unknown item definition: ${defId}`);
    }
    return {
      instanceId: `item_${this.nextIdCounter++}`,
      defId,
      def,
    };
  }

  public addItemByDefId(
    defId: string,
    targetGrid: SpatialItemGrid = this.bag
  ): { ok: boolean; item?: ItemInstance } {
    const instance = this.createInstance(defId);
    if (!targetGrid.putFirstFree(instance)) {
      return { ok: false };
    }
    this.version++;
    return { ok: true, item: instance };
  }

  /**
   * Equips the starter set using ALREADY EXISTING items without spawning duplicate copies!
   */
  public equipStarterSetWithoutDuplicates(chestGrid: SpatialItemGrid): void {
    for (const defId of STARTER_CHEST_LOOT_IDS) {
      const def = ITEM_DEFINITIONS[defId];
      if (!def) continue;

      const curEq = this.equipped.get(def.slot);
      if (curEq && curEq.defId === defId) {
        continue;
      }

      const inBag = this.bag.findByDefId(defId);
      if (inBag) {
        this.equipFromGrid(this.bag, inBag.item.instanceId, def.slot);
        continue;
      }

      const inChest = chestGrid.findByDefId(defId);
      if (inChest) {
        this.equipFromGrid(chestGrid, inChest.item.instanceId, def.slot);
        continue;
      }

      const created = this.createInstance(defId);
      const prev = this.equipped.get(def.slot);
      if (prev) {
        if (!this.bag.putFirstFree(prev)) {
          chestGrid.putFirstFree(prev);
        }
      }
      this.equipped.set(def.slot, created);
    }
    this.version++;
  }

  public moveBagItem(instanceId: string, targetCol: number, targetRow: number): boolean {
    const existing = this.bag.getPlacement(instanceId);
    if (!existing) return false;
    if (!this.bag.putAt(existing.item, targetCol, targetRow)) {
      return false;
    }
    this.version++;
    return true;
  }

  public transferGridToGrid(
    fromGrid: SpatialItemGrid,
    toGrid: SpatialItemGrid,
    instanceId: string,
    preferredCol?: number,
    preferredRow?: number
  ): { ok: boolean; audioMaterial?: ItemAudioMaterial } {
    const entry = fromGrid.getPlacement(instanceId);
    if (!entry) return { ok: false };

    const item = entry.item;
    let placed = false;
    if (preferredCol !== undefined && preferredRow !== undefined) {
      placed = toGrid.putAt(item, preferredCol, preferredRow);
    }
    if (!placed) {
      placed = toGrid.putFirstFree(item);
    }
    if (!placed) return { ok: false };

    fromGrid.remove(instanceId);
    this.version++;
    return { ok: true, audioMaterial: item.def.audioMaterial };
  }

  public isCompatibleSlot(item: ItemDefinition, targetSlot: EquipmentSlotId): boolean {
    if (item.slot === targetSlot) return true;
    if (
      (item.slot === 'ring1' || item.slot === 'ring2') &&
      (targetSlot === 'ring1' || targetSlot === 'ring2')
    ) {
      return true;
    }
    return false;
  }

  public equipItemInstance(
    item: ItemInstance,
    explicitSlot?: EquipmentSlotId
  ): { ok: boolean; swappedOut: ItemInstance | null; audioMaterial?: ItemAudioMaterial } {
    const slot = explicitSlot ?? item.def.slot;
    if (!this.isCompatibleSlot(item.def, slot)) {
      return { ok: false, swappedOut: null };
    }
    const prev = this.equipped.get(slot) ?? null;
    this.equipped.set(slot, item);
    this.version++;
    return { ok: true, swappedOut: prev, audioMaterial: item.def.audioMaterial };
  }

  public removeEquipped(slot: EquipmentSlotId): ItemInstance | null {
    const prev = this.equipped.get(slot) ?? null;
    if (!prev) return null;
    this.equipped.delete(slot);
    this.version++;
    return prev;
  }

  public equipFromBag(
    instanceId: string,
    explicitSlot?: EquipmentSlotId
  ): { ok: boolean; audioMaterial?: ItemAudioMaterial; slot?: EquipmentSlotId } {
    return this.equipFromGrid(this.bag, instanceId, explicitSlot);
  }

  public equipFromGrid(
    sourceGrid: SpatialItemGrid,
    instanceId: string,
    explicitSlot?: EquipmentSlotId
  ): { ok: boolean; audioMaterial?: ItemAudioMaterial; slot?: EquipmentSlotId } {
    const entry = sourceGrid.getPlacement(instanceId);
    if (!entry) return { ok: false };

    const item = entry.item;
    const slot = explicitSlot ?? item.def.slot;
    if (!this.isCompatibleSlot(item.def, slot)) return { ok: false };

    const prevEquipped = this.equipped.get(slot) ?? null;
    sourceGrid.remove(instanceId);

    if (prevEquipped) {
      const placedOld =
        sourceGrid.putAt(prevEquipped, entry.col, entry.row) ||
        sourceGrid.putFirstFree(prevEquipped) ||
        this.bag.putFirstFree(prevEquipped);
      if (!placedOld) {
        sourceGrid.putAt(item, entry.col, entry.row);
        return { ok: false };
      }
    }

    this.equipped.set(slot, item);
    this.version++;
    return { ok: true, audioMaterial: item.def.audioMaterial, slot };
  }

  public unequipSlotToBag(
    slot: EquipmentSlotId,
    preferredCol?: number,
    preferredRow?: number
  ): { ok: boolean; audioMaterial?: ItemAudioMaterial } {
    const eqItem = this.equipped.get(slot);
    if (!eqItem) return { ok: false };

    let placed = false;
    if (preferredCol !== undefined && preferredRow !== undefined) {
      placed = this.bag.putAt(eqItem, preferredCol, preferredRow);
    }
    if (!placed) {
      placed = this.bag.putFirstFree(eqItem);
    }
    if (!placed) return { ok: false };

    this.equipped.delete(slot);
    this.version++;
    return { ok: true, audioMaterial: eqItem.def.audioMaterial };
  }

  public computeManualSheet(): ComputedManualSheet {
    const defs: ItemDefinition[] = [];
    for (const inst of this.equipped.values()) {
      defs.push(inst.def);
    }
    const bonuses = accumulateEquipmentBonuses(defs);
    const weapon = this.equipped.get('mainHand')?.def.weapon ?? UNARMED_WEAPON_TEMPLATE;
    return computeManualCharacterSheet(
      this.characterLevel,
      this.allocatedAttrs,
      this.unallocatedAttrPoints,
      bonuses,
      weapon
    );
  }

  public getVisualEquipment(): CharacterVisualEquipment {
    const mainWeapon = this.equipped.get('mainHand');
    const offHand = this.equipped.get('offHand');
    const sheet = this.computeManualSheet();
    return {
      hasHelm: this.equipped.has('helm'),
      hasChest: this.equipped.has('chest'),
      hasGloves: this.equipped.has('gloves'),
      hasBoots: this.equipped.has('boots'),
      hasCloak: this.equipped.has('cosmeticCloak'),
      hasBeltLantern: sheet.grantsLightRadius,
      hasShield: offHand !== undefined,
      mainHandDefId: mainWeapon ? 'wooden_sword' : null,
    };
  }
}
