import { describe, expect, it } from 'vitest';
import {
  applyHitAilment,
  createEmptyAilmentState,
  getActiveAilmentBadges,
  getActiveBuildupOrbs,
  tickAilmentState,
} from '../../src/core/combat/ailmentSystem';
import { ITEM_DEFINITIONS } from '../../src/core/items/itemDefinitions';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { SeededRandom } from '../../src/core/math/random';
import {
  getSaveSummary,
  hydrateWorldSave,
  serializeWorldSave,
} from '../../src/core/persistence/saveSystem';
import {
  ACTIVE_SKILLS_BY_CLASS,
  MAX_SKILL_GEM_LEVEL,
  SKILL_GEM_CIRCLES,
  SUPPORT_GEM_DEFINITIONS,
  SUPPORT_GEM_TIERS,
} from '../../src/core/skills/activeSkillsAndSockets';
import {
  PolygonWorld,
  computeDroppedSkillGemLevel,
  computeXpForNextLevel,
  resolveGroundLootVisualKey,
} from '../../src/core/world/polygonWorld';

describe('Status Effects / Ailments & Elite Buildup Orbs', () => {
  it('fills Elite Buildup Orbs 0 -> 100% and procs ailment cleanly upon reaching 100%', () => {
    const state = createEmptyAilmentState();
    const rng = new SeededRandom(12345);

    const first = applyHitAilment(state, {
      ailment: 'ignite',
      baseHitDamage: 60,
      dealtDamage: 40,
      targetMaxHp: 400,
      targetMaxEs: 0,
      targetTier: 'rare',
      isCrit: false,
      chancePct: 75,
      statusEfficiencyPct: 10,
      useBuildupOrbs: true,
      rng,
    });

    expect(first.applied).toBe(true);
    expect(first.procced).toBe(false);
    expect(first.buildupAfter).toBeGreaterThan(0);
    expect(first.buildupAfter).toBeLessThan(100);
    expect(getActiveBuildupOrbs(state).some((o) => o.type === 'ignite')).toBe(true);

    // Keep hitting until proc triggers
    let procced = false;
    for (let i = 0; i < 6 && !procced; i++) {
      const res = applyHitAilment(state, {
        ailment: 'ignite',
        baseHitDamage: 60,
        dealtDamage: 60,
        targetMaxHp: 400,
        targetMaxEs: 0,
        targetTier: 'rare',
        isCrit: true,
        chancePct: 75,
        statusEfficiencyPct: 10,
        useBuildupOrbs: true,
        rng,
      });
      if (res.procced) procced = true;
    }

    expect(procced).toBe(true);
    expect(state.buildup.ignite).toBe(0);
    expect(state.ignite).not.toBeNull();
    expect(getActiveAilmentBadges(state).some((b) => b.type === 'ignite')).toBe(true);
  });

  it('applies Bleed moving +50% bonus and routes Bleed & Poison into esBypassDamage (bypassing ES)', () => {
    const state = createEmptyAilmentState();
    applyHitAilment(state, {
      ailment: 'bleed',
      baseHitDamage: 100,
      dealtDamage: 100,
      targetMaxHp: 300,
      targetMaxEs: 100,
      targetTier: 'player',
      isCrit: false,
      chancePct: 100,
      statusEfficiencyPct: 0,
      useBuildupOrbs: false,
    });
    applyHitAilment(state, {
      ailment: 'poison',
      baseHitDamage: 100,
      dealtDamage: 100,
      targetMaxHp: 300,
      targetMaxEs: 100,
      targetTier: 'player',
      isCrit: false,
      chancePct: 100,
      statusEfficiencyPct: 0,
      useBuildupOrbs: false,
    });

    const stillTick = tickAilmentState(state, 1.0, false, { chaos: 0 });
    expect(stillTick.bleedDot).toBeCloseTo(12, 1);
    expect(stillTick.poisonDot).toBeCloseTo(8, 1);
    expect(stillTick.esBypassDamage).toBeCloseTo(20, 1);

    const movingTick = tickAilmentState(state, 1.0, true, { chaos: 0 });
    expect(movingTick.bleedDot).toBeCloseTo(18, 1); // +50% while moving!
    expect(movingTick.esBypassDamage).toBeCloseTo(26, 1);
  });

  it('never inflicts Bleed or elemental ailments from basic weapon attacks; only explicit ailment abilities apply them', () => {
    const world = new PolygonWorld(909, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('wanderer', false);
    world.inventory.equipItemInstance(
      {
        instanceId: 'test_rusty_sword',
        defId: 'rusty_prologue_sword',
        def: ITEM_DEFINITIONS['rusty_prologue_sword']!,
      },
      'mainHand'
    );
    world.syncVitalsWithEquipment(true);

    const zmb = world.enemies.find((e) => e.kind === 'zombie_basic')!;
    expect(zmb).toBeDefined();
    zmb.maxHp = 5000;
    zmb.hp = 5000;
    world.player.position = { x: zmb.x, z: zmb.z - 1.25 };

    // Strike 15 times with the sword (keeping hero within melee range & alive) -> ZERO ailments!
    let landedHits = 0;
    for (let step = 0; step < 800 && landedHits < 15; step++) {
      world.player.position = { x: zmb.x, z: zmb.z - 1.15 };
      world.player.hp = world.player.maxHp;
      const fb = world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: zmb.x, z: zmb.z },
          attackRequested: true,
        },
        PolygonWorld.FIXED_DT
      );
      landedHits += fb.hits.length;
    }
    expect(landedHits).toBe(15);
    expect(zmb.ailments.bleedStacks.length).toBe(0);
    expect(zmb.ailments.ignite).toBeNull();
    expect(zmb.ailments.chill).toBeNull();
    expect(zmb.ailments.freeze).toBeNull();
    expect(zmb.ailments.shock).toBeNull();
    expect(zmb.ailments.poisonStacks.length).toBe(0);

    // Cut & use Wanderer's Heavy Cleave (explicit ailmentTag: 'bleed') -> applies Bleed!
    world.inventory.addUncutSkillGems(1);
    const cut = world.inventory.cutSkillGem('heavy_cleave', 'wanderer');
    expect(cut.ok).toBe(true);
    world.inventory.bindSkillToHotbar('RMB', 'heavy_cleave', 'wanderer');
    world.player.isAttacking = false;
    world.player.attackCooldown = 0;

    for (let step = 0; step < 240 && zmb.ailments.bleedStacks.length === 0; step++) {
      world.player.position = { x: zmb.x, z: zmb.z - 1.15 };
      world.player.hp = world.player.maxHp;
      world.player.mana = world.player.maxMana;
      world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: zmb.x, z: zmb.z },
          requestedSkillSlot: step % 40 === 0 ? 'RMB' : undefined,
        },
        PolygonWorld.FIXED_DT
      );
    }
    expect(zmb.ailments.bleedStacks.length).toBeGreaterThan(0);
  });
});

describe('PoE 2 Active Skill Gem Pool (8 Circles Lv 1-74 + Physical Bag Gems)', () => {
  it('gates skills by 8 Circles up to Lv 74, stores gems physically in bag, cuts & upgrades cleanly', () => {
    const world = new PolygonWorld(777, new DiagnosticLogger());
    const inv = world.inventory;

    expect(SKILL_GEM_CIRCLES.length).toBe(8);
    expect(SKILL_GEM_CIRCLES[7]!.reqLevel).toBe(74);
    expect(inv.getUncutSkillGems()).toBe(1);
    expect(inv.getSkillLevelGems()[2]).toBe(1);
    // Starter physical gems are present as real 1x1 items inside the Backpack!
    expect(inv.bag.findByDefId('uncut_skill_gem')).not.toBeNull();
    expect(inv.bag.findByDefId('skill_level_gem_2')).not.toBeNull();

    // Circle II skill (reqLevel 6) cannot be cut at Level 1
    const locked = inv.checkSkillGemCutState('ember_slash', 'wanderer');
    expect(locked.canCut).toBe(false);

    // Reach Level 6 -> Circle II opens!
    inv.setCharacterLevel(6);
    expect(inv.checkSkillGemCutState('ember_slash', 'wanderer').canCut).toBe(true);

    const cutRes = inv.cutSkillGem('ember_slash', 'wanderer');
    expect(cutRes.ok).toBe(true);
    expect(cutRes.socketCount).toBeGreaterThanOrEqual(1);
    expect(cutRes.socketCount).toBeLessThanOrEqual(4);
    expect(inv.getUncutSkillGems()).toBe(0);
    expect(inv.bag.findByDefId('uncut_skill_gem')).toBeNull();
    expect(inv.getActiveSkillRank('ember_slash', 'wanderer')).toBe(1);

    // Upgrade newly cut skill using physical Level 2 Skill Level Gem from bag
    const upRes = inv.upgradeSkillWithLevelGem('ember_slash', 2, 'wanderer');
    expect(upRes.ok).toBe(true);
    expect(upRes.newRank).toBe(2);
    expect(inv.bag.findByDefId('skill_level_gem_2')).toBeNull();
    expect(inv.getActiveSkillRank('ember_slash', 'wanderer')).toBe(2);

    // Reject upgrading a Level 2 skill with another Level 2 gem
    inv.addSkillLevelGem(2, 1);
    expect(inv.upgradeSkillWithLevelGem('ember_slash', 2, 'wanderer').ok).toBe(false);

    // Accept upgrading with a Level 5 gem and up to cap Level 15
    inv.addSkillLevelGem(5, 1);
    const up5 = inv.upgradeSkillWithLevelGem('ember_slash', 5, 'wanderer');
    expect(up5.ok).toBe(true);
    expect(up5.newRank).toBe(5);

    expect(MAX_SKILL_GEM_LEVEL).toBe(15);
    for (const cls of ['wanderer', 'leva_junior'] as const) {
      for (const s of ACTIVE_SKILLS_BY_CLASS[cls]) {
        expect(s.maxRank).toBe(15);
      }
    }

    // Adding a gem level above 15 clamps to 15; cannot upgrade past maxRank 15
    inv.addSkillLevelGem(99, 1);
    expect(inv.getSkillLevelGems()[15]).toBe(1);
    const up15 = inv.upgradeSkillWithLevelGem('ember_slash', 15, 'wanderer');
    expect(up15.ok).toBe(true);
    expect(up15.newRank).toBe(15);
    expect(inv.checkSkillGemUpgradeState('ember_slash', undefined, 'wanderer').canUpgrade).toBe(
      false
    );

    const comp15 = inv.getComputedActiveSkill('ember_slash', 'wanderer')!;
    expect(comp15.totalDamageMultiplier).toBeGreaterThan(4.5);
    expect(comp15.finalManaCost).toBeGreaterThan(11);

    // Zone Lv 1..80 -> Skill Level Gem drop curve Lv 2..15
    expect(computeDroppedSkillGemLevel(1, 0)).toBe(2);
    expect(computeDroppedSkillGemLevel(36, 0)).toBeGreaterThanOrEqual(7);
    expect(computeDroppedSkillGemLevel(74, 0)).toBe(15);
    expect(computeDroppedSkillGemLevel(80, 2)).toBe(15);
  });
});

describe('Weapon Set Swap ([X] / Оружие I & II)', () => {
  it('swaps active mainHand/offHand cleanly between Weapon Set I and Weapon Set II', () => {
    const world = new PolygonWorld(888, new DiagnosticLogger());
    const inv = world.inventory;

    const sword = inv.generateTestItem('main_sword', 10, 'magic').item!;
    const shield = inv.generateTestItem('off_shield', 10, 'magic').item!;
    const bow = inv.generateTestItem('main_bow', 10, 'rare').item!;
    const quiver = inv.generateTestItem('off_quiver', 10, 'magic').item!;

    expect(inv.getActiveWeaponSet()).toBe(1);
    expect(inv.equipFromBag(sword.instanceId).ok).toBe(true);
    expect(inv.equipFromBag(shield.instanceId).ok).toBe(true);
    expect(inv.getEquipped('mainHand')?.instanceId).toBe(sword.instanceId);
    expect(inv.getEquipped('offHand')?.instanceId).toBe(shield.instanceId);

    // Switch to Weapon Set II and equip Bow + Quiver
    expect(inv.swapWeaponSet()).toBe(2);
    expect(inv.getEquipped('mainHand')).toBeNull();
    expect(inv.getEquipped('offHand')).toBeNull();
    expect(inv.equipFromBag(bow.instanceId).ok).toBe(true);
    expect(inv.equipFromBag(quiver.instanceId).ok).toBe(true);
    expect(inv.getEquipped('mainHand')?.instanceId).toBe(bow.instanceId);
    expect(inv.getEquipped('offHand')?.instanceId).toBe(quiver.instanceId);

    // Swap back to Weapon Set I -> Sword + Shield restored!
    expect(inv.swapWeaponSet()).toBe(1);
    expect(inv.getEquipped('mainHand')?.instanceId).toBe(sword.instanceId);
    expect(inv.getEquipped('offHand')?.instanceId).toBe(shield.instanceId);
  });
});

describe('Ground Loot, Distinct 3D Model Keys, Elites & Live XP Level-Up', () => {
  it('maps every item type to a distinct GroundLootVisualKey and drops elevated iLvl loot from Rare elites', () => {
    const world = new PolygonWorld(999, new DiagnosticLogger());
    const inv = world.inventory;

    const presets = [
      'main_sword',
      'main_mace',
      'main_greathammer',
      'main_dagger',
      'main_staff',
      'main_bow',
      'main_wand',
      'main_mage_staff',
      'off_shield',
      'off_focus',
      'off_quiver',
      'helm',
      'chest',
      'gloves',
      'boots',
      'belt',
      'amulet',
      'ring1',
      'cosmeticCloak',
      'flaskLife',
      'flaskMana',
    ];
    const visualKeys = new Set<string>();
    for (const p of presets) {
      const gen = inv.generateTestItem(p, 15, 'magic');
      if (gen.item) {
        visualKeys.add(resolveGroundLootVisualKey(gen.item.def));
        inv.deleteItemById(gen.item.instanceId);
      }
    }
    expect(visualKeys.size).toBe(presets.length);

    // Spawn a Rare Elite at level 5 -> guaranteed 2+ drops with iLvl = 7 (+2 per COMBAT_MANUAL.md) + gem
    const rare = world.spawnEliteEnemy('goblin', 5, 'rare');
    expect(rare.rarity).toBe('rare');
    expect(rare.mods.length).toBe(2);
    expect(rare.scale).toBeGreaterThan(1.2);

    const drops = world.spawnLootForEnemy(rare);
    expect(drops.length).toBeGreaterThanOrEqual(3);
    const equipDrop = drops.find((d) => d.kind === 'equipment');
    const gemDrop = drops.find((d) => d.kind === 'uncut_skill_gem' || d.kind === 'skill_level_gem');
    expect(equipDrop?.item?.def.itemLevel).toBe(7);
    expect(gemDrop).toBeDefined();

    // Test immediate pickup of gem drop into physical Backpack item!
    gemDrop!.x = world.player.position.x + 0.4;
    gemDrop!.z = world.player.position.z + 0.4;
    const beforeBagCount = inv.getBagPlacements().length;
    const beforeUncut = inv.getUncutSkillGems();
    const beforeLvlGems = inv.getTotalSkillLevelGems();
    const pickRes = world.requestPickupGroundLoot(gemDrop!.id);
    expect(pickRes.status).toBe('picked');
    expect(inv.getBagPlacements().length).toBe(beforeBagCount + 1);
    expect(inv.getUncutSkillGems() + inv.getTotalSkillLevelGems()).toBe(
      beforeUncut + beforeLvlGems + 1
    );
  });

  it('awards real XP, triggers Level-Up with full restore, +3 attr, +1 passive, and emits levelUps event', () => {
    const world = new PolygonWorld(1010, new DiagnosticLogger());
    const startAttr = world.inventory.getUnallocatedAttrPoints();
    const startPass = world.inventory.getAvailableSkillPoints();

    world.player.hp = 12;
    world.player.mana = 5;
    const needed = computeXpForNextLevel(1);
    const gained = world.awardXp(needed + 25);

    expect(gained).toBe(1);
    expect(world.player.level).toBe(2);
    expect(world.player.xp).toBe(25);
    expect(world.player.hp).toBe(world.player.maxHp);
    expect(world.player.mana).toBe(world.player.maxMana);
    expect(world.inventory.getUnallocatedAttrPoints()).toBe(startAttr + 3);
    expect(world.inventory.getAvailableSkillPoints()).toBe(startPass + 1);

    // Step drains pending levelUps visual event
    const fb = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 });
    expect(fb.levelUps.length).toBe(1);
    expect(fb.levelUps[0]!.newLevel).toBe(2);
  });
});

describe('Character Save / Load Roundtrip (SaveGameSnapshotV1)', () => {
  it('losslessly serializes and hydrates class, level, XP, passives, PoE 2 gems, weapon sets I & II, procedural items, and chest', () => {
    const worldA = new PolygonWorld(4042026, new DiagnosticLogger());
    worldA.setAppearance('leva_junior');
    worldA.inventory.setCharacterLevel(6);
    worldA.setPlayerXpDirect(42);
    worldA.inventory.allocateAttribute('dex');
    worldA.inventory.allocateAttribute('int');
    worldA.inventory.addUncutSkillGems(2);
    worldA.inventory.addSkillLevelGem(4, 2);
    worldA.inventory.cutSkillGem('glacial_palm', 'leva_junior');
    worldA.inventory.upgradeSkillWithLevelGem('glacial_palm', 4, 'leva_junior');

    // Equip Rare Quarterstaff in Set I, then swap to Set II and equip Rare Bow + Quiver
    const qstaff = worldA.inventory.generateTestItem('main_staff', 25, 'rare').item!;
    expect(worldA.inventory.equipFromBag(qstaff.instanceId).ok).toBe(true);
    worldA.inventory.swapWeaponSet();
    const bow = worldA.inventory.generateTestItem('main_bow', 25, 'rare').item!;
    const quiver = worldA.inventory.generateTestItem('off_quiver', 25, 'magic').item!;
    expect(worldA.inventory.equipFromBag(bow.instanceId).ok).toBe(true);
    expect(worldA.inventory.equipFromBag(quiver.instanceId).ok).toBe(true);

    // Put a Rare Helm into the Chest
    const chestHelm = worldA.inventory.generateTestItem('helm', 30, 'rare').item!;
    expect(
      worldA.inventory.transferGridToGrid(
        worldA.inventory.bag,
        worldA.chest.grid,
        chestHelm.instanceId
      ).ok
    ).toBe(true);

    const json = JSON.stringify(serializeWorldSave(worldA));
    const parsed = JSON.parse(json);

    const summary = getSaveSummary(parsed);
    expect(summary.level).toBe(6);
    expect(summary.appearanceId).toBe('leva_junior');

    // Hydrate into a brand-new PolygonWorld
    const worldB = new PolygonWorld(4042026, new DiagnosticLogger());
    expect(hydrateWorldSave(worldB, parsed)).toBe(true);

    expect(worldB.player.appearanceId).toBe('leva_junior');
    expect(worldB.player.level).toBe(6);
    expect(worldB.player.xp).toBe(42);
    expect(worldB.inventory.getActiveWeaponSet()).toBe(2);
    expect(worldB.inventory.getEquipped('mainHand')?.def.name).toBe(bow.def.name);
    expect(worldB.inventory.getEquipped('offHand')?.def.name).toBe(quiver.def.name);
    expect(worldB.inventory.getActiveSkillRank('glacial_palm', 'leva_junior')).toBe(4);
    expect(worldB.inventory.getUncutSkillGems()).toBe(2);
    expect(worldB.inventory.getSkillLevelGems()[4]).toBe(1);
    expect(worldB.chest.grid.getPlacements().length).toBe(1);
    expect(worldB.chest.grid.getPlacements()[0]!.item.def.name).toBe(chestHelm.def.name);

    // Swap back to Set I in hydrated world -> Quarterstaff preserved with exact affixes!
    worldB.inventory.swapWeaponSet();
    expect(worldB.inventory.getEquipped('mainHand')?.def.name).toBe(qstaff.def.name);
    expect(worldB.inventory.getEquipped('mainHand')?.def.affixes?.length).toBe(
      qstaff.def.affixes?.length
    );
  });
});


describe('PoE 2 Support Gems, 1-per-5 Attribute Capacity, Jeweller Orbs & INT Energy Shield', () => {
  it('grants Leva Jr flat Energy Shield from INT (+1 ES per INT) and enforces Support Gem capacity & 2->3->4->5 Jeweller Orbs', () => {
    const levaWorld = new PolygonWorld(2028, new DiagnosticLogger('WARN'));
    levaWorld.setAppearance('leva_junior');
    const levaSheet = levaWorld.inventory.computeManualSheet();
    expect(levaSheet.attributes.int).toBe(10);
    expect(levaSheet.maxEnergyShield).toBeGreaterThanOrEqual(10);
    expect(levaWorld.player.maxEnergyShield).toBe(levaSheet.maxEnergyShield);

    // Cut new Support Gem from physical Uncut Support Gem in bag
    expect(levaWorld.inventory.getUncutSupportGems()).toBeGreaterThanOrEqual(1);
    expect(levaWorld.inventory.cutSupportGem('sup_holy_attunement').ok).toBe(true);
    expect(levaWorld.inventory.isSupportGemUnlocked('sup_holy_attunement')).toBe(true);

    // Leva starting stats: 6 STR -> 1 cap, 14 DEX -> 2 cap, 10 INT -> 2 cap
    const cap0 = levaWorld.inventory.getSupportGemCapacitySummary('leva_junior');
    expect(cap0.capacity).toEqual({ str: 1, dex: 2, int: 2 });

    // 1st STR gem fits, 2nd STR gem blocked by 1-per-5-STR cap
    expect(
      levaWorld.inventory.socketSupportGem('monk_combo_strike', 0, 'sup_heavy_impact', 'leva_junior')
        .ok
    ).toBe(true);
    expect(
      levaWorld.inventory.socketSupportGem('wind_palm_dash', 0, 'sup_heavy_impact', 'leva_junior')
        .ok
    ).toBe(false);

    // 3 Jeweller's Orbs strictly expand sockets 2 -> 3 -> 4 -> 5
    levaWorld.inventory.addJewellerOrb('lesser', 1);
    levaWorld.inventory.addJewellerOrb('greater', 1);
    levaWorld.inventory.addJewellerOrb('perfect', 1);
    expect(
      levaWorld.inventory.expandSkillSocketsWithOrb('monk_combo_strike', 'greater', 'leva_junior')
        .ok
    ).toBe(false);
    expect(
      levaWorld.inventory.expandSkillSocketsWithOrb('monk_combo_strike', 'lesser', 'leva_junior')
        .newSocketCount
    ).toBe(3);
    expect(
      levaWorld.inventory.expandSkillSocketsWithOrb('monk_combo_strike', 'greater', 'leva_junior')
        .newSocketCount
    ).toBe(4);
    expect(
      levaWorld.inventory.expandSkillSocketsWithOrb('monk_combo_strike', 'perfect', 'leva_junior')
        .newSocketCount
    ).toBe(5);

    // 5 Support Gem Tiers (Lv 1 -> Lv 75) exist for ALL 3 attributes, and unlocking depends ONLY on Level + Uncut Support Gem
    expect(SUPPORT_GEM_TIERS).toHaveLength(5);
    expect(SUPPORT_GEM_TIERS[0]!.reqLevel).toBe(1);
    expect(SUPPORT_GEM_TIERS[4]!.reqLevel).toBe(75);
    for (const attr of ['str', 'dex', 'int'] as const) {
      for (const tier of [1, 2, 3, 4, 5] as const) {
        const matching = Object.values(SUPPORT_GEM_DEFINITIONS).filter(
          (g) => g.attribute === attr && g.tier === tier
        );
        expect(matching.length).toBeGreaterThanOrEqual(1);
      }
    }

    // Even with base 6 STR / 14 DEX / 10 INT, reaching Lv 75 + having Uncut Support Gem unlocks Tier V gems
    levaWorld.inventory.addUncutSupportGems(2);
    expect(levaWorld.inventory.checkSupportGemCutState('sup_phantom_flurry').canCut).toBe(false);
    levaWorld.inventory.setCharacterLevel(75);
    expect(levaWorld.inventory.checkSupportGemCutState('sup_phantom_flurry').canCut).toBe(true);
    expect(levaWorld.inventory.cutSupportGem('sup_phantom_flurry').ok).toBe(true);
    expect(levaWorld.inventory.cutSupportGem('sup_colossus_might').ok).toBe(true);
  });
});
