import * as THREE from 'three';
import { clamp, wrapAngle } from '../../core/math/vec2';
import { InterpolatedPlayerView } from '../../core/world/polygonWorld';

export type MainHandVisualKind = InterpolatedPlayerView['mainHandVisual'];

// =========================================================================
// 1. SECOND-ORDER DAMPED SPRING SOLVER (ZERO-GC, HITCH-SAFE SUB-STEPPED)
// =========================================================================

export interface SpringScalar {
  value: number;
  velocity: number;
}

export function createSpring(initial = 0): SpringScalar {
  return { value: initial, velocity: 0 };
}

export function resetSpring(s: SpringScalar, value: number): void {
  s.value = value;
  s.velocity = 0;
}

/**
 * Semi-implicit Euler 2nd-order damped harmonic oscillator:
 *   a = (target - x) * stiffness - v * damping
 * Automatically sub-steps when dt > 0.018s so stiff springs never explode on frame hitches.
 */
export function stepSpring(
  s: SpringScalar,
  target: number,
  stiffness: number,
  damping: number,
  dt: number
): number {
  if (dt <= 0) return s.value;
  const clampedDt = dt > 0.05 ? 0.05 : dt;
  const substeps = clampedDt > 0.018 ? 2 : 1;
  const subDt = clampedDt / substeps;

  let val = s.value;
  let vel = s.velocity;

  for (let i = 0; i < substeps; i++) {
    const accel = (target - val) * stiffness - vel * damping;
    vel += accel * subDt;
    val += vel * subDt;
  }

  if (!Number.isFinite(val) || !Number.isFinite(vel)) {
    s.value = target;
    s.velocity = 0;
    return target;
  }

  s.value = val;
  s.velocity = vel;
  return val;
}

/**
 * Angular 2nd-order damped spring using shortest wrap-around delta in [-PI, PI].
 * Prevents 360-degree spins across the +/-PI boundary while preserving physical overshoot.
 */
export function stepAngleSpring(
  s: SpringScalar,
  target: number,
  stiffness: number,
  damping: number,
  dt: number
): number {
  if (dt <= 0) return s.value;
  const clampedDt = dt > 0.05 ? 0.05 : dt;
  const substeps = clampedDt > 0.018 ? 2 : 1;
  const subDt = clampedDt / substeps;

  let val = s.value;
  let vel = s.velocity;

  for (let i = 0; i < substeps; i++) {
    const err = wrapAngle(target - val);
    const accel = err * stiffness - vel * damping;
    vel += accel * subDt;
    val += vel * subDt;
  }

  if (!Number.isFinite(val) || !Number.isFinite(vel)) {
    s.value = target;
    s.velocity = 0;
    return target;
  }

  s.value = val;
  s.velocity = vel;
  return val;
}

// =========================================================================
// 2. WEAPON WEIGHT SPRING PROFILES & NON-LINEAR COMBAT EASING CURVES
// =========================================================================

export interface WeaponSpringProfile {
  armStiffness: number;
  armDamping: number;
  bodyStiffness: number;
  bodyDamping: number;
  recoilImpulse: number;
}

export const WEAPON_SPRING_PROFILES: Record<MainHandVisualKind, WeaponSpringProfile> = {
  none: {
    armStiffness: 340,
    armDamping: 24,
    bodyStiffness: 290,
    bodyDamping: 24,
    recoilImpulse: 4.5,
  },
  dagger: {
    armStiffness: 350,
    armDamping: 24.5,
    bodyStiffness: 295,
    bodyDamping: 24,
    recoilImpulse: 4.4,
  },
  wand: {
    armStiffness: 335,
    armDamping: 24,
    bodyStiffness: 285,
    bodyDamping: 24,
    recoilImpulse: 4.2,
  },
  sword: {
    armStiffness: 255,
    armDamping: 20,
    bodyStiffness: 240,
    bodyDamping: 22,
    recoilImpulse: 6.2,
  },
  mace: {
    armStiffness: 235,
    armDamping: 18.8,
    bodyStiffness: 230,
    bodyDamping: 21,
    recoilImpulse: 7.0,
  },
  bow: {
    armStiffness: 265,
    armDamping: 21.5,
    bodyStiffness: 245,
    bodyDamping: 22.5,
    recoilImpulse: 5.0,
  },
  quarterstaff: {
    armStiffness: 215,
    armDamping: 17.5,
    bodyStiffness: 220,
    bodyDamping: 20,
    recoilImpulse: 6.8,
  },
  staff: {
    armStiffness: 215,
    armDamping: 17.8,
    bodyStiffness: 220,
    bodyDamping: 20.5,
    recoilImpulse: 6.2,
  },
  greathammer: {
    armStiffness: 168,
    armDamping: 14.5,
    bodyStiffness: 195,
    bodyDamping: 18.5,
    recoilImpulse: 9.2,
  },
};

export function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) * 0.5;
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

export function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function easeOutBack(t: number, overshoot = 1.35): number {
  const x = clamp(t, 0, 1);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

export function smootherstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

export interface CombatPhaseCurves {
  coil: number;
  ext: number;
  followThrough: number;
  env: number;
}

/**
 * 4-stage kinetic attack phase curves preserving exact Hit Frame (~0.40):
 * - 0.00..0.30: Anticipation / Wind-up coil (smooth non-linear buildup)
 * - 0.30..0.46: Explosive whip across impact frame (fast easeOutExpo/Cubic snap)
 * - 0.46..0.66: Inertial follow-through overswing (elastic settle)
 * - 0.66..1.00: Weighted quintic recovery to combat guard
 */
export function evaluateCombatPhaseCurves(
  tRaw: number,
  out: CombatPhaseCurves = { coil: 0, ext: 0, followThrough: 0, env: 0 }
): CombatPhaseCurves {
  const t = clamp(tRaw, 0, 1);
  let coil = 0;
  let ext = 0;
  let followThrough = 0;

  if (t < 0.3) {
    const k = t / 0.3;
    coil = easeInOutQuad(k);
  } else if (t < 0.46) {
    const k = (t - 0.3) / 0.16;
    const snap = 0.65 * easeOutExpo(k) + 0.35 * easeOutCubic(k);
    coil = 1 - snap;
    ext = snap;
  } else if (t < 0.66) {
    const k = (t - 0.46) / 0.2;
    followThrough = Math.sin(k * Math.PI);
    ext = 1 + 0.11 * followThrough;
  } else {
    const k = (t - 0.66) / 0.34;
    ext = 1 - smootherstep(k);
  }

  out.coil = coil;
  out.ext = ext;
  out.followThrough = followThrough;
  out.env = Math.sin(t * Math.PI);
  return out;
}

// =========================================================================
// 3. ANALYTICAL 2-BONE LEG IK SOLVER (ZERO-GC, ANATOMICAL KNEE-FORWARD)
// =========================================================================

export interface LegIKResult {
  hipPitch: number;
  hipRoll: number;
  kneePitch: number;
}

/**
 * Analytical 2-bone leg IK in pelvis-local coordinates for WandererRig:
 * - +X = left, -Y = down, +Z = forward
 * - Negative hip.rotation.x swings thigh forward (+Z)
 * - Positive knee.rotation.x bends shin backward (-Z), keeping knee pointing anatomically forward.
 * Writes directly into `out` with zero allocations.
 */
export function solveTwoBoneLegIK(
  dx: number,
  dy: number,
  dz: number,
  thighLen: number,
  shinLen: number,
  out: LegIKResult
): LegIKResult {
  const down = Math.max(0.08, -dy);
  const hipRoll = clamp(Math.atan2(dx, down), -0.3, 0.3);

  const minReach = Math.abs(thighLen - shinLen) + 0.04;
  const maxReach = thighLen + shinLen - 0.008;
  const rawDist = Math.hypot(dz, down);
  const d = clamp(rawDist, minReach, maxReach);

  const cosKnee = clamp(
    (thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen),
    -1,
    1
  );
  const kneePitch = clamp(Math.PI - Math.acos(cosKnee), 0.05, 2.15);

  const cosAlpha = clamp(
    (thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d),
    -1,
    1
  );
  const alpha = Math.acos(cosAlpha);
  const targetPitch = Math.atan2(dz, down);

  out.hipPitch = clamp(-(targetPitch + alpha), -1.65, 1.35);
  out.hipRoll = hipRoll;
  out.kneePitch = kneePitch;
  return out;
}

// =========================================================================
// 3B. TORSO CAPSULE ANTI-CLIPPING & WEAPON-DRIVEN 2H TRAJECTORIES (ZERO-GC)
// =========================================================================

/**
 * Pushes a spine-local 3D point strictly outside the hero's chest/torso elliptical capsule.
 * Prefers pushing forward (+Z) and outward (sideHint * X) so limbs never clip through the ribs
 * or wrap behind the back during windups, swings, follow-throughs, or bow draw.
 * Mutates `p` in-place with zero allocations. Returns true if a push occurred.
 */
export function pushOutOfTorsoCapsule(
  p: THREE.Vector3,
  sideHint: 1 | -1,
  rx = 0.255,
  rz = 0.195,
  minY = -0.1,
  maxY = 0.46,
  centerZ = 0.02
): boolean {
  if (p.y < minY || p.y > maxY) return false;

  const cz = p.z - centerZ;
  const nx = p.x / rx;
  const nz = cz / rz;
  const distSq = nx * nx + nz * nz;

  if (distSq >= 1) return false;

  if (distSq < 1e-4) {
    // Degenerate center inside chest: push cleanly forward and slightly outward
    p.x = sideHint * rx * 0.45;
    p.z = centerZ + rz * 1.02;
    return true;
  }

  // If point is near the front/middle of chest, bias exit toward +Z (front) rather than -Z (back)
  let outNx = nx;
  let outNz = nz;
  if (outNz < 0.25 && Math.abs(outNx) < 0.72) {
    outNz = 0.65;
    outNx = outNx * 0.65 + sideHint * 0.45;
  }
  const len = Math.max(1e-4, Math.hypot(outNx, outNz));
  p.x = (outNx / len) * rx * 1.02;
  p.z = centerZ + (outNz / len) * rz * 1.02;
  return true;
}

export interface TwoHandedWeaponPose {
  rightGrip: THREE.Vector3;
  weaponDir: THREE.Vector3;
  weaponUp: THREE.Vector3;
  leftGrip: THREE.Vector3;
}

export function createTwoHandedWeaponPose(): TwoHandedWeaponPose {
  return {
    rightGrip: new THREE.Vector3(0, 0.2, 0.35),
    weaponDir: new THREE.Vector3(0, 0, 1),
    weaponUp: new THREE.Vector3(0, 1, 0),
    leftGrip: new THREE.Vector3(0.15, 0.15, 0.28),
  };
}

/**
 * Anatomically natural two-handed battle-carry pose in `spine`-local space
 * (+X = hero left, -X = hero right, +Y = up, +Z = forward).
 * Right hand holds the upper/right grip (-X), weapon head rests over/forward of right shoulder (-X),
 * and left hand grips the lower/left shaft (+X), GUARANTEEING `leftGrip.x > rightGrip.x`
 * so arms NEVER cross in an X through the chest!
 */
export function evaluateTwoHandedCarryPose(
  phase: number,
  sRun: number,
  isSprinting: boolean,
  leftGripOffset: number,
  out: TwoHandedWeaponPose
): TwoHandedWeaponPose {
  const swayY = Math.sin(phase * 2) * 0.024 * sRun;
  const swayX = Math.sin(phase) * 0.038 * sRun;
  const sprintFwd = isSprinting ? 0.045 * sRun : 0;

  // Confident knightly 2H carry: haft held cleanly upright-diagonal in front of right chest,
  // head framed high over/forward of right shoulder (not hanging flat across belly!).
  out.rightGrip.set(
    -0.21 + swayX * 0.65,
    0.26 + swayY - (isSprinting ? 0.035 * sRun : 0),
    0.33 + sprintFwd
  );
  pushOutOfTorsoCapsule(out.rightGrip, -1, 0.25, 0.21);

  out.weaponDir
    .set(
      -0.38 + swayX * 0.35,
      0.82 + swayY * 0.9 - (isSprinting ? 0.14 * sRun : 0),
      0.42 + sprintFwd * 1.2
    )
    .normalize();

  // In WandererRig, greathammer striking face (`faceFront`) sits along rightHandSocket `-Y`,
  // so setting `weaponUp` toward `-Z` aims the bronze hammer face cleanly FORWARD (+Z)!
  out.weaponUp.set(0.12, 0.35, -0.92).normalize();

  out.leftGrip
    .copy(out.rightGrip)
    .addScaledVector(out.weaponDir, -Math.abs(leftGripOffset));
  pushOutOfTorsoCapsule(out.leftGrip, 1, 0.245, 0.205);
  return out;
}

/**
 * Evaluates a torso-clear, forward-driving 3D weapon trajectory in `spine`-local space
 * (+X = hero left, -X = hero right, +Y = up, +Z = forward toward target).
 * Guarantees that the heavy hammer/staff head drives INTO the target in front of the hero
 * and neither grip crosses or clips the chest cylinder!
 */
export function evaluateTwoHandedWeaponPose(
  comboIndex: number,
  coil: number,
  ext: number,
  leftGripOffset: number,
  out: TwoHandedWeaponPose
): TwoHandedWeaponPose {
  // Normalized sweep factor s in [0..1] from windup peak (coil=1) to strike peak (ext=1)
  const active = clamp(Math.max(coil, Math.min(1, ext)), 0, 1);
  const sweep = clamp(0.5 + (ext - coil) * 0.5, 0, 1.08);
  const arcBulge = Math.sin(clamp(sweep, 0, 1) * Math.PI) * 0.14 * active;

  // Neutral battle-ready carry pose (matches evaluateTwoHandedCarryPose)
  const carryRx = -0.21;
  const carryRy = 0.26;
  const carryRz = 0.33;
  const carryDx = -0.38;
  const carryDy = 0.82;
  const carryDz = 0.42;

  let rx: number;
  let ry: number;
  let rz: number;
  let dx: number;
  let dy: number;
  let dz: number;
  let ux = 0.12;
  let uy = 0.35;
  let uz = -0.92;

  if (comboIndex === 0) {
    // Hit 1: Heavy Diagonal Cleave (High Over Right Shoulder -> Wide Forward-Low-Left Arc!)
    const startRx = -0.28;
    const startRy = 0.54;
    const startRz = 0.26;
    const endRx = 0.04;
    const endRy = 0.08;
    const endRz = 0.45;

    const startDx = -0.42;
    const startDy = 0.86;
    const startDz = -0.26;
    const endDx = 0.14;
    const endDy = -0.44;
    const endDz = 0.88;

    const sw = clamp(sweep, 0, 1.06);
    rx = startRx + (endRx - startRx) * sw;
    ry = startRy + (endRy - startRy) * sw;
    rz = startRz + (endRz - startRz) * sw + arcBulge;

    dx = startDx + (endDx - startDx) * sw;
    dy = startDy + (endDy - startDy) * sw;
    dz = startDz + (endDz - startDz) * sw + arcBulge * 1.4;
    // Aim striking face (-weaponUp) along diagonal downward-left-forward swing plane!
    ux = -0.58;
    uy = 0.68;
    uz = -0.44;
  } else if (comboIndex === 1) {
    // Hit 2: Sweeping Reverse Backhand Cleave (Forward-Low-Left -> Wide Forward-High-Right!)
    const startRx = 0.08;
    const startRy = 0.16;
    const startRz = 0.4;
    const endRx = -0.3;
    const endRy = 0.36;
    const endRz = 0.42;

    const startDx = -0.28;
    const startDy = -0.22;
    const startDz = 0.93;
    const endDx = -0.52;
    const endDy = 0.28;
    const endDz = 0.81;

    const sw = clamp(sweep, 0, 1.06);
    rx = startRx + (endRx - startRx) * sw;
    ry = startRy + (endRy - startRy) * sw;
    rz = startRz + (endRz - startRz) * sw + arcBulge;

    dx = startDx + (endDx - startDx) * sw;
    dy = startDy + (endDy - startDy) * sw;
    dz = startDz + (endDz - startDz) * sw + arcBulge * 1.2;
    // Aim striking face (-weaponUp) along sweeping right-upward-forward swing plane!
    ux = 0.62;
    uy = -0.46;
    uz = -0.63;
  } else {
    // Hit 3: Earthshaker Overhead Executioner Slam (High Above Head -> Straight Down Forward!)
    const startRx = -0.08;
    const startRy = 0.64;
    const startRz = 0.24;
    const endRx = -0.06;
    const endRy = 0.04;
    const endRz = 0.48;

    const startDx = -0.12;
    const startDy = 0.94;
    const startDz = -0.32;
    const endDx = -0.06;
    const endDy = -0.56;
    const endDz = 0.83;

    const sw = clamp(sweep, 0, 1.06);
    rx = startRx + (endRx - startRx) * sw;
    ry = startRy + (endRy - startRy) * sw;
    rz = startRz + (endRz - startRz) * sw + arcBulge * 1.1;

    dx = startDx + (endDx - startDx) * sw;
    dy = startDy + (endDy - startDy) * sw;
    dz = startDz + (endDz - startDz) * sw + arcBulge * 1.5;
    // Aim striking face (-weaponUp) straight DOWN-FORWARD into the ground!
    ux = 0;
    uy = 0.82;
    uz = -0.57;
  }

  // Blend smoothly with battle-carry pose when entering/leaving attack (active in [0..1])
  out.rightGrip.set(
    carryRx + (rx - carryRx) * active,
    carryRy + (ry - carryRy) * active,
    carryRz + (rz - carryRz) * active
  );
  pushOutOfTorsoCapsule(out.rightGrip, -1, 0.25, 0.21);

  out.weaponDir
    .set(
      carryDx + (dx - carryDx) * active,
      carryDy + (dy - carryDy) * active,
      carryDz + (dz - carryDz) * active
    )
    .normalize();

  out.weaponUp
    .set(
      0.12 + (ux - 0.12) * active,
      0.35 + (uy - 0.35) * active,
      -0.92 + (uz + 0.92) * active
    )
    .normalize();
  // Ensure weaponUp is never parallel to weaponDir
  if (Math.abs(out.weaponUp.dot(out.weaponDir)) > 0.94) {
    out.weaponUp.set(0, 1, 0);
  }

  // Left hand grips further down the shaft (behind rightGrip along -weaponDir)
  out.leftGrip
    .copy(out.rightGrip)
    .addScaledVector(out.weaponDir, -Math.abs(leftGripOffset));
  pushOutOfTorsoCapsule(out.leftGrip, 1, 0.245, 0.205);
  return out;
}

// =========================================================================
// 3C. WIDE ELLIPTICAL RUNNING FOOT TRAJECTORY (ZERO-GC, ATHLETIC STRIDE)
// =========================================================================

export interface RunningFootTarget {
  lx: number;
  wy: number;
  lz: number;
  anklePitch: number;
  isAirborne: boolean;
}

/**
 * Computes a wide, athletic running/sprinting foot trajectory in hero-local XZ + world Y,
 * eliminating tiny "penguin shuffle" steps during locomotion while keeping flat ground contact
 * and natural heel-to-toe ankle roll.
 */
export function evaluateRunningFootTarget(
  gaitPhase: number,
  sideSign: 1 | -1,
  isSprinting: boolean,
  soleHeightWorld: number,
  scaleX: number,
  scaleY: number,
  out: RunningFootTarget
): RunningFootTarget {
  const legPhase = sideSign > 0 ? gaitPhase : gaitPhase + Math.PI;
  const s = Math.sin(legPhase); // +1 = foot forward, -1 = foot back
  const c = Math.cos(legPhase); // > 0 = swinging forward (airborne), <= 0 = ground push-back

  const strideHalf = (isSprinting ? 0.54 : 0.4) * scaleX;
  const liftHeight = (isSprinting ? 0.25 : 0.18) * scaleY;

  out.lx = sideSign * 0.128 * scaleX;
  out.lz = s * strideHalf;

  if (c > 0) {
    // Airborne recovery swing: high athletic knee drive & smooth parabolic foot lift
    out.isAirborne = true;
    out.wy = soleHeightWorld + Math.pow(c, 0.85) * liftHeight;
    // Push-off (s < 0) -> toe down (+), heel-strike (s > 0) -> toe up (-)
    out.anklePitch = clamp(-s * 0.28, -0.26, 0.3);
  } else {
    // Ground contact phase: sole stays flat on the flagstones while pushing hero forward
    out.isAirborne = false;
    out.wy = soleHeightWorld;
    out.anklePitch = 0;
  }
  return out;
}

// =========================================================================
// 4. WORLD-SPACE DYNAMIC WEAPON RIBBON TRAIL (ZERO-GC PRE-ALLOCATED MESH)
// =========================================================================

export class WeaponRibbonTrail {
  public readonly mesh: THREE.Mesh;

  private readonly maxSamples: number;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;

  private readonly hiltX: Float32Array;
  private readonly hiltY: Float32Array;
  private readonly hiltZ: Float32Array;
  private readonly tipX: Float32Array;
  private readonly tipY: Float32Array;
  private readonly tipZ: Float32Array;
  private readonly age: Float32Array;
  private readonly maxAge: Float32Array;
  private readonly colR: Float32Array;
  private readonly colG: Float32Array;
  private readonly colB: Float32Array;

  private count = 0;
  private strokeActive = false;
  private readonly scratchColor = new THREE.Color();

  constructor(maxSamples = 20) {
    this.maxSamples = Math.max(4, maxSamples);

    this.hiltX = new Float32Array(this.maxSamples);
    this.hiltY = new Float32Array(this.maxSamples);
    this.hiltZ = new Float32Array(this.maxSamples);
    this.tipX = new Float32Array(this.maxSamples);
    this.tipY = new Float32Array(this.maxSamples);
    this.tipZ = new Float32Array(this.maxSamples);
    this.age = new Float32Array(this.maxSamples);
    this.maxAge = new Float32Array(this.maxSamples);
    this.colR = new Float32Array(this.maxSamples);
    this.colG = new Float32Array(this.maxSamples);
    this.colB = new Float32Array(this.maxSamples);

    this.positions = new Float32Array(this.maxSamples * 2 * 3);
    this.colors = new Float32Array(this.maxSamples * 2 * 3);

    const indices = new Uint16Array((this.maxSamples - 1) * 6);
    for (let i = 0; i < this.maxSamples - 1; i++) {
      const v = i * 2;
      const idx = i * 6;
      indices[idx] = v;
      indices[idx + 1] = v + 1;
      indices[idx + 2] = v + 2;
      indices[idx + 3] = v + 1;
      indices[idx + 4] = v + 3;
      indices[idx + 5] = v + 2;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.mesh.visible = false;
  }

  public get sampleCount(): number {
    return this.count;
  }

  private pushRawSample(
    hx: number,
    hy: number,
    hz: number,
    tx: number,
    ty: number,
    tz: number,
    r: number,
    g: number,
    b: number,
    lifetime: number,
    initialAge = 0
  ): void {
    // Shift existing samples right by 1 (newest at index 0)
    const limit = Math.min(this.count, this.maxSamples - 1);
    for (let i = limit; i > 0; i--) {
      this.hiltX[i] = this.hiltX[i - 1]!;
      this.hiltY[i] = this.hiltY[i - 1]!;
      this.hiltZ[i] = this.hiltZ[i - 1]!;
      this.tipX[i] = this.tipX[i - 1]!;
      this.tipY[i] = this.tipY[i - 1]!;
      this.tipZ[i] = this.tipZ[i - 1]!;
      this.age[i] = this.age[i - 1]!;
      this.maxAge[i] = this.maxAge[i - 1]!;
      this.colR[i] = this.colR[i - 1]!;
      this.colG[i] = this.colG[i - 1]!;
      this.colB[i] = this.colB[i - 1]!;
    }

    this.hiltX[0] = hx;
    this.hiltY[0] = hy;
    this.hiltZ[0] = hz;
    this.tipX[0] = tx;
    this.tipY[0] = ty;
    this.tipZ[0] = tz;
    this.age[0] = initialAge;
    this.maxAge[0] = lifetime;
    this.colR[0] = r;
    this.colG[0] = g;
    this.colB[0] = b;

    if (this.count < this.maxSamples) {
      this.count++;
    }
  }

  public emitSample(
    hiltWorld: THREE.Vector3,
    tipWorld: THREE.Vector3,
    colorHex: string,
    lifetime = 0.16
  ): void {
    this.scratchColor.set(colorHex);
    const r = this.scratchColor.r;
    const g = this.scratchColor.g;
    const b = this.scratchColor.b;

    if (!this.strokeActive) {
      // Fresh swing stroke: clear stale tail from any prior attack so we never bridge across idle frames
      this.count = 0;
      this.strokeActive = true;
    } else if (this.count > 0) {
      const dx = tipWorld.x - this.tipX[0]!;
      const dy = tipWorld.y - this.tipY[0]!;
      const dz = tipWorld.z - this.tipZ[0]!;
      const tipDistSq = dx * dx + dy * dy + dz * dz;

      // Ignore degenerate duplicate frames
      if (tipDistSq < 0.0001) return;

      // Insert 1 smooth midpoint sample on fast swings so curves remain silky even at 30 FPS
      if (tipDistSq > 0.16 * 0.16) {
        const mhx = (this.hiltX[0]! + hiltWorld.x) * 0.5;
        const mhy = (this.hiltY[0]! + hiltWorld.y) * 0.5;
        const mhz = (this.hiltZ[0]! + hiltWorld.z) * 0.5;
        const mtx = (this.tipX[0]! + tipWorld.x) * 0.5;
        const mty = (this.tipY[0]! + tipWorld.y) * 0.5;
        const mtz = (this.tipZ[0]! + tipWorld.z) * 0.5;
        this.pushRawSample(mhx, mhy, mhz, mtx, mty, mtz, r, g, b, lifetime, lifetime * 0.06);
      }
    }

    this.pushRawSample(
      hiltWorld.x,
      hiltWorld.y,
      hiltWorld.z,
      tipWorld.x,
      tipWorld.y,
      tipWorld.z,
      r,
      g,
      b,
      lifetime,
      0
    );
  }

  public breakStroke(): void {
    this.strokeActive = false;
  }

  public clear(): void {
    this.count = 0;
    this.strokeActive = false;
    this.geometry.setDrawRange(0, 0);
    this.mesh.visible = false;
  }

  public update(dt: number): void {
    if (this.count === 0) {
      this.mesh.visible = false;
      return;
    }

    const safeDt = dt > 0 ? Math.min(dt, 0.05) : 0;

    // Age samples and compact expired tail in-place (samples are ordered newest -> oldest)
    let alive = 0;
    for (let i = 0; i < this.count; i++) {
      const nextAge = this.age[i]! + safeDt;
      if (nextAge < this.maxAge[i]!) {
        this.age[i] = nextAge;
        alive = i + 1;
      } else {
        break;
      }
    }
    this.count = alive;

    if (this.count < 2) {
      this.geometry.setDrawRange(0, 0);
      this.mesh.visible = false;
      return;
    }

    const pos = this.positions;
    const col = this.colors;
    const denom = Math.max(1, this.count - 1);

    for (let i = 0; i < this.count; i++) {
      const lifeRatio = clamp(1 - this.age[i]! / Math.max(0.001, this.maxAge[i]!), 0, 1);
      const trailRatio = 1 - i / denom;
      const fade = lifeRatio * lifeRatio * (0.25 + 0.75 * trailRatio);

      // Subtle width taper toward the oldest tail so the ribbon terminates in a sleek point
      const taper = 1 - 0.55 * (1 - lifeRatio);
      const tx = this.tipX[i]!;
      const ty = this.tipY[i]!;
      const tz = this.tipZ[i]!;
      const hx = tx + (this.hiltX[i]! - tx) * taper;
      const hy = ty + (this.hiltY[i]! - ty) * taper;
      const hz = tz + (this.hiltZ[i]! - tz) * taper;

      const vBase = i * 6;
      // Vertex 0: hilt (softer inner edge)
      pos[vBase] = hx;
      pos[vBase + 1] = hy;
      pos[vBase + 2] = hz;
      // Vertex 1: tip (bright hot leading edge)
      pos[vBase + 3] = tx;
      pos[vBase + 4] = ty;
      pos[vBase + 5] = tz;

      const r = this.colR[i]!;
      const g = this.colG[i]!;
      const b = this.colB[i]!;

      const hiltFade = fade * 0.24;
      const tipFade = fade * 0.96;

      col[vBase] = r * hiltFade;
      col[vBase + 1] = g * hiltFade;
      col[vBase + 2] = b * hiltFade;

      col[vBase + 3] = Math.min(1, r * tipFade + 0.14 * tipFade);
      col[vBase + 4] = Math.min(1, g * tipFade + 0.12 * tipFade);
      col[vBase + 5] = Math.min(1, b * tipFade + 0.08 * tipFade);
    }

    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, (this.count - 1) * 6);
    this.mesh.visible = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
