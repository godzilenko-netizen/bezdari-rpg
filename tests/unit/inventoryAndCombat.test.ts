import { describe, expect, it } from 'vitest';
import { InventorySystem } from '../../src/core/inventory/inventorySystem';
import { STARTER_CHEST_LOOT_IDS } from '../../src/core/items/itemDefinitions';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { PolygonWorld } from '../../src/core/world/polygonWorld';

describe('PoE 2 InventorySystem (12x5 Grid + Paperdoll)', () => {
  it('starts naked and barefoot, places starter items without overlap, and updates stats on equip/unequip', () => {
    const inv = new InventorySystem();
    const initial = inv.computeCharacterStats();
    expect(initial.isUnarmed).toBe(true);
    expect(initial.visual.hasChest).toBe(false);
    expect(initial.visual.hasBoots).toBe(false);
    expect(initial.maxHp).toBe(100);

    for (const id of STARTER_CHEST_LOOT_IDS) {
      const res = inv.addItemByDefId(id);
      expect(res.ok).toBe(true);
    }
    expect(inv.getBagPlacements()).toHaveLength(STARTER_CHEST_LOOT_IDS.length);

    // Equip wooden sword and boots
    const swordBag = inv.getBagPlacements().find((p) => p.item.defId === 'wooden_sword')!;
    const bootsBag = inv.getBagPlacements().find((p) => p.item.defId === 'traveler_boots')!;

    const eqSword = inv.equipFromBag(swordBag.item.instanceId);
    expect(eqSword.ok).toBe(true);
    expect(eqSword.audioMaterial).toBe('wood');

    const eqBoots = inv.equipFromBag(bootsBag.item.instanceId);
    expect(eqBoots.ok).toBe(true);

    const updated = inv.computeCharacterStats();
    expect(updated.isUnarmed).toBe(false);
    expect(updated.visual.mainHandDefId).toBe('wooden_sword');
    expect(updated.visual.hasBoots).toBe(true);
    expect(updated.moveSpeedMultiplier).toBeCloseTo(1.12, 4);

    // Move an item inside 12x5 grid to far right cell (col 10, row 0)
    const helmBag = inv.getBagPlacements().find((p) => p.item.defId === 'iron_nasal_helm')!;
    expect(inv.moveBagItem(helmBag.item.instanceId, 10, 0)).toBe(true);
    // Out-of-bounds move rejected
    expect(inv.moveBagItem(helmBag.item.instanceId, 11, 0)).toBe(false);

    // Unequip sword back to bag
    const un = inv.unequipSlotToBag('mainHand');
    expect(un.ok).toBe(true);
    expect(inv.computeCharacterStats().isUnarmed).toBe(true);
  });
});

describe('Chest Loot, 2-Charge Dodge Roll, LMB Melee & Idle Fidgets', () => {
  it('opens starter chest into 7 ground drops and picks them up into inventory', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    expect(world.chest.isOpen).toBe(false);

    expect(world.openStarterChest(true)).toBe(true);
    expect(world.chest.isOpen).toBe(true);
    expect(world.groundDrops).toHaveLength(7);

    const firstDropId = world.groundDrops[0]!.dropId;
    const mat = world.pickupGroundDrop(firstDropId, true);
    expect(mat).toBe('wood');
    expect(world.groundDrops).toHaveLength(6);
    expect(world.inventory.getBagPlacements()).toHaveLength(1);
  });

  it('consumes 2 dodge charges sequentially, cancels active attack, and refills at 3.2s per charge', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    expect(world.player.dodgeCharges).toBe(2);

    // Start an attack first
    world.step({
      moveRight: 0,
      moveForward: 0,
      cameraAzimuthRad: Math.PI / 4,
      attackRequested: true,
    });
    expect(world.player.isAttacking).toBe(true);

    // Dodge cancels attack immediately and consumes 1st charge
    const fb1 = world.step({
      moveRight: 0,
      moveForward: 1,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(fb1.dodgeTriggered).toBe(true);
    expect(world.player.isAttacking).toBe(false);
    expect(world.player.isDodging).toBe(true);
    expect(world.player.dodgeCharges).toBe(1);

    // Advance past roll (0.42s) + post-dodge chain delay (0.10s) => 36 ticks (0.60s)
    for (let i = 0; i < 36; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.isDodging).toBe(false);

    // Spend 2nd charge -> 0 charges remaining
    const fb2 = world.step({
      moveRight: 1,
      moveForward: 0,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(fb2.dodgeTriggered).toBe(true);
    expect(world.player.dodgeCharges).toBe(0);

    // Wait 3.3s (198 ticks) -> 1st charge must be restored, 2nd still recharging
    for (let i = 0; i < 198; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.dodgeCharges).toBe(1);

    // Wait another 3.3s -> full 2/2 charges restored
    for (let i = 0; i < 198; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.dodgeCharges).toBe(2);
  });

  it('procs idle fidgets when standing still and cancels immediately on movement, plus damages training dummy with wooden sword', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));

    // Stand completely still for 9 seconds (540 ticks) -> should proc scratch_butt or inspect_hand
    let sawFidget = false;
    for (let i = 0; i < 540; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
      if (world.player.activeFidget !== 'none') {
        sawFidget = true;
        break;
      }
    }
    expect(sawFidget).toBe(true);

    // Press W -> fidget cancels on the very first tick
    world.step({ moveRight: 0, moveForward: 1, cameraAzimuthRad: Math.PI / 4 });
    expect(world.player.activeFidget).toBe('none');

    // Give & equip wooden sword, position near solo dummy (2.45, 1.45), swing toward it
    const added = world.inventory.addItemByDefId('wooden_sword');
    world.inventory.equipFromBag(added.item!.instanceId);

    const dummy = world.dummies[0]!;
    world.player.position = { x: dummy.x - 1.25, z: dummy.z };
    world.player.prevPosition = { ...world.player.position };

    let totalHits = 0;
    for (let i = 0; i < 45; i++) {
      const fb = world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: dummy.x, z: dummy.z },
        attackRequested: i === 0,
      });
      totalHits += fb.hits.length;
    }

    expect(totalHits).toBeGreaterThanOrEqual(1);
    expect(dummy.hp).toBeLessThan(dummy.maxHp);
  });
});
