import { describe, expect, it } from 'vitest';
import { ITEM_DEFINITIONS } from '../../src/core/items/itemDefinitions';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import {
  ACT1_BRIDGE_CENTER,
  ACT1_FORD_CENTER,
  ACT1_RIVER_HALF_WIDTH,
  ACT1_RIVER_POINTS,
} from '../../src/core/world/act1Data';
import { PolygonWorld } from '../../src/core/world/polygonWorld';
import {
  distanceToAct1River,
  resolveGroundHeight,
  resolveGroundSurface,
} from '../../src/core/world/surfaceResolver';
import { VILLAGE_HUB_BONFIRE_POS } from '../../src/core/world/villageHubData';

describe('VS-060 Technical Immersion Systems', () => {
  it('resolves ground surfaces and wooden bridge elevation across Sanctuary, Village Hub and Act 1', () => {
    expect(resolveGroundSurface('sandbox', 0, 0)).toBe('stone');
    expect(resolveGroundHeight('sandbox', ACT1_BRIDGE_CENTER.x, ACT1_BRIDGE_CENTER.z)).toBe(0);

    expect(resolveGroundSurface('village_hub', VILLAGE_HUB_BONFIRE_POS.x, VILLAGE_HUB_BONFIRE_POS.z)).toBe('stone');
    expect(resolveGroundSurface('village_hub', 16, 16)).toBe('dirt');

    expect(resolveGroundSurface('act1_prologue', ACT1_BRIDGE_CENTER.x, ACT1_BRIDGE_CENTER.z)).toBe('wood');
    expect(resolveGroundHeight('act1_prologue', ACT1_BRIDGE_CENTER.x, ACT1_BRIDGE_CENTER.z)).toBeGreaterThan(0.1);

    expect(resolveGroundSurface('act1_prologue', ACT1_FORD_CENTER.x, ACT1_FORD_CENTER.z)).toBe('shallow_water');
    expect(resolveGroundHeight('act1_prologue', ACT1_FORD_CENTER.x, ACT1_FORD_CENTER.z)).toBe(0);

    // Pick a point on the muddy bank right beside the river away from the ford & bridge
    const rp = ACT1_RIVER_POINTS[0]!;
    expect(
      resolveGroundSurface('act1_prologue', rp.x, rp.z + ACT1_RIVER_HALF_WIDTH + 0.9)
    ).toBe('mud');
    expect(distanceToAct1River(rp.x, rp.z)).toBeLessThan(0.01);
  });

  it('buffers dodge input across active attack windup and clears buffered input cleanly', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('wanderer', false);

    // Trigger basic attack
    world.step(
      { moveRight: 0, moveForward: 0, cameraAzimuthRad: 0, attackRequested: true },
      PolygonWorld.FIXED_DT
    );
    expect(world.player.isAttacking).toBe(true);
    expect(world.player.attackImpactApplied).toBe(false);

    // Advance into late windup (~40ms before impact cancel opens) and tap Dodge ONCE inside 160ms buffer
    world.player.attackElapsed =
      world.player.attackDuration * PolygonWorld.ATTACK_HIT_FRAME_RATIO - 0.04;
    const tapOut = world.step(
      { moveRight: 1, moveForward: 0, cameraAzimuthRad: 0, dodgeRequested: true },
      PolygonWorld.FIXED_DT
    );
    expect(tapOut.dodgeTriggered).toBe(false);

    let firedBufferedDodge = false;
    for (let i = 0; i < 10; i++) {
      const out = world.step(
        { moveRight: 1, moveForward: 0, cameraAzimuthRad: 0 },
        PolygonWorld.FIXED_DT
      );
      if (out.dodgeTriggered) {
        firedBufferedDodge = true;
        break;
      }
    }
    expect(firedBufferedDodge).toBe(true);

    // Wait for roll & chain cooldown to finish, then verify clearInputBuffers drops queued dodge
    for (let i = 0; i < 45; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
    }
    world.player.dodgeCharges = 2;
    world.step(
      { moveRight: 0, moveForward: 0, cameraAzimuthRad: 0, attackRequested: true },
      PolygonWorld.FIXED_DT
    );
    world.player.attackElapsed =
      world.player.attackDuration * PolygonWorld.ATTACK_HIT_FRAME_RATIO - 0.04;
    world.step(
      { moveRight: 1, moveForward: 0, cameraAzimuthRad: 0, dodgeRequested: true },
      PolygonWorld.FIXED_DT
    );
    world.clearInputBuffers();

    let firedAfterClear = false;
    for (let i = 0; i < 10; i++) {
      const out = world.step(
        { moveRight: 1, moveForward: 0, cameraAzimuthRad: 0 },
        PolygonWorld.FIXED_DT
      );
      if (out.dodgeTriggered) firedAfterClear = true;
    }
    expect(firedAfterClear).toBe(false);
  });

  it('emits esBroken, impactAngle, hpRatioAfter and spatial enemyAudioEvents in Act 1 combat', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('wanderer', false);

    // Equip an Energy Shield chest so sheet.maxEnergyShield > 0 isn't clamped away
    world.inventory.equipItemInstance(
      {
        instanceId: 'test_es_chest',
        defId: 'quilted_brigandine',
        def: ITEM_DEFINITIONS['quilted_brigandine']!,
      },
      'chest'
    );
    world.syncVitalsWithEquipment(true);
    expect(world.player.maxEnergyShield).toBeGreaterThan(0);

    const zmb = world.enemies.find((e) => e.kind === 'zombie_basic')!;
    expect(zmb).toBeDefined();
    world.player.position = { x: zmb.x, z: zmb.z - 1.1 };
    world.player.energyShield = 5;
    world.player.hp = world.player.maxHp;

    let sawAggro = false;
    let sawSwingAudio = false;
    let sawEsBreak = false;

    for (let i = 0; i < 220; i++) {
      const out = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
      for (const ev of out.enemyAudioEvents) {
        if (ev.kind === 'aggro') sawAggro = true;
        if (ev.kind === 'swing') sawSwingAudio = true;
      }
      for (const ph of out.playerHitsTaken) {
        if (ph.esBroken) {
          sawEsBreak = true;
          expect(Number.isFinite(ph.impactAngle)).toBe(true);
          expect(ph.hpRatioAfter).toBeLessThan(1);
        }
      }
      if (sawAggro && sawSwingAudio && sawEsBreak) break;
    }

    expect(sawAggro).toBe(true);
    expect(sawSwingAudio).toBe(true);
    expect(sawEsBreak).toBe(true);

    // Also verify Brute roar audio event triggers on smash/line windup
    const brute = world.enemies.find((e) => e.kind === 'zombie_brute')!;
    expect(brute).toBeDefined();
    brute.brutePreAggroGateBash = false;
    brute.aiState = 'chase';
    brute.attackCooldown = 0;
    brute.bruteComboCounter = 1;
    world.player.position = { x: brute.x, z: brute.z - 4.0 };

    let sawBruteRoar = false;
    for (let i = 0; i < 30; i++) {
      const out = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
      if (out.enemyAudioEvents.some((e) => e.kind === 'brute_roar')) {
        sawBruteRoar = true;
        break;
      }
    }
    expect(sawBruteRoar).toBe(true);
  });
});
