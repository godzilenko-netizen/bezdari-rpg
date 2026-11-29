import { clamp } from '../../core/math/vec2';

export interface RagdollJointState {
  rx: number;
  rz: number;
  vrx: number;
  vrz: number;
  restRx: number;
  restRz: number;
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

function hash01(seed: number, salt: number): number {
  const x = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function makeJoint(
  restRx: number,
  restRz: number,
  minRx: number,
  maxRx: number,
  minRz: number,
  maxRz: number
): RagdollJointState {
  return { rx: 0, rz: 0, vrx: 0, vrz: 0, restRx, restRz, minRx, maxRx, minRz, maxRz };
}

/**
 * Deterministic multi-joint procedural ragdoll solver for low-poly 3D characters.
 * Simulates ballistic torso launch, floor bounces with friction, and coupled
 * damped spring-pendulum limb flop with anatomical joint limits.
 */
export class ArticulatedRagdoll {
  public active = false;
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

  private targetFlatRotX = -Math.PI * 0.49;

  public readonly joints: Record<RagdollJointKey, RagdollJointState> = {
    spine: makeJoint(0.08, 0.05, -0.45, 0.5, -0.35, 0.35),
    head: makeJoint(-0.22, 0.18, -0.65, 0.55, -0.55, 0.55),
    armL: makeJoint(-0.45, 0.95, -2.6, 1.2, 0.2, 2.3),
    elbowL: makeJoint(-0.55, 0.12, -2.1, 0.05, -0.35, 0.35),
    armR: makeJoint(-0.35, -1.05, -2.6, 1.2, -2.3, -0.2),
    elbowR: makeJoint(-0.65, -0.12, -2.1, 0.05, -0.35, 0.35),
    legL: makeJoint(0.18, 0.24, -1.1, 0.9, -0.1, 0.65),
    kneeL: makeJoint(0.42, 0, 0, 1.85, -0.15, 0.15),
    legR: makeJoint(-0.12, -0.26, -1.1, 0.9, -0.65, 0.1),
    kneeR: makeJoint(0.28, 0, 0, 1.85, -0.15, 0.15),
  };

  public reset(): void {
    this.active = false;
    this.elapsed = 0;
    this.bounces = 0;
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

  public trigger(
    localDirX: number,
    localDirZ: number,
    strength: number,
    seed: number,
    startY = 0.72
  ): void {
    this.reset();
    this.active = true;
    this.y = startY;

    const len = Math.hypot(localDirX, localDirZ);
    const nx = len > 1e-4 ? localDirX / len : 0;
    const nz = len > 1e-4 ? localDirZ / len : -1;

    const spd = clamp(strength, 2.0, 6.5);
    this.vx = nx * spd * 0.75;
    this.vz = nz * spd * 0.75;
    this.vy = 2.4 + hash01(seed, 1) * 1.35 + spd * 0.22;

    // Decide back-fall vs face-plant based on local Z impulse direction
    const faceDown = nz > 0.35;
    this.targetFlatRotX = faceDown ? Math.PI * 0.49 : -Math.PI * 0.49;

    this.avx = (faceDown ? 1 : -1) * (5.2 + hash01(seed, 2) * 3.2);
    this.avy = (hash01(seed, 3) - 0.5) * 4.4;
    this.avz = (hash01(seed, 4) - 0.5) * 3.8 - nx * 2.2;

    const keys = Object.keys(this.joints) as RagdollJointKey[];
    keys.forEach((k, idx) => {
      const j = this.joints[k];
      j.restRx = clamp(j.restRx + (hash01(seed, 10 + idx) - 0.5) * 0.75, j.minRx, j.maxRx);
      j.restRz = clamp(j.restRz + (hash01(seed, 30 + idx) - 0.5) * 0.55, j.minRz, j.maxRz);
      j.vrx = (hash01(seed, 50 + idx) - 0.5) * 14.0;
      j.vrz = (hash01(seed, 70 + idx) - 0.5) * 12.0;
    });
  }

  public step(dt: number, floorY = 0.22): void {
    if (!this.active) return;
    const stepDt = Math.min(dt, 0.04);
    this.elapsed += stepDt;

    // 1. Ballistic root torso
    this.vy -= 18.5 * stepDt;
    this.x += this.vx * stepDt;
    this.y += this.vy * stepDt;
    this.z += this.vz * stepDt;

    this.rotX += this.avx * stepDt;
    this.rotY += this.avy * stepDt;
    this.rotZ += this.avz * stepDt;

    // Floor collision & bounce
    if (this.y <= floorY) {
      this.y = floorY;
      if (this.vy < -1.15) {
        const impact = Math.min(1, Math.abs(this.vy) / 8.0);
        this.vy = -this.vy * 0.34;
        this.vx *= 0.62;
        this.vz *= 0.62;
        this.avx *= 0.48;
        this.avy *= 0.55;
        this.avz *= 0.55;
        this.bounces++;

        // Impart floor-slap inertial kick to limbs!
        let salt = 0;
        for (const j of Object.values(this.joints)) {
          salt++;
          j.vrx += (salt % 2 === 0 ? 1 : -1) * impact * 9.5;
          j.vrz += (salt % 3 === 0 ? -1 : 1) * impact * 7.5;
        }
      } else {
        this.vy = 0;
        const groundDrag = Math.exp(-9.0 * stepDt);
        this.vx *= groundDrag;
        this.vz *= groundDrag;
        this.avx *= groundDrag;
        this.avy *= groundDrag;
        this.avz *= groundDrag;
        if (this.bounces === 0) this.bounces = 1;

        // Smoothly settle torso flat onto flagstones
        const settleRate = 1 - Math.exp(-8.5 * stepDt);
        this.rotX += (this.targetFlatRotX - this.rotX) * settleRate;
        this.rotZ += (clamp(this.rotZ, -0.55, 0.55) - this.rotZ) * settleRate;
      }
    }

    // 2. Coupled spring-pendulum limb joints with anatomical limits
    const stiffness = this.bounces > 0 ? 22.0 : 8.5;
    const damping = this.bounces > 0 ? 6.8 : 2.6;

    for (const j of Object.values(this.joints)) {
      const ax = (j.restRx - j.rx) * stiffness - j.vrx * damping;
      const az = (j.restRz - j.rz) * stiffness - j.vrz * damping;
      j.vrx += ax * stepDt;
      j.vrz += az * stepDt;
      j.rx += j.vrx * stepDt;
      j.rz += j.vrz * stepDt;

      if (j.rx < j.minRx) {
        j.rx = j.minRx;
        j.vrx = Math.abs(j.vrx) * 0.25;
      } else if (j.rx > j.maxRx) {
        j.rx = j.maxRx;
        j.vrx = -Math.abs(j.vrx) * 0.25;
      }
      if (j.rz < j.minRz) {
        j.rz = j.minRz;
        j.vrz = Math.abs(j.vrz) * 0.25;
      } else if (j.rz > j.maxRz) {
        j.rz = j.maxRz;
        j.vrz = -Math.abs(j.vrz) * 0.25;
      }
    }
  }
}
