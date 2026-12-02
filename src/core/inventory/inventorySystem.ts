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
  JEWELLER_ORB_META,
  JewellerOrbKind,
  MAX_SKILL_GEM_LEVEL,
  MAX_SKILL_SOCKETS,
  SUPPORT_GEM_DEFINITIONS,
  SkillSocketInstanceState,
  SupportGemAttribute,
  SupportGemId,
  canExpandSkillSocketsWithOrb,
  computeActiveSkillWithSockets,
  computeSupportGemCapacity,
  countEquippedSupportGemsByAttribute,
  rollInitialSkillSocketCount,
} from '../skills/activeSkillsAndSockets';
import { computeItemVendorSellGold } from '../world/hubNpcSystem';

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
  private activeWeaponSet: 1 | 2 = 1;
  private altWeaponSet: { mainHand: ItemInstance | null; offHand: ItemInstance | null } = {
    mainHand: null,
    offHand: null,
  };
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
  private readonly craftRng = new SeededRandom(0x7a11ce);
  private readonly unlockedSupportGems = new Set<SupportGemId>([
    'sup_heavy_impact',
    'sup_martial_tempo',
    'sup_lightning_infusion',
  ]);
  private gold = 0;
  private prologueCleanStart = false;
  private nextIdCounter = 1;
  private version = 0;

  constructor() {
    this.initDefaultActiveSkills();
    // Auto-equip starter Life & Mana Flasks («Жижки») into [1] & [2] slots!
    this.equipStarterFlasks();
    // Place starter physical PoE 2 Skill & Support Gems directly in the player's Backpack!
    this.addUncutSkillGems(1);
    this.addSkillLevelGem(2, 1);
    this.addUncutSupportGems(1);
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
    // Starter LMB & RMB skills unlocked at Rank 1 with 2 sockets (expandable 2->3->4->5 via Jeweller's Orbs!)
    this.activeSkillStatesByClass.wanderer = {
      wanderer_strike: {
        skillId: 'wanderer_strike',
        rank: 1,
        socketCount: 2,
        sockets: [null, null, null, null, null],
      },
      heavy_cleave: {
        skillId: 'heavy_cleave',
        rank: 1,
        socketCount: 2,
        sockets: [null, null, null, null, null],
      },
    };
    this.activeSkillStatesByClass.leva_junior = {
      monk_combo_strike: {
        skillId: 'monk_combo_strike',
        rank: 1,
        socketCount: 2,
        sockets: [null, null, null, null, null],
      },
      wind_palm_dash: {
        skillId: 'wind_palm_dash',
        rank: 1,
        socketCount: 2,
        sockets: [null, null, null, null, null],
      },
    };
  }

  public bumpVersion(): void {
    this.version++;
  }

  public getVersion(): number {
    return this.version;
  }

  public getGold(): number {
    return this.gold;
  }

  public addGold(amount: number): number {
    const add = Math.max(0, Math.floor(amount));
    if (add > 0) {
      this.gold += add;
      this.version++;
    }
    return this.gold;
  }

  public spendGold(amount: number): boolean {
    const cost = Math.max(0, Math.floor(amount));
    if (this.gold < cost) return false;
    if (cost > 0) {
      this.gold -= cost;
      this.version++;
    }
    return true;
  }

  public isPrologueCleanStart(): boolean {
    return this.prologueCleanStart;
  }

  /**
   * Resets the character to a completely empty Level-1 Prologue state:
   * - 0 items, 0 flasks, 0 gold, 0 unspent points, 0 cut skill/support gems.
   * - Only innate 30 class attributes and bare-handed / weapon basic LMB combo.
   */
  public resetForNewGamePrologue(classId: SkillTreeClassId = 'leva_junior'): void {
    this.prologueCleanStart = true;
    this.activeClassId = classId;
    this.characterLevel = 1;
    this.gold = 0;
    this.bonusAttrs = { str: 0, dex: 0, int: 0 };
    this.unallocatedAttrPoints = 0;
    this.bonusSandboxSkillPoints = 0;
    this.activeWeaponSet = 1;
    this.equipped.clear();
    this.altWeaponSet = { mainHand: null, offHand: null };
    this.craftSlotItem = null;
    this.bag.clearAll();
    this.skillRanksByClass.wanderer = {};
    this.skillRanksByClass.leva_junior = {};
    this.activeSkillStatesByClass.wanderer = {};
    this.activeSkillStatesByClass.leva_junior = {};
    this.unlockedSupportGems.clear();
    const emptyBar: Record<HotbarSlotId, string | null> = {
      LMB: null,
      MMB: null,
      RMB: null,
      KeyQ: null,
      KeyE: null,
      KeyR: null,
      KeyT: null,
      KeyV: null,
    };
    this.hotbarBindingsByClass.wanderer = { ...emptyBar };
    this.hotbarBindingsByClass.leva_junior = { ...emptyBar };
    this.version++;
  }

  public sellBagItemForGold(instanceId: string): {
    ok: boolean;
    goldEarned?: number;
    audioMaterial?: ItemAudioMaterial;
  } {
    const placement = this.bag.getPlacement(instanceId);
    if (!placement) return { ok: false };
    const goldEarned = computeItemVendorSellGold(placement.item.def);
    this.bag.remove(instanceId);
    this.gold += goldEarned;
    this.version++;
    return {
      ok: true,
      goldEarned,
      audioMaterial: placement.item.def.audioMaterial,
    };
  }

  public upgradeEquippedLifeFlaskWithHerb(): { ok: boolean; reason?: string } {
    const eq = this.equipped.get('flaskLife');
    if (!eq || !eq.def.flask) {
      return { ok: false, reason: 'Сначала наденьте Флакон жизни в слот [1]' };
    }
    const nextRecover = eq.def.flask.recoverAmount + 20;
    const nextCharges = Math.min(8, eq.def.flask.maxCharges + 1);
    eq.def = {
      ...eq.def,
      rarity: 'magic',
      name: eq.def.name.startsWith('Настоянный') ? eq.def.name : `Настоянный ${eq.def.name}`,
      flask: {
        ...eq.def.flask,
        recoverAmount: nextRecover,
        maxCharges: nextCharges,
      },
    };
    this.version++;
    return { ok: true };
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
    const baseAtLvl1 = this.prologueCleanStart ? 0 : 2;
    return baseAtLvl1 + (this.characterLevel - 1) + this.bonusSandboxSkillPoints;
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
  // WINDOW 2 ([K] POE 2 SKILL GEM POOL) & WINDOW 3 ([G] POE 2 SOCKETS & HOTBAR)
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

  public getUncutSkillGems(): number {
    let count = 0;
    for (const p of this.bag.getPlacements()) {
      if (p.item.def.skillGem?.kind === 'uncut') count++;
    }
    return count;
  }

  public addUncutSkillGems(count: number): boolean {
    if (count <= 0) return false;
    let added = 0;
    const total = Math.floor(count);
    for (let i = 0; i < total; i++) {
      const inst = this.createInstance('uncut_skill_gem');
      if (this.bag.putFirstFree(inst)) {
        added++;
      } else {
        break;
      }
    }
    if (added > 0) this.version++;
    return added > 0;
  }

  public getUncutSupportGems(): number {
    let count = 0;
    for (const p of this.bag.getPlacements()) {
      if (p.item.def.skillGem?.kind === 'uncut_support') count++;
    }
    return count;
  }

  public addUncutSupportGems(count: number): boolean {
    if (count <= 0) return false;
    let added = 0;
    const total = Math.floor(count);
    for (let i = 0; i < total; i++) {
      const inst = this.createInstance('uncut_support_gem');
      if (this.bag.putFirstFree(inst)) {
        added++;
      } else {
        break;
      }
    }
    if (added > 0) this.version++;
    return added > 0;
  }

  public getJewellerOrbCount(orbKind: JewellerOrbKind): number {
    let count = 0;
    for (const p of this.bag.getPlacements()) {
      const sg = p.item.def.skillGem;
      if (sg?.kind === 'jeweller_orb' && sg.orbKind === orbKind) count++;
    }
    return count;
  }

  public addJewellerOrb(orbKind: JewellerOrbKind, count = 1): boolean {
    if (count <= 0) return false;
    const defId = JEWELLER_ORB_META[orbKind].id;
    let added = 0;
    const total = Math.floor(count);
    for (let i = 0; i < total; i++) {
      const inst = this.createInstance(defId);
      if (this.bag.putFirstFree(inst)) {
        added++;
      } else {
        break;
      }
    }
    if (added > 0) this.version++;
    return added > 0;
  }

  public getUnlockedSupportGems(): SupportGemId[] {
    return Array.from(this.unlockedSupportGems);
  }

  public isSupportGemUnlocked(gemId: SupportGemId): boolean {
    return this.unlockedSupportGems.has(gemId);
  }

  public checkSupportGemCutState(gemId: SupportGemId): { canCut: boolean; reason?: string } {
    const def = SUPPORT_GEM_DEFINITIONS[gemId];
    if (!def) return { canCut: false, reason: 'Неизвестный камень поддержки' };
    if (this.unlockedSupportGems.has(gemId)) {
      return { canCut: false, reason: 'Уже вырезан' };
    }
    if (this.characterLevel < def.reqLevel) {
      return { canCut: false, reason: `Требуется Ур. ${def.reqLevel}` };
    }
    if (this.getUncutSupportGems() <= 0) {
      return { canCut: false, reason: 'Нет Неогранённого камня поддержки' };
    }
    return { canCut: true };
  }

  public cutSupportGem(gemId: SupportGemId): { ok: boolean; reason?: string } {
    const chk = this.checkSupportGemCutState(gemId);
    if (!chk.canCut) return { ok: false, reason: chk.reason };
    const gemPlacement = this.bag.findByDefId('uncut_support_gem');
    if (!gemPlacement) return { ok: false, reason: 'Нет Неогранённого камня поддержки' };
    this.bag.remove(gemPlacement.item.instanceId);
    this.unlockedSupportGems.add(gemId);
    this.version++;
    return { ok: true };
  }

  public getSupportGemCapacitySummary(
    classId: SkillTreeClassId = this.activeClassId
  ): {
    capacity: Record<SupportGemAttribute, number>;
    used: Record<SupportGemAttribute, number>;
  } {
    const sheet = this.computeManualSheet();
    const capacity = computeSupportGemCapacity(sheet.attributes);
    const used = countEquippedSupportGemsByAttribute(
      Object.values(this.activeSkillStatesByClass[classId])
    );
    return { capacity, used };
  }

  public expandSkillSocketsWithOrb(
    skillId: string,
    orbKind: JewellerOrbKind,
    classId: SkillTreeClassId = this.activeClassId
  ): { ok: boolean; newSocketCount?: number; reason?: string } {
    const st = this.activeSkillStatesByClass[classId][skillId];
    if (!st || st.rank <= 0) {
      return { ok: false, reason: 'Умение не вырезано' };
    }
    const chk = canExpandSkillSocketsWithOrb(st.socketCount, orbKind);
    if (!chk.ok) {
      return { ok: false, reason: chk.reason };
    }
    const defId = JEWELLER_ORB_META[orbKind].id;
    const orbPlacement = this.bag.findByDefId(defId);
    if (!orbPlacement) {
      return { ok: false, reason: `Нет предмета: ${JEWELLER_ORB_META[orbKind].name}` };
    }
    this.bag.remove(orbPlacement.item.instanceId);
    st.socketCount = chk.nextSockets;
    while (st.sockets.length < MAX_SKILL_SOCKETS) st.sockets.push(null);
    this.version++;
    return { ok: true, newSocketCount: st.socketCount };
  }

  public getSkillLevelGems(): Readonly<Record<number, number>> {
    const out: Record<number, number> = {};
    for (const p of this.bag.getPlacements()) {
      const sg = p.item.def.skillGem;
      if (sg?.kind === 'level' && sg.gemLevel) {
        out[sg.gemLevel] = (out[sg.gemLevel] ?? 0) + 1;
      }
    }
    return out;
  }

  public getTotalSkillLevelGems(): number {
    let sum = 0;
    for (const p of this.bag.getPlacements()) {
      if (p.item.def.skillGem?.kind === 'level') sum++;
    }
    return sum;
  }

  public addSkillLevelGem(gemLevel: number, count = 1): boolean {
    const lvl = clamp(Math.floor(gemLevel), 2, MAX_SKILL_GEM_LEVEL);
    if (count <= 0) return false;
    let added = 0;
    const total = Math.floor(count);
    for (let i = 0; i < total; i++) {
      const inst = this.createInstance(`skill_level_gem_${lvl}`);
      if (this.bag.putFirstFree(inst)) {
        added++;
      } else {
        break;
      }
    }
    if (added > 0) this.version++;
    return added > 0;
  }

  public getBestUpgradeGemLevelForSkill(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): number | null {
    const defs = ACTIVE_SKILLS_BY_CLASS[classId];
    const def = defs.find((d) => d.id === skillId);
    const curRank = this.getActiveSkillRank(skillId, classId);
    if (!def || curRank <= 0 || curRank >= def.maxRank) return null;

    const bagLevelGems = this.getSkillLevelGems();
    let best: number | null = null;
    for (const [lvlStr, count] of Object.entries(bagLevelGems)) {
      if (count <= 0) continue;
      const lvl = Number(lvlStr);
      if (lvl > curRank && lvl <= def.maxRank) {
        if (best === null || lvl < best) {
          best = lvl;
        }
      }
    }
    return best;
  }

  public checkSkillGemCutState(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): { canCut: boolean; reason?: string } {
    const defs = ACTIVE_SKILLS_BY_CLASS[classId];
    const def = defs.find((d) => d.id === skillId);
    if (!def) return { canCut: false, reason: 'Скилл не найден' };
    if (this.getActiveSkillRank(skillId, classId) > 0) {
      return { canCut: false, reason: 'Камень этого умения уже вырезан' };
    }
    if (this.characterLevel < def.reqLevel) {
      return { canCut: false, reason: `Круг закрыт: требуется ${def.reqLevel} ур. героя` };
    }
    if (this.getUncutSkillGems() <= 0) {
      return { canCut: false, reason: 'В рюкзаке нет Неогранённого камня умения' };
    }
    return { canCut: true };
  }

  public cutSkillGem(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): { ok: boolean; socketCount?: 1 | 2 | 3 | 4 | 5; reason?: string } {
    const chk = this.checkSkillGemCutState(skillId, classId);
    if (!chk.canCut) return { ok: false, reason: chk.reason };

    // Consume 1 physical Uncut Skill Gem from Backpack
    const gemPlacement = this.bag.findByDefId('uncut_skill_gem');
    if (!gemPlacement) {
      return { ok: false, reason: 'В рюкзаке нет Неогранённого камня умения' };
    }
    this.bag.remove(gemPlacement.item.instanceId);

    const def = ACTIVE_SKILLS_BY_CLASS[classId].find((d) => d.id === skillId)!;
    // Newly cut gems start with 2 sockets (expandable 2->3->4->5 via Jeweller's Orbs; rare roll can grant 3)
    const rolled = rollInitialSkillSocketCount(this.craftRng);
    const socketCount = (rolled >= 3 ? 3 : 2) as 2 | 3;

    this.activeSkillStatesByClass[classId][skillId] = {
      skillId,
      rank: 1,
      socketCount,
      sockets: [null, null, null, null, null],
    };

    const bar = this.hotbarBindingsByClass[classId];
    if (def.defaultHotbarSlot && !bar[def.defaultHotbarSlot]) {
      bar[def.defaultHotbarSlot] = skillId;
    } else {
      const freeSlot = (['KeyQ', 'KeyE', 'KeyR', 'KeyT', 'KeyV', 'MMB'] as HotbarSlotId[]).find(
        (s) => !bar[s]
      );
      if (freeSlot) bar[freeSlot] = skillId;
    }

    this.version++;
    return { ok: true, socketCount };
  }

  public checkSkillGemUpgradeState(
    skillId: string,
    targetGemLevel?: number,
    classId: SkillTreeClassId = this.activeClassId
  ): { canUpgrade: boolean; targetLevel: number | null; reason?: string } {
    const defs = ACTIVE_SKILLS_BY_CLASS[classId];
    const def = defs.find((d) => d.id === skillId);
    if (!def) return { canUpgrade: false, targetLevel: null, reason: 'Скилл не найден' };

    const curRank = this.getActiveSkillRank(skillId, classId);
    if (curRank <= 0) {
      return { canUpgrade: false, targetLevel: null, reason: 'Сначала вырежьте камень умения' };
    }
    if (curRank >= def.maxRank) {
      return { canUpgrade: false, targetLevel: null, reason: 'Максимальный уровень камня' };
    }

    const desired =
      targetGemLevel !== undefined
        ? Math.floor(targetGemLevel)
        : this.getBestUpgradeGemLevelForSkill(skillId, classId);

    if (desired === null || desired <= curRank) {
      return {
        canUpgrade: false,
        targetLevel: null,
        reason: `Нужен Камень уровня умения выше Ур. ${curRank} в рюкзаке`,
      };
    }
    const bagLevelGems = this.getSkillLevelGems();
    if ((bagLevelGems[desired] ?? 0) <= 0) {
      return {
        canUpgrade: false,
        targetLevel: null,
        reason: `В рюкзаке нет Камня уровня умения (Ур. ${desired})`,
      };
    }
    return { canUpgrade: true, targetLevel: desired };
  }

  public upgradeSkillWithLevelGem(
    skillId: string,
    targetGemLevel?: number,
    classId: SkillTreeClassId = this.activeClassId
  ): { ok: boolean; newRank?: number; reason?: string } {
    const chk = this.checkSkillGemUpgradeState(skillId, targetGemLevel, classId);
    if (!chk.canUpgrade || chk.targetLevel === null) {
      return { ok: false, reason: chk.reason };
    }

    const lvl = chk.targetLevel;
    const gemPlacement = this.bag.findByDefId(`skill_level_gem_${lvl}`);
    if (!gemPlacement) {
      return { ok: false, reason: `В рюкзаке нет Камня уровня умения (Ур. ${lvl})` };
    }
    this.bag.remove(gemPlacement.item.instanceId);

    const st = this.activeSkillStatesByClass[classId][skillId]!;
    const def = ACTIVE_SKILLS_BY_CLASS[classId].find((d) => d.id === skillId)!;
    st.rank = Math.min(def.maxRank, lvl);
    this.version++;
    return { ok: true, newRank: st.rank };
  }

  public grantSandboxSkillGems(): void {
    this.addUncutSkillGems(2);
    this.addUncutSupportGems(2);
    const baseGemLvl = clamp(Math.round(2 + (this.characterLevel - 1) * (13 / 74)), 2, MAX_SKILL_GEM_LEVEL);
    this.addSkillLevelGem(baseGemLvl, 2);
    this.addSkillLevelGem(clamp(baseGemLvl + 2, 2, MAX_SKILL_GEM_LEVEL), 1);
    this.addJewellerOrb('lesser', 1);
    this.addJewellerOrb('greater', 1);
    this.addJewellerOrb('perfect', 1);
  }

  /** Legacy-compatible shims for tests/HUD counters */
  public getAvailableActiveSkillPoints(_classId: SkillTreeClassId = this.activeClassId): number {
    return this.getUncutSkillGems() + this.getTotalSkillLevelGems();
  }

  public grantSandboxActiveSkillPoints(_amount = 3): void {
    this.grantSandboxSkillGems();
  }

  public checkActiveSkillUnlockState(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): { canAllocate: boolean; reason?: string } {
    const curRank = this.getActiveSkillRank(skillId, classId);
    if (curRank <= 0) {
      const cut = this.checkSkillGemCutState(skillId, classId);
      return { canAllocate: cut.canCut, reason: cut.reason };
    }
    const up = this.checkSkillGemUpgradeState(skillId, undefined, classId);
    return { canAllocate: up.canUpgrade, reason: up.reason };
  }

  public allocateActiveSkillRank(
    skillId: string,
    classId: SkillTreeClassId = this.activeClassId
  ): boolean {
    const curRank = this.getActiveSkillRank(skillId, classId);
    if (curRank <= 0) {
      return this.cutSkillGem(skillId, classId).ok;
    }
    return this.upgradeSkillWithLevelGem(skillId, undefined, classId).ok;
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

  /** Rerolls PoE 2 socket count (2–5) on a learned skill in Window 3 [G] for testing! */
  public rollSkillSockets(skillId: string, classId: SkillTreeClassId = this.activeClassId): number {
    const st = this.activeSkillStatesByClass[classId][skillId];
    if (!st) return 0;
    const nextCount = (st.socketCount >= MAX_SKILL_SOCKETS ? 2 : st.socketCount + 1) as
      | 1
      | 2
      | 3
      | 4
      | 5;
    st.socketCount = nextCount;
    while (st.sockets.length < MAX_SKILL_SOCKETS) st.sockets.push(null);
    for (let i = nextCount; i < MAX_SKILL_SOCKETS; i++) {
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
      const def = SUPPORT_GEM_DEFINITIONS[gemId];
      if (!def) return { ok: false, reason: 'Неизвестный камень поддержки' };

      // Check PoE 2 attribute capacity (1 Support Gem per every 5 STR / DEX / INT)
      const prevGem = st.sockets[socketIdx];
      const prevAttr = prevGem ? SUPPORT_GEM_DEFINITIONS[prevGem]?.attribute : null;
      const alreadyInSameSkill = st.sockets.some((g, idx) => idx !== socketIdx && g === gemId);

      if (!alreadyInSameSkill && prevAttr !== def.attribute) {
        const { capacity, used } = this.getSupportGemCapacitySummary(classId);
        if (used[def.attribute] >= capacity[def.attribute]) {
          const label =
            def.attribute === 'str' ? 'Силы' : def.attribute === 'dex' ? 'Ловкости' : 'Интеллекта';
          return {
            ok: false,
            reason: `Лимит ${label}: ${used[def.attribute]}/${capacity[def.attribute]} (нужно +5 ${label})`,
          };
        }
      }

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

  public getAllEquippedEntries(): Array<[EquipmentSlotId, ItemInstance]> {
    return Array.from(this.equipped.entries());
  }

  // =========================================================================
  // WEAPON SET SWAP ([X] & Оружие I / Оружие II Tabs)
  // =========================================================================

  public getActiveWeaponSet(): 1 | 2 {
    return this.activeWeaponSet;
  }

  public getAltWeaponSet(): Readonly<{
    mainHand: ItemInstance | null;
    offHand: ItemInstance | null;
  }> {
    return this.altWeaponSet;
  }

  public swapWeaponSet(): 1 | 2 {
    const curMain = this.equipped.get('mainHand') ?? null;
    const curOff = this.equipped.get('offHand') ?? null;

    const nextMain = this.altWeaponSet.mainHand;
    const nextOff = this.altWeaponSet.offHand;

    this.altWeaponSet.mainHand = curMain;
    this.altWeaponSet.offHand = curOff;

    if (nextMain) {
      this.equipped.set('mainHand', nextMain);
    } else {
      this.equipped.delete('mainHand');
    }

    if (nextOff) {
      this.equipped.set('offHand', nextOff);
    } else {
      this.equipped.delete('offHand');
    }

    this.activeWeaponSet = this.activeWeaponSet === 1 ? 2 : 1;
    this.version++;
    return this.activeWeaponSet;
  }

  public setActiveWeaponSet(targetSet: 1 | 2): boolean {
    if (this.activeWeaponSet === targetSet) return false;
    this.swapWeaponSet();
    return true;
  }

  // =========================================================================
  // PERSISTENCE SNAPSHOT ACCESSORS (Used by src/core/persistence/saveSystem.ts)
  // =========================================================================

  public getBonusAttributes(): Readonly<BaseAttributes> {
    return this.bonusAttrs;
  }

  public getUnallocatedAttrPoints(): number {
    return this.unallocatedAttrPoints;
  }

  public getBonusSandboxPassivePoints(): number {
    return this.bonusSandboxSkillPoints;
  }

  public getAllSkillRanksByClass(): Readonly<Record<SkillTreeClassId, Record<string, number>>> {
    return this.skillRanksByClass;
  }

  public getAllActiveSkillStatesByClass(): Readonly<
    Record<SkillTreeClassId, Record<string, SkillSocketInstanceState>>
  > {
    return this.activeSkillStatesByClass;
  }

  public getAllHotbarBindingsByClass(): Readonly<
    Record<SkillTreeClassId, Record<HotbarSlotId, string | null>>
  > {
    return this.hotbarBindingsByClass;
  }

  public restorePersistenceState(params: {
    activeClassId: SkillTreeClassId;
    characterLevel: number;
    bonusAttrs: BaseAttributes;
    unallocatedAttrPoints: number;
    bonusSandboxPassivePoints: number;
    skillRanksByClass: Record<SkillTreeClassId, Record<string, number>>;
    activeSkillStatesByClass: Record<SkillTreeClassId, Record<string, SkillSocketInstanceState>>;
    hotbarBindingsByClass: Record<SkillTreeClassId, Record<HotbarSlotId, string | null>>;
    uncutSkillGems: number;
    skillLevelGems: Record<number, number>;
    unlockedSupportGems?: SupportGemId[];
    gold?: number;
    prologueCleanStart?: boolean;
    activeWeaponSet: 1 | 2;
    equipped: Array<[EquipmentSlotId, ItemInstance]>;
    altWeaponSet: { mainHand: ItemInstance | null; offHand: ItemInstance | null };
    bagItems: Array<{ item: ItemInstance; col: number; row: number }>;
    craftSlotItem: ItemInstance | null;
  }): void {
    this.prologueCleanStart = Boolean(params.prologueCleanStart);
    this.gold = Math.max(0, Math.floor(params.gold ?? 0));
    this.activeClassId = params.activeClassId;
    this.characterLevel = clamp(Math.floor(params.characterLevel), 1, 100);
    this.bonusAttrs = {
      str: Math.max(0, Math.floor(params.bonusAttrs.str)),
      dex: Math.max(0, Math.floor(params.bonusAttrs.dex)),
      int: Math.max(0, Math.floor(params.bonusAttrs.int)),
    };
    this.unallocatedAttrPoints = Math.max(0, Math.floor(params.unallocatedAttrPoints));
    this.bonusSandboxSkillPoints = Math.max(0, Math.floor(params.bonusSandboxPassivePoints));

    this.skillRanksByClass.wanderer = { ...params.skillRanksByClass.wanderer };
    this.skillRanksByClass.leva_junior = { ...params.skillRanksByClass.leva_junior };

    this.activeSkillStatesByClass.wanderer = {};
    for (const [k, v] of Object.entries(params.activeSkillStatesByClass.wanderer)) {
      const socks = Array.isArray(v.sockets) ? v.sockets.slice(0, MAX_SKILL_SOCKETS) : [];
      while (socks.length < MAX_SKILL_SOCKETS) socks.push(null);
      this.activeSkillStatesByClass.wanderer[k] = {
        skillId: v.skillId,
        rank: clamp(Math.floor(v.rank), 1, MAX_SKILL_GEM_LEVEL),
        socketCount: clamp(Math.floor(v.socketCount), 1, MAX_SKILL_SOCKETS) as 1 | 2 | 3 | 4 | 5,
        sockets: socks,
      };
    }
    this.activeSkillStatesByClass.leva_junior = {};
    for (const [k, v] of Object.entries(params.activeSkillStatesByClass.leva_junior)) {
      const socks = Array.isArray(v.sockets) ? v.sockets.slice(0, MAX_SKILL_SOCKETS) : [];
      while (socks.length < MAX_SKILL_SOCKETS) socks.push(null);
      this.activeSkillStatesByClass.leva_junior[k] = {
        skillId: v.skillId,
        rank: clamp(Math.floor(v.rank), 1, MAX_SKILL_GEM_LEVEL),
        socketCount: clamp(Math.floor(v.socketCount), 1, MAX_SKILL_SOCKETS) as 1 | 2 | 3 | 4 | 5,
        sockets: socks,
      };
    }

    if (Array.isArray(params.unlockedSupportGems)) {
      this.unlockedSupportGems.clear();
      for (const id of params.unlockedSupportGems) {
        if (SUPPORT_GEM_DEFINITIONS[id]) this.unlockedSupportGems.add(id);
      }
    }

    this.hotbarBindingsByClass.wanderer = { ...params.hotbarBindingsByClass.wanderer };
    this.hotbarBindingsByClass.leva_junior = { ...params.hotbarBindingsByClass.leva_junior };

    this.activeWeaponSet = params.activeWeaponSet === 2 ? 2 : 1;
    this.equipped.clear();
    for (const [slot, inst] of params.equipped) {
      this.equipped.set(slot, inst);
    }
    this.altWeaponSet = {
      mainHand: params.altWeaponSet.mainHand,
      offHand: params.altWeaponSet.offHand,
    };

    this.bag.clearAll();
    for (const entry of params.bagItems) {
      if (!this.bag.putAt(entry.item, entry.col, entry.row)) {
        this.bag.putFirstFree(entry.item);
      }
    }
    this.craftSlotItem = params.craftSlotItem;

    // Migrate legacy saves where skill gems were stored only as counters and not yet as physical bag items
    const hasPhysicalGems = params.bagItems.some((e) => Boolean(e.item.def.skillGem));
    if (!hasPhysicalGems) {
      if (params.uncutSkillGems > 0) this.addUncutSkillGems(params.uncutSkillGems);
      for (const [lvlStr, count] of Object.entries(params.skillLevelGems)) {
        const lvl = clamp(Math.floor(Number(lvlStr)), 2, MAX_SKILL_GEM_LEVEL);
        const cnt = Math.max(0, Math.floor(count));
        if (cnt > 0) this.addSkillLevelGem(lvl, cnt);
      }
    }

    // Advance nextIdCounter past any loaded item IDs
    let maxSeq = this.nextIdCounter;
    const scanId = (inst: ItemInstance | null | undefined): void => {
      if (!inst) return;
      const m = /^item_(\d+)$/.exec(inst.instanceId);
      if (m) {
        const n = Number(m[1]);
        if (n >= maxSeq) maxSeq = n + 1;
      }
    };
    for (const [, inst] of params.equipped) scanId(inst);
    scanId(params.altWeaponSet.mainHand);
    scanId(params.altWeaponSet.offHand);
    for (const e of params.bagItems) scanId(e.item);
    scanId(params.craftSlotItem);
    this.nextIdCounter = maxSeq;

    // Ensure starter flasks exist if missing from older sandbox saves (never force in clean Prologue!)
    if (!this.prologueCleanStart) {
      this.equipStarterFlasks();
    }
    this.version++;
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
    if (this.altWeaponSet.mainHand?.instanceId === instanceId) {
      this.altWeaponSet.mainHand = null;
      this.version++;
      return true;
    }
    if (this.altWeaponSet.offHand?.instanceId === instanceId) {
      this.altWeaponSet.offHand = null;
      this.version++;
      return true;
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
    if (item.slot === 'skillGem' || targetSlot === 'skillGem') return false;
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
