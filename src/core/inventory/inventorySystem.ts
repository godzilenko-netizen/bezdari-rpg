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

export interface BagPlacement {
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
 * PoE 2 style 12x5 grid backpack + Paperdoll equipment slots.
 * Pure TypeScript model — 100% deterministic and unit-testable.
 */
export class InventorySystem {
  public static readonly COLS = 12;
  public static readonly ROWS = 5;

  private readonly bagItems = new Map<string, BagPlacement>();
  private readonly equipped = new Map<EquipmentSlotId, ItemInstance>();
  private nextIdCounter = 1;
  private version = 0;

  public getVersion(): number {
    return this.version;
  }

  public getBagPlacements(): BagPlacement[] {
    return Array.from(this.bagItems.values());
  }

  public getEquipped(slot: EquipmentSlotId): ItemInstance | null {
    return this.equipped.get(slot) ?? null;
  }

  public getAllEquipped(): ReadonlyMap<EquipmentSlotId, ItemInstance> {
    return this.equipped;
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

  public canPlaceInBag(
    col: number,
    row: number,
    width: number,
    height: number,
    ignoreInstanceId?: string
  ): boolean {
    if (
      col < 0 ||
      row < 0 ||
      col + width > InventorySystem.COLS ||
      row + height > InventorySystem.ROWS
    ) {
      return false;
    }

    for (const entry of this.bagItems.values()) {
      if (entry.item.instanceId === ignoreInstanceId) continue;
      const eRight = entry.col + entry.item.def.gridWidth;
      const eBottom = entry.row + entry.item.def.gridHeight;
      const newRight = col + width;
      const newBottom = row + height;

      const overlaps =
        col < eRight && newRight > entry.col && row < eBottom && newBottom > entry.row;
      if (overlaps) return false;
    }
    return true;
  }

  /**
   * Scans column-by-column (left-to-right, top-to-bottom, PoE convention)
   * for the first valid top-left cell fitting `width x height`.
   */
  public findFirstFreeSlot(
    width: number,
    height: number,
    ignoreInstanceId?: string
  ): { col: number; row: number } | null {
    for (let col = 0; col <= InventorySystem.COLS - width; col++) {
      for (let row = 0; row <= InventorySystem.ROWS - height; row++) {
        if (this.canPlaceInBag(col, row, width, height, ignoreInstanceId)) {
          return { col, row };
        }
      }
    }
    return null;
  }

  public addItemByDefId(defId: string): { ok: boolean; item?: ItemInstance } {
    const instance = this.createInstance(defId);
    const spot = this.findFirstFreeSlot(instance.def.gridWidth, instance.def.gridHeight);
    if (!spot) {
      return { ok: false };
    }
    this.bagItems.set(instance.instanceId, {
      item: instance,
      col: spot.col,
      row: spot.row,
    });
    this.version++;
    return { ok: true, item: instance };
  }

  public moveBagItem(instanceId: string, targetCol: number, targetRow: number): boolean {
    const existing = this.bagItems.get(instanceId);
    if (!existing) return false;
    if (
      !this.canPlaceInBag(
        targetCol,
        targetRow,
        existing.item.def.gridWidth,
        existing.item.def.gridHeight,
        instanceId
      )
    ) {
      return false;
    }
    existing.col = targetCol;
    existing.row = targetRow;
    this.version++;
    return true;
  }

  public equipFromBag(
    instanceId: string,
    explicitSlot?: EquipmentSlotId
  ): { ok: boolean; audioMaterial?: ItemAudioMaterial; slot?: EquipmentSlotId } {
    const bagEntry = this.bagItems.get(instanceId);
    if (!bagEntry) return { ok: false };

    const item = bagEntry.item;
    const slot = explicitSlot ?? item.def.slot;
    if (slot !== item.def.slot) {
      return { ok: false };
    }

    const prevEquipped = this.equipped.get(slot) ?? null;

    // Temporarily remove bagEntry to verify if previous equipped item fits in bag
    this.bagItems.delete(instanceId);

    if (prevEquipped) {
      const canUseOldSpot = this.canPlaceInBag(
        bagEntry.col,
        bagEntry.row,
        prevEquipped.def.gridWidth,
        prevEquipped.def.gridHeight
      );
      const swapSpot = canUseOldSpot
        ? { col: bagEntry.col, row: bagEntry.row }
        : this.findFirstFreeSlot(prevEquipped.def.gridWidth, prevEquipped.def.gridHeight);

      if (!swapSpot) {
        // Rollback
        this.bagItems.set(instanceId, bagEntry);
        return { ok: false };
      }

      this.bagItems.set(prevEquipped.instanceId, {
        item: prevEquipped,
        col: swapSpot.col,
        row: swapSpot.row,
      });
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

    let spot: { col: number; row: number } | null = null;
    if (
      preferredCol !== undefined &&
      preferredRow !== undefined &&
      this.canPlaceInBag(preferredCol, preferredRow, eqItem.def.gridWidth, eqItem.def.gridHeight)
    ) {
      spot = { col: preferredCol, row: preferredRow };
    } else {
      spot = this.findFirstFreeSlot(eqItem.def.gridWidth, eqItem.def.gridHeight);
    }

    if (!spot) {
      return { ok: false };
    }

    this.equipped.delete(slot);
    this.bagItems.set(eqItem.instanceId, {
      item: eqItem,
      col: spot.col,
      row: spot.row,
    });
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

    return {
      maxHp,
      maxMana,
      armor,
      moveSpeedMultiplier: 1 + speedBonusPct / 100,
      grantsLightRadius,
      weapon: mainWeapon?.def.weapon ?? UNARMED_FIST_STATS,
      isUnarmed: !mainWeapon,
      visual: {
        hasHelm: this.equipped.has('helm'),
        hasChest: this.equipped.has('chest'),
        hasGloves: this.equipped.has('gloves'),
        hasBoots: this.equipped.has('boots'),
        hasCloak: this.equipped.has('cloak'),
        hasBeltLantern: grantsLightRadius,
        mainHandDefId: mainWeapon?.defId ?? null,
      },
    };
  }
}
