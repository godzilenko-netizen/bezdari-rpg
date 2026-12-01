import {
  BaseAttributes,
  ComputedManualSheet,
  DynamicCombatBuffState,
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
  ArmorBaseArchetypeId,
  ArmorVisualId,
  EquipmentSlotId,
  ITEM_DEFINITIONS,
  ItemAudioMaterial,
  ItemDefinition,
  ItemRarity,
  OffHandVisualKind,
  STARTER_CHEST_LOOT_IDS,
  WeaponTier,
  WeaponVisualKind,
  accumulateEquipmentBonuses,
} from '../items/itemDefinitions';
import { SeededRandom } from '../math/random';
import { clamp } from '../math/vec2';
import {
  ComputedSkillModifiers,
  SkillTreeClassId,
  createZeroSkillModifiers,
  getSkillTreeForClass,
} from '../skills/classSkillTree';
import {
  ACTIVE_SKILLS_BY_CLASS,
  ActiveSkillDefinition,
  ComputedActiveSkillStats,
  HotbarSlotId,
  SkillSocketInstanceState,
  SupportGemId,
  computeActiveSkillWithSockets,
} from '../skills/activeSkillsAndSockets';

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
  helmVisual: ArmorVisualId;
  chestVisual: ArmorVisualId;
  glovesVisual: ArmorVisualId;
  bootsVisual: ArmorVisualId;
  hasCloak: boolean;
  hasBeltLantern: boolean;
  hasShield: boolean;
  offHandVisual: OffHandVisualKind;
  offHandTier: WeaponTier;
  mainHandVisual: WeaponVisualKind;
  mainHandTier: WeaponTier;
}

/**
 * Class Starting 30 Attribute Points (Manual Section 1 & 10):
 * - Wanderer: 10 STR / 10 DEX / 10 INT (= 30)
 * - Leva Jr (PoE 2 Monk): 6 STR / 14 DEX / 10 INT (= 30)
 */
export const CLASS_STARTING_ATTRIBUTES: Record<SkillTreeClassId, BaseAttributes> = {
  wanderer: { str: 10, dex: 10, int: 10 },
  leva_junior: { str: 6, dex: 14, int: 10 },
};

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

  private activeClassId: SkillTreeClassId = 'wanderer';
  private characterLevel = 1;
  /** Bonus attribute points spent OVER the class's starting 30 points */
  private bonusAttrs: BaseAttributes = { str: 0, dex: 0, int: 0 };
  private unallocatedAttrPoints = 3;

  /** Allocated passive node ranks per class in Window 1 ([P] Passive Tree) */
  private readonly skillRanksByClass: Record<SkillTreeClassId, Record<string, number>> = {
    wanderer: {},
    leva_junior: {},
  };
  private bonusSandboxSkillPoints = 0;

  /** Window 2 ([K] Active Skill Tree) & Window 3 ([G] Skills & Sockets PoE 2) state per class */
  private readonly activeSkillStatesByClass: Record<
    SkillTreeClassId,
    Record<string, SkillSocketInstanceState>
  > = {
    wanderer: {},
    leva_junior: {},
  };
  private readonly hotbarBindingsByClass: Record<
    SkillTreeClassId,
    Record<HotbarSlotId, string | null>
  > = {
    wanderer: {
      LMB: 'wanderer_strike',
      MMB: null,
      RMB: 'heavy_cleave',
      KeyQ: null,
      KeyE: null,
      KeyR: null,
      KeyT: null,
      KeyV: null,
    },
    leva_junior: {
      LMB: 'monk_combo_strike',
      MMB: null,
      RMB: 'wind_palm_dash',
      KeyQ: null,
      KeyE: null,
      KeyR: null,
      KeyT: null,
      KeyV: null,
    },
  };
  private bonusSandboxActiveSkillPoints = 0;

  private readonly craftRng = new SeededRandom(0x7a11ce);
  private nextIdCounter = 1;
  private version = 0;

  constructor() {
    this.initDefaultActiveSkills();
    // Auto-equip starter Life & Mana Flasks («Жижки») into [1] & [2] slots!
    this.equipStarterFlasks();
  }

  private equipStarterFlasks(): void {
    const lifeDef = ITEM_DEFINITIONS['starter_life_flask'];
    if (lifeDef && !this.equipped.has('flaskLife')) {
      this.equipped.set('flaskLife', {
        instanceId: `item_${this.nextIdCounter++}`,
        defId: lifeDef.id,
        def: lifeDef,
      });
    }
    const manaDef = ITEM_DEFINITIONS['starter_mana_flask'];
    if (manaDef && !this.equipped.has('flaskMana')) {
      this.equipped.set('flaskMana', {
        instanceId: `item_${this.nextIdCounter++}`,
        defId: manaDef.id,
        def: manaDef,
      });
    }
  }

  private initDefaultActiveSkills(): void {
    // Starter LMB & RMB skills unlocked at Rank 1 with 2–3 sockets ready in [G]!
    this.activeSkillStatesByClass.wanderer = {
      wanderer_strike: {
        skillId: 'wanderer_strike',
        rank: 1,
        socketCount: 2,
        sockets: [null, null, null, null],
      },
      heavy_cleave: {
        skillId: 'heavy_cleave',
        rank: 1,
        socketCount: 3,
        sockets: [null, null, null, null],
      },
    };
    this.activeSkillStatesByClass.leva_junior = {
      monk_combo_strike: {
        skillId: 'monk_combo_strike',
        rank: 1,
        socketCount: 3,
        sockets: [null, null, null, null],
      },
      wind_palm_dash: {
        skillId: 'wind_palm_dash',
        rank: 1,
        socketCount: 3,
        sockets: [null, null, null, null],
      },
    };
  }

  public bumpVersion(): void {
    this.version++;
  }

  public getVersion(): number {
    return this.version;
  }

  public getActiveClassId(): SkillTreeClassId {
    return this.activeClassId;
  }

  public setActiveClassId(classId: SkillTreeClassId): void {
    if (this.activeClassId === classId) return;
    this.activeClassId = classId;
    this.version++;
  }

  public getLevel(): number {
    return this.characterLevel;
  }

  public setCharacterLevel(targetLevel: number): void {
    const nextLvl = clamp(Math.floor(targetLevel), 1, 100);
    if (nextLvl === this.characterLevel) return;
    const diff = nextLvl - this.characterLevel;
    this.characterLevel = nextLvl;
    if (diff > 0) {
      this.unallocatedAttrPoints += diff * 3;
    } else if (nextLvl === 1) {
      this.bonusAttrs = { str: 0, dex: 0, int: 0 };
      this.unallocatedAttrPoints = 3;
      this.bonusSandboxSkillPoints = 0;
      this.bonusSandboxActiveSkillPoints = 0;
      this.skillRanksByClass.wanderer = {};
      this.skillRanksByClass.leva_junior = {};
      this.initDefaultActiveSkills();
    }
    this.version++;
  }

  public addLevels(delta: number): void {
    this.setCharacterLevel(this.characterLevel + delta);
  }

  // =========================================================================
  // UNIFIED CLASS SKILL TREE MANAGEMENT (1 point at Lvl 1 + 1 per level!)
  // =========================================================================

  public getSkillRanks(classId: SkillTreeClassId = this.activeClassId): Readonly<Record<string, number>> {
    return this.skillRanksByClass[classId];
  }

  public getNodeRank(nodeId: string, classId: SkillTreeClassId = this.activeClassId): number {
    return this.skillRanksByClass[classId][nodeId] ?? 0;
  }

  public getTotalSkillPointsBudget(): number {
    // 2 starting points at Level 1 so the player can immediately try BOTH Hollow Palm & Qi Flow! + 1 per level up
    return 2 + (this.characterLevel - 1) + this.bonusSandboxSkillPoints;
  }

  public getSpentSkillPoints(classId: SkillTreeClassId = this.activeClassId): number {
    const map = this.skillRanksByClass[classId];
    let sum = 0;
    for (const v of Object.values(map)) sum += v;
    return sum;
  }

  public getAvailableSkillPoints(classId: SkillTreeClassId = this.activeClassId): number {
    return Math.max(0, this.getTotalSkillPointsBudget() - this.getSpentSkillPoints(classId));
  }

  public grantSandboxSkillPoints(amount = 3): void {
    this.bonusSandboxSkillPoints += amount;
    this.version++;
  }

  public checkSkillNodeUnlockState(
    nodeId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): { canAllocate: boolean; reason?: string } {
    const tree = getSkillTreeForClass(classId);
    const node = tree.nodes.find((n) => n.id === nodeId);
    if (!node) return { canAllocate: false, reason: 'Узел не найден' };

    const curRank = this.getNodeRank(nodeId, classId);
    if (curRank >= node.maxRank) {
      return { canAllocate: false, reason: 'Достигнут максимальный ранг умения' };
    }
    if (this.getAvailableSkillPoints(classId) <= 0) {
      return { canAllocate: false, reason: 'Нет свободных очков умений' };
    }
    if (this.characterLevel < node.reqLevel) {
      return { canAllocate: false, reason: `Требуется ${node.reqLevel} уровень героя` };
    }
    for (const reqId of node.prerequisites) {
      if (this.getNodeRank(reqId, classId) <= 0) {
        const reqNode = tree.nodes.find((n) => n.id === reqId);
        return {
          canAllocate: false,
          reason: `Требуется умение: «${reqNode?.name ?? reqId}»`,
        };
      }
    }
    return { canAllocate: true };
  }

  public allocateSkillNode(
    nodeId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): boolean {
    const check = this.checkSkillNodeUnlockState(nodeId, classId);
    if (!check.canAllocate) return false;
    const ranks = this.skillRanksByClass[classId];
    ranks[nodeId] = (ranks[nodeId] ?? 0) + 1;
    this.version++;
    return true;
  }

  public respecSkillTree(classId: SkillTreeClassId = this.activeClassId): void {
    this.skillRanksByClass[classId] = {};
    this.version++;
  }

  // =========================================================================
  // WINDOW 2 ([K] ACTIVE SKILL TREE) & WINDOW 3 ([G] POE 2 SOCKETS & HOTBAR)
  // =========================================================================

  public getClassActiveSkillDefs(
    classId: SkillTreeClassId = this.activeClassId
  ): readonly ActiveSkillDefinition[] {
    return ACTIVE_SKILLS_BY_CLASS[classId];
  }

  public getActiveSkillState(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): SkillSocketInstanceState | null {
    return this.activeSkillStatesByClass[classId][skillId] ?? null;
  }

  public getActiveSkillRank(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): number {
    return this.activeSkillStatesByClass[classId][skillId]?.rank ?? 0;
  }

  public getTotalActiveSkillPointsBudget(): number {
    // 2 starter skills pre-invested (2 pts) + 2 free active skill points at Lvl 1 + 1 per level!
    return 4 + (this.characterLevel - 1) + this.bonusSandboxActiveSkillPoints;
  }

  public getSpentActiveSkillPoints(classId: SkillTreeClassId = this.activeClassId): number {
    let sum = 0;
    for (const st of Object.values(this.activeSkillStatesByClass[classId])) {
      sum += st.rank;
    }
    return sum;
  }

  public getAvailableActiveSkillPoints(classId: SkillTreeClassId = this.activeClassId): number {
    return Math.max(
      0,
      this.getTotalActiveSkillPointsBudget() - this.getSpentActiveSkillPoints(classId)
    );
  }

  public grantSandboxActiveSkillPoints(amount = 3): void {
    this.bonusSandboxActiveSkillPoints += amount;
    this.version++;
  }

  public checkActiveSkillUnlockState(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): { canAllocate: boolean; reason?: string } {
    const defs = ACTIVE_SKILLS_BY_CLASS[classId];
    const def = defs.find((d) => d.id === skillId);
    if (!def) return { canAllocate: false, reason: 'Скилл не найден' };

    const curRank = this.getActiveSkillRank(skillId, classId);
    if (curRank >= def.maxRank) {
      return { canAllocate: false, reason: 'Максимальный уровень умения' };
    }
    if (this.getAvailableActiveSkillPoints(classId) <= 0) {
      return { canAllocate: false, reason: 'Нет свободных очков активных скиллов' };
    }
    if (this.characterLevel < def.reqLevel) {
      return { canAllocate: false, reason: `Требуется ${def.reqLevel} уровень героя` };
    }
    for (const pre of def.prerequisites) {
      if (this.getActiveSkillRank(pre, classId) <= 0) {
        const pDef = defs.find((d) => d.id === pre);
        return { canAllocate: false, reason: `Требуется скилл: «${pDef?.name ?? pre}»` };
      }
    }
    return { canAllocate: true };
  }

  public allocateActiveSkillRank(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): boolean {
    const chk = this.checkActiveSkillUnlockState(skillId, classId);
    if (!chk.canAllocate) return false;

    const map = this.activeSkillStatesByClass[classId];
    const def = ACTIVE_SKILLS_BY_CLASS[classId].find((d) => d.id === skillId)!;
    if (!map[skillId]) {
      map[skillId] = {
        skillId,
        rank: 1,
        socketCount: 2,
        sockets: [null, null, null, null],
      };
      // Auto-bind to its default hotbar slot if that slot is currently empty!
      if (def.defaultHotbarSlot && !this.hotbarBindingsByClass[classId][def.defaultHotbarSlot]) {
        this.hotbarBindingsByClass[classId][def.defaultHotbarSlot] = skillId;
      }
    } else {
      map[skillId]!.rank += 1;
    }
    this.version++;
    return true;
  }

  public respecActiveSkills(classId: SkillTreeClassId = this.activeClassId): void {
    this.initDefaultActiveSkills();
    if (classId === 'leva_junior') {
      this.hotbarBindingsByClass.leva_junior = {
        LMB: 'monk_combo_strike',
        MMB: null,
        RMB: 'wind_palm_dash',
        KeyQ: null,
        KeyE: null,
        KeyR: null,
        KeyT: null,
        KeyV: null,
      };
    } else {
      this.hotbarBindingsByClass.wanderer = {
        LMB: 'wanderer_strike',
        MMB: null,
        RMB: 'heavy_cleave',
        KeyQ: null,
        KeyE: null,
        KeyR: null,
        KeyT: null,
        KeyV: null,
      };
    }
    this.version++;
  }

  /** Rerolls PoE 2 socket count (1–4) on a learned skill in Window 3 [G] for testing! */
  public rollSkillSockets(skillId: string, classId: SkillTreeClassId = this.activeClassId): number {
    const st = this.activeSkillStatesByClass[classId][skillId];
    if (!st) return 0;
    // Cycle 1 -> 2 -> 3 -> 4 -> 2 so every click visibly tests more/fewer PoE 2 sockets!
    const nextCount = (st.socketCount >= 4 ? 1 : st.socketCount + 1) as 1 | 2 | 3 | 4;
    st.socketCount = nextCount;
    for (let i = nextCount; i < 4; i++) {
      st.sockets[i] = null;
    }
    this.version++;
    return nextCount;
  }

  public socketSupportGem(
    skillId: string,
    socketIdx: number,
    gemId: SupportGemId | null,
    classId: SkillTreeClassId = this.activeClassId
  ): { ok: boolean; reason?: string } {
    const st = this.activeSkillStatesByClass[classId][skillId];
    if (!st || socketIdx < 0 || socketIdx >= st.socketCount) {
      return { ok: false, reason: 'Гнездо недоступно' };
    }
    if (gemId !== null) {
      // PoE 2 rule: cannot put two identical Support Gems into the same Active Skill!
      for (let i = 0; i < st.socketCount; i++) {
        if (i !== socketIdx && st.sockets[i] === gemId) {
          st.sockets[i] = null;
        }
      }
    }
    st.sockets[socketIdx] = gemId;
    this.version++;
    return { ok: true };
  }

  public bindSkillToHotbar(
    slot: HotbarSlotId,
    skillId: string | null,
    classId: SkillTreeClassId = this.activeClassId
  ): void {
    const bar = this.hotbarBindingsByClass[classId];
    if (skillId !== null) {
      for (const k of Object.keys(bar) as HotbarSlotId[]) {
        if (bar[k] === skillId && k !== slot) {
          bar[k] = null;
        }
      }
    }
    bar[slot] = skillId;
    this.version++;
  }

  public getHotbarBindings(
    classId: SkillTreeClassId = this.activeClassId
  ): Readonly<Record<HotbarSlotId, string | null>> {
    return this.hotbarBindingsByClass[classId];
  }

  public getComputedActiveSkill(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): ComputedActiveSkillStats | null {
    const def = ACTIVE_SKILLS_BY_CLASS[classId].find((d) => d.id === skillId);
    const st = this.activeSkillStatesByClass[classId][skillId];
    if (!def || !st || st.rank <= 0) return null;
    return computeActiveSkillWithSockets(def, st);
  }

  // =========================================================================
  // INVENTORY, CRAFTING & PROCEDURAL ITEM GENERATOR
  // =========================================================================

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

  public generateTestItem(
    presetOrSlot: string,
    itemLevel: number,
    rarity: ItemRarity,
    preferCraftSlot = false,
    explicitArchetype?: ArmorBaseArchetypeId
  ): { ok: boolean; item?: ItemInstance; placedIn?: 'craft' | 'bag' } {
    const seq = this.nextIdCounter++;
    const defId = `proc_${presetOrSlot}_${seq}`;
    const defaultArch: ArmorBaseArchetypeId =
      this.activeClassId === 'leva_junior' ? 'dex_int_monk' : 'str_armor';
    const { def, craftMeta } = generateProceduralItem(
      defId,
      presetOrSlot,
      itemLevel,
      rarity,
      this.craftRng,
      explicitArchetype ?? defaultArch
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

  private ensureItemCraftMeta(item: ItemInstance): CraftableItemMeta {
    if (item.craftMeta) return item.craftMeta;
    const d = item.def;
    const generated = generateProceduralItem(
      d.id,
      d.slot,
      d.itemLevel,
      d.rarity,
      this.craftRng,
      this.activeClassId === 'leva_junior' ? 'dex_int_monk' : 'str_armor'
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
    this.bonusAttrs[attr] += 1;
    this.unallocatedAttrPoints -= 1;
    this.version++;
    return true;
  }

  public grantSandboxPoint(): void {
    this.unallocatedAttrPoints += 3;
    this.version++;
  }

  public respecAttributes(): void {
    const spent = this.bonusAttrs.str + this.bonusAttrs.dex + this.bonusAttrs.int;
    this.bonusAttrs = { str: 0, dex: 0, int: 0 };
    this.unallocatedAttrPoints += Math.max(0, spent);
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

  public equipStarterSetWithoutDuplicates(chestGrid: SpatialItemGrid): void {
    for (const defId of STARTER_CHEST_LOOT_IDS) {
      const def = ITEM_DEFINITIONS[defId];
      if (!def) continue;

      const curEq = this.equipped.get(def.slot);
      if (curEq && curEq.defId === defId) continue;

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

  private isWeaponTwoHanded(def: ItemDefinition): boolean {
    return (
      Boolean(def.isTwoHanded) ||
      def.visualWeaponKind === 'quarterstaff' ||
      def.visualWeaponKind === 'greathammer' ||
      def.visualWeaponKind === 'bow' ||
      def.visualWeaponKind === 'staff'
    );
  }

  private getOffHandKind(def: ItemDefinition): Exclude<OffHandVisualKind, 'none'> {
    return def.offHandKind ?? 'shield';
  }

  /**
   * Canonical PoE 2 Two-Handed & Quiver rules:
   * - Non-bow 2H weapon (Quarterstaff, Greathammer, Mage Staff) blocks offHand (auto-unequips offHand to bag).
   * - Bow (2H with allowsQuiverOffHand) allows ONLY Quiver in offHand (auto-unequips Shield/Focus to bag).
   * - Equipping Shield or Focus auto-unequips ANY 2H weapon (including Bow) to bag.
   * - Equipping Quiver auto-unequips any non-Bow mainHand weapon to bag (Quiver works with Bow or empty hand).
   */
  private resolveHandConflictsForEquip(
    incoming: ItemDefinition,
    slot: EquipmentSlotId
  ): boolean {
    if (slot === 'mainHand') {
      const curOff = this.equipped.get('offHand');
      if (!curOff) return true;
      const curOffKind = this.getOffHandKind(curOff.def);
      const is2H = this.isWeaponTwoHanded(incoming);
      const isBow = Boolean(incoming.allowsQuiverOffHand || incoming.visualWeaponKind === 'bow');

      // Conflict if: (2H non-bow with any offHand) OR (Bow with non-quiver) OR (non-bow with quiver)
      const conflicts = (is2H && !isBow) || (isBow && curOffKind !== 'quiver') || (!isBow && curOffKind === 'quiver');
      if (conflicts) {
        if (!this.bag.putFirstFree(curOff)) return false;
        this.equipped.delete('offHand');
      }
      return true;
    }

    if (slot === 'offHand') {
      const curMain = this.equipped.get('mainHand');
      if (!curMain) return true;
      const incomingOffKind = this.getOffHandKind(incoming);
      const mainIs2H = this.isWeaponTwoHanded(curMain.def);
      const mainIsBow = Boolean(
        curMain.def.allowsQuiverOffHand || curMain.def.visualWeaponKind === 'bow'
      );

      const conflicts =
        (incomingOffKind === 'quiver' && !mainIsBow) ||
        (incomingOffKind !== 'quiver' && mainIs2H);
      if (conflicts) {
        if (!this.bag.putFirstFree(curMain)) return false;
        this.equipped.delete('mainHand');
      }
      return true;
    }

    return true;
  }

  public isOffHandLockedByTwoHanded(): boolean {
    const main = this.equipped.get('mainHand');
    if (!main) return false;
    const isBow = Boolean(main.def.allowsQuiverOffHand || main.def.visualWeaponKind === 'bow');
    return this.isWeaponTwoHanded(main.def) && !isBow;
  }

  public equipItemInstance(
    item: ItemInstance,
    explicitSlot?: EquipmentSlotId
  ): { ok: boolean; swappedOut: ItemInstance | null; audioMaterial?: ItemAudioMaterial } {
    const slot = explicitSlot ?? item.def.slot;
    if (!this.isCompatibleSlot(item.def, slot)) {
      return { ok: false, swappedOut: null };
    }
    if (!this.resolveHandConflictsForEquip(item.def, slot)) {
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

    // Resolve 2H & Quiver conflicts after vacating item's own bag footprint so bag has room!
    if (!this.resolveHandConflictsForEquip(item.def, slot)) {
      sourceGrid.putAt(item, entry.col, entry.row);
      return { ok: false };
    }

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

  public computeManualSheet(
    combatBuffs: DynamicCombatBuffState = { activeQiCharges: 0, windStepActive: false }
  ): ComputedManualSheet {
    const defs: ItemDefinition[] = [];
    for (const inst of this.equipped.values()) {
      defs.push(inst.def);
    }
    const bonuses = accumulateEquipmentBonuses(defs);
    const weapon = this.equipped.get('mainHand')?.def.weapon ?? UNARMED_WEAPON_TEMPLATE;

    // Accumulate Unified Class Skill Tree bonuses & modifiers!
    const skillMods: ComputedSkillModifiers = createZeroSkillModifiers();
    const tree = getSkillTreeForClass(this.activeClassId);
    const allocatedRanks = this.skillRanksByClass[this.activeClassId];
    for (const node of tree.nodes) {
      const rank = allocatedRanks[node.id] ?? 0;
      if (rank > 0) {
        node.applyEffect(rank, allocatedRanks, bonuses, skillMods, weapon.isUnarmed);
      }
    }

    const baseStart = CLASS_STARTING_ATTRIBUTES[this.activeClassId];
    const totalAllocatedAttrs: BaseAttributes = {
      str: baseStart.str + this.bonusAttrs.str,
      dex: baseStart.dex + this.bonusAttrs.dex,
      int: baseStart.int + this.bonusAttrs.int,
    };

    return computeManualCharacterSheet(
      this.characterLevel,
      totalAllocatedAttrs,
      this.unallocatedAttrPoints,
      bonuses,
      weapon,
      skillMods,
      combatBuffs
    );
  }

  public getVisualEquipment(): CharacterVisualEquipment {
    const mainWeapon = this.equipped.get('mainHand');
    const offHand = this.equipped.get('offHand');
    const helm = this.equipped.get('helm');
    const chest = this.equipped.get('chest');
    const gloves = this.equipped.get('gloves');
    const boots = this.equipped.get('boots');
    const resolveVis = (item: ItemInstance | undefined): ArmorVisualId =>
      item ? (item.def.visualArmorId ?? 't5_str') : 'none';
    const helmVisual = resolveVis(helm);
    const chestVisual = resolveVis(chest);
    const glovesVisual = resolveVis(gloves);
    const bootsVisual = resolveVis(boots);
    const mainHandVisual: WeaponVisualKind = mainWeapon
      ? (mainWeapon.def.visualWeaponKind ?? 'sword')
      : 'none';
    const mainHandTier: WeaponTier = mainWeapon?.def.weaponTier ?? 5;
    const offHandVisual: OffHandVisualKind = offHand
      ? (offHand.def.offHandKind ?? 'shield')
      : 'none';
    const offHandTier: WeaponTier = offHand?.def.offHandTier ?? 5;
    return {
      hasHelm: helmVisual !== 'none',
      hasChest: chestVisual !== 'none',
      hasGloves: glovesVisual !== 'none',
      hasBoots: bootsVisual !== 'none',
      helmVisual,
      chestVisual,
      glovesVisual,
      bootsVisual,
      hasCloak: this.equipped.has('cosmeticCloak'),
      hasBeltLantern: false,
      hasShield: offHandVisual === 'shield',
      offHandVisual,
      offHandTier,
      mainHandVisual,
      mainHandTier,
    };
  }
}
