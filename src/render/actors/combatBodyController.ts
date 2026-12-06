import * as THREE from 'three';
import type {
  EnemyBodyPhysicsProfile,
  EnemySurfaceKind,
  HitImpactRecord,
} from '../../core/combat/impactProfile';
import { computeRagdollLaunchSpeed } from '../../core/combat/impactProfile';
import { clamp } from '../../core/math/vec2';
import type { EnemySimState, StaticCollider } from '../../core/world/polygonWorld';
import { createSpring, resetSpring, stepSpring } from './proceduralAnim';
import type { RagdollClampArm } from './ragdollGroundClamp';
import { enforceRagdollAboveGround } from './ragdollGroundClamp';
import { ArticulatedRagdoll } from './ragdollPhysics';

export interface RigBoneMap {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  elbowL: THREE.Group;
  armR: THREE.Group;
  elbowR: THREE.Group;
  legL: THREE.Group;
  kneeL: THREE.Group;
  legR: THREE.Group;
  kneeR: THREE.Group;
  ragdollMarkers: THREE.Object3D[];
  ragdollArms: RagdollClampArm[];
  bodyMeshes: THREE.Mesh[];
}

export interface TorsoAttachmentScale {
  x: number;
  y: number;
  z: number;
}

export type CombatBodyEvent =
  | {
      kind: 'touchdown';
      worldX: number;
      worldZ: number;
      speed: number;
      isFirst: boolean;
      mass: number;
      surfaceKind: EnemySurfaceKind;
      impactAngle: number;
      scale: number;
    }
  | {
      kind: 'wall_hit';
      worldX: number;
      worldZ: number;
      impactAngle: number;
      surfaceKind: EnemySurfaceKind;
    }
  | {
      kind: 'drag_streak';
      worldX: number;
      worldZ: number;
      angle: number;
      surfaceKind: EnemySurfaceKind;
    }
  | { kind: 'freeze_shatter'; worldX: number; worldZ: number; scale: number }
  | { kind: 'ignite_char'; worldX: number; worldZ: number; scale: number };

interface SharedCombatOverlayAssets {
  woundGeo: THREE.BufferGeometry;
  fleshWoundMat: THREE.MeshStandardMaterial;
  ichorWoundMat: THREE.MeshStandardMaterial;
  arrowShaftGeo: THREE.BufferGeometry;
  arrowFletchGeo: THREE.BufferGeometry;
  arrowShaftMat: THREE.MeshStandardMaterial;
  arrowFletchMat: THREE.MeshStandardMaterial;
  charredMat: THREE.MeshStandardMaterial;
}

let _sharedOverlay: SharedCombatOverlayAssets | null = null;

function getSharedCombatOverlayAssets(): SharedCombatOverlayAssets {
  if (_sharedOverlay) return _sharedOverlay;

  const arrowShaftGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.56, 5);
  arrowShaftGeo.rotateX(Math.PI * 0.5);
  const arrowFletchGeo = new THREE.BoxGeometry(0.044, 0.012, 0.088);

  _sharedOverlay = {
    woundGeo: new THREE.BoxGeometry(0.16, 0.036, 0.032),
    fleshWoundMat: new THREE.MeshStandardMaterial({
      color: '#4c0f15',
      roughness: 0.72,
      metalness: 0.05,
      flatShading: true,
    }),
    ichorWoundMat: new THREE.MeshStandardMaterial({
      color: '#45121e',
      roughness: 0.7,
      metalness: 0.05,
      flatShading: true,
    }),
    arrowShaftGeo,
    arrowFletchGeo,
    arrowShaftMat: new THREE.MeshStandardMaterial({
      color: '#6b4c35',
      roughness: 0.88,
      flatShading: true,
    }),
    arrowFletchMat: new THREE.MeshStandardMaterial({
      color: '#991b1b',
      roughness: 0.85,
      flatShading: true,
    }),
    charredMat: new THREE.MeshStandardMaterial({
      color: '#1c1917',
      emissive: '#431407',
      emissiveIntensity: 0.42,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    }),
  };

  return _sharedOverlay;
}

export class CombatBodyController {
  public readonly ragdoll = new ArticulatedRagdoll();
  private readonly events: CombatBodyEvent[] = [];

  private readonly woundMeshes: THREE.Mesh[] = [];
  private readonly arrowSlots: THREE.Group[] = [];
  private nextArrowSlot = 0;

  private readonly spReactPitch = createSpring(0);
  private readonly spReactRoll = createSpring(0);
  private readonly spReactYaw = createSpring(0);
  private readonly spReactHeadX = createSpring(0);
  private readonly spReactHeadZ = createSpring(0);
  private readonly spReactDip = createSpring(0);

  private lastProcessedImpactSeq = -1;
  private hasCritOrKillWound = false;
  private settledPivotY: number;
  private shattered = false;
  public isCharred = false;
  private readonly torsoScale: TorsoAttachmentScale;

  constructor(
    private readonly bones: RigBoneMap,
    public readonly profile: EnemyBodyPhysicsProfile,
    private readonly seedHash: number,
    torsoScale?: TorsoAttachmentScale
  ) {
    this.settledPivotY = profile.corpseFloorY;
    this.torsoScale = torsoScale ?? { x: 0.2, y: 0.24, z: 0.16 };

    const assets = getSharedCombatOverlayAssets();
    const s = this.torsoScale;

    // Pre-allocate up to 3 wound decals on spine (zero runtime allocations!)
    if (profile.allowWounds) {
      const woundMat =
        profile.surfaceKind === 'ichor' ? assets.ichorWoundMat : assets.fleshWoundMat;
      const specs = [
        { px: -0.35 * s.x, py: 1.05 * s.y, pz: 1.04 * s.z, rz: 0.42 },
        { px: 0.42 * s.x, py: 1.42 * s.y, pz: 1.02 * s.z, rz: -0.52 },
        { px: 0.05 * s.x, py: 0.85 * s.y, pz: -1.02 * s.z, rz: 0.28 },
      ];
      for (const sp of specs) {
        const wm = new THREE.Mesh(assets.woundGeo, woundMat);
        wm.position.set(sp.px, sp.py, sp.pz);
        wm.rotation.z = sp.rz;
        const wScale = clamp(s.x / 0.2, 0.85, 2.2);
        wm.scale.set(wScale, wScale, 1);
        wm.visible = false;
        this.bones.spine.add(wm);
        this.woundMeshes.push(wm);
      }
    }

    // Pre-allocate up to 3 stuck arrows on spine (zero runtime allocations!)
    if (profile.allowStuckArrows) {
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        const shaft = new THREE.Mesh(assets.arrowShaftGeo, assets.arrowShaftMat);
        const fletch = new THREE.Mesh(assets.arrowFletchGeo, assets.arrowFletchMat);
        fletch.position.z = -0.24;
        g.add(shaft, fletch);
        g.visible = false;
        this.bones.spine.add(g);
        this.arrowSlots.push(g);
      }
    }
  }

  public get isRagdollActive(): boolean {
    return this.ragdoll.active || this.shattered;
  }

  private processIncomingHit(enemy: EnemySimState, impact: HitImpactRecord): void {
    const relAngle = impact.angle - enemy.facingAngle;
    const lx = Math.sin(relAngle);
    const lz = Math.cos(relAngle);

    // Weighted directional spring kick (heavy Brute barely flinches, Goblin snaps sharply)
    const invSqrtMass = 1 / Math.sqrt(Math.max(0.5, this.profile.mass));
    const g = Math.min(2.6, impact.power * this.profile.hitReactScale * invSqrtMass);

    this.spReactPitch.velocity += lz * g * 5.2;
    this.spReactRoll.velocity += -lx * g * 4.4;
    this.spReactYaw.velocity += (lx >= 0 ? 1 : -1) * g * 3.4;
    this.spReactHeadX.velocity += lz * g * 7.2;
    this.spReactHeadZ.velocity += -lx * g * 5.6;
    this.spReactDip.velocity -= Math.min(0.65, g * 0.35);

    if (impact.isCrit || impact.isKill) {
      this.hasCritOrKillWound = true;
    }

    if (impact.isArrow && this.profile.allowStuckArrows && this.arrowSlots.length > 0) {
      const slotIdx = this.nextArrowSlot % this.arrowSlots.length;
      this.nextArrowSlot++;
      const slot = this.arrowSlots[slotIdx]!;
      const len = Math.hypot(lx, lz);
      const dirX = len > 1e-4 ? lx / len : 0;
      const dirZ = len > 1e-4 ? lz / len : 1;
      const heightVar = (slotIdx - 1) * 0.22;
      // Mount on entry side of torso; point +Z inward along arrow travel direction
      slot.position.set(
        -dirX * this.torsoScale.x * 0.85,
        this.torsoScale.y * clamp(impact.hitHeightRatio * 1.45 + heightVar, 0.45, 1.85),
        -dirZ * this.torsoScale.z * 0.85
      );
      slot.rotation.set(0.1 + slotIdx * 0.06, Math.atan2(dirX, dirZ), 0);
      slot.visible = true;
    }
  }

  private syncWoundVisibility(enemy: EnemySimState): void {
    if (this.woundMeshes.length === 0) return;
    const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0;
    if (this.woundMeshes[0]) this.woundMeshes[0].visible = hpRatio <= 0.68;
    if (this.woundMeshes[1]) this.woundMeshes[1].visible = hpRatio <= 0.36;
    if (this.woundMeshes[2]) {
      this.woundMeshes[2].visible = this.hasCritOrKillWound || enemy.aiState === 'dead';
    }
  }

  public stepLiving(enemy: EnemySimState, dt: number): void {
    if (enemy.lastImpact && enemy.lastImpact.seq !== this.lastProcessedImpactSeq) {
      this.lastProcessedImpactSeq = enemy.lastImpact.seq;
      this.processIncomingHit(enemy, enemy.lastImpact);
    }

    this.syncWoundVisibility(enemy);

    if (dt > 0) {
      const stiff = 210;
      const damp = 17.5;
      stepSpring(this.spReactPitch, 0, stiff, damp, dt);
      stepSpring(this.spReactRoll, 0, stiff, damp, dt);
      stepSpring(this.spReactYaw, 0, stiff * 0.9, damp, dt);
      stepSpring(this.spReactHeadX, 0, stiff * 1.1, damp * 0.9, dt);
      stepSpring(this.spReactHeadZ, 0, stiff * 1.1, damp * 0.9, dt);
      stepSpring(this.spReactDip, 0, stiff * 1.3, damp * 1.1, dt);
    }
  }

  public applyAdditiveHitReact(): void {
    const pitch = clamp(this.spReactPitch.value, -0.52, 0.52);
    const roll = clamp(this.spReactRoll.value, -0.45, 0.45);
    const yaw = clamp(this.spReactYaw.value, -0.45, 0.45);
    const dip = clamp(this.spReactDip.value, -0.14, 0.04);

    if (
      Math.abs(pitch) +
        Math.abs(roll) +
        Math.abs(yaw) +
        Math.abs(this.spReactHeadX.value) +
        Math.abs(dip) <
      1e-4
    ) {
      return;
    }

    this.bones.pelvis.position.y = Math.max(0.15, this.bones.pelvis.position.y + dip);
    this.bones.spine.rotation.x += pitch;
    this.bones.spine.rotation.y += yaw;
    this.bones.spine.rotation.z += roll;
    this.bones.head.rotation.x += clamp(this.spReactHeadX.value, -0.58, 0.58);
    this.bones.head.rotation.z += clamp(this.spReactHeadZ.value, -0.48, 0.48);
  }

  public stepDead(
    enemy: EnemySimState,
    dt: number,
    colliders?: readonly StaticCollider[]
  ): void {
    if (enemy.lastImpact && enemy.lastImpact.seq !== this.lastProcessedImpactSeq) {
      this.lastProcessedImpactSeq = enemy.lastImpact.seq;
      this.processIncomingHit(enemy, enemy.lastImpact);
    }
    this.syncWoundVisibility(enemy);

    if (this.shattered) {
      return;
    }

    if (!this.ragdoll.active) {
      const style = enemy.deathStyle ?? 'standard';
      if (style === 'freeze_shatter') {
        this.shattered = true;
        this.bones.bodyPivot.visible = false;
        this.events.push({
          kind: 'freeze_shatter',
          worldX: enemy.x,
          worldZ: enemy.z,
          scale: enemy.scale,
        });
        return;
      }

      if (style === 'ignite_char') {
        this.isCharred = true;
        const charred = getSharedCombatOverlayAssets().charredMat;
        for (let i = 0; i < this.bones.bodyMeshes.length; i++) {
          this.bones.bodyMeshes[i]!.material = charred;
        }
        this.events.push({
          kind: 'ignite_char',
          worldX: enemy.x,
          worldZ: enemy.z,
          scale: enemy.scale,
        });
      }

      const relAngle = enemy.deathImpactAngle - enemy.facingAngle;
      const launchSpeed =
        enemy.deathImpulse > 0
          ? enemy.deathImpulse
          : enemy.lastImpact
            ? computeRagdollLaunchSpeed(enemy.lastImpact, this.profile.mass)
            : 3.9 / Math.pow(this.profile.mass, 0.72);

      const isDotCollapse = style === 'dot_collapse';
      const isHeavyLaunch = style === 'heavy_launch';
      const uniqueSeed = this.seedHash + enemy.x * 13.7 + enemy.z * 29.3;

      this.ragdoll.trigger(
        Math.sin(relAngle),
        Math.cos(relAngle),
        launchSpeed,
        uniqueSeed,
        this.profile.standingPelvisY,
        {
          spine: { rx: this.bones.spine.rotation.x, rz: this.bones.spine.rotation.z },
          head: { rx: this.bones.head.rotation.x, rz: this.bones.head.rotation.z },
          armL: { rx: this.bones.armL.rotation.x, rz: this.bones.armL.rotation.z },
          elbowL: { rx: this.bones.elbowL.rotation.x, rz: this.bones.elbowL.rotation.z },
          armR: { rx: this.bones.armR.rotation.x, rz: this.bones.armR.rotation.z },
          elbowR: { rx: this.bones.elbowR.rotation.x, rz: this.bones.elbowR.rotation.z },
          legL: { rx: this.bones.legL.rotation.x, rz: this.bones.legL.rotation.z },
          kneeL: { rx: this.bones.kneeL.rotation.x, rz: this.bones.kneeL.rotation.z },
          legR: { rx: this.bones.legR.rotation.x, rz: this.bones.legR.rotation.z },
          kneeR: { rx: this.bones.kneeR.rotation.x, rz: this.bones.kneeR.rotation.z },
        },
        {
          isDotCollapse,
          verticalLift: isHeavyLaunch ? 1.18 : 0.96,
          horizontalScale: isHeavyLaunch ? 1.12 : 1.0,
        }
      );
      this.settledPivotY = this.profile.corpseFloorY;
    }

    const sink =
      enemy.deathTimer > 3.7 ? clamp((enemy.deathTimer - 3.7) / 0.8, 0, 1) * 0.65 : 0;

    if (!this.ragdoll.isSettled) {
      const worldCtx =
        colliders && colliders.length > 0
          ? {
              rootX: enemy.x,
              rootZ: enemy.z,
              facingAngle: enemy.facingAngle,
              corpseRadius: this.profile.corpseRadius * enemy.scale,
              colliders,
            }
          : undefined;

      this.ragdoll.step(dt, this.profile.corpseFloorY, worldCtx);
      const r = this.ragdoll;

      this.bones.bodyPivot.position.set(r.x, r.y, r.z);
      this.bones.bodyPivot.rotation.set(r.rotX, r.rotY, r.rotZ);
      this.bones.pelvis.position.set(0, 0, 0);
      this.bones.pelvis.rotation.set(0, 0, 0);
      this.bones.spine.rotation.set(r.joints.spine.rx, 0, r.joints.spine.rz);
      this.bones.head.rotation.set(r.joints.head.rx, 0, r.joints.head.rz);
      this.bones.armL.rotation.set(r.joints.armL.rx, 0, r.joints.armL.rz);
      this.bones.elbowL.rotation.set(r.joints.elbowL.rx, 0, r.joints.elbowL.rz);
      this.bones.armR.rotation.set(r.joints.armR.rx, 0, r.joints.armR.rz);
      this.bones.elbowR.rotation.set(r.joints.elbowR.rx, 0, r.joints.elbowR.rz);
      this.bones.legL.rotation.set(r.joints.legL.rx, 0, r.joints.legL.rz);
      this.bones.kneeL.rotation.set(r.joints.kneeL.rx, 0, r.joints.kneeL.rz);
      this.bones.legR.rotation.set(r.joints.legR.rx, 0, r.joints.legR.rz);
      this.bones.kneeR.rotation.set(r.joints.kneeR.rx, 0, r.joints.kneeR.rz);

      if (this.bones.ragdollMarkers.length > 0) {
        enforceRagdollAboveGround(
          this.bones.root,
          this.bones.bodyPivot,
          enemy.scale,
          this.bones.ragdollMarkers,
          this.bones.ragdollArms,
          this.profile.corpseMinClearance
        );
      }
      this.settledPivotY = this.bones.bodyPivot.position.y;

      const c = Math.cos(enemy.facingAngle);
      const s = Math.sin(enemy.facingAngle);

      let td = this.ragdoll.consumeTouchdownEvent();
      while (td) {
        const wx = enemy.x + (td.localX * c + td.localZ * s) * enemy.scale;
        const wz = enemy.z + (-td.localX * s + td.localZ * c) * enemy.scale;
        if (td.isWall) {
          this.events.push({
            kind: 'wall_hit',
            worldX: wx,
            worldZ: wz,
            impactAngle: td.wallAngle,
            surfaceKind: this.profile.surfaceKind,
          });
        } else {
          this.events.push({
            kind: 'touchdown',
            worldX: wx,
            worldZ: wz,
            speed: td.speed,
            isFirst: td.isFirst,
            mass: this.profile.mass,
            surfaceKind: this.profile.surfaceKind,
            impactAngle: enemy.deathImpactAngle,
            scale: enemy.scale,
          });
        }
        td = this.ragdoll.consumeTouchdownEvent();
      }

      let ds = this.ragdoll.consumeDragStreakStep();
      while (ds) {
        const wx = enemy.x + (ds.localX * c + ds.localZ * s) * enemy.scale;
        const wz = enemy.z + (-ds.localX * s + ds.localZ * c) * enemy.scale;
        const wdx = ds.localDirX * c + ds.localDirZ * s;
        const wdz = -ds.localDirX * s + ds.localDirZ * c;
        this.events.push({
          kind: 'drag_streak',
          worldX: wx,
          worldZ: wz,
          angle: Math.atan2(wdx, wdz),
          surfaceKind: this.profile.surfaceKind,
        });
        ds = this.ragdoll.consumeDragStreakStep();
      }
    }

    if (sink > 0) {
      this.bones.bodyPivot.position.y = this.settledPivotY - sink;
    }
  }

  public applyAoEImpulse(
    worldX: number,
    worldZ: number,
    radius: number,
    force: number,
    enemy: EnemySimState
  ): void {
    if (!this.ragdoll.active || this.shattered || enemy.deathTimer >= 3.5) return;
    const c = Math.cos(enemy.facingAngle);
    const s = Math.sin(enemy.facingAngle);
    const cx = enemy.x + (this.ragdoll.x * c + this.ragdoll.z * s) * enemy.scale;
    const cz = enemy.z + (-this.ragdoll.x * s + this.ragdoll.z * c) * enemy.scale;
    const dx = cx - worldX;
    const dz = cz - worldZ;
    const dist = Math.hypot(dx, dz);
    if (dist > radius) return;
    const falloff = 1 - dist / Math.max(0.2, radius);
    const invMass = 1 / Math.sqrt(Math.max(0.5, this.profile.mass));
    const dirX = dist > 1e-4 ? dx / dist : Math.sin(enemy.facingAngle);
    const dirZ = dist > 1e-4 ? dz / dist : Math.cos(enemy.facingAngle);
    this.ragdoll.applyWorldImpulse(dirX, dirZ, force * falloff * invMass, enemy.facingAngle);
  }

  public consumeEvents(out: CombatBodyEvent[]): void {
    if (this.events.length === 0) return;
    for (let i = 0; i < this.events.length; i++) {
      out.push(this.events[i]!);
    }
    this.events.length = 0;
  }

  public reset(): void {
    this.ragdoll.reset();
    this.events.length = 0;
    this.shattered = false;
    this.isCharred = false;
    this.bones.bodyPivot.visible = true;
    this.bones.bodyPivot.position.set(0, 0, 0);
    this.bones.bodyPivot.rotation.set(0, 0, 0);
    this.lastProcessedImpactSeq = -1;
    this.hasCritOrKillWound = false;
    this.nextArrowSlot = 0;
    for (let i = 0; i < this.woundMeshes.length; i++) {
      this.woundMeshes[i]!.visible = false;
    }
    for (let i = 0; i < this.arrowSlots.length; i++) {
      this.arrowSlots[i]!.visible = false;
    }
    resetSpring(this.spReactPitch, 0);
    resetSpring(this.spReactRoll, 0);
    resetSpring(this.spReactYaw, 0);
    resetSpring(this.spReactHeadX, 0);
    resetSpring(this.spReactHeadZ, 0);
    resetSpring(this.spReactDip, 0);
  }
}
