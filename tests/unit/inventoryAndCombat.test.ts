import { describe, expect, it } from 'vitest';
import {
  computeArmorMitigationRatio,
  computeCooldownWithCdr,
  computeHitChanceRatio,
  computeManualCharacterSheet,
  createZeroBonuses,
  stepEvasionEntropy,
  UNARMED_WEAPON_TEMPLATE,
} from '../../src/core/combat/arpgManualStats';
import { InventorySystem } from '../../src/core/inventory/inventorySystem';
import { STARTER_CHEST_LOOT_IDS } from '../../src/core/items/itemDefinitions';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { PolygonWorld } from '../../src/core/world/polygonWorld';

describe('ARPG Combat Manual v0.0.1 Math & Formulas', () => {
  it('computes Level 1 baseline stats (10/10/10), attribute allocation, Armor/Evasion curves, Entropy, Holy 0% variance, and 75% Resistance caps', () => {
    const inv = new InventorySystem();
    const base = inv.computeManualSheet();

    expect(base.level).toBe(1);
    expect(base.attributes).toEqual({ str: 10, dex: 10, int: 10 });
    expect(base.maxHp).toBe(130); // 100 + 10*3
    expect(base.maxMana).toBe(60); // 50 + 10*1
    expect(base.accuracy).toBe(120); // 100 + 10*2
    expect(base.evasion).toBe(40); // 20 + 10*2
    expect(base.armor).toBe(0);
    expect(base.critMultiplierPct).toBe(150);

    // Allocate 1 STR -> +3 HP
    expect(inv.allocateAttribute('str')).toBe(true);
    expect(inv.computeManualSheet().maxHp).toBe(133);
    inv.respecAttributes();
    expect(inv.computeManualSheet().maxHp).toBe(130);

    // Armor formula: Armor / (Armor + 500), capped at 90%
    expect(computeArmorMitigationRatio(0)).toBe(0);
    expect(computeArmorMitigationRatio(500)).toBeCloseTo(0.5, 5);
    expect(computeArmorMitigationRatio(50000)).toBeCloseTo(0.9, 5);

    // Evasion Hit Chance & Deterministic Entropy (0..99)
    expect(computeHitChanceRatio(110, 200)).toBeCloseTo(110 / (110 + 110), 5); // 50%
    const e1 = stepEvasionEntropy(20, 110, 200); // 20 + 50 = 70 < 100 -> evade!
    expect(e1.hit).toBe(false);
    expect(e1.nextEntropy).toBeCloseTo(70, 5);
    const e2 = stepEvasionEntropy(e1.nextEntropy, 110, 200); // 70 + 50 = 120 >= 100 -> hit, remainder 20!
    expect(e2.hit).toBe(true);
    expect(e2.nextEntropy).toBeCloseTo(20, 5);

    // CDR formula: Base / (1 + CDR%/100)
    expect(computeCooldownWithCdr(4.0, 25)).toBeCloseTo(3.2, 5);

    // Holy fixed 80% +- 0% variance & 75% resistance caps
    const bonuses = createZeroBonuses();
    bonuses.addedFlatDamage.holy = 50;
    bonuses.resistances.fire = 110;
    bonuses.resistances.holy = 90;
    bonuses.resistances.chaos = -20;

    const customSheet = computeManualCharacterSheet(
      1,
      { str: 10, dex: 10, int: 10 },
      0,
      bonuses,
      UNARMED_WEAPON_TEMPLATE
    );
    expect(customSheet.channelRanges.holy.min).toBeGreaterThan(0);
    expect(customSheet.channelRanges.holy.min).toBeCloseTo(
      customSheet.channelRanges.holy.max,
      6
    );
    expect(customSheet.resistances.fire.current).toBe(75);
    expect(customSheet.resistances.fire.uncapped).toBe(110);
    expect(customSheet.resistances.holy.current).toBe(75);
    expect(customSheet.resistances.chaos.current).toBe(-20);
  });
});

describe('SpatialItemGrid Multi-Cell Footprint & Zero-Duplication Quick Equip (BUG-INV-DUP)', () => {
  it('validates multi-cell footprints and equips full starter set repeatedly with 0 duplicate items', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    expect(world.chest.grid.getPlacements()).toHaveLength(STARTER_CHEST_LOOT_IDS.length);

    // Call quick-equip 3 times in a row -> must NEVER duplicate items into bag or chest!
    world.inventory.equipStarterSetWithoutDuplicates(world.chest.grid);
    world.inventory.equipStarterSetWithoutDuplicates(world.chest.grid);
    world.inventory.equipStarterSetWithoutDuplicates(world.chest.grid);

    expect(world.inventory.getBagPlacements()).toHaveLength(0);
    expect(world.chest.grid.getPlacements()).toHaveLength(0);

    const vis = world.inventory.getVisualEquipment();
    expect(vis.hasBeltLantern).toBe(true);
    expect(vis.hasShield).toBe(true);
    expect(vis.hasChest).toBe(true);
    expect(vis.hasCloak).toBe(true);
    expect(vis.mainHandDefId).toBe('wooden_sword');

    const sheet = world.inventory.computeManualSheet();
    expect(sheet.armor).toBeGreaterThan(0);
    expect(sheet.blockChancePct).toBeGreaterThan(0);
    expect(sheet.moveSpeedBonusPct).toBeGreaterThan(0);

    // Multi-cell overlap check in bag
    expect(world.inventory.unequipSlotToBag('chest').ok).toBe(true); // 2x3
    expect(world.inventory.unequipSlotToBag('boots').ok).toBe(true); // 2x2
    expect(world.inventory.unequipSlotToBag('helm').ok).toBe(true); // 2x2

    const armor = world.inventory.getBagPlacements().find((p) => p.item.defId === 'quilted_brigandine')!.item;
    const boots = world.inventory.getBagPlacements().find((p) => p.item.defId === 'traveler_boots')!.item;
    const helm = world.inventory.getBagPlacements().find((p) => p.item.defId === 'iron_nasal_helm')!.item;

    expect(world.inventory.moveBagItem(boots.instanceId, 8, 0)).toBe(true);
    expect(world.inventory.moveBagItem(helm.instanceId, 8, 2)).toBe(true);

    // Dropping 2x3 armor at (8, 1) overlaps BOTH boots and helm -> invalid!
    expect(world.inventory.bag.inspectFootprint(8, 1, 2, 3, armor.instanceId, true).valid).toBe(
      false
    );
    // Clean spot at (10, 0) -> valid!
    expect(world.inventory.bag.inspectFootprint(10, 0, 2, 3, armor.instanceId, true).valid).toBe(
      true
    );
  });
});

describe('Interactive Chest (8x6), Manual Section 5 Sprint & Dodge Cancel Window', () => {
  it('opens chest in range, transfers items, and auto-closes when walking away', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    expect(world.requestInteractChest()).toBe('opened');
    expect(world.chest.isOpen).toBe(true);

    const swordEntry = world.chest.grid
      .getPlacements()
      .find((p) => p.item.defId === 'wooden_sword')!;
    const xfer = world.inventory.transferGridToGrid(
      world.chest.grid,
      world.inventory.bag,
      swordEntry.item.instanceId
    );
    expect(xfer.ok).toBe(true);
    expect(world.inventory.getBagPlacements()).toHaveLength(1);

    let autoClosed = false;
    for (let i = 0; i < 120; i++) {
      const fb = world.step({
        moveRight: 1,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
      });
      if (fb.chestStateChanged === 'closed') {
        autoClosed = true;
        break;
      }
    }
    expect(autoClosed).toBe(true);
    expect(world.chest.isOpen).toBe(false);
  });

  it('follows Manual Section 5 Sprint rules: 20/s drain (5.0s), 1.2s regen delay, 25/s base regen', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));

    // Normal WASD without Shift -> stamina stays 100
    for (let i = 0; i < 60; i++) {
      world.step({ moveRight: 0, moveForward: 1, sprint: false, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.stamina).toBe(100);

    // Sprint for 2.0 seconds (120 ticks) -> drains 40 stamina -> 60 left
    for (let i = 0; i < 120; i++) {
      world.step({ moveRight: 1, moveForward: 0, sprint: true, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.stamina).toBeCloseTo(60, 0);

    // Wait 1.0s (< 1.2s regen delay) -> stamina has NOT regenerated yet!
    for (let i = 0; i < 60; i++) {
      world.step({ moveRight: 0, moveForward: 0, sprint: false, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.stamina).toBeCloseTo(60, 0);

    // Wait another 1.2s (0.2s finishes delay + 1.0s * 25/s = +25 stamina -> ~85)
    for (let i = 0; i < 72; i++) {
      world.step({ moveRight: 0, moveForward: 0, sprint: false, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.stamina).toBeGreaterThan(82);
  });

  it('enforces Manual Section 5 Cancel Window: blocks Dodge during Wind-up (<40%), allows Dodge Cancel in Recovery (>=40%), and lands weapon hits', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const added = world.inventory.addItemByDefId('wooden_sword');
    world.inventory.equipFromBag(added.item!.instanceId);

    const dummy = world.dummies[0]!;
    world.player.position = { x: dummy.x - 1.25, z: dummy.z };
    world.player.prevPosition = { ...world.player.position };

    // Tick 0: Start melee swing
    world.step({
      moveRight: 0,
      moveForward: 0,
      cameraAzimuthRad: Math.PI / 4,
      aimWorldPoint: { x: dummy.x, z: dummy.z },
      attackRequested: true,
    });
    expect(world.player.isAttacking).toBe(true);

    // Tick 1 (Wind-up < 40%): Request Dodge -> MUST BE BLOCKED per Manual Section 5!
    world.step({
      moveRight: 0,
      moveForward: -1,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(world.player.isDodging).toBe(false);
    expect(world.player.dodgeCharges).toBe(2);

    // Advance past Hit Frame (>= 40% of ~0.64s -> ~20 ticks) so dummy takes damage and player enters Recovery
    let totalHits = 0;
    for (let i = 0; i < 24; i++) {
      const fb = world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: dummy.x, z: dummy.z },
      });
      totalHits += fb.hits.length;
    }
    expect(totalHits).toBeGreaterThanOrEqual(1);
    expect(world.player.attackImpactApplied).toBe(true);
    expect(world.player.isAttacking).toBe(true);

    // Now in Recovery (>= 40%): Request Dodge -> MUST CANCEL RECOVERY immediately!
    world.step({
      moveRight: 0,
      moveForward: -1,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(world.player.isDodging).toBe(true);
    expect(world.player.isAttacking).toBe(false);
    expect(world.player.dodgeCharges).toBe(1);
  });
});
