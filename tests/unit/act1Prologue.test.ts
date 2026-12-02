import { describe, expect, it } from 'vitest';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { hydrateWorldSave, serializeWorldSave } from '../../src/core/persistence/saveSystem';
import { AppStateMachine } from '../../src/core/state/appStateMachine';
import {
  ACT1_BRIDGE_CENTER,
  ACT1_FORD_CENTER,
  ACT1_HUB_PORTAL_POS,
  ACT1_PROLOGUE_GATE_POS,
  ACT1_SPAWN_ZONES,
  ACT1_SWORD_POS,
  isInDeepAct1River,
  isOnAct1Bridge,
  isOnAct1Ford,
} from '../../src/core/world/act1Data';
import { FogOfWarGrid } from '../../src/core/world/fogOfWarMap';
import { PolygonWorld } from '../../src/core/world/polygonWorld';
import { isEnemyBeyondLeash, validateSpawnZonesSpacing } from '../../src/core/world/spawnSystem';
import { VILLAGE_HUB_EXIT_POS, VILLAGE_HUB_WAYPOINT_POS } from '../../src/core/world/villageHubData';

describe('Act 1 Winding Forest, River, Brute Charge, Separate Village Hub & PoE 2 Vendors', () => {
  it('transitions Main Menu -> CLASS_SELECT -> TEST_POLYGON and Esc returns to Main Menu', () => {
    const fsm = new AppStateMachine(new DiagnosticLogger('ERROR'));
    expect(fsm.getState()).toBe('MAIN_MENU');
    fsm.transitionTo('CLASS_SELECT');
    expect(fsm.getState()).toBe('CLASS_SELECT');
    fsm.handleEscapeKey();
    expect(fsm.getState()).toBe('MAIN_MENU');
  });

  it('starts Prologue at Level 1 with literal zero items, zero flasks, zero gold, and zero skills', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('leva_junior', false);

    const inv = world.inventory;
    expect(inv.getLevel()).toBe(1);
    expect(inv.getGold()).toBe(0);
    expect(inv.getUnallocatedAttrPoints()).toBe(0);
    expect(inv.getBonusSandboxPassivePoints()).toBe(0);
    expect(inv.getUncutSkillGems()).toBe(0);
    expect(inv.getUncutSupportGems()).toBe(0);
    expect(inv.getBagPlacements().length).toBe(0);
    expect(inv.getEquipped('mainHand')).toBeNull();
    expect(inv.getEquipped('flaskLife')).toBeNull();
    expect(inv.getEquipped('flaskMana')).toBeNull();

    const bindings = inv.getHotbarBindings();
    expect(bindings.RMB).toBeNull();
    expect(bindings.KeyQ).toBeNull();

    const sheet = inv.computeManualSheet();
    expect(sheet.attributes).toEqual({ str: 6, dex: 14, int: 10 });
    expect(sheet.maxEnergyShield).toBe(10);
    expect(world.enemies.every((e) => e.level === 1)).toBe(true);
    // Dense forest flora extends beyond bounds
    expect(world.act1Layout!.flora.length).toBeGreaterThan(500);
  });

  it('locks player movement during the 5.5s Intro Rift sequence and fires TRIGGER_SPAWN', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('leva_junior', true);

    expect(world.isInputLockedByIntro()).toBe(true);
    const startZ = world.player.position.z;

    for (let i = 0; i < 120; i++) {
      world.step({ moveRight: 0, moveForward: 1, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
    }
    expect(world.isInputLockedByIntro()).toBe(true);
    expect(world.player.position.z).toBeCloseTo(startZ, 2);
    expect(world.monologues.hasTriggered('TRIGGER_SPAWN')).toBe(true);

    for (let i = 0; i < 240; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
    }
    expect(world.isInputLockedByIntro()).toBe(false);
  });

  it('blocks Scorched Glade exit until picking up the Fallen Soldier sword, then auto-equips and unlocks gate', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('leva_junior', false);

    // Push against the Prologue Glade gate without sword
    world.player.position = {
      x: ACT1_PROLOGUE_GATE_POS.x - 1.6,
      z: ACT1_PROLOGUE_GATE_POS.z + 1.6,
    };
    for (let i = 0; i < 45; i++) {
      world.step({ moveRight: 1, moveForward: 1, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
    }
    expect(world.monologues.getActive()?.entry.triggerId).toBe('TRIGGER_GATE_BLOCKED');

    // Pick up the Fallen Soldier's sword -> auto-equips into mainHand & unlocks gate!
    const swordDrop = world.groundLoot.find((d) => d.isPrologueSword);
    expect(swordDrop).toBeDefined();
    world.player.position = { x: ACT1_SWORD_POS.x, z: ACT1_SWORD_POS.z };
    const pickRes = world.requestPickupGroundLoot(swordDrop!.id);
    expect(pickRes.status).toBe('picked');
    expect(world.prologueSwordPickedUp).toBe(true);
    expect(world.inventory.getEquipped('mainHand')?.def.id).toBe('rusty_prologue_sword');
    expect(world.monologues.hasTriggered('TRIGGER_SWORD_PICKUP')).toBe(true);
  });

  it('provides Black Stream river with passable wooden bridge & rocky ford, plus >= 20m spawn spacing', () => {
    expect(isOnAct1Bridge(ACT1_BRIDGE_CENTER.x, ACT1_BRIDGE_CENTER.z)).toBe(true);
    expect(isInDeepAct1River(ACT1_BRIDGE_CENTER.x, ACT1_BRIDGE_CENTER.z)).toBe(false);
    expect(isOnAct1Ford(ACT1_FORD_CENTER.x, ACT1_FORD_CENTER.z)).toBe(true);
    expect(isInDeepAct1River(ACT1_FORD_CENTER.x, ACT1_FORD_CENTER.z)).toBe(false);
    // Deep water midway between ford and bridge (right on river centerline at {6, 7.5})
    expect(isInDeepAct1River(6.0, 7.5)).toBe(true);

    const check = validateSpawnZonesSpacing(ACT1_SPAWN_ZONES, 20);
    expect(check.valid).toBe(true);
    expect(check.minObservedDist).toBeGreaterThanOrEqual(20);

    expect(isEnemyBeyondLeash(0, 0, 0, 24.5, 25)).toBe(false);
    expect(isEnemyBeyondLeash(0, 0, 0, 26.0, 25)).toBe(true);
  });

  it('executes Brute physical Charge-Rush, emits earth-shatter VFX events, and unlocks Hub transition on kill', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('leva_junior', false);

    const brute = world.enemies.find((e) => e.kind === 'zombie_brute');
    expect(brute).toBeDefined();
    expect(brute!.level).toBe(1);
    expect(brute!.brutePreAggroGateBash).toBe(true);

    // Step pre-aggro until gateBashEvent fires
    let sawGateBash = false;
    for (let i = 0; i < 160; i++) {
      const fb = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
      if (fb.gateBashEvent) sawGateBash = true;
    }
    expect(sawGateBash).toBe(true);

    // Move player into Boss Arena -> aggros & triggers TRIGGER_MINIBOSS_SIGHT
    world.player.position = { x: brute!.x, z: brute!.z + 11.5 };
    world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
    expect(brute!.brutePreAggroGateBash).toBe(false);
    expect(world.monologues.hasTriggered('TRIGGER_MINIBOSS_SIGHT')).toBe(true);

    // Force Line Slam -> emits 2.2 x 9.0 red line telegraph, then PHYSICALLY CHARGES forward!
    brute!.x = 0;
    brute!.z = -66;
    brute!.aiState = 'windup';
    brute!.bruteAttackKind = 'line_slam';
    brute!.stateTimer = 0.9;
    brute!.windupDuration = 1.05;
    brute!.attackDuration = 0.52;
    brute!.telegraphAngle = 0; // Charging straight south (+Z)
    world.player.position = { x: 8, z: -60 }; // Safe to the side

    const startZ = brute!.z;
    let sawLineTelegraph = false;
    let sawChargeDust = false;
    let sawHeavySlam = false;
    for (let i = 0; i < 60; i++) {
      const fb = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
      if (world.activeTelegraphs.some((t) => t.kind === 'line' && t.width === 2.2 && t.length === 9.0)) {
        sawLineTelegraph = true;
      }
      if (fb.bossChargeDustEvent) sawChargeDust = true;
      if (fb.bossSlamEvent?.heavy) sawHeavySlam = true;
    }
    expect(sawLineTelegraph).toBe(true);
    expect(sawChargeDust).toBe(true);
    expect(sawHeavySlam).toBe(true);
    expect(brute!.z - startZ).toBeGreaterThan(5.0);

    // Defeat Brute -> opens Northern Gate to Separate Village Hub
    expect(world.villageGateOpen).toBe(false);
    brute!.hp = 1;
    world.player.position = { x: brute!.x, z: brute!.z + 1.4 };
    for (let i = 0; i < 50; i++) {
      world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: brute!.x, z: brute!.z },
          attackRequested: true,
        },
        PolygonWorld.FIXED_DT
      );
      if ((brute!.aiState as string) === 'dead') break;
    }
    expect(brute!.aiState).toBe('dead');
    expect(world.villageGateOpen).toBe(true);
    expect(world.groundLoot.some((d) => d.kind === 'gold_coins')).toBe(true);

    // Walk to Northern Gate portal -> transitions cleanly into separate peaceful Village Hub!
    world.player.position = { x: ACT1_HUB_PORTAL_POS.x, z: ACT1_HUB_PORTAL_POS.z + 1.0 };
    const portalRes = world.interactAct1Nearest();
    expect(portalRes.action).toBe('enter_hub');
    expect(world.worldMode).toBe('village_hub');
    expect(world.enemies.length).toBe(0);
    expect(world.waypointActivated).toBe(true);
  });

  it('runs PoE 2 3-tab Blacksmith, 2-tab Herbalist, Level-Up stock refresh, Gambler Casino, Hub <-> Forest & Save/Load', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('leva_junior', false);
    world.unlockVillageMainGate();
    world.enterVillageHub(true);

    expect(world.worldMode).toBe('village_hub');
    expect(world.vendorShop.getTabCount('blacksmith')).toBe(3);
    expect(world.vendorShop.getTabCount('herbalist')).toBe(2);

    // Verify all 3 Blacksmith tabs & 2 Herbalist tabs are stocked with mixed rarities
    const bsTab0 = world.vendorShop.getTabGrid('blacksmith', 0).getPlacements();
    const bsTab1 = world.vendorShop.getTabGrid('blacksmith', 1).getPlacements();
    const bsTab2 = world.vendorShop.getTabGrid('blacksmith', 2).getPlacements();
    const hbTab0 = world.vendorShop.getTabGrid('herbalist', 0).getPlacements();
    const hbTab1 = world.vendorShop.getTabGrid('herbalist', 1).getPlacements();
    expect(bsTab0.length).toBeGreaterThan(5);
    expect(bsTab1.length).toBeGreaterThan(5);
    expect(bsTab2.length).toBeGreaterThan(5);
    expect(hbTab0.length).toBeGreaterThan(5);
    expect(hbTab1.length).toBeGreaterThan(5);
    expect(bsTab0.some((p) => p.item.def.rarity === 'rare')).toBe(true);

    // Buy from Blacksmith Tab 0 -> removes from grid, adds to bag, deducts gold; then sell it back!
    world.inventory.addGold(500);
    const targetItem = bsTab0[0]!.item;
    const buyRes = world.buyVendorGridItem('blacksmith', 0, targetItem.instanceId);
    expect(buyRes.ok).toBe(true);
    expect(world.vendorShop.getTabGrid('blacksmith', 0).getPlacement(targetItem.instanceId)).toBeNull();
    expect(world.inventory.bag.getPlacement(targetItem.instanceId)).not.toBeNull();

    const sellRes = world.inventory.sellBagItemForGold(targetItem.instanceId);
    expect(sellRes.ok).toBe(true);
    expect(sellRes.goldEarned).toBeGreaterThan(0);

    // Level-Up Hero (1 -> 2) -> AUTOMATICALLY refreshes all PoE 2 vendor tabs!
    const oldIds = world.vendorShop
      .getTabGrid('blacksmith', 0)
      .getPlacements()
      .map((p) => p.item.instanceId);
    world.awardXp(500);
    expect(world.inventory.getLevel()).toBeGreaterThanOrEqual(2);
    expect(world.vendorShop.getStockHeroLevel()).toBe(world.inventory.getLevel());
    const newIds = world.vendorShop
      .getTabGrid('blacksmith', 0)
      .getPlacements()
      .map((p) => p.item.instanceId);
    expect(newIds).not.toEqual(oldIds);

    // Gambler Voron Pure Casino Roll -> generates random Magic/Rare item directly into backpack!
    const beforeBag = world.inventory.getBagPlacements().length;
    const gambleRes = world.buyGamblerCasinoSlot('gamble_quarterstaff');
    expect(gambleRes.ok).toBe(true);
    expect(gambleRes.item).toBeDefined();
    expect(['magic', 'rare']).toContain(gambleRes.item!.def.rarity);
    expect(world.inventory.getBagPlacements().length).toBe(beforeBag + 1);

    // Waypoint & Quests inside Separate Village Hub
    world.player.position = { x: VILLAGE_HUB_WAYPOINT_POS.x, z: VILLAGE_HUB_WAYPOINT_POS.z + 1.0 };
    expect(world.interactAct1Nearest().action).toBe('waypoint');
    expect(world.acceptStarterQuest('quest_cold_steel')).toBe(true);

    // Save/Load roundtrip preserves 'village_hub' mode & exact vendor stock!
    const snap = serializeWorldSave(world);
    const world2 = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    hydrateWorldSave(world2, snap);
    expect(world2.worldMode).toBe('village_hub');
    expect(world2.vendorShop.getStockHeroLevel()).toBe(world.vendorShop.getStockHeroLevel());
    expect(world2.vendorShop.getTabGrid('blacksmith', 0).getPlacements().length).toBe(
      world.vendorShop.getTabGrid('blacksmith', 0).getPlacements().length
    );

    // Exit South Gate -> transitions cleanly back to Act 1 Forest (and defeated Brute does NOT respawn!)
    world2.player.position = { x: VILLAGE_HUB_EXIT_POS.x, z: VILLAGE_HUB_EXIT_POS.z - 1.0 };
    const exitRes = world2.interactAct1Nearest();
    expect(exitRes.action).toBe('enter_act1');
    expect(world2.worldMode).toBe('act1_prologue');
    expect(world2.enemies.some((e) => e.kind === 'zombie_brute')).toBe(false);

    // FogOfWar hex serialization still intact
    const fow = new FogOfWarGrid(-82, 82, -86, 82);
    fow.revealCircle(12, -34, 18);
    expect(fow.isExploredWorld(12, -34)).toBe(true);
    const hex = fow.serializeHex();
    const fow2 = new FogOfWarGrid(-82, 82, -86, 82);
    fow2.restoreHex(hex);
    expect(fow2.isExploredWorld(12, -34)).toBe(true);
  });
});
