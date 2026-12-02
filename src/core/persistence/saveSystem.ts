import { BaseAttributes } from '../combat/arpgManualStats';
import {
  SerializedCraftMeta,
  buildDefinitionFromCraftMeta,
  hydrateCraftMetaFromJson,
  serializeCraftMeta,
} from '../crafting/craftingAndGenerator';
import { ItemInstance } from '../inventory/inventorySystem';
import { EquipmentSlotId, ITEM_DEFINITIONS, ItemRarity } from '../items/itemDefinitions';
import { HotbarSlotId, SkillSocketInstanceState } from '../skills/activeSkillsAndSockets';
import { SkillTreeClassId } from '../skills/classSkillTree';
import { CHARACTER_APPEARANCES, CharacterAppearanceId, PolygonWorld } from '../world/polygonWorld';
import { WorldMode } from '../world/act1Data';
import { SerializedVendorStockV1 } from '../world/vendorShopSystem';

export interface SerializedItemInstance {
  instanceId: string;
  defId: string;
  name?: string;
  rarity: ItemRarity;
  craftMeta?: SerializedCraftMeta;
}

export interface SerializedGridItem {
  col: number;
  row: number;
  item: SerializedItemInstance;
}

export interface SaveGameSnapshotV1 {
  version: 1;
  savedAtIso: string;
  seed: number;
  appearanceId: CharacterAppearanceId;
  level: number;
  xp: number;
  bonusAttrs: BaseAttributes;
  unallocatedAttrPoints: number;
  bonusSandboxPassivePoints: number;
  skillRanksByClass: Record<SkillTreeClassId, Record<string, number>>;
  activeSkillStatesByClass: Record<SkillTreeClassId, Record<string, SkillSocketInstanceState>>;
  hotbarBindingsByClass: Record<SkillTreeClassId, Record<HotbarSlotId, string | null>>;
  uncutSkillGems: number;
  skillLevelGems: Record<number, number>;
  unlockedSupportGems?: import('../skills/activeSkillsAndSockets').SupportGemId[];
  activeWeaponSet: 1 | 2;
  equipped: Array<{ slot: EquipmentSlotId; item: SerializedItemInstance }>;
  altWeaponSet: {
    mainHand: SerializedItemInstance | null;
    offHand: SerializedItemInstance | null;
  };
  bag: SerializedGridItem[];
  chest: SerializedGridItem[];
  craftSlot: SerializedItemInstance | null;
  flaskCharges: { life: number; mana: number };
  gold?: number;
  prologueCleanStart?: boolean;
  worldMode?: WorldMode;
  playerPos?: { x: number; z: number };
  prologueSwordPickedUp?: boolean;
  villageGateOpen?: boolean;
  waypointActivated?: boolean;
  fogOfWarHex?: string;
  triggeredMonologues?: string[];
  acceptedQuests?: string[];
  completedQuests?: string[];
  vendorStock?: SerializedVendorStockV1;
}

export interface SaveSummaryInfo {
  level: number;
  classTitle: string;
  characterName: string;
  appearanceId: CharacterAppearanceId;
  savedAtIso: string;
}

function serializeItemInstance(inst: ItemInstance): SerializedItemInstance {
  return {
    instanceId: inst.instanceId,
    defId: inst.defId,
    name: inst.def.name,
    rarity: inst.def.rarity,
    craftMeta: inst.craftMeta ? serializeCraftMeta(inst.craftMeta) : undefined,
  };
}

function hydrateItemInstance(raw: SerializedItemInstance | null | undefined): ItemInstance | null {
  if (!raw || typeof raw.defId !== 'string' || typeof raw.instanceId !== 'string') {
    return null;
  }

  if (raw.craftMeta) {
    const meta = hydrateCraftMetaFromJson(raw.craftMeta);
    const def = buildDefinitionFromCraftMeta(raw.defId, raw.rarity ?? 'normal', meta);
    if (raw.name) {
      def.name = raw.name;
    }
    return {
      instanceId: raw.instanceId,
      defId: raw.defId,
      def,
      craftMeta: meta,
    };
  }

  const staticDef = ITEM_DEFINITIONS[raw.defId];
  if (!staticDef) return null;
  return {
    instanceId: raw.instanceId,
    defId: raw.defId,
    def: staticDef,
  };
}

export function serializeWorldSave(world: PolygonWorld): SaveGameSnapshotV1 {
  const inv = world.inventory;
  const alt = inv.getAltWeaponSet();
  const craftSlot = inv.getCraftSlotItem();

  return {
    version: 1,
    savedAtIso: new Date().toISOString(),
    seed: world.seed,
    appearanceId: world.player.appearanceId,
    level: inv.getLevel(),
    xp: world.player.xp,
    bonusAttrs: { ...inv.getBonusAttributes() },
    unallocatedAttrPoints: inv.getUnallocatedAttrPoints(),
    bonusSandboxPassivePoints: inv.getBonusSandboxPassivePoints(),
    skillRanksByClass: {
      wanderer: { ...inv.getAllSkillRanksByClass().wanderer },
      leva_junior: { ...inv.getAllSkillRanksByClass().leva_junior },
    },
    activeSkillStatesByClass: {
      wanderer: structuredClone(inv.getAllActiveSkillStatesByClass().wanderer),
      leva_junior: structuredClone(inv.getAllActiveSkillStatesByClass().leva_junior),
    },
    hotbarBindingsByClass: {
      wanderer: { ...inv.getAllHotbarBindingsByClass().wanderer },
      leva_junior: { ...inv.getAllHotbarBindingsByClass().leva_junior },
    },
    uncutSkillGems: inv.getUncutSkillGems(),
    skillLevelGems: { ...inv.getSkillLevelGems() },
    unlockedSupportGems: inv.getUnlockedSupportGems(),
    activeWeaponSet: inv.getActiveWeaponSet(),
    equipped: inv.getAllEquippedEntries().map(([slot, item]) => ({
      slot,
      item: serializeItemInstance(item),
    })),
    altWeaponSet: {
      mainHand: alt.mainHand ? serializeItemInstance(alt.mainHand) : null,
      offHand: alt.offHand ? serializeItemInstance(alt.offHand) : null,
    },
    bag: inv.getBagPlacements().map((p) => ({
      col: p.col,
      row: p.row,
      item: serializeItemInstance(p.item),
    })),
    chest: world.chest.grid.getPlacements().map((p) => ({
      col: p.col,
      row: p.row,
      item: serializeItemInstance(p.item),
    })),
    craftSlot: craftSlot ? serializeItemInstance(craftSlot) : null,
    flaskCharges: world.getFlaskChargesRaw(),
    gold: inv.getGold(),
    prologueCleanStart: inv.isPrologueCleanStart(),
    worldMode: world.worldMode,
    playerPos: { x: world.player.position.x, z: world.player.position.z },
    prologueSwordPickedUp: world.prologueSwordPickedUp,
    villageGateOpen: world.villageGateOpen,
    waypointActivated: world.waypointActivated,
    fogOfWarHex:
      world.worldMode === 'act1_prologue' || world.worldMode === 'village_hub'
        ? world.fogOfWar.serializeHex()
        : undefined,
    triggeredMonologues: world.monologues.getTriggeredList(),
    acceptedQuests: Array.from(world.acceptedQuests),
    completedQuests: Array.from(world.completedQuests),
    vendorStock:
      world.worldMode === 'act1_prologue' || world.worldMode === 'village_hub'
        ? world.vendorShop.serialize()
        : undefined,
  };
}

export function isValidSaveSnapshotV1(raw: unknown): raw is SaveGameSnapshotV1 {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj['version'] === 1 &&
    typeof obj['level'] === 'number' &&
    typeof obj['appearanceId'] === 'string' &&
    (obj['appearanceId'] === 'wanderer' || obj['appearanceId'] === 'leva_junior') &&
    Array.isArray(obj['equipped']) &&
    Array.isArray(obj['bag'])
  );
}

export function hydrateWorldSave(world: PolygonWorld, snapshot: SaveGameSnapshotV1): boolean {
  if (!isValidSaveSnapshotV1(snapshot)) return false;

  const equipped: Array<[EquipmentSlotId, ItemInstance]> = [];
  for (const entry of snapshot.equipped) {
    const inst = hydrateItemInstance(entry.item);
    if (inst) {
      equipped.push([entry.slot, inst]);
    }
  }

  const altWeaponSet = {
    mainHand: hydrateItemInstance(snapshot.altWeaponSet?.mainHand),
    offHand: hydrateItemInstance(snapshot.altWeaponSet?.offHand),
  };

  const bagItems: Array<{ item: ItemInstance; col: number; row: number }> = [];
  for (const entry of snapshot.bag) {
    const inst = hydrateItemInstance(entry.item);
    if (inst) {
      bagItems.push({ item: inst, col: entry.col, row: entry.row });
    }
  }

  const craftSlotItem = hydrateItemInstance(snapshot.craftSlot);

  const isCampaignMode = snapshot.worldMode === 'act1_prologue' || snapshot.worldMode === 'village_hub';
  if (isCampaignMode) {
    world.startAct1Prologue(snapshot.appearanceId, false);
  }

  world.inventory.restorePersistenceState({
    activeClassId: snapshot.appearanceId,
    characterLevel: snapshot.level,
    bonusAttrs: snapshot.bonusAttrs ?? { str: 0, dex: 0, int: 0 },
    unallocatedAttrPoints: snapshot.unallocatedAttrPoints ?? 0,
    bonusSandboxPassivePoints: snapshot.bonusSandboxPassivePoints ?? 0,
    skillRanksByClass: snapshot.skillRanksByClass ?? { wanderer: {}, leva_junior: {} },
    activeSkillStatesByClass: snapshot.activeSkillStatesByClass ?? { wanderer: {}, leva_junior: {} },
    hotbarBindingsByClass: snapshot.hotbarBindingsByClass ?? {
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
    },
    uncutSkillGems: snapshot.uncutSkillGems ?? (snapshot.prologueCleanStart ? 0 : 1),
    skillLevelGems: snapshot.skillLevelGems ?? {},
    unlockedSupportGems: snapshot.unlockedSupportGems,
    gold: snapshot.gold ?? 0,
    prologueCleanStart: snapshot.prologueCleanStart ?? isCampaignMode,
    activeWeaponSet: snapshot.activeWeaponSet === 2 ? 2 : 1,
    equipped,
    altWeaponSet,
    bagItems,
    craftSlotItem,
  });

  if (isCampaignMode) {
    if (snapshot.prologueSwordPickedUp) {
      world.unlockPrologueSwordGate();
      const swIdx = world.groundLoot.findIndex((d) => d.isPrologueSword);
      if (swIdx >= 0) world.groundLoot.splice(swIdx, 1);
    }
    if (snapshot.villageGateOpen) {
      world.unlockVillageMainGate();
      world.villageGateOpenAnim = 1;
      const brIdx = world.enemies.findIndex((e) => e.kind === 'zombie_brute');
      if (brIdx >= 0) world.enemies.splice(brIdx, 1);
    }
    world.waypointActivated = Boolean(snapshot.waypointActivated);
    if (snapshot.fogOfWarHex) {
      world.fogOfWar.restoreHex(snapshot.fogOfWarHex);
    }
    if (Array.isArray(snapshot.triggeredMonologues)) {
      world.monologues.restoreTriggeredList(snapshot.triggeredMonologues);
    }
    world.acceptedQuests.clear();
    for (const q of snapshot.acceptedQuests ?? []) {
      world.acceptedQuests.add(q as import('../world/hubNpcSystem').StarterQuestId);
    }
    world.completedQuests.clear();
    for (const q of snapshot.completedQuests ?? []) {
      world.completedQuests.add(q as import('../world/hubNpcSystem').StarterQuestId);
    }

    if (snapshot.worldMode === 'village_hub') {
      world.enterVillageHub(true);
    }

    world.vendorShop.hydrate(snapshot.vendorStock, snapshot.level, world.seed);

    if (snapshot.playerPos) {
      world.player.position = { x: snapshot.playerPos.x, z: snapshot.playerPos.z };
      world.player.prevPosition = { x: snapshot.playerPos.x, z: snapshot.playerPos.z };
    }
  }

  // Restore Chest grid
  world.chest.grid.clearAll();
  if (Array.isArray(snapshot.chest)) {
    for (const entry of snapshot.chest) {
      const inst = hydrateItemInstance(entry.item);
      if (inst) {
        if (!world.chest.grid.putAt(inst, entry.col, entry.row)) {
          world.chest.grid.putFirstFree(inst);
        }
      }
    }
  }

  world.player.appearanceId = snapshot.appearanceId;
  world.setPlayerXpDirect(snapshot.xp ?? 0);
  world.syncVitalsWithEquipment();
  world.player.hp = world.player.maxHp;
  world.player.mana = world.player.maxMana;
  world.player.energyShield = world.player.maxEnergyShield;

  if (snapshot.flaskCharges) {
    world.setFlaskChargesDirect(snapshot.flaskCharges.life, snapshot.flaskCharges.mana);
  }

  return true;
}

export function getSaveSummary(snapshot: SaveGameSnapshotV1): SaveSummaryInfo {
  const meta = CHARACTER_APPEARANCES[snapshot.appearanceId] ?? CHARACTER_APPEARANCES.wanderer;
  return {
    level: snapshot.level,
    classTitle: meta.classTitle,
    characterName: meta.name,
    appearanceId: snapshot.appearanceId,
    savedAtIso: snapshot.savedAtIso,
  };
}
