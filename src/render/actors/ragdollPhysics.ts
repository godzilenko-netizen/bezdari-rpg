import { clamp, wrapAngle } from '../../core/math/vec2';
import type { StaticCollider } from '../../core/world/polygonWorld';

export interface RagdollWorldBounceContext {
  rootX: number;
  rootZ: number;
  facingAngle: number;
  corpseRadius: number;
  colliders: readonly StaticCollider[];
}

export interface RagdollTriggerOptions {
  isDotCollapse?: boolean;
  verticalLift?: number;
  horizontalScale?: number;
}

export interface RagdollTouchdownEvent {
  localX: number;
  localZ: number;
  speed: number;
  isFirst: boolean;
  isWall: boolean;
  wallAngle: number;
}

export interface RagdollDragStreakEvent {
  localX: number;
  localZ: number;
  localDirX: number;
  localDirZ: number;
}

export interface RagdollJointState {
  rx: number;
  rz: number;
  vrx: number;
  vrz: number;
  minRx: number;
  maxRx: number;
  minRz: number;
  maxRz: number;
}

export type RagdollJointKey =
  | 'spine'
  | 'head'
  | 'armL'
  | 'elbowL'
  | 'armR'
  | 'elbowR'
  | 'legL'
  | 'kneeL'
  | 'legR'
  | 'kneeR';

export type RagdollInitialPose = Partial<Record<RagdollJointKey, { rx: number; rz: number }>>;

export interface RagdollPoseSnapshot {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  joints: Record<RagdollJointKey, { rx: number; rz: number }>;
}

function hash01(seed: number, salt: number): number {
  const x = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function makeJoint(
  minRx: number,
  maxRx: number,
  minRz: number,
  maxRz: number
): RagdollJointState {
  return { rx: 0, rz: 0, vrx: 0, vrz: 0, minRx, maxRx, minRz, maxRz };
}

/**
 * Free-body multi-joint procedural ragdoll solver ("как упали, так и упали").
 * - No centering springs toward a fixed template pose!
 * - Limbs flop freely under inertia, gravity sag, floor bounce impulses, and viscous friction,
 *   coming to a natural permanent rest wherever momentum & ground drag leave them.
 * - Torso settles naturally onto whichever lying-down plane (back, belly, left side, right side)
 *   is nearest at touchdown, with completely free yaw & organic twist.
 */
export class ArticulatedRagdoll {
  public active = false;
  public isSettled = false;
  public elapsed = 0;
  public bounces = 0;

  public x = 0;
  public y = 0;
  public z = 0;
  public vx = 0;
  public vy = 0;
  public vz = 0;

  public rotX = 0;
  public rotY = 0;
  public rotZ = 0;
  public avx = 0;
  public avy = 0;
  public avz = 0;

  private seed = 1;
  private settledBasin: 'none' | 'back' | 'front' | 'left' | 'right' = 'none';
  private basinJitterX = 0;
  private basinJitterZ = 0;
  private hasTouchedGround = false;
  private wallBounceCount = 0;
  private dragDistAccum = 0;
  private dragStreaksEmitted = 0;
  private readonly pendingTouchdowns: RagdollTouchdownEvent[] = [];
  private readonly pendingDragStreaks: RagdollDragStreakEvent[] = [];

  public readonly joints: Record<RagdollJointKey, RagdollJointState> = {
    spine: makeJoint(-0.55, 0.58, -0.42, 0.42),
    head: makeJoint(-0.72, 0.65, -0.65, 0.65),
    armL: makeJoint(-2.65, 1.35, -2.35, 0.65),
    elbowL: makeJoint(-2.15, 0.08, -0.4, 0.4),
    armR: makeJoint(-2.65, 1.35, -0.65, 2.35),
    elbowR: makeJoint(-2.15, 0.08, -0.4, 0.4),
    legL: makeJoint(-1.25, 0.95, -0.7, 0.55),
    kneeL: makeJoint(0, 1.95, -0.18, 0.18),
    legR: makeJoint(-1.25, 0.95, -0.55, 0.7),
    kneeR: makeJoint(0, 1.95, -0.18, 0.18),
  };

  public reset(): void {
    this.active = false;
    this.isSettled = false;
    this.elapsed = 0;
    this.bounces = 0;
    this.settledBasin = 'none';
    this.basinJitterX = 0;
    this.basinJitterZ = 0;
    this.hasTouchedGround = false;
    this.wallBounceCount = 0;
    this.dragDistAccum = 0;
    this.dragStreaksEmitted = 0;
    this.pendingTouchdowns.length = 0;
    this.pendingDragStreaks.length = 0;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.rotX = 0;
    this.rotY = 0;
    this.rotZ = 0;
    this.avx = 0;
    this.avy = 0;
    this.avz = 0;
    for (const j of Object.values(this.joints)) {
      j.rx = 0;
      j.rz = 0;
      j.vrx = 0;
      j.vrz = 0;
    }
  }

  public snapshotPose(): RagdollPoseSnapshot {
    const joints = {} as Record<RagdollJointKey, { rx: number; rz: number }>;
    for (const k of Object.keys(this.joints) as RagdollJointKey[]) {
      joints[k] = { rx: this.joints[k].rx, rz: this.joints[k].rz };
    }
    return {
      x: this.x,
      y: this.y,
      z: this.z,
      rotX: this.rotX,
      rotY: this.rotY,
      rotZ: this.rotZ,
      joints,
    };
  }

  public trigger(
    localDirX: number,
    localDirZ: number,
    strength: number,
    seed: number,
    startY = 0.72,
    initialPose?: RagdollInitialPose,
    opts?: RagdollTriggerOptions
  ): void {
    this.reset();
    this.active = true;
    this.seed = seed;
    this.y = startY;

    const len = Math.hypot(localDirX, localDirZ);
    const nx = len > 1e-4 ? localDirX / len : (hash01(seed, 91) - 0.5) * 0.6;
    const nz = len > 1e-4 ? localDirZ / len : -1;

    if (opts?.isDotCollapse) {
      // Gentle in-place DoT collapse (knees buckle, torso folds forward/sideways onto the ground)
      const spd = clamp(strength, 0.25, 1.15);
      this.vx = nx * spd * 0.45;
      this.vz = nz * spd * 0.45;
      this.vy = 0.22;
      this.avx = (hash01(seed, 6) > 0.35 ? 1 : -1) * (2.6 + hash01(seed, 7) * 1.4);
      this.avy = (hash01(seed, 8) - 0.5) * 1.8;
      this.avz = (hash01(seed, 5) - 0.5) * 3.8;
      this.basinJitterX = (hash01(seed, 8) - 0.5) * 0.2;
      this.basinJitterZ = (hash01(seed, 9) - 0.5) * 0.22;

      const keys = Object.keys(this.joints) as RagdollJointKey[];
      keys.forEach((k, idx) => {
        const j = this.joints[k];
        const init = initialPose?.[k];
        if (init) {
          j.rx = clamp(init.rx, j.minRx, j.maxRx);
          j.rz = clamp(init.rz, j.minRz, j.maxRz);
        }
        j.vrx = (hash01(seed, 50 + idx) - 0.5) * 3.2;
        j.vrz = (hash01(seed, 70 + idx) - 0.5) * 2.8;
      });
      this.joints.kneeL.vrx = 4.2;
      this.joints.kneeR.vrx = 3.8;
      return;
    }

    const spd = clamp(strength, 1.4, 8.6) * (opts?.horizontalScale ?? 1.0);
    this.vx = nx * spd * (0.64 + hash01(seed, 1) * 0.32);
    this.vz = nz * spd * (0.64 + hash01(seed, 2) * 0.32);
    const liftMult = opts?.verticalLift ?? 1.0;
    this.vy = (1.55 + hash01(seed, 3) * 1.55 + spd * 0.2) * liftMult;

    // Varied free-body angular tumble so characters can land on back, belly, or either side!
    const pitchDir = nz > 0.2 ? 1 : nz < -0.2 ? -1 : hash01(seed, 4) > 0.5 ? 1 : -1;
    const sideRollBias = (hash01(seed, 5) - 0.5) * 6.8 - nx * 4.4;
    this.avx = pitchDir * (3.2 + hash01(seed, 6) * 5.2);
    this.avy = (hash01(seed, 7) - 0.5) * 6.2;
    this.avz = sideRollBias;

    this.basinJitterX = (hash01(seed, 8) - 0.5) * 0.24;
    this.basinJitterZ = (hash01(seed, 9) - 0.5) * 0.28;

    const keys = Object.keys(this.joints) as RagdollJointKey[];
    keys.forEach((k, idx) => {
      const j = this.joints[k];
      const init = initialPose?.[k];
      if (init) {
        j.rx = clamp(init.rx, j.minRx, j.maxRx);
        j.rz = clamp(init.rz, j.minRz, j.maxRz);
      } else {
        j.rx = clamp((hash01(seed, 15 + idx) - 0.5) * 0.7, j.minRx, j.maxRx);
        j.rz = clamp((hash01(seed, 35 + idx) - 0.5) * 0.7, j.minRz, j.maxRz);
      }
      // Chaotic impact-flung joint angular velocities (no spring pulling back!)
      j.vrx = (hash01(seed, 50 + idx) - 0.5) * (9.5 + spd * 1.4);
      j.vrz = (hash01(seed, 70 + idx) - 0.5) * (8.5 + spd * 1.2);
    });
  }

  public applyWorldImpulse(
    worldDirX: number,
    worldDirZ: number,
    strength: number,
    facingAngle: number
  ): void {
    if (!this.active || strength <= 0.05) return;
    const len = Math.hypot(worldDirX, worldDirZ);
    if (len < 1e-4) return;
    const wnx = worldDirX / len;
    const wnz = worldDirZ / len;
    const c = Math.cos(facingAngle);
    const s = Math.sin(facingAngle);
    // Transform world dir -> local enemy space
    const lx = wnx * c - wnz * s;
    const lz = wnx * s + wnz * c;

    this.isSettled = false;
    this.vx += lx * strength;
    this.vz += lz * strength;
    this.vy = Math.max(this.vy, Math.min(1.8, strength * 0.38));
    this.avx += lz * strength * 0.9;
    this.avz -= lx * strength * 0.9;
  }

  public consumeTouchdownEvent(): RagdollTouchdownEvent | null {
    return this.pendingTouchdowns.shift() ?? null;
  }

  public consumeDragStreakStep(): RagdollDragStreakEvent | null {
    return this.pendingDragStreaks.shift() ?? null;
  }

  private pickNearestLyingBasin(): void {
    const rx = wrapAngle(this.rotX);
    const rz = wrapAngle(this.rotZ);
    const dBack = Math.abs(wrapAngle(rx + Math.PI * 0.5)) + Math.abs(rz) * 0.45;
    const dFront = Math.abs(wrapAngle(rx - Math.PI * 0.5)) + Math.abs(rz) * 0.45;
    const dLeft = Math.abs(wrapAngle(rz - Math.PI * 0.5)) + Math.abs(rx) * 0.45;
    const dRight = Math.abs(wrapAngle(rz + Math.PI * 0.5)) + Math.abs(rx) * 0.45;

    const minD = Math.min(dBack, dFront, dLeft, dRight);
    if (minD === dFront) this.settledBasin = 'front';
    else if (minD === dLeft) this.settledBasin = 'left';
    else if (minD === dRight) this.settledBasin = 'right';
    else this.settledBasin = 'back';
  }

  private resolveWorldColliderBounce(ctx: RagdollWorldBounceContext): void {
    const horizSpd = Math.hypot(this.vx, this.vz);
    if (horizSpd < 0.25 && this.bounces > 0) return;

    const c = Math.cos(ctx.facingAngle);
    const s = Math.sin(ctx.facingAngle);
    // Transform local -> world XZ (Three.js rotation.y convention)
    let wx = ctx.rootX + this.x * c + this.z * s;
    let wz = ctx.rootZ - this.x * s + this.z * c;
    let wvx = this.vx * c + this.vz * s;
    let wvz = -this.vx * s + this.vz * c;
    let bounced = false;
    let hitNormalX = 0;
    let hitNormalZ = 0;

    for (let i = 0; i < ctx.colliders.length; i++) {
      const col = ctx.colliders[i]!;
      let nx = 0;
      let nz = 0;
      let pen = 0;
      if (col.kind === 'circle') {
        const dx = wx - col.x;
        const dz = wz - col.z;
        const minD = ctx.corpseRadius + col.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-6 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          nx = dx / d;
          nz = dz / d;
          pen = minD - d;
        }
      } else {
        const cx = clamp(wx, col.x - col.halfWidth, col.x + col.halfWidth);
        const cz = clamp(wz, col.z - col.halfDepth, col.z + col.halfDepth);
        const dx = wx - cx;
        const dz = wz - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-6 && dSq < ctx.corpseRadius * ctx.corpseRadius) {
          const d = Math.sqrt(dSq);
          nx = dx / d;
          nz = dz / d;
          pen = ctx.corpseRadius - d;
        }
      }

      if (pen > 0) {
        wx += nx * pen;
        wz += nz * pen;
        const vn = wvx * nx + wvz * nz;
        if (vn < 0) {
          const restitution = 0.42;
          wvx -= (1 + restitution) * vn * nx;
          wvz -= (1 + restitution) * vn * nz;
          wvx *= 0.8;
          wvz *= 0.8;
          bounced = true;
          hitNormalX = nx;
          hitNormalZ = nz;
        }
      }
    }

    if (bounced) {
      const dx = wx - ctx.rootX;
      const dz = wz - ctx.rootZ;
      this.x = dx * c - dz * s;
      this.z = dx * s + dz * c;
      this.vx = wvx * c - wvz * s;
      this.vz = wvx * s + wvz * c;
      this.avx *= -0.5;
      this.avz *= -0.5;
      if (horizSpd > 1.35 && this.wallBounceCount < 3) {
        this.wallBounceCount++;
        this.pendingTouchdowns.push({
          localX: this.x,
          localZ: this.z,
          speed: horizSpd,
          isFirst: false,
          isWall: true,
          wallAngle: Math.atan2(hitNormalX, hitNormalZ),
        });
      }
    }
  }

  public step(dt: number, floorY = 0.2, worldCtx?: RagdollWorldBounceContext): void {
    if (!this.active || this.isSettled) return;
    const stepDt = Math.min(dt, 0.04);
    this.elapsed += stepDt;

    // 1. Ballistic root torso
    const preVy = this.vy;
    this.vy -= 18.5 * stepDt;
    this.x += this.vx * stepDt;
    this.y += this.vy * stepDt;
    this.z += this.vz * stepDt;

    this.rotX += this.avx * stepDt;
    this.rotY += this.avy * stepDt;
    this.rotZ += this.avz * stepDt;

    if (worldCtx && worldCtx.colliders.length > 0) {
      this.resolveWorldColliderBounce(worldCtx);
    }

    const onFloor = this.y <= floorY;
    if (onFloor) {
      this.y = floorY;
      if (preVy < -0.9 && !this.hasTouchedGround) {
        this.hasTouchedGround = true;
        this.pendingTouchdowns.push({
          localX: this.x,
          localZ: this.z,
          speed: Math.abs(preVy),
          isFirst: true,
          isWall: false,
          wallAngle: 0,
        });
      } else if (preVy < -1.8 && this.bounces < 3) {
        this.pendingTouchdowns.push({
          localX: this.x,
          localZ: this.z,
          speed: Math.abs(preVy),
          isFirst: false,
          isWall: false,
          wallAngle: 0,
        });
      }

      if (this.vy < -1.05) {
        const impact = Math.min(1, Math.abs(this.vy) / 7.5);
        this.vy = -this.vy * 0.28;
        this.vx *= 0.58;
        this.vz *= 0.58;
        this.avx *= 0.44;
        this.avy *= 0.52;
        this.avz *= 0.44;
        this.bounces++;

        // Transfer chaotic ground-slap torque into limbs (seeded uniquely per bounce)
        const keys = Object.keys(this.joints) as RagdollJointKey[];
        keys.forEach((k, idx) => {
          const j = this.joints[k];
          const sx = hash01(this.seed + this.bounces * 19.3, 100 + idx) * 2 - 1;
          const sz = hash01(this.seed + this.bounces * 31.7, 130 + idx) * 2 - 1;
          j.vrx += sx * impact * 7.8;
          j.vrz += sz * impact * 6.8;
        });
      } else {
        this.vy = 0;
        const groundDrag = Math.exp(-8.5 * stepDt);
        this.vx *= groundDrag;
        this.vz *= groundDrag;
        this.avx *= groundDrag;
        this.avy *= groundDrag;
        this.avz *= groundDrag;
        if (this.bounces === 0) this.bounces = 1;
        if (!this.hasTouchedGround) {
          this.hasTouchedGround = true;
          this.pendingTouchdowns.push({
            localX: this.x,
            localZ: this.z,
            speed: Math.hypot(this.vx, this.vz),
            isFirst: true,
            isWall: false,
            wallAngle: 0,
          });
        }

        const slideSpd = Math.hypot(this.vx, this.vz);
        if (slideSpd > 1.1 && this.dragStreaksEmitted < 4) {
          this.dragDistAccum += slideSpd * stepDt;
          if (this.dragDistAccum >= 0.46) {
            this.dragDistAccum -= 0.46;
            this.dragStreaksEmitted++;
            this.pendingDragStreaks.push({
              localX: this.x,
              localZ: this.z,
              localDirX: this.vx / slideSpd,
              localDirZ: this.vz / slideSpd,
            });
          }
        }

        if (this.settledBasin === 'none') {
          this.pickNearestLyingBasin();
        }

        // Gently tip torso onto its nearest natural lying plane (back / front / left side / right side)
        // leaving rotY (floor heading) completely untouched!
        const settle = 1 - Math.exp(-6.5 * stepDt);
        const curRx = wrapAngle(this.rotX);
        const curRz = wrapAngle(this.rotZ);
        if (this.settledBasin === 'back') {
          this.rotX = curRx + wrapAngle(-Math.PI * 0.49 + this.basinJitterX - curRx) * settle;
          this.rotZ = curRz + wrapAngle(this.basinJitterZ - curRz) * settle;
        } else if (this.settledBasin === 'front') {
          this.rotX = curRx + wrapAngle(Math.PI * 0.49 + this.basinJitterX - curRx) * settle;
          this.rotZ = curRz + wrapAngle(this.basinJitterZ - curRz) * settle;
        } else if (this.settledBasin === 'left') {
          this.rotZ = curRz + wrapAngle(Math.PI * 0.49 + this.basinJitterZ - curRz) * settle;
          this.rotX = curRx + wrapAngle(this.basinJitterX - curRx) * settle;
        } else if (this.settledBasin === 'right') {
          this.rotZ = curRz + wrapAngle(-Math.PI * 0.49 + this.basinJitterZ - curRz) * settle;
          this.rotX = curRx + wrapAngle(this.basinJitterX - curRx) * settle;
        }
      }
    }

    // 2. Pure damped free-body hinge joints (NO spring pulling to any fixed pose!)
    const jointDrag = Math.exp(-(this.bounces > 0 ? 5.8 : 1.4) * stepDt);
    const keys = Object.keys(this.joints) as RagdollJointKey[];
    keys.forEach((k, idx) => {
      const j = this.joints[k];
      // Subtle airborne gravity-sag drift before settling
      if (this.bounces === 0) {
        const sag = (hash01(this.seed, 160 + idx) - 0.5) * 2.2;
        j.vrx += sag * stepDt;
      }

      j.vrx *= jointDrag;
      j.vrz *= jointDrag;
      if (Math.abs(j.vrx) < 0.025 && this.bounces > 0) j.vrx = 0;
      if (Math.abs(j.vrz) < 0.025 && this.bounces > 0) j.vrz = 0;

      j.rx += j.vrx * stepDt;
      j.rz += j.vrz * stepDt;

      // Anatomical joint stop limits with soft inelastic bounce
      if (j.rx < j.minRx) {
        j.rx = j.minRx;
        j.vrx = Math.abs(j.vrx) * 0.18;
      } else if (j.rx > j.maxRx) {
        j.rx = j.maxRx;
        j.vrx = -Math.abs(j.vrx) * 0.18;
      }
      if (j.rz < j.minRz) {
        j.rz = j.minRz;
        j.vrz = Math.abs(j.vrz) * 0.18;
      } else if (j.rz > j.maxRz) {
        j.rz = j.maxRz;
        j.vrz = -Math.abs(j.vrz) * 0.18;
      }
    });

    // 3. Sleep settled corpse ragdoll so dead mobs consume 0.00ms CPU!
    if (
      onFloor &&
      this.bounces > 0 &&
      this.settledBasin !== 'none' &&
      this.elapsed > 0.65 &&
      Math.abs(this.vx) + Math.abs(this.vz) + Math.abs(this.vy) < 0.015 &&
      Math.abs(this.avx) + Math.abs(this.avy) + Math.abs(this.avz) < 0.02
    ) {
      let maxJointVel = 0;
      for (const j of Object.values(this.joints)) {
        const v = Math.abs(j.vrx) + Math.abs(j.vrz);
        if (v > maxJointVel) maxJointVel = v;
      }
      if (maxJointVel < 0.025) {
        this.vx = 0;
        this.vy = 0;
        this.vz = 0;
        this.avx = 0;
        this.avy = 0;
        this.avz = 0;
        for (const j of Object.values(this.joints)) {
          j.vrx = 0;
          j.vrz = 0;
        }
        this.isSettled = true;
      }
    }
  }
}
