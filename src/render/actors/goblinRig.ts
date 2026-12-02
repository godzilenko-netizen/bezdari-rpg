import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { EnemySimState } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { computeMobHeadLookAt } from './headTracking';
import {
  bakePart,
  buildConformingBandolierGeometry,
  getSharedMobOverlayMaterials,
  mergeBakedParts,
} from './mobRigShared';
import {
  createSpring,
  easeOutExpo,
  resetSpring,
  stepAngleSpring,
  stepSpring,
} from './proceduralAnim';
import { RagdollClampArm, enforceRagdollAboveGround } from './ragdollGroundClamp';
import { ArticulatedRagdoll } from './ragdollPhysics';

interface SharedGoblinGeoms {
  pelvisRags: THREE.BufferGeometry;
  pelvisLeather: THREE.BufferGeometry;
  torsoSkin: THREE.BufferGeometry;
  torsoRags: THREE.BufferGeometry;
  torsoBandolier: THREE.BufferGeometry;
  torsoBuckle: THREE.BufferGeometry;
  headSkin: THREE.BufferGeometry;
  headFangs: THREE.BufferGeometry;
  earL: THREE.BufferGeometry;
  earR: THREE.BufferGeometry;
  eye: THREE.BufferGeometry;
  armLSkin: THREE.BufferGeometry;
  pauldronIron: THREE.BufferGeometry;
  elbowLSkin: THREE.BufferGeometry;
  elbowLLeather: THREE.BufferGeometry;
  elbowLWood: THREE.BufferGeometry;
  elbowLIron: THREE.BufferGeometry;
  clawsL: THREE.BufferGeometry;
  armRSkin: THREE.BufferGeometry;
  elbowRSkin: THREE.BufferGeometry;
  elbowRLeather: THREE.BufferGeometry;
  cleaverBlade: THREE.BufferGeometry;
  cleaverHilt: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  shinFoot: THREE.BufferGeometry;
  eyeMatAlive: THREE.MeshStandardMaterial;
  eyeMatDead: THREE.MeshStandardMaterial;
  fangMat: THREE.MeshStandardMaterial;
}

let _goblinCache: SharedGoblinGeoms | null = null;

function getSharedGoblinGeoms(): SharedGoblinGeoms {
  if (_goblinCache) return _goblinCache;

  const cleaverRx = Math.PI * 0.44;
  // Build cleaver parts in elbowR local space by composing a group transform manually
  const makeCleaverPart = (
    raw: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    lrz = 0,
    lsz = 1
  ): THREE.BufferGeometry => {
    const g = bakePart(raw, lx, ly, lz, 0, 0, lrz, 1, 1, lsz);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, -0.255, 0.05),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(cleaverRx, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    g.applyMatrix4(m);
    return g;
  };

  _goblinCache = {
    pelvisRags: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.18, 0.2, 0.2, 7), 0, 0, 0),
      bakePart(new THREE.BoxGeometry(0.25, 0.24, 0.06), 0, -0.12, 0.15),
      bakePart(new THREE.BoxGeometry(0.24, 0.22, 0.06), 0, -0.1, -0.15),
    ]),
    pelvisLeather: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.208, 0.208, 0.06, 8), 0, 0.06, 0),
      bakePart(new THREE.BoxGeometry(0.11, 0.12, 0.09), -0.2, 0.02, 0.04),
    ]),
    torsoSkin: bakePart(new THREE.CylinderGeometry(0.205, 0.155, 0.42, 7), 0, 0.21, 0),
    torsoRags: bakePart(new THREE.CylinderGeometry(0.155, 0.195, 0.09, 7), 0, 0.41, 0.02),
    // True 360-degree closed surface-conforming leather bandolier wrapping flush around torso!
    torsoBandolier: buildConformingBandolierGeometry({
      rBot: 0.155,
      rTop: 0.205,
      height: 0.42,
      yMin: 0.075,
      yMax: 0.365,
      strapHalfWidth: 0.032,
      thickness: 0.015,
      shoulderAngleRad: -Math.PI * 0.48,
      segments: 24,
    }),
    torsoBuckle: bakePart(
      new THREE.BoxGeometry(0.068, 0.064, 0.024),
      0,
      0.228,
      0.196,
      -0.115,
      0,
      0.42
    ),
    headSkin: mergeBakedParts([
      bakePart(new THREE.DodecahedronGeometry(0.185, 0), 0, 0, 0, 0, 0, 0, 1.08, 0.94, 1.12),
      bakePart(new THREE.BoxGeometry(0.25, 0.055, 0.14), 0, 0.072, 0.12),
      bakePart(new THREE.BoxGeometry(0.18, 0.075, 0.15), 0, -0.095, 0.1),
      bakePart(new THREE.ConeGeometry(0.044, 0.165, 5), 0, -0.005, 0.2, Math.PI * 0.58, 0, 0),
    ]),
    headFangs: mergeBakedParts([
      bakePart(new THREE.ConeGeometry(0.017, 0.055, 4), -0.045, -0.055, 0.175),
      bakePart(new THREE.ConeGeometry(0.017, 0.055, 4), 0.045, -0.055, 0.175),
    ]),
    earL: bakePart(new THREE.ConeGeometry(0.058, 0.28, 5), -0.1, 0.02, 0, 0, 0, 1.32),
    earR: bakePart(new THREE.ConeGeometry(0.058, 0.28, 5), 0.1, 0.02, 0, 0, 0, -1.32),
    eye: new THREE.BoxGeometry(0.055, 0.034, 0.03),
    armLSkin: mergeBakedParts([
      bakePart(new THREE.DodecahedronGeometry(0.068, 0), 0, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.062, 0.052, 0.26, 6), 0, -0.125, 0),
    ]),
    pauldronIron: mergeBakedParts([
      bakePart(new THREE.DodecahedronGeometry(0.12, 0), -0.02, 0.03, 0, 0, 0, 0, 1.15, 0.78, 1.05),
      bakePart(new THREE.ConeGeometry(0.028, 0.12, 4), -0.08, 0.1, 0, 0, 0, 0.65),
    ]),
    elbowLSkin: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.054, 0.046, 0.25, 6), 0, -0.12, 0),
      bakePart(new THREE.BoxGeometry(0.09, 0.075, 0.095), 0, -0.255, 0),
    ]),
    elbowLLeather: bakePart(new THREE.CylinderGeometry(0.06, 0.055, 0.095, 6), 0, -0.16, 0),
    elbowLWood: bakePart(new THREE.BoxGeometry(0.045, 0.2, 0.16), -0.065, -0.15, 0.02),
    elbowLIron: bakePart(new THREE.BoxGeometry(0.05, 0.045, 0.175), -0.065, -0.15, 0.02),
    clawsL: mergeBakedParts([
      bakePart(new THREE.ConeGeometry(0.015, 0.06, 4), -0.02, -0.305, 0.03, Math.PI, 0, 0),
      bakePart(new THREE.ConeGeometry(0.015, 0.06, 4), 0.02, -0.305, 0.03, Math.PI, 0, 0),
    ]),
    armRSkin: mergeBakedParts([
      bakePart(new THREE.DodecahedronGeometry(0.068, 0), 0, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.062, 0.052, 0.26, 6), 0, -0.125, 0),
    ]),
    elbowRSkin: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.054, 0.046, 0.25, 6), 0, -0.12, 0),
      bakePart(new THREE.BoxGeometry(0.09, 0.075, 0.095), 0, -0.255, 0),
    ]),
    elbowRLeather: bakePart(new THREE.CylinderGeometry(0.06, 0.055, 0.095, 6), 0, -0.16, 0),
    cleaverBlade: mergeBakedParts([
      makeCleaverPart(new THREE.BoxGeometry(0.13, 0.028, 0.045), 0, 0.08, 0),
      makeCleaverPart(new THREE.BoxGeometry(0.095, 0.36, 0.022), 0.015, 0.27, 0),
      makeCleaverPart(new THREE.ConeGeometry(0.055, 0.15, 4), 0.025, 0.5, 0, -0.22, 0.35),
    ]),
    cleaverHilt: makeCleaverPart(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 5), 0, 0, 0),
    thigh: bakePart(new THREE.CylinderGeometry(0.07, 0.054, 0.28, 6), 0, -0.13, 0),
    shinFoot: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.052, 0.04, 0.27, 6), 0, -0.13, 0),
      bakePart(new THREE.BoxGeometry(0.095, 0.055, 0.16), 0, -0.26, 0.04),
    ]),
    eyeMatAlive: new THREE.MeshStandardMaterial({
      color: '#ffe04a',
      emissive: '#ffaa11',
      emissiveIntensity: 1.8,
      roughness: 0.25,
      flatShading: true,
    }),
    eyeMatDead: new THREE.MeshStandardMaterial({
      color: '#3a3428',
      roughness: 0.9,
      flatShading: true,
    }),
    fangMat: new THREE.MeshStandardMaterial({
      color: '#efe7d2',
      roughness: 0.65,
      flatShading: true,
    }),
  };

  return _goblinCache;
}

/**
 * High-Performance ARPG Cave Goblin Rig:
 * - Shared merged GPU geometries (~14 meshes vs ~32) & zero per-mob material cloning
 * - Clean external leather chest bandolier strap (zero torso clipping!)
 * - Organic randomized eye-blinking animation
 * - Analytical living foot height (zero updateMatrixWorld per frame) + sleeping settled death ragdoll
 */
export class GoblinRig {
  public readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly earL = new THREE.Group();
  private readonly earR = new THREE.Group();
  private readonly eyeL: THREE.Mesh;
  private readonly eyeR: THREE.Mesh;

  private readonly armL = new THREE.Group();
  private readonly elbowL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly elbowR = new THREE.Group();

  private readonly legL = new THREE.Group();
  private readonly kneeL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly kneeR = new THREE.Group();

  private readonly soleMarkers: THREE.Object3D[] = [];
  private readonly ragdollMarkers: THREE.Object3D[] = [];
  private readonly ragdollArms: RagdollClampArm[] = [];
  private readonly tmpWorldPos = new THREE.Vector3();

  private readonly targetRing: THREE.Mesh;
  private readonly tintableMeshes: Array<{ mesh: THREE.Mesh; baseMat: THREE.Material }> = [];
  private visualState: 'normal' | 'hover' | 'flash' = 'normal';

  private readonly ragdoll = new ArticulatedRagdoll();
  private settledPivotY = 0.2;
  private bloodPoolEmitted = false;
  private readonly seedHash: number;
  private idleClock = 0;
  private headYaw = 0;
  private headPitch = -0.2;
  private blinkCooldown: number;
  private blinkTimer = 0;
  private eyesDead = false;
  private poseInit = false;
  private readonly gp = {
    pelvisY: createSpring(0.625),
    pivotZ: createSpring(0),
    spineX: createSpring(0.28),
    spineY: createSpring(0),
    armLX: createSpring(-0.26),
    armLZ: createSpring(-0.34),
    elbowLX: createSpring(-0.62),
    armRX: createSpring(-0.34),
    armRZ: createSpring(0.3),
    elbowRX: createSpring(-0.64),
    elbowRZ: createSpring(0),
  };

  constructor(enemyId: string, mats: PixelMaterialSet, castDynamicShadows = false) {
    let h = 17;
    for (let i = 0; i < enemyId.length; i++) h = (h * 31 + enemyId.charCodeAt(i)) | 0;
    this.seedHash = Math.abs(h) + 1;
    this.blinkCooldown = 1.4 + (this.seedHash % 38) * 0.1;

    const g = getSharedGoblinGeoms();
    const overlay = getSharedMobOverlayMaterials();

    const addPart = (
      geom: THREE.BufferGeometry,
      mat: THREE.Material,
      castShadow: boolean,
      tintable = true
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geom, mat);
      m.castShadow = castDynamicShadows && castShadow;
      m.receiveShadow = false;
      if (tintable) this.tintableMeshes.push({ mesh: m, baseMat: mat });
      return m;
    };

    // Lightweight Ground Contact Shadow (0 shadow-map draw calls in ARPG crowds!)
    if (!castDynamicShadows) {
      const contactShadow = new THREE.Mesh(overlay.contactShadowGeo, overlay.contactShadowMat);
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.015;
      this.root.add(contactShadow);
    }

    // Shared Ground Crimson Target Ring (shown on hover)
    this.targetRing = new THREE.Mesh(overlay.targetRingGeo, overlay.targetRingMat);
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.03;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    // Body Hierarchy
    this.root.add(this.bodyPivot);
    this.pelvis.position.y = 0.625;
    this.bodyPivot.add(this.pelvis);

    this.pelvis.add(
      addPart(g.pelvisRags, mats.goblinRags, true),
      addPart(g.pelvisLeather, mats.darkBootsLeather, false)
    );

    // Spine + External Leather Bandolier + Bronze Buckle
    this.spine.position.y = 0.09;
    this.pelvis.add(this.spine);
    this.spine.add(
      addPart(g.torsoSkin, mats.goblinSkin, true),
      addPart(g.torsoRags, mats.goblinRags, false),
      addPart(g.torsoBandolier, mats.darkBootsLeather, false),
      addPart(g.torsoBuckle, mats.agedBronze, false, false)
    );

    // Head + Blinking Eyes + Animated Ears
    this.headGroup.position.set(0, 0.49, 0.08);
    this.spine.add(this.headGroup);
    this.headGroup.add(
      addPart(g.headSkin, mats.goblinSkin, true),
      addPart(g.headFangs, g.fangMat, false, false)
    );

    this.earL.position.set(-0.18, 0.03, -0.02);
    this.earL.add(addPart(g.earL, mats.goblinSkin, false));
    this.earR.position.set(0.18, 0.03, -0.02);
    this.earR.add(addPart(g.earR, mats.goblinSkin, false));
    this.headGroup.add(this.earL, this.earR);

    this.eyeL = new THREE.Mesh(g.eye, g.eyeMatAlive);
    this.eyeL.position.set(-0.068, 0.036, 0.165);
    this.eyeL.rotation.z = -0.18;
    this.eyeR = new THREE.Mesh(g.eye, g.eyeMatAlive);
    this.eyeR.position.set(0.068, 0.036, 0.165);
    this.eyeR.rotation.z = 0.18;
    this.headGroup.add(this.eyeL, this.eyeR);

    // Left Arm + Pauldron + Forearm Scrap Buckler
    this.armL.position.set(-0.225, 0.37, 0.02);
    this.armL.add(
      addPart(g.armLSkin, mats.goblinSkin, true),
      addPart(g.pauldronIron, mats.hammeredIron, false)
    );
    this.elbowL.position.set(0, -0.25, 0);
    this.elbowL.add(
      addPart(g.elbowLSkin, mats.goblinSkin, true),
      addPart(g.elbowLLeather, mats.darkBootsLeather, false),
      addPart(g.elbowLWood, mats.roughTimber, false),
      addPart(g.elbowLIron, mats.hammeredIron, false),
      addPart(g.clawsL, g.fangMat, false, false)
    );
    this.armL.add(this.elbowL);
    this.spine.add(this.armL);

    // Right Arm + Curved Cleaver
    this.armR.position.set(0.225, 0.37, 0.02);
    this.armR.add(addPart(g.armRSkin, mats.goblinSkin, true));
    this.elbowR.position.set(0, -0.25, 0);
    this.elbowR.add(
      addPart(g.elbowRSkin, mats.goblinSkin, true),
      addPart(g.elbowRLeather, mats.darkBootsLeather, false),
      addPart(g.cleaverBlade, mats.hammeredIron, true),
      addPart(g.cleaverHilt, mats.roughTimber, false)
    );
    this.armR.add(this.elbowR);
    this.spine.add(this.armR);

    // Legs + Markers
    this.legL.position.set(-0.11, -0.05, 0);
    this.legL.add(addPart(g.thigh, mats.goblinSkin, true));
    this.kneeL.position.set(0, -0.27, 0);
    this.kneeL.add(addPart(g.shinFoot, mats.goblinSkin, true));
    const soleLHeel = new THREE.Object3D();
    soleLHeel.position.set(0, -0.288, -0.04);
    const soleLToe = new THREE.Object3D();
    soleLToe.position.set(0, -0.288, 0.12);
    this.kneeL.add(soleLHeel, soleLToe);
    this.legL.add(this.kneeL);
    this.pelvis.add(this.legL);

    this.legR.position.set(0.11, -0.05, 0);
    this.legR.add(addPart(g.thigh, mats.goblinSkin, true));
    this.kneeR.position.set(0, -0.27, 0);
    this.kneeR.add(addPart(g.shinFoot, mats.goblinSkin, true));
    const soleRHeel = new THREE.Object3D();
    soleRHeel.position.set(0, -0.288, -0.04);
    const soleRToe = new THREE.Object3D();
    soleRToe.position.set(0, -0.288, 0.12);
    this.kneeR.add(soleRHeel, soleRToe);
    this.legR.add(this.kneeR);
    this.pelvis.add(this.legR);

    this.soleMarkers.push(soleLHeel, soleLToe, soleRHeel, soleRToe);

    const pelvisMarker = new THREE.Object3D();
    this.pelvis.add(pelvisMarker);
    const headTopMarker = new THREE.Object3D();
    headTopMarker.position.set(0, 0.18, 0);
    this.headGroup.add(headTopMarker);
    const elbowLMarker = new THREE.Object3D();
    this.elbowL.add(elbowLMarker);
    const handLMarker = new THREE.Object3D();
    handLMarker.position.set(0, -0.28, 0);
    this.elbowL.add(handLMarker);
    const elbowRMarker = new THREE.Object3D();
    this.elbowR.add(elbowRMarker);
    const handRMarker = new THREE.Object3D();
    handRMarker.position.set(0, -0.28, 0);
    this.elbowR.add(handRMarker);

    this.ragdollMarkers.push(
      pelvisMarker,
      headTopMarker,
      elbowLMarker,
      handLMarker,
      elbowRMarker,
      handRMarker,
      ...this.soleMarkers
    );
    this.ragdollArms.push(
      { shoulder: this.armL, elbow: this.elbowL, handMarker: handLMarker, elbowMarker: elbowLMarker },
      { shoulder: this.armR, elbow: this.elbowR, handMarker: handRMarker, elbowMarker: elbowRMarker }
    );
  }

  private setVisualState(next: 'normal' | 'hover' | 'flash'): void {
    if (this.visualState === next) return;
    this.visualState = next;
    const overlay = getSharedMobOverlayMaterials();
    for (const item of this.tintableMeshes) {
      item.mesh.material =
        next === 'flash'
          ? overlay.hitFlashMat
          : next === 'hover'
            ? overlay.hoverMat
            : item.baseMat;
    }
  }

  /** Fast O(1) analytical foot-height clamp for living states (zero updateMatrixWorld per frame!) */
  private clampFeetAnalytically(): void {
    const reachL =
      0.27 * Math.cos(this.legL.rotation.x) +
      0.288 * Math.cos(this.legL.rotation.x + this.kneeL.rotation.x);
    const reachR =
      0.27 * Math.cos(this.legR.rotation.x) +
      0.288 * Math.cos(this.legR.rotation.x + this.kneeR.rotation.x);
    const neededY = 0.062 + Math.max(reachL, reachR);
    if (this.pelvis.position.y < neededY) {
      this.pelvis.position.y = neededY;
    }
  }

  private clampFeetExactForStudio(): void {
    this.root.updateMatrixWorld(true);
    let minFootY = Infinity;
    for (const marker of this.soleMarkers) {
      marker.getWorldPosition(this.tmpWorldPos);
      if (this.tmpWorldPos.y < minFootY) minFootY = this.tmpWorldPos.y;
    }
    if (minFootY < 0.005) {
      this.bodyPivot.position.y += 0.005 - minFootY;
    }
  }

  public getMinExtremityWorldY(): number {
    this.root.updateMatrixWorld(true);
    let minY = Infinity;
    for (const m of this.ragdollMarkers) {
      m.getWorldPosition(this.tmpWorldPos);
      if (this.tmpWorldPos.y < minY) minY = this.tmpWorldPos.y;
    }
    return minY;
  }

  /**
   * Emits the exact world (x, z) of the fallen goblin's torso once the ragdoll actually lands
   * on the flagstones, so the simulative blood pool expands directly underneath the corpse!
   */
  public consumeLandedCorpseBloodPoint(): { x: number; z: number } | null {
    if (
      !this.ragdoll.active ||
      this.bloodPoolEmitted ||
      this.ragdoll.bounces < 1 ||
      (!this.ragdoll.isSettled && Math.hypot(this.ragdoll.vx, this.ragdoll.vz) > 0.55)
    ) {
      return null;
    }
    this.bloodPoolEmitted = true;
    this.root.updateMatrixWorld(true);
    this.pelvis.getWorldPosition(this.tmpWorldPos);
    return { x: this.tmpWorldPos.x, z: this.tmpWorldPos.z };
  }

  public setTPose(): void {
    this.ragdoll.reset();
    this.setVisualState('normal');
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.targetRing.visible = false;
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0.625, 0);
    this.spine.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.earL.rotation.set(0, 0, 0);
    this.earR.rotation.set(0, 0, 0);
    this.eyeL.scale.y = 1;
    this.eyeR.scale.y = 1;
    this.armL.rotation.set(0, 0, -Math.PI * 0.48);
    this.elbowL.rotation.set(0, 0, 0);
    this.armR.rotation.set(0, 0, Math.PI * 0.48);
    this.elbowR.rotation.set(0, 0, 0);
    this.legL.rotation.set(0, 0, 0);
    this.kneeL.rotation.set(0, 0, 0);
    this.legR.rotation.set(0, 0, 0);
    this.kneeR.rotation.set(0, 0, 0);
    this.clampFeetExactForStudio();
  }

  private updateBlink(dt: number): void {
    if (this.blinkTimer > 0) {
      this.blinkTimer = Math.max(0, this.blinkTimer - dt);
      const u = 1 - this.blinkTimer / 0.14;
      const close = Math.sin(u * Math.PI);
      const sy = Math.max(0.08, 1 - close * 0.92);
      this.eyeL.scale.y = sy;
      this.eyeR.scale.y = sy;
      return;
    }
    this.eyeL.scale.y = 1;
    this.eyeR.scale.y = 1;
    this.blinkCooldown -= dt;
    if (this.blinkCooldown <= 0) {
      this.blinkTimer = 0.14;
      const r = Math.sin(this.idleClock * 17.3 + this.seedHash) * 0.5 + 0.5;
      this.blinkCooldown = r < 0.18 ? 0.24 : 2.4 + r * 3.1;
    }
  }

  private applyHeadLookAt(enemy: EnemySimState, dt: number): void {
    const res = computeMobHeadLookAt({
      enemyX: enemy.x,
      enemyZ: enemy.z,
      enemyFacingAngle: enemy.facingAngle,
      spineYaw: this.spine.rotation.y,
      hasFocus: enemy.hasTargetFocus,
      targetX: enemy.lookTargetX,
      targetZ: enemy.lookTargetZ,
      currentYaw: this.headYaw,
      currentPitch: this.headPitch,
      idleClock: this.idleClock,
      dt,
      basePitch: -0.2,
      maxYaw: 0.95,
      eyeHeightDiff: 0.48,
    });
    this.headYaw = res.yaw;
    this.headPitch = res.pitch;
    this.headGroup.rotation.set(this.headPitch, this.headYaw, 0);
  }

  public update(
    enemy: EnemySimState,
    dt: number,
    isHovered: boolean,
    highlightEnabled: boolean
  ): void {
    this.idleClock += dt;
    this.root.position.set(enemy.x, 0, enemy.z);
    this.root.rotation.y = enemy.facingAngle;

    const showHover = isHovered && highlightEnabled && enemy.aiState !== 'dead';
    this.targetRing.visible = showHover;
    if (showHover) {
      const pulse = 1 + Math.sin(this.idleClock * 8) * 0.06;
      this.targetRing.scale.set(pulse, pulse, 1);
    }

    const nextVisual =
      enemy.hitFlash > 0.04 ? 'flash' : showHover ? 'hover' : 'normal';
    this.setVisualState(nextVisual);

    // === DEATH ARTICULATED FREE-BODY RAGDOLL (SLEEPS ONCE SETTLED -> 0ms CPU!) ===
    if (enemy.aiState === 'dead') {
      this.poseInit = false;
      const g = getSharedGoblinGeoms();
      if (!this.eyesDead) {
        this.eyesDead = true;
        this.eyeL.material = g.eyeMatDead;
        this.eyeR.material = g.eyeMatDead;
        this.eyeL.scale.y = 0.25;
        this.eyeR.scale.y = 0.25;
      }

      if (!this.ragdoll.active) {
        const relAngle = enemy.deathImpactAngle - enemy.facingAngle;
        const uniqueSeed =
          this.seedHash +
          enemy.x * 13.7 +
          enemy.z * 29.3 +
          (typeof performance !== 'undefined' ? performance.now() * 0.017 : this.idleClock * 97);
        this.ragdoll.trigger(
          Math.sin(relAngle),
          Math.cos(relAngle),
          enemy.deathImpulse || 4.0,
          uniqueSeed,
          0.62,
          {
            spine: { rx: this.spine.rotation.x, rz: this.spine.rotation.z },
            head: { rx: this.headGroup.rotation.x, rz: this.headGroup.rotation.z },
            armL: { rx: this.armL.rotation.x, rz: this.armL.rotation.z },
            elbowL: { rx: this.elbowL.rotation.x, rz: this.elbowL.rotation.z },
            armR: { rx: this.armR.rotation.x, rz: this.armR.rotation.z },
            elbowR: { rx: this.elbowR.rotation.x, rz: this.elbowR.rotation.z },
            legL: { rx: this.legL.rotation.x, rz: this.legL.rotation.z },
            kneeL: { rx: this.kneeL.rotation.x, rz: this.kneeL.rotation.z },
            legR: { rx: this.legR.rotation.x, rz: this.legR.rotation.z },
            kneeR: { rx: this.kneeR.rotation.x, rz: this.kneeR.rotation.z },
          }
        );
      }

      const sink = enemy.deathTimer > 3.7 ? clamp((enemy.deathTimer - 3.7) / 0.8, 0, 1) * 0.6 : 0;

      if (!this.ragdoll.isSettled) {
        this.ragdoll.step(dt, 0.2);
        const r = this.ragdoll;
        this.bodyPivot.position.set(r.x, r.y, r.z);
        this.bodyPivot.rotation.set(r.rotX, r.rotY, r.rotZ);
        this.pelvis.position.set(0, 0, 0);
        this.spine.rotation.set(r.joints.spine.rx, 0, r.joints.spine.rz);
        this.headGroup.rotation.set(r.joints.head.rx, 0, r.joints.head.rz);
        this.armL.rotation.set(r.joints.armL.rx, 0, r.joints.armL.rz);
        this.elbowL.rotation.set(r.joints.elbowL.rx, 0, r.joints.elbowL.rz);
        this.armR.rotation.set(r.joints.armR.rx, 0, r.joints.armR.rz);
        this.elbowR.rotation.set(r.joints.elbowR.rx, 0, r.joints.elbowR.rz);
        this.legL.rotation.set(r.joints.legL.rx, 0, r.joints.legL.rz);
        this.kneeL.rotation.set(r.joints.kneeL.rx, 0, r.joints.kneeL.rz);
        this.legR.rotation.set(r.joints.legR.rx, 0, r.joints.legR.rz);
        this.kneeR.rotation.set(r.joints.kneeR.rx, 0, r.joints.kneeR.rz);

        enforceRagdollAboveGround(
          this.root,
          this.bodyPivot,
          1,
          this.ragdollMarkers,
          this.ragdollArms,
          0.038
        );
        this.settledPivotY = this.bodyPivot.position.y;
      }

      if (sink > 0) {
        this.bodyPivot.position.y = this.settledPivotY - sink;
      }
      return;
    }

    if (this.ragdoll.active) {
      this.ragdoll.reset();
      this.bloodPoolEmitted = false;
    }
    if (this.eyesDead) {
      this.eyesDead = false;
      const g = getSharedGoblinGeoms();
      this.eyeL.material = g.eyeMatAlive;
      this.eyeR.material = g.eyeMatAlive;
    }

    this.updateBlink(dt);

    // Base Living Pose Reset
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0.625, 0);
    this.spine.rotation.set(0.28, 0, 0);
    this.earL.rotation.set(0, 0, 0);
    this.earR.rotation.set(0, 0, 0);
    this.armL.rotation.set(-0.26, 0, -0.34);
    this.elbowL.rotation.set(-0.62, 0, 0);
    this.armR.rotation.set(-0.34, 0, 0.3);
    this.elbowR.rotation.set(-0.64, 0, 0);
    this.legL.rotation.set(-0.1, 0, -0.05);
    this.kneeL.rotation.set(0.22, 0, 0);
    this.legR.rotation.set(0.08, 0, 0.05);
    this.kneeR.rotation.set(0.2, 0, 0);

    if (enemy.aiState === 'hitstun') {
      const p = clamp(enemy.stateTimer / 0.2, 0, 1);
      this.spine.rotation.x = -0.38 * p;
      this.headGroup.rotation.set(-0.48 * p, this.headYaw * 0.5, 0);
      this.armL.rotation.set(-0.75 * p, 0, -0.68 * p);
      this.armR.rotation.set(-0.85 * p, 0, 0.68 * p);
      this.applyGoblinPoseDamp(dt, 24);
      this.clampFeetAnalytically();
      return;
    }

    if (enemy.aiState === 'windup') {
      const t = clamp(enemy.stateTimer / enemy.windupDuration, 0, 1);
      if (enemy.attackVariant === 1) {
        this.pelvis.position.y = 0.61 - t * 0.05;
        this.spine.rotation.x = 0.28 + t * 0.14;
        this.spine.rotation.y = -t * 0.92;
        this.armR.rotation.set(-0.35 - t * 0.65, 0, 0.3 + t * 0.95);
        this.elbowR.rotation.set(-0.64 + t * 0.2, 0, -t * 0.85);
        this.armL.rotation.set(-0.45 - t * 0.45, 0, -0.34 - t * 0.18);
        this.elbowL.rotation.x = -0.85;
      } else {
        this.pelvis.position.y = 0.61 - t * 0.06;
        this.spine.rotation.x = 0.28 - t * 0.52;
        this.spine.rotation.y = -t * 0.42;
        this.armR.rotation.set(-0.34 - t * 2.42, 0, 0.3 + t * 0.28);
        this.elbowR.rotation.x = -0.64 - t * 0.58;
        this.armL.rotation.set(-0.2 + t * 0.55, 0, -0.34 - t * 0.35);
      }
      this.applyGoblinPoseDamp(dt, 18);
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetAnalytically();
      return;
    }

    if (enemy.aiState === 'attack') {
      const t = clamp(enemy.stateTimer / enemy.attackDuration, 0, 1);
      const snap = easeOutExpo(Math.min(1, t * 2.15));
      if (enemy.attackVariant === 1) {
        this.spine.rotation.x = 0.42 + snap * 0.18;
        this.spine.rotation.y = -0.92 + snap * 1.84;
        this.armR.rotation.set(-1.0 + snap * 0.35, 0, 1.25 - snap * 1.95);
        this.elbowR.rotation.set(-0.44 + snap * 0.25, 0, -0.85 + snap * 0.45);
        this.armL.rotation.set(-0.9 + snap * 1.25, 0, -0.52 - snap * 0.22);
        this.bodyPivot.position.z = Math.sin(t * Math.PI) * 0.36;
      } else {
        this.spine.rotation.x = -0.24 + snap * 0.96;
        this.spine.rotation.y = -0.42 + snap * 0.88;
        this.armR.rotation.set(-2.76 + snap * 3.12, 0, 0.58 - snap * 0.72);
        this.elbowR.rotation.x = -1.22 + snap * 0.92;
        this.armL.rotation.set(0.35 - snap * 0.5, 0, -0.68 + snap * 0.2);
        this.bodyPivot.position.z = Math.sin(t * Math.PI) * 0.34;
      }
      this.applyGoblinPoseDamp(dt, 28);
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetAnalytically();
      return;
    }

    if (enemy.aiState === 'chase') {
      const s = Math.sin(enemy.gaitPhase);
      const c = Math.cos(enemy.gaitPhase);
      this.pelvis.position.y = 0.59 + Math.abs(c) * 0.06;
      this.spine.rotation.x = 0.42 + Math.abs(s) * 0.08;
      this.spine.rotation.y = s * 0.22;
      this.earL.rotation.y = -0.35;
      this.earR.rotation.y = 0.35;
      this.legL.rotation.x = s * 0.78 - 0.14;
      this.kneeL.rotation.x = Math.max(0.14, -s * 0.7 + 0.38);
      this.legR.rotation.x = -s * 0.78 - 0.14;
      this.kneeR.rotation.x = Math.max(0.14, s * 0.7 + 0.38);
      this.armL.rotation.set(-s * 0.68 - 0.18, 0, -0.38);
      this.elbowL.rotation.x = -0.78;
      this.armR.rotation.set(s * 0.55 - 0.52, 0, 0.34);
      this.elbowR.rotation.x = -0.82;
      this.applyGoblinPoseDamp(dt, 14);
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetAnalytically();
      return;
    }

    // Idle crouch with twitching ears & blinking eyes
    const breath = Math.sin(enemy.gaitPhase * 1.45);
    const twitch = Math.sin(this.idleClock * 6.5) > 0.92 ? 0.22 : 0;
    this.pelvis.position.y = 0.615 + breath * 0.022;
    this.spine.rotation.x = 0.3 + breath * 0.04;
    this.earL.rotation.z = twitch;
    this.earR.rotation.z = -twitch;
    this.armL.rotation.set(-0.26 - breath * 0.06, 0, -0.36);
    this.armR.rotation.set(-0.34 + breath * 0.1, 0, 0.32);
    this.applyGoblinPoseDamp(dt, 12);
    this.applyHeadLookAt(enemy, dt);
    this.clampFeetAnalytically();
  }

  private applyGoblinPoseDamp(dt: number, lambda: number): void {
    const gp = this.gp;
    if (!this.poseInit || dt <= 0) {
      resetSpring(gp.pelvisY, this.pelvis.position.y);
      resetSpring(gp.pivotZ, this.bodyPivot.position.z);
      resetSpring(gp.spineX, this.spine.rotation.x);
      resetSpring(gp.spineY, this.spine.rotation.y);
      resetSpring(gp.armLX, this.armL.rotation.x);
      resetSpring(gp.armLZ, this.armL.rotation.z);
      resetSpring(gp.elbowLX, this.elbowL.rotation.x);
      resetSpring(gp.armRX, this.armR.rotation.x);
      resetSpring(gp.armRZ, this.armR.rotation.z);
      resetSpring(gp.elbowRX, this.elbowR.rotation.x);
      resetSpring(gp.elbowRZ, this.elbowR.rotation.z);
      this.poseInit = true;
      return;
    }

    // 2nd-order damped springs with hierarchical chain lag (pelvis -> spine -> arms -> elbows)
    const isStrike = lambda >= 24;
    const baseK = isStrike ? 310 : lambda >= 16 ? 210 : 155;
    const baseD = isStrike ? 22 : lambda >= 16 ? 19.5 : 17.5;

    stepSpring(gp.pelvisY, this.pelvis.position.y, baseK * 1.12, baseD * 1.05, dt);
    stepSpring(gp.pivotZ, this.bodyPivot.position.z, baseK * 1.12, baseD * 1.05, dt);
    stepAngleSpring(gp.spineX, this.spine.rotation.x, baseK * 0.94, baseD * 0.92, dt);
    stepAngleSpring(gp.spineY, this.spine.rotation.y, baseK * 0.94, baseD * 0.92, dt);
    stepAngleSpring(gp.armLX, this.armL.rotation.x, baseK * 0.88, baseD * 0.86, dt);
    stepAngleSpring(gp.armLZ, this.armL.rotation.z, baseK * 0.88, baseD * 0.86, dt);
    stepAngleSpring(gp.elbowLX, this.elbowL.rotation.x, baseK * 0.76, baseD * 0.78, dt);
    stepAngleSpring(gp.armRX, this.armR.rotation.x, baseK * 0.9, baseD * 0.85, dt);
    stepAngleSpring(gp.armRZ, this.armR.rotation.z, baseK * 0.9, baseD * 0.85, dt);
    stepAngleSpring(gp.elbowRX, this.elbowR.rotation.x, baseK * 0.76, baseD * 0.76, dt);
    stepAngleSpring(gp.elbowRZ, this.elbowR.rotation.z, baseK * 0.76, baseD * 0.76, dt);

    this.pelvis.position.y = gp.pelvisY.value;
    this.bodyPivot.position.z = gp.pivotZ.value;
    this.spine.rotation.set(gp.spineX.value, gp.spineY.value, 0);
    this.armL.rotation.set(gp.armLX.value, 0, gp.armLZ.value);
    this.elbowL.rotation.x = gp.elbowLX.value;
    this.armR.rotation.set(gp.armRX.value, 0, gp.armRZ.value);
    this.elbowR.rotation.set(gp.elbowRX.value, 0, gp.elbowRZ.value);
  }

  public dispose(): void {
    // All geometries and materials are shared across goblin instances (zero per-mob GPU leaks!)
  }
}
