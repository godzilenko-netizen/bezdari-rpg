import {
  EquipmentSlotId,
  ITEM_DEFINITIONS,
  ItemAudioMaterial,
  ItemDefinition,
  WeaponCombatStats,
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
  mainHandDefId: string | null;
}

export interface ComputedCharacterStats {
  maxHp: number;
  maxMana: number;
  armor: number;
  moveSpeedMultiplier: number;
  sprintStaminaCostMultiplier: number;
  grantsLightRadius: boolean;
  weapon: WeaponCombatStats;
  isUnarmed: boolean;
  visual: CharacterVisualEquipment;
}

const UNARMED_FIST_STATS: WeaponCombatStats = {
  minDamage: 2,
  maxDamage: 4,
  attackSpeed: 1.85,
  range: 1.32,
  cleaveArcDeg: 70,
  critChance: 0.08,
};

/**
 * Reusable 2D Spatial Grid Container (used for both 12x5 Player Backpack and 8x6 World Chests).
 * Supports multi-cell footprint validation, overlap counting, and PoE-style 1-item cursor swap.
 */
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

  /**
   * PoE-style placement preview check: valid if in bounds AND overlaps at most 1 item
   * (allowing clean cursor swap when clicking onto a single existing item).
   */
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

  /**
   * Places `item` at `(col, row)`, returning `{ ok: true, swappedOut }` if placed cleanly
   * or swapped with a single overlapping item.
   */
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

/**
 * Coordinates Player Backpack (12x5), Paperdoll Equipment Slots, and external Chest Grids.
 */
export class InventorySystem {
  public static readonly COLS = 12;
  public static readonly ROWS = 5;
  public static readonly CHEST_COLS = 8;
  public static readonly CHEST_ROWS = 6;

  public readonly bag = new SpatialItemGrid(InventorySystem.COLS, InventorySystem.ROWS);
  private readonly equipped = new Map<EquipmentSlotId, ItemInstance>();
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

  public addItemByDefId(defId: string, targetGrid: SpatialItemGrid = this.bag): {
    ok: boolean;
    item?: ItemInstance;
  } {
    const instance = this.createInstance(defId);
    if (!targetGrid.putFirstFree(instance)) {
      return { ok: false };
    }
    this.version++;
    return { ok: true, item: instance };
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

  public equipItemInstance(
    item: ItemInstance,
    explicitSlot?: EquipmentSlotId
  ): { ok: boolean; swappedOut: ItemInstance | null; audioMaterial?: ItemAudioMaterial } {
    const slot = explicitSlot ?? item.def.slot;
    if (slot !== item.def.slot) {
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
    if (slot !== item.def.slot) return { ok: false };

    const prevEquipped = this.equipped.get(slot) ?? null;
    sourceGrid.remove(instanceId);

    if (prevEquipped) {
      const placedOld =
        sourceGrid.putAt(prevEquipped, entry.col, entry.row) ||
        sourceGrid.putFirstFree(prevEquipped) ||
        this.bag.putFirstFree(prevEquipped);
      if (!placedOld) {
        // Rollback cleanly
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

  public computeCharacterStats(): ComputedCharacterStats {
    let maxHp = 100;
    let maxMana = 50;
    let armor = 0;
    let speedBonusPct = 0;
    let grantsLightRadius = false;

    for (const item of this.equipped.values()) {
      const d = item.def;
      maxHp += d.bonusMaxHp ?? 0;
      maxMana += d.bonusMaxMana ?? 0;
      armor += d.armor ?? 0;
      speedBonusPct += d.moveSpeedPct ?? 0;
      if (d.grantsLightRadius) grantsLightRadius = true;
    }

    const mainWeapon = this.equipped.get('mainHand');
    const hasBoots = this.equipped.has('boots');

    return {
      maxHp,
      maxMana,
      armor,
      moveSpeedMultiplier: 1 + speedBonusPct / 100,
      sprintStaminaCostMultiplier: hasBoots ? 0.85 : 1.0,
      grantsLightRadius,
      weapon: mainWeapon?.def.weapon ?? UNARMED_FIST_STATS,
      isUnarmed: !mainWeapon,
      visual: {
        hasHelm: this.equipped.has('helm'),
        hasChest: this.equipped.has('chest'),
        hasGloves: this.equipped.has('gloves'),
        hasBoots,
        hasCloak: this.equipped.has('cloak'),
        hasBeltLantern: grantsLightRadius,
        mainHandDefId: mainWeapon?.defId ?? null,
      },
    };
  }
}
