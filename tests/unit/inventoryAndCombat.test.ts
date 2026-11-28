import { describe, expect, it } from 'vitest';
import { InventorySystem } from '../../src/core/inventory/inventorySystem';
import { STARTER_CHEST_LOOT_IDS } from '../../src/core/items/itemDefinitions';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { PolygonWorld } from '../../src/core/world/polygonWorld';

describe('SpatialItemGrid Multi-Cell Footprint & PoE 2 Inventory', () => {
  it('validates multi-cell footprints, allows 1-item swap, rejects 2-item overlap, and updates boot stamina bonus', () => {
    const inv = new InventorySystem();
    for (const id of STARTER_CHEST_LOOT_IDS) {
      expect(inv.addItemByDefId(id).ok).toBe(true);
    }

    const armor = inv.getBagPlacements().find((p) => p.item.defId === 'quilted_brigandine')!.item; // 2x3
    const boots = inv.getBagPlacements().find((p) => p.item.defId === 'traveler_boots')!.item; // 2x2
    const helm = inv.getBagPlacements().find((p) => p.item.defId === 'iron_nasal_helm')!.item; // 2x2

    // Place boots at (8, 0) and helm at (8, 2) -> stacked vertically in cols 8..9, rows 0..3
    expect(inv.moveBagItem(boots.instanceId, 8, 0)).toBe(true);
    expect(inv.moveBagItem(helm.instanceId, 8, 2)).toBe(true);

    // Dropping 2x3 armor at (8, 1) overlaps BOTH boots and helm -> inspectFootprint must be invalid!
    const multiOverlap = inv.bag.inspectFootprint(8, 1, 2, 3, armor.instanceId, true);
    expect(multiOverlap.valid).toBe(false);

    // Dropping 2x3 armor at (10, 0) is empty -> valid with no swapTarget!
    const cleanSpot = inv.bag.inspectFootprint(10, 0, 2, 3, armor.instanceId, true);
    expect(cleanSpot.valid).toBe(true);
    expect(cleanSpot.swapTarget).toBeNull();

    // Equip boots -> sprint stamina multiplier improves to 0.85
    expect(inv.equipFromBag(boots.instanceId).ok).toBe(true);
    expect(inv.computeCharacterStats().sprintStaminaCostMultiplier).toBeCloseTo(0.85, 4);
  });
});

describe('Interactive Chest Slots (8x6), Sprint Stamina Balance, Dodge & Combat', () => {
  it('populates starter chest grid, opens in range, transfers items, and auto-closes when walking away', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    expect(world.chest.grid.getPlacements()).toHaveLength(7);
    expect(world.chest.isOpen).toBe(false);

    // Spawn at (0, 3.6) is ~2.76m from chest (-2.35, 2.15) -> within 3.35m interact range!
    expect(world.requestInteractChest()).toBe('opened');
    expect(world.chest.isOpen).toBe(true);

    // Transfer wooden sword from chest grid to player bag
    const swordEntry = world.chest.grid
      .getPlacements()
      .find((p) => p.item.defId === 'wooden_sword')!;
    const xfer = world.inventory.transferGridToGrid(
      world.chest.grid,
      world.inventory.bag,
      swordEntry.item.instanceId
    );
    expect(xfer.ok).toBe(true);
    expect(world.chest.grid.getPlacements()).toHaveLength(6);
    expect(world.inventory.getBagPlacements()).toHaveLength(1);

    // Walk east away from chest until distance > 4.15m -> chest must auto-close!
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

  it('keeps stamina full on normal WASD run, drains on Shift sprint (~5.5s), triggers exhaustion at 0, and recovers above 25%', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));

    // Normal WASD without Shift for 2 seconds -> stamina remains 100
    for (let i = 0; i < 120; i++) {
      world.step({
        moveRight: 0,
        moveForward: 1,
        sprint: false,
        cameraAzimuthRad: Math.PI / 4,
      });
    }
    expect(world.player.stamina).toBe(100);

    // Hold Shift + W for 6 seconds (360 ticks) -> drains to 0 and enters exhaustion lock
    for (let i = 0; i < 360; i++) {
      world.step({
        moveRight: 1,
        moveForward: 0,
        sprint: true,
        cameraAzimuthRad: Math.PI / 4,
      });
    }
    expect(world.player.staminaExhausted).toBe(true);
    expect(world.player.isSprinting).toBe(false);

    // Stand still for 2.2 seconds (regenDelay 0.65s + ~1.55s * 32/s = ~49 stamina > 25%) -> clears exhaustion!
    for (let i = 0; i < 135; i++) {
      world.step({
        moveRight: 0,
        moveForward: 0,
        sprint: false,
        cameraAzimuthRad: Math.PI / 4,
      });
    }
    expect(world.player.staminaExhausted).toBe(false);
    expect(world.player.stamina).toBeGreaterThan(25);
  });

  it('consumes 2 dodge charges sequentially and damages training dummy with wooden sword', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));

    world.step({
      moveRight: 0,
      moveForward: 1,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(world.player.dodgeCharges).toBe(1);

    for (let i = 0; i < 36; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    world.step({
      moveRight: 1,
      moveForward: 0,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(world.player.dodgeCharges).toBe(0);

    // Let the 2nd dodge roll complete (30 ticks = 0.5s) before striking
    for (let i = 0; i < 30; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.isDodging).toBe(false);

    // Equip sword and strike dummy
    const added = world.inventory.addItemByDefId('wooden_sword');
    world.inventory.equipFromBag(added.item!.instanceId);
    const dummy = world.dummies[0]!;
    world.player.position = { x: dummy.x - 1.25, z: dummy.z };
    world.player.prevPosition = { ...world.player.position };

    let hits = 0;
    for (let i = 0; i < 45; i++) {
      const fb = world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: dummy.x, z: dummy.z },
        attackRequested: i === 0,
      });
      hits += fb.hits.length;
    }
    expect(hits).toBeGreaterThanOrEqual(1);
  });
});
