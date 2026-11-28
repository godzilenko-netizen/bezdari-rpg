import {
  BaseAttributes,
  ComputedManualSheet,
  UNARMED_WEAPON_TEMPLATE,
  computeManualCharacterSheet,
} from '../combat/arpgManualStats';
import {
  EquipmentSlotId,
  ITEM_DEFINITIONS,
  ItemAudioMaterial,
  ItemDefinition,
  STARTER_CHEST_LOOT_IDS,
  accumulateEquipmentBonuses,
} from '../items/itemDefinitions';

export interface ItemInstance {
  instanceId: string;
  defId: string;
  def: ItemDefinition;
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

  // Manual Section 1: 30 base points (10/10/10) + 3 test points available to allocate in [C]
  private characterLevel = 1;
  private allocatedAttrs: BaseAttributes = { str: 10, dex: 10, int: 10 };
  private unallocatedAttrPoints = 3;

  private nextIdCounter = 1;
  private version = 0;

  public bumpVersion(): void {
    this.version++;
  }

  public getVersion(): number {
    return this.version;
  }

  public getBagPlacements(): GridPlacement[] {
    return this.bag.getPlacements();
  }

  public getEquipped(slot: EquipmentSlotId): ItemInstance | null {
    return this.equipped.get(slot) ?? null;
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
   * Fixes BUG-INV-DUP: Equips the starter set using ALREADY EXISTING items
   * from character / bag / chest without ever spawning duplicate copies!
   */
  public equipStarterSetWithoutDuplicates(chestGrid: SpatialItemGrid): void {
    for (const defId of STARTER_CHEST_LOOT_IDS) {
      const def = ITEM_DEFINITIONS[defId];
      if (!def) continue;

      // 1. Already equipped in its slot? Skip!
      const curEq = this.equipped.get(def.slot);
      if (curEq && curEq.defId === defId) {
        continue;
      }

      // 2. Exists in player bag? Equip from bag!
      const inBag = this.bag.findByDefId(defId);
      if (inBag) {
        this.equipFromGrid(this.bag, inBag.item.instanceId, def.slot);
        continue;
      }

      // 3. Exists in chest? Equip directly from chest!
      const inChest = chestGrid.findByDefId(defId);
      if (inChest) {
        this.equipFromGrid(chestGrid, inChest.item.instanceId, def.slot);
        continue;
      }

      // 4. Only if completely missing from world: create 1 instance and equip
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
      hasShield: offHand?.defId === 'oak_buckler',
      mainHandDefId: mainWeapon?.defId ?? null,
    };
  }
}
