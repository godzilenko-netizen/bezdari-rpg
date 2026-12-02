import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  computeArmorMitigationRatio,
  computeCooldownWithCdr,
  computeHitChanceRatio,
  computeManualCharacterSheet,
  createZeroBonuses,
  stepEvasionEntropy,
  UNARMED_WEAPON_TEMPLATE,
} from '../../src/core/combat/arpgManualStats';
import { sanitizeSettings } from '../../src/core/config/settings';
import { ACTIVE_SKILLS_BY_CLASS } from '../../src/core/skills/activeSkillsAndSockets';
import { buildConformingBandolierGeometry } from '../../src/render/actors/mobRigShared';
import { enforceRagdollAboveGround } from '../../src/render/actors/ragdollGroundClamp';
import { ArticulatedRagdoll } from '../../src/render/actors/ragdollPhysics';
import { LEVA_MONK_SKILL_TREE } from '../../src/core/skills/classSkillTree';
import { InventorySystem } from '../../src/core/inventory/inventorySystem';
import {
  ARMOR_BASE_CATALOG,
  ArmorBaseArchetypeId,
  ArmorVisualSlot,
} from '../../src/core/items/itemDefinitions';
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

  it('enforces PoE rarity limits (White=0 + explicit base defense, Blue=1..2 max, Yellow=3..6) and all 6 Crafting Stones', () => {
    const inv = new InventorySystem();

    // 1. Normal (white) iLvl 75 Chestplate has 0 affixes AND explicit PoE base Armor/Evasion/ES number!
    const gen = inv.generateTestItem('chest', 75, 'normal', true, 'str_armor');
    expect(gen.ok).toBe(true);
    expect(gen.placedIn).toBe('craft');
    const crafted = inv.getCraftSlotItem()!;
    expect(crafted.def.rarity).toBe('normal');
    expect(crafted.def.affixes.filter((a) => a.kind !== 'implicit')).toHaveLength(0);
    expect(crafted.def.defenseHeader?.effectiveArmor).toBeGreaterThan(100);

    // 2. Stone 1: Transmute (normal -> magic, strictly 1..2 mods max!)
    expect(inv.applyStoneToCraftSlot('transmute').ok).toBe(true);
    expect(crafted.def.rarity).toBe('magic');
    expect(crafted.def.affixes.length).toBeGreaterThanOrEqual(1);
    expect(crafted.def.affixes.length).toBeLessThanOrEqual(2);

    // Saturating a Magic item can bring it to 2 mods, and NEVER above 2!
    inv.applyStoneToCraftSlot('saturate');
    expect(crafted.def.affixes.length).toBe(2);
    expect(inv.applyStoneToCraftSlot('saturate').ok).toBe(false);
    expect(crafted.def.affixes.length).toBe(2);

    // 3. Stone 2: Augment Rare (magic -> rare, guaranteed >= 3 mods!)
    expect(inv.applyStoneToCraftSlot('augment_rare').ok).toBe(true);
    expect(crafted.def.rarity).toBe('rare');
    expect(crafted.def.affixes.length).toBeGreaterThanOrEqual(3);
    expect(crafted.def.affixes.length).toBeLessThanOrEqual(4);

    // 4. Stone 3: Saturate up to 6 affixes (3P + 3S) on Rare!
    while (crafted.def.affixes.length < 6) {
      expect(inv.applyStoneToCraftSlot('saturate').ok).toBe(true);
    }
    expect(crafted.def.affixes.length).toBe(6);

    // 5. Stone 4: Distort (removes 1 & adds 1 of same kind -> stays 6 affixes)
    expect(inv.applyStoneToCraftSlot('distort').ok).toBe(true);
    expect(crafted.def.affixes.length).toBe(6);

    // 6. Stone 6: Calibrate (re-rolls numerical values within tiers)
    expect(inv.applyStoneToCraftSlot('calibrate').ok).toBe(true);
    expect(crafted.def.affixes.length).toBe(6);

    // 7. Stone 5: Sever (removes 1 affix -> 5 affixes)
    expect(inv.applyStoneToCraftSlot('sever').ok).toBe(true);
    expect(crafted.def.affixes.length).toBe(5);

    // 8. Return to bag & delete via Disintegrator (bag also holds the 3 starter physical Skill/Support Gems)
    expect(inv.returnCraftSlotToBag().ok).toBe(true);
    expect(inv.getBagPlacements()).toHaveLength(4);
    expect(inv.deleteItemById(crafted.instanceId)).toBe(true);
    expect(inv.getBagPlacements()).toHaveLength(3);
  });

  it('configures Leva Jr Monk 30 starting stats (6/14/10), 3 build systems ([P]/[K]/[G]), Qi Spheres, and Active Skills', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    world.setAppearance('leva_junior');

    const baseMonk = world.inventory.computeManualSheet();
    expect(baseMonk.attributes).toEqual({ str: 6, dex: 14, int: 10 });
    expect(baseMonk.maxHp).toBe(118); // 100 + 6*3
    expect(baseMonk.evasion).toBe(48); // 20 + 14*2

    // Level up to 5 -> unlocks Passive & Active skill points!
    world.inventory.setCharacterLevel(5);
    world.syncVitalsWithEquipment();

    // Window 1 [P]: Allocate Small stems -> Notable Hollow Palm & Keystone Qi Flow!
    expect(world.inventory.allocateSkillNode('sm_nimble_hands')).toBe(true);
    expect(world.inventory.allocateSkillNode('sm_calm_mind')).toBe(true);
    expect(world.inventory.allocateSkillNode('hollow_palm')).toBe(true);
    expect(world.inventory.allocateSkillNode('qi_flow')).toBe(true);
    world.syncVitalsWithEquipment();

    const monkWithPassives = world.inventory.computeManualSheet();
    expect(monkWithPassives.skillMods.qiFlowEnabled).toBe(true);
    expect(monkWithPassives.skillMods.maxQiCharges).toBe(3);
    expect(monkWithPassives.critChancePct).toBeGreaterThanOrEqual(7.5);

    // Window 2 [K]: 6 PoE 2 Active Skill Gems across 4 Level Sectors per class
    expect(ACTIVE_SKILLS_BY_CLASS.leva_junior).toHaveLength(6);
    expect(ACTIVE_SKILLS_BY_CLASS.wanderer).toHaveLength(6);
    expect(LEVA_MONK_SKILL_TREE.nodes).toHaveLength(5);
    world.inventory.bindSkillToHotbar('RMB', null);
    expect(world.inventory.getHotbarBindings().RMB).toBeNull();
    world.inventory.bindSkillToHotbar('RMB', 'wind_palm_dash');
    expect(world.inventory.getHotbarBindings().RMB).toBe('wind_palm_dash');
    expect(sanitizeSettings({ display: { hudScale: 9 } }).display.hudScale).toBe(1.35);
    expect(sanitizeSettings({}).display.hudScale).toBe(1);

    // Window 3 [G]: Socket PoE 2 Support Gems into Wind Palm Dash & verify mana/damage scaling!
    const beforeSup = world.inventory.getComputedActiveSkill('wind_palm_dash')!;
    expect(world.inventory.socketSupportGem('wind_palm_dash', 0, 'sup_heavy_impact').ok).toBe(true);
    expect(world.inventory.socketSupportGem('wind_palm_dash', 1, 'sup_lightning_infusion').ok).toBe(
      true
    );
    const afterSup = world.inventory.getComputedActiveSkill('wind_palm_dash')!;
    expect(afterSup.finalManaCost).toBeGreaterThan(beforeSup.finalManaCost);
    expect(afterSup.totalDamageMultiplier).toBeGreaterThan(beforeSup.totalDamageMultiplier);

    // Execute RMB (Wind Palm Dash) into training dummy -> deals damage, generates Qi Sphere & Skill Burst!
    const dummy = world.dummies[0]!;
    world.player.position = { x: dummy.x - 1.5, z: dummy.z };
    world.player.prevPosition = { ...world.player.position };

    let sawBurst = false;
    for (let i = 0; i < 30; i++) {
      const fb = world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: dummy.x, z: dummy.z },
        requestedSkillSlot: i === 0 ? 'RMB' : undefined,
      });
      if (fb.skillBursts.length > 0) sawBurst = true;
    }
    expect(sawBurst).toBe(true);
    expect(world.player.qiCharges).toBeGreaterThanOrEqual(1);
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
    // Bag only holds the 2 starter physical Skill Gems (0 duplicate equipment items)
    expect(world.inventory.getBagPlacements().filter((p) => !p.item.def.skillGem)).toHaveLength(0);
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

  it('spawns Goblins, runs Goblin AI & player-vs-goblin kills, validates HudSettings, and uses authentic item flavor', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const g1 = world.spawnGoblin(1);
    expect(world.enemies).toHaveLength(1);
    expect(g1.name).toBe('Пещерный Гоблин');
    expect(g1.hp).toBeGreaterThan(40);

    // Move goblin right next to player and let player kill it
    g1.x = world.player.position.x + 1.0;
    g1.z = world.player.position.z;
    g1.hp = 1;
    let killed = false;
    for (let i = 0; i < 40; i++) {
      world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: g1.x, z: g1.z },
        attackRequested: i === 0,
      });
      if (g1.aiState === 'dead') {
        killed = true;
        break;
      }
    }
    expect(killed).toBe(true);
    expect(g1.hp).toBe(0);

    world.spawnGoblinPack(3);
    expect(world.enemies.filter((e) => e.aiState !== 'dead')).toHaveLength(3);
    world.clearEnemies();
    expect(world.enemies).toHaveLength(0);

    // HudSettings sanitization
    const s = sanitizeSettings({
      hud: {
        hudScale: 0.5,
        topEnemyBar: false,
        overheadEnemyBars: 'hover',
        enemyHoverHighlight: false,
      },
    });
    expect(s.hud.hudScale).toBe(0.65);
    expect(s.hud.topEnemyBar).toBe(false);
    expect(s.hud.overheadEnemyBars).toBe('hover');
    expect(s.hud.enemyHoverHighlight).toBe(false);

    // Authentic item flavor text (no meta references)
    const gen = world.inventory.generateTestItem('chest', 10, 'normal', false);
    expect(gen.item?.def.flavorText).not.toMatch(/Path of Exile|PoE|Diablo|Мануал/i);
  });

  it('triggers 4.0s Sprint Knockdown on ANY Goblin damage (original 9 dmg), tracks focus/variants, and ragdolls naturally without fixed pose snapping', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const goblin = world.spawnGoblin(1);
    // Original Level 1 Goblin damage preserved (7 + 1*2 = 9)
    expect(goblin.damage).toBe(9);

    // Position goblin right in melee range of player
    goblin.x = world.player.position.x + 1.1;
    goblin.z = world.player.position.z;
    goblin.attackCooldown = 0;

    // Sprint forward so isSprinting is true when goblin strikes -> ANY damage > 0 procs 4.0s knockdown!
    let knockedDown = false;
    for (let i = 0; i < 120; i++) {
      if (!world.player.stunRemainingSec) {
        goblin.x = world.player.position.x + 0.95;
        goblin.z = world.player.position.z;
      }
      const res = world.step({
        moveRight: 0,
        moveForward: 1,
        cameraAzimuthRad: Math.PI / 4,
        sprint: true,
      });
      if (res.playerHitsTaken.some((h) => h.knockedDown)) {
        knockedDown = true;
        break;
      }
    }
    expect(knockedDown).toBe(true);
    expect(goblin.hasTargetFocus).toBe(true);
    expect(world.player.stunRemainingSec).toBeGreaterThan(3.5);
    const kdView = world.getInterpolatedPlayer(1);
    expect(kdView.isKnockedDown).toBe(true);
    expect(kdView.knockdownProgress).toBeGreaterThanOrEqual(0);

    // Verify enemies keep stepping while player is knocked down (not frozen!)
    const prevCooldown = goblin.attackCooldown;
    for (let i = 0; i < 20; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(goblin.attackCooldown).not.toBe(prevCooldown);

    // Advance past 4.0s knockdown -> player stands back up
    for (let i = 0; i < 260; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.stunRemainingSec).toBe(0);
    expect(world.getInterpolatedPlayer(1).isKnockedDown).toBe(false);

    // Verify Goblin uses both attack variants (0 and 1) across repeated attacks
    const seenVariants = new Set<number>();
    for (let cycle = 0; cycle < 8; cycle++) {
      goblin.x = world.player.position.x + 1.0;
      goblin.z = world.player.position.z;
      goblin.attackCooldown = 0;
      goblin.aiState = 'idle';
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
      if ((goblin.aiState as string) === 'windup') {
        seenVariants.add(goblin.attackVariant);
      }
    }
    expect(seenVariants.size).toBe(2);

    // Verify ArticulatedRagdoll settles into distinct non-identical resting poses across different seeds
    const rA = new ArticulatedRagdoll();
    const rB = new ArticulatedRagdoll();
    rA.trigger(0.4, -0.9, 4.1, 101.3, 0.72);
    rB.trigger(-0.7, 0.6, 4.3, 987.7, 0.72);
    for (let i = 0; i < 90; i++) {
      rA.step(1 / 60, 0.2);
      rB.step(1 / 60, 0.2);
    }
    const poseDiff =
      Math.abs(rA.rotY - rB.rotY) +
      Math.abs(rA.joints.armL.rx - rB.joints.armL.rx) +
      Math.abs(rA.joints.legR.rx - rB.joints.legR.rx);
    expect(poseDiff).toBeGreaterThan(0.5);

    // Now test Hero Death & Respawn: reduce player HP to 1 and let Goblin finish the hero
    world.player.hp = 1;
    world.player.energyShield = 0;
    goblin.x = world.player.position.x + 0.9;
    goblin.z = world.player.position.z;
    goblin.attackCooldown = 0;
    goblin.aiState = 'idle';

    let killedPlayer = false;
    for (let i = 0; i < 120; i++) {
      const res = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
      if (res.playerHitsTaken.some((h) => h.killedPlayer)) {
        killedPlayer = true;
        break;
      }
    }
    expect(killedPlayer).toBe(true);
    expect(world.player.isDead).toBe(true);
    expect(world.player.hp).toBe(0);
    expect(world.player.killedByName).toBe('Пещерный Гоблин');

    // Step a bit while dead -> deathTimer advances & HP stays at 0 (no regen while dead!)
    for (let i = 0; i < 30; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.getInterpolatedPlayer(1).isDead).toBe(true);
    expect(world.player.hp).toBe(0);
    expect(world.getInterpolatedPlayer(1).deathTimer).toBeGreaterThan(0.3);

    // Respawn -> full HP, alive, at Sanctuary center, goblin pushed away
    world.respawnPlayer();
    expect(world.player.isDead).toBe(false);
    expect(world.player.hp).toBe(world.player.maxHp);
    expect(world.player.position.x).toBeCloseTo(0, 2);
    expect(world.player.position.z).toBeCloseTo(3.2, 2);
    const distAfterRespawn = Math.hypot(
      goblin.x - world.player.position.x,
      goblin.z - world.player.position.z
    );
    expect(distAfterRespawn).toBeGreaterThanOrEqual(5.8);
  });

  it('spawns Skeleton Archers that shoot flying arrows, supports Summoning Altar [F], and clamps ragdoll limbs above y=0', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));

    // 1. Summoning Altar station [F] interaction
    world.player.position.x = world.summoningAltar.x - 1.2;
    world.player.position.z = world.summoningAltar.z;
    expect(world.requestInteractStation('summon')).toBe('opened');
    expect(world.getActiveOpenStation()).toBe('summon');
    expect(world.requestInteractStation('summon')).toBe('closed');

    // 2. Skeleton Archer spawns, aims, and fires an EnemyProjectile arrow!
    world.player.position.x = 0;
    world.player.position.z = 3.2;
    const archer = world.spawnSkeletonArcher(1);
    expect(archer.kind).toBe('skeleton_archer');
    expect(archer.name).toBe('Скелет-Лучник');
    archer.x = 0;
    archer.z = -2.2; // 5.4m away -> inside bow range (3.6..7.8m)
    archer.attackCooldown = 0;

    let arrowFired = false;
    for (let i = 0; i < 80; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
      if (world.projectiles.length > 0) {
        arrowFired = true;
        break;
      }
    }
    expect(arrowFired).toBe(true);
    expect(world.projectiles[0]!.ownerName).toBe('Скелет-Лучник');

    // Let arrow fly into 1-HP player -> kills hero with killer name "Скелет-Лучник"
    world.player.hp = 1;
    world.player.energyShield = 0;
    let arrowKilled = false;
    for (let i = 0; i < 90; i++) {
      const res = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
      if (res.playerHitsTaken.some((h) => h.killedPlayer)) {
        arrowKilled = true;
        break;
      }
    }
    expect(arrowKilled).toBe(true);
    expect(world.player.killedByName).toBe('Скелет-Лучник');

    // 3. Verify enforceRagdollAboveGround lifts sunken hand/limb strictly above y = 0!
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.15, 0);
    const shoulder = new THREE.Group();
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    const elbowM = new THREE.Object3D();
    const handM = new THREE.Object3D();
    handM.position.set(0, -0.35, 0); // starts deep underground at y = -0.50!
    elbow.add(elbowM, handM);
    shoulder.add(elbow);
    pivot.add(shoulder);
    root.add(pivot);

    const minY = enforceRagdollAboveGround(
      root,
      pivot,
      1,
      [elbowM, handM],
      [{ shoulder, elbow, handMarker: handM, elbowMarker: elbowM }],
      0.035
    );
    expect(minY).toBeGreaterThanOrEqual(0.034);

    // 4. Verify ArticulatedRagdoll sleeps (isSettled === true) after resting on floor -> 0ms CPU!
    const sleepRag = new ArticulatedRagdoll();
    sleepRag.trigger(0.3, -0.9, 3.8, 42.7, 0.7);
    for (let i = 0; i < 180; i++) {
      sleepRag.step(1 / 60, 0.2);
    }
    expect(sleepRag.isSettled).toBe(true);

    // 5. Verify CombatHitFeedback emits targetKind & isKill for Goblin (blood/pool) vs Skeleton (bones)
    const w2 = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const g = w2.spawnGoblin(1);
    g.x = w2.player.position.x + 0.9;
    g.z = w2.player.position.z;
    g.hp = 1;
    let gobHitKind = '';
    let gobKill = false;
    for (let i = 0; i < 40; i++) {
      const r = w2.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: g.x, z: g.z },
        attackRequested: i === 0,
      });
      const hit = r.hits.find((h) => h.dummyId === g.id);
      if (hit) {
        gobHitKind = hit.targetKind;
        gobKill = hit.isKill;
        break;
      }
    }
    expect(gobHitKind).toBe('goblin');
    expect(gobKill).toBe(true);

    // 6. Verify 360° conforming Goblin bandolier geometry is valid, closed & NaN-free
    const strapGeo = buildConformingBandolierGeometry({
      rBot: 0.155,
      rTop: 0.205,
      height: 0.42,
      yMin: 0.075,
      yMax: 0.365,
      strapHalfWidth: 0.032,
      thickness: 0.015,
      shoulderAngleRad: -Math.PI * 0.48,
      segments: 24,
    });
    const posAttr = strapGeo.getAttribute('position');
    expect(posAttr.count).toBeGreaterThan(200);
    for (let i = 0; i < posAttr.count; i++) {
      expect(Number.isFinite(posAttr.getX(i))).toBe(true);
      expect(Number.isFinite(posAttr.getY(i))).toBe(true);
      expect(Number.isFinite(posAttr.getZ(i))).toBe(true);
    }
    strapGeo.dispose();
  });

  it('provides all 24 Tier 5 bases (6 archetypes x 4 visual slots), reserves STR T4 at iLvl 17+, hides belt visually, and supports per-slot mix-and-match', () => {
    const t5Bases = ARMOR_BASE_CATALOG.filter((e) => e.tier === 5);
    const t4Bases = ARMOR_BASE_CATALOG.filter((e) => e.tier === 4);
    expect(t5Bases).toHaveLength(24);
    expect(t4Bases).toHaveLength(4);

    const inv = new InventorySystem();
    const archetypes: ArmorBaseArchetypeId[] = [
      'str_armor',
      'dex_evasion',
      'int_es',
      'str_dex_hybrid',
      'dex_int_monk',
      'str_int_hybrid',
    ];
    const slots: ArmorVisualSlot[] = ['helm', 'chest', 'gloves', 'boots'];
    const seenVisualIds = new Set<string>();

    for (const arch of archetypes) {
      for (const slot of slots) {
        inv.clearBackpack();
        const gen = inv.generateTestItem(slot, 5, 'normal', false, arch);
        expect(gen.ok).toBe(true);
        const def = gen.item!.def;
        expect(def.armorTier).toBe(5);
        expect(def.visualArmorId).toMatch(/^t5_/);
        expect(def.name.length).toBeGreaterThan(4);
        expect(def.flavorText.length).toBeGreaterThan(10);
        seenVisualIds.add(def.visualArmorId!);

        // Verify hybrid defense headers
        if (arch === 'str_dex_hybrid') {
          expect(def.defenseHeader?.baseArmor).toBeGreaterThan(0);
          expect(def.defenseHeader?.baseEvasion).toBeGreaterThan(0);
        } else if (arch === 'str_int_hybrid') {
          expect(def.defenseHeader?.baseArmor).toBeGreaterThan(0);
          expect(def.defenseHeader?.baseEnergyShield).toBeGreaterThan(0);
        }
      }
    }
    expect(seenVisualIds.size).toBe(6);

    // Reserved STR T4 set at iLvl 20
    inv.clearBackpack();
    const t4Chest = inv.generateTestItem('chest', 20, 'normal', false, 'str_armor');
    expect(t4Chest.item?.def.armorTier).toBe(4);
    expect(t4Chest.item?.def.visualArmorId).toBe('t4_str');

    // Belt has no visual lantern & never activates belt visuals
    inv.clearBackpack();
    const beltGen = inv.generateTestItem('belt', 5, 'normal', false);
    expect(beltGen.ok).toBe(true);
    inv.equipFromBag(beltGen.item!.instanceId);
    expect(inv.getVisualEquipment().hasBeltLantern).toBe(false);
    expect(inv.getVisualEquipment().hasChest).toBe(false);

    // Mix-and-match across all 4 visual slots
    inv.clearBackpack();
    const h = inv.generateTestItem('helm', 5, 'normal', false, 'int_es').item!;
    const c = inv.generateTestItem('chest', 5, 'normal', false, 'str_armor').item!;
    const g = inv.generateTestItem('gloves', 5, 'normal', false, 'dex_evasion').item!;
    const b = inv.generateTestItem('boots', 20, 'normal', false, 'str_armor').item!;
    inv.equipFromBag(h.instanceId);
    inv.equipFromBag(c.instanceId);
    inv.equipFromBag(g.instanceId);
    inv.equipFromBag(b.instanceId);
    const vis = inv.getVisualEquipment();
    expect(vis.helmVisual).toBe('t5_int');
    expect(vis.chestVisual).toBe('t5_str');
    expect(vis.glovesVisual).toBe('t5_dex');
    expect(vis.bootsVisual).toBe('t4_str');
  });

  it('auto-equips 2 starter Small Flasks (T5), supports 5 size tiers by iLvl, unequip/re-equip, HoT/MoT drinking, kill-charge refills & generator flasks', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const inv = world.inventory;

    // 1. Starter Small T5 flasks auto-equipped at full charges (4/4)
    const lifeFlask = inv.getEquipped('flaskLife');
    const manaFlask = inv.getEquipped('flaskMana');
    expect(lifeFlask?.defId).toBe('starter_life_flask');
    expect(manaFlask?.defId).toBe('starter_mana_flask');
    expect(lifeFlask?.def.name).toBe('Малый флакон жизни');
    expect(manaFlask?.def.name).toBe('Малый флакон маны');
    const hud0 = world.getFlaskHudState();
    expect(hud0.life.equipped).toBe(true);
    expect(hud0.life.tier).toBe(5);
    expect(hud0.life.charges).toBe(4);
    expect(hud0.mana.charges).toBe(4);

    // 2. Drinking life & mana flasks consumes 1 charge and smoothly restores HP & MP over world.step()
    world.player.hp = 40;
    world.player.mana = 10;
    expect(world.useFlask('flaskLife').ok).toBe(true);
    expect(world.useFlask('flaskMana').ok).toBe(true);
    const hudAfterDrink = world.getFlaskHudState();
    expect(hudAfterDrink.life.charges).toBe(3);
    expect(hudAfterDrink.mana.charges).toBe(3);
    expect(hudAfterDrink.life.activeRatio).toBeGreaterThan(0.5);

    for (let i = 0; i < 190; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    expect(world.player.hp).toBeGreaterThan(110);
    expect(world.player.mana).toBeGreaterThan(50);

    // 3. Killing an enemy refills +1 charge to both flasks
    const g = world.spawnGoblin(1);
    g.x = world.player.position.x + 1.0;
    g.z = world.player.position.z;
    g.hp = 1;
    for (let i = 0; i < 40; i++) {
      world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: g.x, z: g.z },
        attackRequested: i === 0,
      });
      if (g.aiState === 'dead') break;
    }
    expect(g.aiState).toBe('dead');
    expect(world.getFlaskHudState().life.charges).toBe(4);
    expect(world.getFlaskHudState().mana.charges).toBe(4);

    // 4. Unequip flask -> useFlask returns ok:false; re-equip from bag restores slot
    expect(inv.unequipSlotToBag('flaskLife').ok).toBe(true);
    expect(inv.getEquipped('flaskLife')).toBeNull();
    expect(world.useFlask('flaskLife').ok).toBe(false);
    expect(inv.equipFromBag(lifeFlask!.instanceId).ok).toBe(true);
    expect(inv.getEquipped('flaskLife')?.instanceId).toBe(lifeFlask!.instanceId);

    // 5. Generator scales all 5 flask sizes by zone iLvl (T5 Small -> T1 Sacred)
    inv.clearBackpack();
    const t5 = inv.generateTestItem('flaskLife', 5, 'normal', false).item!;
    const t4 = inv.generateTestItem('flaskLife', 22, 'normal', false).item!;
    const t3 = inv.generateTestItem('flaskLife', 38, 'normal', false).item!;
    const t2 = inv.generateTestItem('flaskMana', 54, 'magic', false).item!;
    const t1 = inv.generateTestItem('flaskLife', 75, 'magic', false).item!;
    expect(t5.def.flask?.tier).toBe(5);
    expect(t4.def.flask?.tier).toBe(4);
    expect(t3.def.flask?.tier).toBe(3);
    expect(t2.def.flask?.tier).toBe(2);
    expect(t1.def.flask?.tier).toBe(1);
    expect(t1.def.flask!.recoverAmount).toBeGreaterThan(t3.def.flask!.recoverAmount);
    expect(t3.def.flask!.recoverAmount).toBeGreaterThan(t5.def.flask!.recoverAmount);
  });

  it('supports PoE 2 weapon roster (8 main-hand + 3 off-hand), strict 2H/Quiver rules, and Bow/Arcane Bolt player projectiles', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const inv = world.inventory;

    // 1. Equip 1H Mace + Shield -> both equipped, offHand NOT locked
    const mace = inv.generateTestItem('main_mace', 10, 'normal', false).item!;
    const shield = inv.generateTestItem('off_shield', 10, 'normal', false).item!;
    expect(inv.equipFromBag(mace.instanceId).ok).toBe(true);
    expect(inv.equipFromBag(shield.instanceId).ok).toBe(true);
    expect(inv.getVisualEquipment().mainHandVisual).toBe('mace');
    expect(inv.getVisualEquipment().offHandVisual).toBe('shield');
    expect(inv.isOffHandLockedByTwoHanded()).toBe(false);

    // 2. Equip 2H Greathammer -> auto-unequips Shield & locks offHand (2H)
    const hammer = inv.generateTestItem('main_greathammer', 10, 'normal', false).item!;
    expect(inv.equipFromBag(hammer.instanceId).ok).toBe(true);
    expect(inv.getEquipped('offHand')).toBeNull();
    expect(inv.isOffHandLockedByTwoHanded()).toBe(true);
    expect(inv.getVisualEquipment().mainHandVisual).toBe('greathammer');

    // 3. Equip Focus (INT offHand) -> auto-unequips 2H Greathammer!
    const focus = inv.generateTestItem('off_focus', 10, 'normal', false).item!;
    expect(inv.equipFromBag(focus.instanceId).ok).toBe(true);
    expect(inv.getEquipped('mainHand')).toBeNull();
    expect(inv.getVisualEquipment().offHandVisual).toBe('focus');

    // 4. Equip 1H Wand alongside Focus -> both coexist!
    const wand = inv.generateTestItem('main_wand', 10, 'normal', false).item!;
    expect(inv.equipFromBag(wand.instanceId).ok).toBe(true);
    expect(inv.getVisualEquipment().mainHandVisual).toBe('wand');
    expect(inv.getVisualEquipment().offHandVisual).toBe('focus');

    // 5. Equip 2H Bow -> unequips Focus, does NOT lock offHand, and allows Quiver!
    const bow = inv.generateTestItem('main_bow', 10, 'normal', false).item!;
    const quiver = inv.generateTestItem('off_quiver', 10, 'normal', false).item!;
    expect(inv.equipFromBag(bow.instanceId).ok).toBe(true);
    expect(inv.getEquipped('offHand')).toBeNull();
    expect(inv.isOffHandLockedByTwoHanded()).toBe(false);
    expect(inv.equipFromBag(quiver.instanceId).ok).toBe(true);
    expect(inv.getVisualEquipment().mainHandVisual).toBe('bow');
    expect(inv.getVisualEquipment().offHandVisual).toBe('quiver');

    // 6. Bow fires physical 3D arrow projectile and kills distant Goblin in open line of fire!
    world.setEnemiesAggressive(false);
    const g1 = world.spawnGoblin(1);
    g1.x = world.player.position.x;
    g1.z = world.player.position.z + 4.2;
    g1.hp = 1;
    let sawPlayerArrow = false;
    for (let i = 0; i < 65; i++) {
      world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: g1.x, z: g1.z },
        attackRequested: i === 0,
      });
      if (world.playerProjectiles.some((pr) => pr.kind === 'bow_arrow')) sawPlayerArrow = true;
      if (g1.aiState === 'dead') break;
    }
    expect(sawPlayerArrow).toBe(true);
    expect(g1.aiState).toBe('dead');

    // 7. Equip 2H Mage Staff -> auto-unequips Quiver & fires arcane_bolt hitting distant Goblin!
    inv.clearBackpack();
    const staff = inv.generateTestItem('main_mage_staff', 12, 'magic', false).item!;
    expect(inv.equipFromBag(staff.instanceId).ok).toBe(true);
    expect(inv.getEquipped('offHand')).toBeNull();
    expect(inv.getVisualEquipment().mainHandVisual).toBe('staff');
    expect(inv.isOffHandLockedByTwoHanded()).toBe(true);

    // Wait out cooldown and shoot arcane bolt
    for (let i = 0; i < 40; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: Math.PI / 4 });
    }
    const g2 = world.spawnGoblin(1);
    g2.x = world.player.position.x;
    g2.z = world.player.position.z + 5.0;
    g2.hp = 1;
    let sawArcaneBolt = false;
    for (let i = 0; i < 65; i++) {
      world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
        aimWorldPoint: { x: g2.x, z: g2.z },
        attackRequested: i === 0,
      });
      if (world.playerProjectiles.some((pr) => pr.kind === 'arcane_bolt')) sawArcaneBolt = true;
      if (g2.aiState === 'dead') break;
    }
    expect(sawArcaneBolt).toBe(true);
    expect(g2.aiState).toBe('dead');
  });

  it('scales all 8 weapon classes and 3 off-hand types across 5 distinct tiers (T5 -> T1) with visual tier propagation', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('WARN'));
    const inv = world.inventory;
    const tierIlvls = [1, 20, 36, 52, 70] as const;
    const expectedTiers = [5, 4, 3, 2, 1] as const;

    const mainPresets = [
      'main_sword',
      'main_mace',
      'main_greathammer',
      'main_dagger',
      'main_staff',
      'main_bow',
      'main_wand',
      'main_mage_staff',
    ] as const;

    for (const preset of mainPresets) {
      const seenNames = new Set<string>();
      let prevDmg = 0;
      for (let i = 0; i < tierIlvls.length; i++) {
        inv.clearBackpack();
        const gen = inv.generateTestItem(preset, tierIlvls[i]!, 'normal', false);
        expect(gen.ok).toBe(true);
        const def = gen.item!.def;
        expect(def.weaponTier).toBe(expectedTiers[i]);
        expect(seenNames.has(def.name)).toBe(false);
        seenNames.add(def.name);
        expect(def.weapon!.baseDamage).toBeGreaterThan(prevDmg);
        prevDmg = def.weapon!.baseDamage;
      }
      expect(seenNames.size).toBe(5);
    }

    const offPresets = ['off_shield', 'off_focus', 'off_quiver'] as const;
    for (const preset of offPresets) {
      const seenNames = new Set<string>();
      let prevMetric = 0;
      for (let i = 0; i < tierIlvls.length; i++) {
        inv.clearBackpack();
        const gen = inv.generateTestItem(preset, tierIlvls[i]!, 'normal', false, 'str_armor');
        expect(gen.ok).toBe(true);
        const def = gen.item!.def;
        expect(def.offHandTier).toBe(expectedTiers[i]);
        expect(seenNames.has(def.name)).toBe(false);
        seenNames.add(def.name);
        const metric =
          preset === 'off_shield'
            ? (def.defenseHeader?.baseBlockChancePct ?? 0)
            : preset === 'off_focus'
              ? (def.defenseHeader?.baseEnergyShield ?? 0)
              : (def.affixes[0]?.label ? Number.parseInt(def.affixes[0].label.replace(/\D+/g, ''), 10) : 0);
        expect(metric).toBeGreaterThan(prevMetric);
        prevMetric = metric;
      }
      expect(seenNames.size).toBe(5);
    }

    // Equip T1 Sword + T1 Shield -> visual equipment reports mainHandTier === 1 and offHandTier === 1
    inv.clearBackpack();
    const t1Sword = inv.generateTestItem('main_sword', 75, 'normal', false).item!;
    const t1Shield = inv.generateTestItem('off_shield', 75, 'normal', false, 'str_armor').item!;
    expect(inv.equipFromBag(t1Sword.instanceId).ok).toBe(true);
    expect(inv.equipFromBag(t1Shield.instanceId).ok).toBe(true);
    expect(inv.getVisualEquipment().mainHandTier).toBe(1);
    expect(inv.getVisualEquipment().offHandTier).toBe(1);
  });
});
