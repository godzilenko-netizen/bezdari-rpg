import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  LegIKResult,
  RunningFootTarget,
  WEAPON_SPRING_PROFILES,
  WeaponRibbonTrail,
  createSpring,
  createTwoHandedWeaponPose,
  evaluateCombatPhaseCurves,
  evaluateRunningFootTarget,
  evaluateTwoHandedCarryPose,
  evaluateTwoHandedWeaponPose,
  pushOutOfTorsoCapsule,
  solveTwoBoneLegIK,
  stepAngleSpring,
  stepSpring,
} from '../../src/render/actors/proceduralAnim';

describe('Procedural Animation Toolkit (VS-055)', () => {
  it('converges damped spring accurately and exhibits physical underdamped overshoot', () => {
    const s = createSpring(0);
    let maxVal = 0;
    for (let i = 0; i < 120; i++) {
      const v = stepSpring(s, 1.0, 220, 14, 1 / 60);
      if (v > maxVal) maxVal = v;
    }
    expect(maxVal).toBeGreaterThan(1.05);
    expect(s.value).toBeCloseTo(1.0, 2);
    expect(Math.abs(s.velocity)).toBeLessThan(0.05);
  });

  it('remains finite and stable under large frame hitches (dt = 0.05 and dt = 0.25)', () => {
    const s = createSpring(0);
    for (let i = 0; i < 40; i++) {
      stepSpring(s, 1.5, 340, 24, 0.25);
      expect(Number.isFinite(s.value)).toBe(true);
      expect(Number.isFinite(s.velocity)).toBe(true);
    }
    expect(s.value).toBeCloseTo(1.5, 2);
  });

  it('takes the shortest angular path across the +/-PI boundary in stepAngleSpring', () => {
    const s = createSpring(Math.PI - 0.15);
    const target = -Math.PI + 0.15; // 0.30 rad across +PI seam
    for (let i = 0; i < 90; i++) {
      stepAngleSpring(s, target, 240, 22, 1 / 60);
    }
    // Should wrap smoothly over +PI (around ~3.29 rad) rather than spinning backward through 0
    expect(s.value).toBeGreaterThan(Math.PI);
    expect(s.value).toBeCloseTo(Math.PI + 0.15, 2);
  });

  it('defines distinct weapon weight spring profiles (greathammer heavier than dagger)', () => {
    expect(WEAPON_SPRING_PROFILES.greathammer.armStiffness).toBeLessThan(
      WEAPON_SPRING_PROFILES.dagger.armStiffness
    );
    expect(WEAPON_SPRING_PROFILES.greathammer.recoilImpulse).toBeGreaterThan(
      WEAPON_SPRING_PROFILES.dagger.recoilImpulse
    );
  });

  it('solves analytical 2-bone Leg IK with exact forward kinematics and anatomical knee bend', () => {
    const L1 = 0.38;
    const L2 = 0.36;
    const out: LegIKResult = { hipPitch: 0, hipRoll: 0, kneePitch: 0 };

    const cases: Array<[number, number, number]> = [
      [0, -0.66, 0], // Neutral crouch
      [0, -0.62, 0.24], // Forward stride
      [0, -0.64, -0.22], // Rear push-off
    ];

    for (const [dx, dy, dz] of cases) {
      solveTwoBoneLegIK(dx, dy, dz, L1, L2, out);
      expect(out.kneePitch).toBeGreaterThanOrEqual(0.05);
      expect(Number.isFinite(out.hipPitch)).toBe(true);
      expect(Number.isFinite(out.kneePitch)).toBe(true);

      // Reconstruct ankle (z, down) from hipPitch & kneePitch (WandererRig convention: -rx -> +Z)
      const zFk = L1 * Math.sin(-out.hipPitch) + L2 * Math.sin(-(out.hipPitch + out.kneePitch));
      const downFk = L1 * Math.cos(-out.hipPitch) + L2 * Math.cos(-(out.hipPitch + out.kneePitch));
      expect(zFk).toBeCloseTo(dz, 3);
      expect(downFk).toBeCloseTo(-dy, 3);
    }

    // Beyond max reach must clamp gracefully without NaN or hyper-extension
    solveTwoBoneLegIK(0, -1.5, 0.8, L1, L2, out);
    expect(Number.isFinite(out.hipPitch)).toBe(true);
    expect(Number.isFinite(out.kneePitch)).toBe(true);
    expect(out.kneePitch).toBeGreaterThanOrEqual(0.05);
  });

  it('evaluates non-linear 4-stage combat curves with follow-through overshoot and clean recovery', () => {
    const windup = evaluateCombatPhaseCurves(0.28);
    const hit = evaluateCombatPhaseCurves(0.42);
    const follow = evaluateCombatPhaseCurves(0.56);
    const end = evaluateCombatPhaseCurves(1.0);

    expect(windup.coil).toBeGreaterThan(0.9);
    expect(hit.ext).toBeGreaterThan(0.8);
    expect(follow.ext).toBeGreaterThan(1.02);
    expect(end.ext).toBeCloseTo(0, 4);
    expect(end.coil).toBeCloseTo(0, 4);
  });

  it('emits world-space WeaponRibbonTrail samples, sub-samples fast swings, and fades cleanly', () => {
    const trail = new WeaponRibbonTrail(16);
    const hilt = new THREE.Vector3(0, 1.0, 0);
    const tip = new THREE.Vector3(0, 1.0, 1.0);

    trail.emitSample(hilt, tip, '#ffdf9e', 0.16);
    expect(trail.sampleCount).toBe(1);

    // Fast swing > 0.16 tip delta should auto-insert 1 midpoint sample -> 3 total samples
    hilt.set(0.2, 1.0, 0.1);
    tip.set(0.8, 1.0, 0.9);
    trail.emitSample(hilt, tip, '#ffdf9e', 0.16);
    expect(trail.sampleCount).toBe(3);

    trail.update(0.016);
    expect(trail.mesh.visible).toBe(true);

    const posAttr = trail.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < trail.sampleCount * 2; i++) {
      expect(Number.isFinite(posAttr.getX(i))).toBe(true);
      expect(Number.isFinite(posAttr.getY(i))).toBe(true);
      expect(Number.isFinite(posAttr.getZ(i))).toBe(true);
    }

    // Expire samples
    trail.breakStroke();
    for (let i = 0; i < 6; i++) {
      trail.update(0.04);
    }
    expect(trail.sampleCount).toBe(0);
    expect(trail.mesh.visible).toBe(false);
    trail.dispose();
  });

  it('pushes any point inside the torso capsule cleanly outside and forward', () => {
    const insideChest = new THREE.Vector3(0.02, 0.22, 0.04);
    const pushed = pushOutOfTorsoCapsule(insideChest, -1, 0.255, 0.195);
    expect(pushed).toBe(true);
    const nx = insideChest.x / 0.255;
    const nz = (insideChest.z - 0.02) / 0.195;
    expect(nx * nx + nz * nz).toBeGreaterThanOrEqual(0.99);
    expect(insideChest.z).toBeGreaterThan(0.12); // Exits toward front (+Z), never backward!

    const alreadyOutside = new THREE.Vector3(-0.4, 0.22, 0.35);
    expect(pushOutOfTorsoCapsule(alreadyOutside, -1, 0.255, 0.195)).toBe(false);
  });

  it('keeps Weapon-Driven 2H Greathammer grips outside torso and drives strike forward (+Z) across all 3 hits', () => {
    const pose = createTwoHandedWeaponPose();
    const curves = { coil: 0, ext: 0, followThrough: 0, env: 0 };

    for (let combo = 0; combo < 3; combo++) {
      for (let step = 0; step <= 20; step++) {
        const t = step / 20;
        evaluateCombatPhaseCurves(t, curves);
        evaluateTwoHandedWeaponPose(combo, curves.coil, curves.ext, 0.3, pose);

        // Neither grip may enter the chest core across the entire swing
        for (const grip of [pose.rightGrip, pose.leftGrip]) {
          expect(Number.isFinite(grip.x)).toBe(true);
          expect(Number.isFinite(grip.y)).toBe(true);
          expect(Number.isFinite(grip.z)).toBe(true);
          if (grip.y >= -0.08 && grip.y <= 0.44) {
            const nx = grip.x / 0.25;
            const nz = (grip.z - 0.02) / 0.19;
            expect(nx * nx + nz * nz).toBeGreaterThanOrEqual(0.98);
          }
        }

        // At active impact window (t = 0.45..0.55), weapon head MUST drive forward (+Z > 0.65)!
        if (t >= 0.45 && t <= 0.55) {
          expect(pose.weaponDir.z).toBeGreaterThan(0.65);
        }
      }
    }
  });

  it('keeps 2H battle-carry pose anatomically uncrossed (leftGrip.x > rightGrip.x) across idle & sprint', () => {
    const pose = createTwoHandedWeaponPose();
    for (const isSprinting of [false, true]) {
      for (let i = 0; i < 12; i++) {
        const phase = (i / 12) * Math.PI * 2;
        evaluateTwoHandedCarryPose(phase, isSprinting ? 1 : 0.8, isSprinting, 0.3, pose);
        expect(pose.leftGrip.x).toBeGreaterThan(pose.rightGrip.x + 0.08);
        expect(pose.leftGrip.z).toBeGreaterThan(0.18);
        expect(pose.rightGrip.z).toBeGreaterThan(0.22);
      }
    }
  });

  it('generates wide athletic running & sprinting foot strides (no penguin shuffle)', () => {
    const out: RunningFootTarget = { lx: 0, wy: 0, lz: 0, anklePitch: 0, isAirborne: false };
    let minZRun = Infinity;
    let maxZRun = -Infinity;
    let minZSprint = Infinity;
    let maxZSprint = -Infinity;

    for (let i = 0; i < 32; i++) {
      const ph = (i / 32) * Math.PI * 2;
      evaluateRunningFootTarget(ph, 1, false, 0.086, 1, 1, out);
      minZRun = Math.min(minZRun, out.lz);
      maxZRun = Math.max(maxZRun, out.lz);

      evaluateRunningFootTarget(ph, 1, true, 0.086, 1, 1, out);
      minZSprint = Math.min(minZSprint, out.lz);
      maxZSprint = Math.max(maxZSprint, out.lz);
    }

    expect(maxZRun - minZRun).toBeGreaterThanOrEqual(0.78);
    expect(maxZSprint - minZSprint).toBeGreaterThanOrEqual(1.05);
  });
});
