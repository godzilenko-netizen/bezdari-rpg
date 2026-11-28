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
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { PolygonWorld } from '../../src/core/world/polygonWorld';

describe('ARPG Combat Manual Math, Level Progression & 6 Crafting Stones', () => {
  it('computes Level 1 baseline stats (10/10/10), scales level up (1->11), Armor/Evasion curves, Entropy, and 75% Resistance caps', () => {
    const inv = new InventorySystem();
    const base = inv.computeManualSheet();

    expect(base.level).toBe(1);
    expect(base.attributes).toEqual({ str: 10, dex: 10, int: 10 });
    expect(base.maxHp).toBe(130); // 100 + 10*3
    expect(base.maxMana).toBe(60); // 50 + 10*1
    expect(base.accuracy).toBe(120); // 100 + 10*2
    expect(base.evasion).toBe(40); // 20 + 10*2

    // Level progression (+10 levels -> Level 11: +40 HP, +10 MP, +120 Accuracy, +30 unallocated points)
    inv.addLevels(10);
    const lvl11 = inv.computeManualSheet();
    expect(lvl11.level).toBe(11);
    expect(lvl11.maxHp).toBe(170);
    expect(lvl11.maxMana).toBe(70);
    expect(lvl11.accuracy).toBe(240);
    expect(lvl11.unallocatedPoints).toBe(33);

    inv.setCharacterLevel(1);
    expect(inv.computeManualSheet().level).toBe(1);
    expect(inv.computeManualSheet().maxHp).toBe(130);

    // Armor formula: Armor / (Armor + 500), capped at 90%
    expect(computeArmorMitigationRatio(500)).toBeCloseTo(0.5, 5);
    expect(computeArmorMitigationRatio(50000)).toBeCloseTo(0.9, 5);

    // Evasion Hit Chance & Deterministic Entropy (0..99)
    expect(computeHitChanceRatio(110, 200)).toBeCloseTo(0.5, 5);
    const e1 = stepEvasionEntropy(20, 110, 200);
    expect(e1.hit).toBe(false);
    expect(e1.nextEntropy).toBeCloseTo(70, 5);
    const e2 = stepEvasionEntropy(e1.nextEntropy, 110, 200);
    expect(e2.hit).toBe(true);
    expect(e2.nextEntropy).toBeCloseTo(20, 5);

    expect(computeCooldownWithCdr(4.0, 25)).toBeCloseTo(3.2, 5);

    // Holy fixed 80% +- 0% variance & 75% resistance caps
    const bonuses = createZeroBonuses();
    bonuses.addedFlatDamage.holy = 50;
    bonuses.resistances.fire = 110;
    const customSheet = computeManualCharacterSheet(
      1,
      { str: 10, dex: 10, int: 10 },
      0,
      bonuses,
      UNARMED_WEAPON_TEMPLATE
    );
    expect(customSheet.channelRanges.holy.min).toBeCloseTo(
      customSheet.channelRanges.holy.max,
      6
    );
    expect(customSheet.resistances.fire.current).toBe(75);
  });

  it('generates procedural items per slot, applies all 6 infinite Crafting Stones, and deletes items cleanly', () => {
    const inv = new InventorySystem();

    // 1. Generate a Normal (white) iLvl 75 Chestplate directly into the Crafting Altar Slot
    const gen = inv.generateTestItem('chest', 75, 'normal', true);
    expect(gen.ok).toBe(true);
    expect(gen.placedIn).toBe('craft');
    const crafted = inv.getCraftSlotItem()!;
    expect(crafted.def.rarity).toBe('normal');
    expect(crafted.def.affixes.filter((a) => a.kind !== 'implicit')).toHaveLength(0);

    // 2. Stone 1: Transmute (normal -> magic, 1..2 prefixes)
    expect(inv.applyStoneToCraftSlot('transmute').ok).toBe(true);
    expect(crafted.def.rarity).toBe('magic');
    expect(crafted.def.affixes.length).toBeGreaterThanOrEqual(1);

    // 3. Stone 2: Augment Rare (magic -> rare, 2 prefixes + 1 suffix)
    expect(inv.applyStoneToCraftSlot('augment_rare').ok).toBe(true);
    expect(crafted.def.rarity).toBe('rare');
    expect(crafted.def.affixes.length).toBe(3);

    // 4. Stone 3: Saturate (+1 affix -> 4 affixes)
    expect(inv.applyStoneToCraftSlot('saturate').ok).toBe(true);
    expect(crafted.def.affixes.length).toBe(4);

    // 5. Stone 4: Distort (removes 1 & adds 1 of same kind -> stays 4 affixes)
    expect(inv.applyStoneToCraftSlot('distort').ok).toBe(true);
    expect(crafted.def.affixes.length).toBe(4);

    // 6. Stone 6: Calibrate (re-rolls numerical values within tiers)
    expect(inv.applyStoneToCraftSlot('calibrate').ok).toBe(true);
    expect(crafted.def.affixes.length).toBe(4);

    // 7. Stone 5: Sever (removes 1 affix -> 3 affixes)
    expect(inv.applyStoneToCraftSlot('sever').ok).toBe(true);
    expect(crafted.def.affixes.length).toBe(3);

    // 8. Return to bag & delete via Disintegrator
    expect(inv.returnCraftSlotToBag().ok).toBe(true);
    expect(inv.getBagPlacements()).toHaveLength(1);
    expect(inv.deleteItemById(crafted.instanceId)).toBe(true);
    expect(inv.getBagPlacements()).toHaveLength(0);
  });
});

describe('Empty Starter Chest, Zero-Dup Quick Equip, Mirror Appearance & Combat Rules', () => {
  it('starts with an empty chest (0 starter items), switches appearance to Leva Jr, and equips test set with 0 duplicates', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));

    // Starter chest MUST be completely empty per owner's request!
    expect(world.chest.grid.getPlacements()).toHaveLength(0);
    expect(world.player.appearanceId).toBe('wanderer');

    // Switch at Mirror to "Лёва младший" (Monk)
    expect(world.toggleAppearance()).toBe('leva_junior');
    expect(world.getInterpolatedPlayer(1).appearanceId).toBe('leva_junior');

    // Quick-equip called 3 times -> 0 duplicates in bag or chest!
    world.inventory.equipStarterSetWithoutDuplicates(world.chest.grid);
    world.inventory.equipStarterSetWithoutDuplicates(world.chest.grid);
    world.inventory.equipStarterSetWithoutDuplicates(world.chest.grid);
    expect(world.inventory.getBagPlacements()).toHaveLength(0);
    expect(world.chest.grid.getPlacements()).toHaveLength(0);
  });

  it('opens Crafting Table / Chest in range and auto-closes when walking away', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    world.player.position = { x: world.craftingTable.x, z: world.craftingTable.z + 1.2 };
    world.player.prevPosition = { ...world.player.position };

    expect(world.requestInteractStation('craft')).toBe('opened');
    expect(world.craftingTable.isOpen).toBe(true);

    let closed = false;
    for (let i = 0; i < 140; i++) {
      const fb = world.step({
        moveRight: 1,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
      });
      if (fb.stationClosed === 'craft') {
        closed = true;
        break;
      }
    }
    expect(closed).toBe(true);
    expect(world.craftingTable.isOpen).toBe(false);
  });

  it('enforces Manual Section 5 Sprint & Cancel Window (blocks Wind-up cancel, allows Recovery cancel)', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const added = world.inventory.addItemByDefId('wooden_sword');
    world.inventory.equipFromBag(added.item!.instanceId);

    const dummy = world.dummies[0]!;
    world.player.position = { x: dummy.x - 1.25, z: dummy.z };
    world.player.prevPosition = { ...world.player.position };

    world.step({
      moveRight: 0,
      moveForward: 0,
      cameraAzimuthRad: Math.PI / 4,
      aimWorldPoint: { x: dummy.x, z: dummy.z },
      attackRequested: true,
    });
    expect(world.player.isAttacking).toBe(true);

    // Wind-up (<40%) -> Dodge blocked!
    world.step({
      moveRight: 0,
      moveForward: -1,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(world.player.isDodging).toBe(false);
    expect(world.player.dodgeCharges).toBe(2);

    // Advance past Hit Frame (>=40%) -> enters Recovery
    for (let i = 0; i < 24; i++) {
      world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: dummy.x, z: dummy.z },
      });
    }
    expect(world.player.attackImpactApplied).toBe(true);

    // Recovery -> Dodge cancels immediately!
    world.step({
      moveRight: 0,
      moveForward: -1,
      cameraAzimuthRad: Math.PI / 4,
      dodgeRequested: true,
    });
    expect(world.player.isDodging).toBe(true);
    expect(world.player.isAttacking).toBe(false);
  });
});
