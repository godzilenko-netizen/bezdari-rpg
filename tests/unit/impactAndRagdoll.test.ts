import { describe, expect, it } from 'vitest';
import {
  ENEMY_PHYSICS_PROFILES,
  HitImpactRecord,
  computeCameraKickStrength,
  computeHitstopSec,
  computeImpactPower,
  computeRagdollLaunchSpeed,
  getEnemyPhysicsProfile,
  resolveDeathStyle,
  resolveWeaponImpactWeight,
} from '../../src/core/combat/impactProfile';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { EnemyKind, PolygonWorld, StaticCollider } from '../../src/core/world/polygonWorld';
import { ArticulatedRagdoll } from '../../src/render/actors/ragdollPhysics';

function makeImpact(overrides: Partial<HitImpactRecord> = {}): HitImpactRecord {
  return {
    seq: 1,
    angle: 0,
    power: 1.0,
    weaponWeight: 'medium',
    damageType: 'physical',
    isCrit: false,
    isKill: true,
    isArrow: false,
    isDot: false,
    overkillRatio: 0,
    hitHeightRatio: 0.62,
    ...overrides,
  };
}

describe('Universal Combat Impact Profile & ArticulatedRagdoll Physics', () => {
  it('defines distinct physical profiles for every EnemyKind with heavier mass for Brute', () => {
    const kinds: EnemyKind[] = ['goblin', 'skeleton_archer', 'zombie_basic', 'zombie_brute'];
    for (const k of kinds) {
      const profile = getEnemyPhysicsProfile(k);
      expect(ENEMY_PHYSICS_PROFILES[k]).toEqual(profile);
      expect(profile.mass).toBeGreaterThan(0.5);
      expect(profile.corpseFloorY).toBeGreaterThan(0.1);
    }

    const goblin = getEnemyPhysicsProfile('goblin');
    const brute = getEnemyPhysicsProfile('zombie_brute');
    const skeleton = getEnemyPhysicsProfile('skeleton_archer');

    expect(brute.mass).toBeGreaterThan(goblin.mass * 2.5);
    expect(brute.hitReactScale).toBeLessThan(goblin.hitReactScale);
    expect(skeleton.allowWounds).toBe(false);
    expect(skeleton.surfaceKind).toBe('bone');
    expect(goblin.allowWounds).toBe(true);
    expect(goblin.surfaceKind).toBe('flesh');
  });

  it('resolves weapon weights, monotonic hitstop/camera kick, mass-scaled launch & death styles', () => {
    expect(resolveWeaponImpactWeight('dagger', false)).toBe('light');
    expect(resolveWeaponImpactWeight('bow', false)).toBe('light');
    expect(resolveWeaponImpactWeight('sword', false)).toBe('medium');
    expect(resolveWeaponImpactWeight('greathammer', false)).toBe('heavy');
    expect(resolveWeaponImpactWeight('dagger', true)).toBe('heavy');

    const hitstopLight = computeHitstopSec('light', false, false);
    const hitstopHeavyCritKill = computeHitstopSec('heavy', true, true);
    expect(hitstopHeavyCritKill).toBeGreaterThan(hitstopLight);
    expect(hitstopHeavyCritKill).toBeLessThanOrEqual(0.052);

    const kickLight = computeCameraKickStrength('light', false, false);
    const kickHeavyKill = computeCameraKickStrength('heavy', true, true);
    expect(kickHeavyKill).toBeGreaterThan(kickLight);
    expect(kickHeavyKill).toBeLessThanOrEqual(0.22);

    const lightImpulse = makeImpact({
      weaponWeight: 'heavy',
      overkillRatio: 0.9,
      power: computeImpactPower('heavy', true, 0.9, false),
    });
    const speedGoblin = computeRagdollLaunchSpeed(lightImpulse, getEnemyPhysicsProfile('goblin').mass);
    const speedBrute = computeRagdollLaunchSpeed(lightImpulse, getEnemyPhysicsProfile('zombie_brute').mass);
    expect(speedGoblin).toBeGreaterThan(speedBrute * 1.8);

    const dotSpeed = computeRagdollLaunchSpeed(makeImpact({ isDot: true }), 1.0);
    expect(dotSpeed).toBeLessThan(0.6);

    expect(resolveDeathStyle(makeImpact(), true, false)).toBe('freeze_shatter');
    expect(resolveDeathStyle(makeImpact({ damageType: 'cold', isCrit: true }), false, false)).toBe(
      'freeze_shatter'
    );
    expect(resolveDeathStyle(makeImpact({ isDot: true, damageType: 'fire' }), false, true)).toBe(
      'ignite_char'
    );
    expect(resolveDeathStyle(makeImpact({ isDot: true }), false, false)).toBe('dot_collapse');
    expect(resolveDeathStyle(makeImpact({ weaponWeight: 'heavy' }), false, false)).toBe('heavy_launch');
    expect(resolveDeathStyle(makeImpact({ weaponWeight: 'medium', power: 0.95 }), false, false)).toBe(
      'standard'
    );
  });

  it('ArticulatedRagdoll differentiates DoT collapse vs heavy launch, bounces off colliders & wakes on AoE', () => {
    const dotRag = new ArticulatedRagdoll();
    dotRag.trigger(0, 1, 0.45, 11, 0.85, undefined, { isDotCollapse: true });
    for (let i = 0; i < 60; i++) dotRag.step(1 / 30, 0.22);
    expect(dotRag.isSettled).toBe(true);
    expect(Math.hypot(dotRag.x, dotRag.z)).toBeLessThan(0.6);

    const heavyRag = new ArticulatedRagdoll();
    heavyRag.trigger(0, 1, 6.4, 22, 0.85, undefined, { verticalLift: 1.15, horizontalScale: 1.1 });
    let sawFirstTouchdown = false;
    for (let i = 0; i < 90; i++) {
      heavyRag.step(1 / 30, 0.22);
      let ev = heavyRag.consumeTouchdownEvent();
      while (ev) {
        if (ev.isFirst && !ev.isWall) sawFirstTouchdown = true;
        ev = heavyRag.consumeTouchdownEvent();
      }
    }
    expect(sawFirstTouchdown).toBe(true);
    expect(heavyRag.isSettled).toBe(true);
    expect(heavyRag.z).toBeGreaterThan(1.0);

    // AoE impulse wakes settled ragdoll and nudges it
    const settledZ = heavyRag.z;
    heavyRag.applyWorldImpulse(1, 0, 3.5, 0);
    expect(heavyRag.isSettled).toBe(false);
    for (let i = 0; i < 30; i++) heavyRag.step(1 / 30, 0.22);
    expect(heavyRag.x).toBeGreaterThan(0.15);
    expect(Math.abs(heavyRag.x) + Math.abs(heavyRag.z - settledZ)).toBeGreaterThan(0.2);

    // Wall collider bounce reverses travel and records wall touchdown
    const wallRag = new ArticulatedRagdoll();
    const wallColliders: StaticCollider[] = [
      { kind: 'circle', id: 'pillar', x: 0, z: 1.0, radius: 0.45 },
    ];
    wallRag.trigger(0, 1, 5.8, 33, 0.85);
    let sawWallBounce = false;
    for (let i = 0; i < 40; i++) {
      wallRag.step(1 / 60, 0.22, {
        rootX: 0,
        rootZ: 0,
        facingAngle: 0,
        corpseRadius: 0.42,
        colliders: wallColliders,
      });
      let ev = wallRag.consumeTouchdownEvent();
      while (ev) {
        if (ev.isWall) sawWallBounce = true;
        ev = wallRag.consumeTouchdownEvent();
      }
    }
    expect(sawWallBounce).toBe(true);
    expect(wallRag.z).toBeLessThan(1.0);
  });

  it('PolygonWorld populates lastImpact, deathStyle, zero root vx/vz on death & freeze_shatter', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('wanderer', false);

    // Position near first zombie
    const zmb = world.enemies.find((e) => e.kind === 'zombie_basic');
    expect(zmb).toBeDefined();
    world.player.position = { x: zmb!.x, z: zmb!.z - 1.25 };

    // Strike once without killing
    zmb!.hp = Math.max(zmb!.maxHp, 500);
    let lastFeedback = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
    for (let i = 0; i < 40; i++) {
      lastFeedback = world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: zmb!.x, z: zmb!.z },
          attackRequested: i === 0,
        },
        PolygonWorld.FIXED_DT
      );
      if (lastFeedback.hits.length > 0) break;
    }

    expect(lastFeedback.hits.length).toBeGreaterThan(0);
    const firstHit = lastFeedback.hits[0]!;
    expect(firstHit.surfaceKind).toBe('ichor');
    expect(firstHit.cameraKickStrength).toBeGreaterThan(0.03);
    expect(zmb!.lastImpact?.seq).toBeGreaterThan(0);
    const prevSeq = zmb!.lastImpact!.seq;

    // Finish current swing cooldown, reposition close, freeze and finish off the zombie -> freeze_shatter
    for (let i = 0; i < 45; i++) {
      world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
    }
    world.player.position = { x: zmb!.x, z: zmb!.z - 1.25 };
    zmb!.hp = 1;
    zmb!.ailments.freeze = { remainingSec: 4.0, maxDuration: 4.0 };
    for (let i = 0; i < 60; i++) {
      world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: zmb!.x, z: zmb!.z },
          attackRequested: true,
        },
        PolygonWorld.FIXED_DT
      );
      if (zmb!.aiState === 'dead') break;
    }

    expect(zmb!.aiState).toBe('dead');
    expect(zmb!.lastImpact!.seq).toBeGreaterThan(prevSeq);
    expect(zmb!.deathStyle).toBe('freeze_shatter');
    expect(zmb!.vx).toBe(0);
    expect(zmb!.vz).toBe(0);

    // Brute heavy slam populates corpseImpulses
    const brute = world.enemies.find((e) => e.kind === 'zombie_brute');
    expect(brute).toBeDefined();
    brute!.brutePreAggroGateBash = false;
    brute!.aiState = 'attack';
    brute!.bruteAttackKind = 'overhead_smash';
    brute!.attackImpactApplied = false;
    brute!.windupDuration = 1.0;
    brute!.attackDuration = 0.5;
    brute!.stateTimer = 0.12;
    brute!.telegraphX = brute!.x;
    brute!.telegraphZ = brute!.z + 2.0;
    world.player.position = { x: brute!.x + 6, z: brute!.z + 6 };

    let sawBossSlam = false;
    let sawCorpseImpulse = false;
    for (let i = 0; i < 10; i++) {
      const slamFb = world.step({ moveRight: 0, moveForward: 0, cameraAzimuthRad: 0 }, PolygonWorld.FIXED_DT);
      if (slamFb.bossSlamEvent) sawBossSlam = true;
      if (slamFb.corpseImpulses.length > 0) sawCorpseImpulse = true;
      if (sawBossSlam && sawCorpseImpulse) break;
    }
    expect(sawBossSlam).toBe(true);
    expect(sawCorpseImpulse).toBe(true);
  });
});
