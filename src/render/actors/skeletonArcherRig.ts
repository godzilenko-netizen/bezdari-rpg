import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { EnemySimState } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { computeMobHeadLookAt } from './headTracking';
import { bakePart, getSharedMobOverlayMaterials, mergeBakedParts } from './mobRigShared';
import { createSpring, resetSpring, stepAngleSpring, stepSpring } from './proceduralAnim';
import { RagdollClampArm, enforceRagdollAboveGround } from './ragdollGroundClamp';
import { ArticulatedRagdoll } from './ragdollPhysics';

interface SharedSkeletonGeoms {
  pelvisBone: THREE.BufferGeometry;
  pelvisBelt: THREE.BufferGeometry;
  pelvisCloak: THREE.BufferGeometry;
  ribcageBone: THREE.BufferGeometry;
  mantleCloak: THREE.BufferGeometry;
  quiverLeather: THREE.BufferGeometry;
  quiverShafts: THREE.BufferGeometry;
  quiverFletch: THREE.BufferGeometry;
  skullBone: THREE.BufferGeometry;
  sockets: THREE.BufferGeometry;
  hoodCloak: THREE.BufferGeometry;
  eye: THREE.BufferGeometry;
  upperArmBone: THREE.BufferGeometry;
  forearmBone: THREE.BufferGeometry;
  bowWood: THREE.BufferGeometry;
  bowGrip: THREE.BufferGeometry;
  bowString: THREE.BufferGeometry;
  nockedShaft: THREE.BufferGeometry;
  nockedHead: THREE.BufferGeometry;
  nockedFletch: THREE.BufferGeometry;
  femurBone: THREE.BufferGeometry;
  tibiaFootBone: THREE.BufferGeometry;
  eyeMatAlive: THREE.MeshStandardMaterial;
  eyeMatDead: THREE.MeshStandardMaterial;
  socketMat: THREE.MeshStandardMaterial;
  stringMat: THREE.MeshBasicMaterial;
  fletchMat: THREE.MeshStandardMaterial;
}

let _skeletonCache: SharedSkeletonGeoms | null = null;

function getSharedSkeletonGeoms(): SharedSkeletonGeoms {
  if (_skeletonCache) return _skeletonCache;

  const quiverMat = new THREE.Matrix4().compose(
    new THREE.Vector3(0.06, 0.28, -0.175),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.34)),
    new THREE.Vector3(1, 1, 1)
  );
  const bakeInQuiver = (raw: THREE.BufferGeometry, lx: number, ly: number, lz: number) => {
    const g = bakePart(raw, lx, ly, lz);
    g.applyMatrix4(quiverMat);
    return g;
  };

  const quiverShaftParts: THREE.BufferGeometry[] = [];
  const quiverFletchParts: THREE.BufferGeometry[] = [];
  for (let a = 0; a < 4; a++) {
    const ox = ((a % 2) - 0.5) * 0.048;
    const oz = (Math.floor(a / 2) - 0.5) * 0.042;
    quiverShaftParts.push(bakeInQuiver(new THREE.CylinderGeometry(0.009, 0.009, 0.2, 4), ox, 0.28, oz));
    quiverFletchParts.push(bakeInQuiver(new THREE.BoxGeometry(0.036, 0.075, 0.014), ox, 0.35, oz));
  }

  const ribParts: THREE.BufferGeometry[] = [
    bakePart(new THREE.CylinderGeometry(0.046, 0.052, 0.48, 6), 0, 0.24, 0),
    bakePart(new THREE.BoxGeometry(0.055, 0.24, 0.045), 0, 0.32, 0.115),
    bakePart(new THREE.BoxGeometry(0.42, 0.042, 0.055), 0, 0.44, 0.03),
  ];
  for (let i = 0; i < 3; i++) {
    const y = 0.22 + i * 0.095;
    const w = 0.145 + i * 0.018;
    ribParts.push(
      bakePart(new THREE.CylinderGeometry(w, w * 0.94, 0.042, 8), 0, y, 0.01, 0, 0, 0, 1.12, 1, 0.72)
    );
  }

  _skeletonCache = {
    pelvisBone: bakePart(new THREE.CylinderGeometry(0.16, 0.135, 0.14, 7), 0, 0, 0),
    pelvisBelt: bakePart(new THREE.CylinderGeometry(0.175, 0.175, 0.055, 8), 0, 0.05, 0),
    pelvisCloak: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.18, 0.3, 0.04), 0, -0.15, 0.12),
      bakePart(new THREE.BoxGeometry(0.22, 0.34, 0.04), 0, -0.17, -0.12),
    ]),
    ribcageBone: mergeBakedParts(ribParts),
    mantleCloak: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.18, 0.26, 0.16, 8), 0, 0.43, -0.01, 0, 0, 0, 1.18, 1, 0.82),
      bakePart(new THREE.BoxGeometry(0.32, 0.42, 0.035), 0, 0.22, -0.14, 0.08, 0, 0),
    ]),
    quiverLeather: bakeInQuiver(new THREE.CylinderGeometry(0.065, 0.05, 0.44, 7), 0, 0, 0),
    quiverShafts: mergeBakedParts(quiverShaftParts),
    quiverFletch: mergeBakedParts(quiverFletchParts),
    skullBone: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.036, 0.042, 0.09, 6), 0, 0.03, 0),
      bakePart(new THREE.DodecahedronGeometry(0.145, 0), 0, 0.165, 0.01, 0, 0, 0, 0.92, 1.04, 1.02),
      bakePart(new THREE.BoxGeometry(0.125, 0.068, 0.115), 0, 0.065, 0.06),
    ]),
    sockets: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.052, 0.048, 0.035), -0.048, 0.175, 0.13),
      bakePart(new THREE.BoxGeometry(0.052, 0.048, 0.035), 0.048, 0.175, 0.13),
    ]),
    hoodCloak: mergeBakedParts([
      bakePart(new THREE.DodecahedronGeometry(0.178, 0), 0, 0.195, -0.028, 0, 0, 0, 1.06, 1.04, 1.08),
      bakePart(new THREE.ConeGeometry(0.115, 0.24, 5), 0, 0.21, -0.17, -Math.PI * 0.42, 0, 0),
    ]),
    eye: new THREE.BoxGeometry(0.028, 0.026, 0.02),
    upperArmBone: mergeBakedParts([
      bakePart(new THREE.OctahedronGeometry(0.046, 0), 0, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.034, 0.028, 0.29, 6), 0, -0.145, 0),
    ]),
    forearmBone: mergeBakedParts([
      bakePart(new THREE.OctahedronGeometry(0.038, 0), 0, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.03, 0.024, 0.27, 6), 0, -0.135, 0),
      bakePart(new THREE.BoxGeometry(0.06, 0.072, 0.068), 0, -0.285, 0),
    ]),
    bowWood: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.016, 0.022, 0.44, 5), 0, 0.28, -0.06, -0.28, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.011, 0.016, 0.18, 5), 0, 0.54, -0.14, -0.52, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.022, 0.016, 0.44, 5), 0, -0.28, -0.06, 0.28, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.016, 0.011, 0.18, 5), 0, -0.54, -0.14, 0.52, 0, 0),
    ]),
    bowGrip: bakePart(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 5), 0, 0, 0),
    bowString: bakePart(new THREE.CylinderGeometry(0.004, 0.004, 1.18, 4), 0, 0, -0.18),
    nockedShaft: bakePart(new THREE.CylinderGeometry(0.01, 0.01, 0.74, 5), 0, 0, 0.08, Math.PI * 0.5, 0, 0),
    nockedHead: bakePart(new THREE.ConeGeometry(0.024, 0.095, 4), 0, 0, 0.46, Math.PI * 0.5, 0, 0),
    nockedFletch: bakePart(new THREE.BoxGeometry(0.045, 0.014, 0.09), 0, 0, -0.26),
    femurBone: bakePart(new THREE.CylinderGeometry(0.042, 0.034, 0.36, 6), 0, -0.18, 0),
    tibiaFootBone: mergeBakedParts([
      bakePart(new THREE.OctahedronGeometry(0.042, 0), 0, 0, 0.03),
      bakePart(new THREE.CylinderGeometry(0.034, 0.026, 0.36, 6), 0, -0.18, 0),
      bakePart(new THREE.BoxGeometry(0.088, 0.052, 0.19), 0, -0.375, 0.045),
    ]),
    eyeMatAlive: new THREE.MeshStandardMaterial({
      color: '#9bf2ff',
      emissive: '#38d9f5',
      emissiveIntensity: 2.1,
      roughness: 0.2,
      flatShading: true,
    }),
    eyeMatDead: new THREE.MeshStandardMaterial({
      color: '#1b2730',
      roughness: 0.9,
      flatShading: true,
    }),
    socketMat: new THREE.MeshStandardMaterial({
      color: '#121318',
      roughness: 0.95,
      flatShading: true,
    }),
    stringMat: new THREE.MeshBasicMaterial({ color: '#d8d2c5' }),
    fletchMat: new THREE.MeshStandardMaterial({
      color: '#b83232',
      roughness: 0.85,
      flatShading: true,
    }),
  };

  return _skeletonCache;
}

/**
 * High-Performance ARPG Skeleton Archer Rig («Скелет-Лучник»):
 * - Shared merged GPU geometries (~15 meshes vs ~44) & zero per-mob material cloning
 * - Undead soul-fire eye-blinking animation
 * - Analytical living foot height (zero updateMatrixWorld per frame) + sleeping settled death ragdoll
 * - 2 distinct ranged attack animations (Aimed Power Shot + Low Crouched Quick-Shot)
 */
export class SkeletonArcherRig {
  public readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly eyeL: THREE.Mesh;
  private readonly eyeR: THREE.Mesh;

  private readonly armL = new THREE.Group();
  private readonly elbowL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly elbowR = new THREE.Group();
  private readonly nockedArrow = new THREE.Group();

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
  private settledPivotY = 0.22;
  private readonly seedHash: number;
  private idleClock = 0;
  private headYaw = 0;
  private headPitch = -0.06;
  private blinkCooldown: number;
  private blinkTimer = 0;
  private eyesDead = false;
  private poseInit = false;
  private readonly sp = {
    pelvisY: createSpring(0.84),
    pivotZ: createSpring(0),
    spineX: createSpring(0.08),
    spineY: createSpring(0.14),
    armLX: createSpring(-0.55),
    armLY: createSpring(0),
    armLZ: createSpring(-0.22),
    elbowLX: createSpring(-0.42),
    armRX: createSpring(-0.22),
    armRY: createSpring(0),
    armRZ: createSpring(0.24),
    elbowRX: createSpring(-0.58),
    legLX: createSpring(-0.08),
    kneeLX: createSpring(0.14),
    legRX: createSpring(0.08),
    kneeRX: createSpring(0.14),
  };

  constructor(enemyId: string, mats: PixelMaterialSet, castDynamicShadows = false) {
    let h = 31;
    for (let i = 0; i < enemyId.length; i++) h = (h * 37 + enemyId.charCodeAt(i)) | 0;
    this.seedHash = Math.abs(h) + 7;
    this.blinkCooldown = 1.8 + (this.seedHash % 42) * 0.1;

    const g = getSharedSkeletonGeoms();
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

    // Shared Ground Crimson Target Ring
    this.targetRing = new THREE.Mesh(overlay.targetRingGeo, overlay.targetRingMat);
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.03;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    // Body Hierarchy
    this.root.add(this.bodyPivot);
    this.pelvis.position.y = 0.84;
    this.bodyPivot.add(this.pelvis);

    this.pelvis.add(
      addPart(g.pelvisBone, mats.agedBone, true),
      addPart(g.pelvisBelt, mats.quiverLeather, false),
      addPart(g.pelvisCloak, mats.skeletonCloak, false)
    );

    // Spine, Ribcage, Mantle & Back Quiver
    this.spine.position.y = 0.08;
    this.pelvis.add(this.spine);
    this.spine.add(
      addPart(g.ribcageBone, mats.agedBone, true),
      addPart(g.mantleCloak, mats.skeletonCloak, true),
      addPart(g.quiverLeather, mats.quiverLeather, false),
      addPart(g.quiverShafts, mats.roughTimber, false, false),
      addPart(g.quiverFletch, g.fletchMat, false, false)
    );

    // Skull, Sockets, Soul-Fire Blinking Eyes & Ranger Hood
    this.headGroup.position.set(0, 0.52, 0.02);
    this.spine.add(this.headGroup);
    this.headGroup.add(
      addPart(g.skullBone, mats.agedBone, true),
      addPart(g.sockets, g.socketMat, false, false),
      addPart(g.hoodCloak, mats.skeletonCloak, true)
    );

    this.eyeL = new THREE.Mesh(g.eye, g.eyeMatAlive);
    this.eyeL.position.set(-0.048, 0.176, 0.148);
    this.eyeR = new THREE.Mesh(g.eye, g.eyeMatAlive);
    this.eyeR.position.set(0.048, 0.176, 0.148);
    this.headGroup.add(this.eyeL, this.eyeR);

    // Left Arm + Recurve Bow + Bow-Mounted Sliding Nocked Arrow
    this.armL.position.set(-0.24, 0.43, 0.01);
    this.armL.add(addPart(g.upperArmBone, mats.agedBone, true));
    this.elbowL.position.set(0, -0.29, 0);
    this.elbowL.add(addPart(g.forearmBone, mats.agedBone, true));

    const bowGroup = new THREE.Group();
    bowGroup.position.set(0, -0.29, 0.05);
    bowGroup.rotation.x = Math.PI * 0.5;
    bowGroup.add(
      addPart(g.bowWood, mats.roughTimber, true),
      addPart(g.bowGrip, mats.quiverLeather, false),
      addPart(g.bowString, g.stringMat, false, false)
    );

    this.nockedArrow.position.set(0.03, 0.02, 0.02);
    this.nockedArrow.add(
      addPart(g.nockedShaft, mats.roughTimber, false, false),
      addPart(g.nockedHead, mats.hammeredIron, false, false),
      addPart(g.nockedFletch, g.fletchMat, false, false)
    );
    this.nockedArrow.visible = false;
    bowGroup.add(this.nockedArrow);

    this.elbowL.add(bowGroup);
    this.armL.add(this.elbowL);
    this.spine.add(this.armL);

    // Right Arm
    this.armR.position.set(0.24, 0.43, 0.01);
    this.armR.add(addPart(g.upperArmBone, mats.agedBone, true));
    this.elbowR.position.set(0, -0.29, 0);
    this.elbowR.add(addPart(g.forearmBone, mats.agedBone, true));
    this.armR.add(this.elbowR);
    this.spine.add(this.armR);

    // Bony Legs + Markers
    this.legL.position.set(-0.1, -0.05, 0);
    this.legL.add(addPart(g.femurBone, mats.agedBone, true));
    this.kneeL.position.set(0, -0.37, 0);
    this.kneeL.add(addPart(g.tibiaFootBone, mats.agedBone, true));
    const soleLHeel = new THREE.Object3D();
    soleLHeel.position.set(0, -0.402, -0.05);
    const soleLToe = new THREE.Object3D();
    soleLToe.position.set(0, -0.402, 0.14);
    this.kneeL.add(soleLHeel, soleLToe);
    this.legL.add(this.kneeL);
    this.pelvis.add(this.legL);

    this.legR.position.set(0.1, -0.05, 0);
    this.legR.add(addPart(g.femurBone, mats.agedBone, true));
    this.kneeR.position.set(0, -0.37, 0);
    this.kneeR.add(addPart(g.tibiaFootBone, mats.agedBone, true));
    const soleRHeel = new THREE.Object3D();
    soleRHeel.position.set(0, -0.402, -0.05);
    const soleRToe = new THREE.Object3D();
    soleRToe.position.set(0, -0.402, 0.14);
    this.kneeR.add(soleRHeel, soleRToe);
    this.legR.add(this.kneeR);
    this.pelvis.add(this.legR);

    this.soleMarkers.push(soleLHeel, soleLToe, soleRHeel, soleRToe);

    const pelvisMarker = new THREE.Object3D();
    this.pelvis.add(pelvisMarker);
    const headTopMarker = new THREE.Object3D();
    headTopMarker.position.set(0, 0.28, 0);
    this.headGroup.add(headTopMarker);
    const elbowLMarker = new THREE.Object3D();
    this.elbowL.add(elbowLMarker);
    const handLMarker = new THREE.Object3D();
    handLMarker.position.set(0, -0.3, 0);
    this.elbowL.add(handLMarker);
    const elbowRMarker = new THREE.Object3D();
    this.elbowR.add(elbowRMarker);
    const handRMarker = new THREE.Object3D();
    handRMarker.position.set(0, -0.3, 0);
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

  /** Fast O(1) analytical foot-height clamp (zero updateMatrixWorld per frame!) */
  private clampFeetAnalytically(): void {
    const reachL =
      0.37 * Math.cos(this.legL.rotation.x) +
      0.402 * Math.cos(this.legL.rotation.x + this.kneeL.rotation.x);
    const reachR =
      0.37 * Math.cos(this.legR.rotation.x) +
      0.402 * Math.cos(this.legR.rotation.x + this.kneeR.rotation.x);
    const neededY = 0.06 + Math.max(reachL, reachR);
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

  public setTPose(): void {
    this.ragdoll.reset();
    this.setVisualState('normal');
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.targetRing.visible = false;
    this.nockedArrow.visible = false;
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0.84, 0);
    this.spine.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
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
      const u = 1 - this.blinkTimer / 0.16;
      const close = Math.sin(u * Math.PI);
      const sy = Math.max(0.06, 1 - close * 0.94);
      this.eyeL.scale.y = sy;
      this.eyeR.scale.y = sy;
      return;
    }
    // Subtle undead soul-fire pulse between blinks
    const pulse = 0.92 + Math.sin(this.idleClock * 5.2 + this.seedHash) * 0.08;
    this.eyeL.scale.y = pulse;
    this.eyeR.scale.y = pulse;
    this.blinkCooldown -= dt;
    if (this.blinkCooldown <= 0) {
      this.blinkTimer = 0.16;
      const r = Math.sin(this.idleClock * 13.7 + this.seedHash) * 0.5 + 0.5;
      this.blinkCooldown = 2.8 + r * 3.2;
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
      basePitch: -0.05,
      maxYaw: 0.95,
      eyeHeightDiff: 0.12,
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
      this.nockedArrow.visible = false;
      const g = getSharedSkeletonGeoms();
      if (!this.eyesDead) {
        this.eyesDead = true;
        this.eyeL.material = g.eyeMatDead;
        this.eyeR.material = g.eyeMatDead;
        this.eyeL.scale.y = 0.2;
        this.eyeR.scale.y = 0.2;
      }

      if (!this.ragdoll.active) {
        const relAngle = enemy.deathImpactAngle - enemy.facingAngle;
        const uniqueSeed =
          this.seedHash +
          enemy.x * 17.3 +
          enemy.z * 31.1 +
          (typeof performance !== 'undefined' ? performance.now() * 0.017 : this.idleClock * 97);
        this.ragdoll.trigger(
          Math.sin(relAngle),
          Math.cos(relAngle),
          enemy.deathImpulse || 4.1,
          uniqueSeed,
          0.84,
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

      const sink = enemy.deathTimer > 3.7 ? clamp((enemy.deathTimer - 3.7) / 0.8, 0, 1) * 0.65 : 0;

      if (!this.ragdoll.isSettled) {
        this.ragdoll.step(dt, 0.22);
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
          0.04
        );
        this.settledPivotY = this.bodyPivot.position.y;
      }

      if (sink > 0) {
        this.bodyPivot.position.y = this.settledPivotY - sink;
      }
      return;
    }

    if (this.ragdoll.active) this.ragdoll.reset();
    if (this.eyesDead) {
      this.eyesDead = false;
      const g = getSharedSkeletonGeoms();
      this.eyeL.material = g.eyeMatAlive;
      this.eyeR.material = g.eyeMatAlive;
    }

    this.updateBlink(dt);

    // Base Living Archer Stance Reset
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0.84, 0);
    this.spine.rotation.set(0.08, 0.14, 0);
    this.armL.rotation.set(-0.55, 0, -0.22);
    this.elbowL.rotation.set(-0.42, 0, 0);
    this.armR.rotation.set(-0.22, 0, 0.24);
    this.elbowR.rotation.set(-0.58, 0, 0);
    this.legL.rotation.set(-0.08, 0, -0.04);
    this.kneeL.rotation.set(0.14, 0, 0);
    this.legR.rotation.set(0.08, 0, 0.04);
    this.kneeR.rotation.set(0.14, 0, 0);
    this.nockedArrow.visible = false;

    if (enemy.aiState === 'hitstun') {
      const p = clamp(enemy.stateTimer / 0.2, 0, 1);
      this.spine.rotation.x = -0.35 * p;
      this.headGroup.rotation.set(-0.42 * p, this.headYaw * 0.5, 0);
      this.armL.rotation.set(-0.8 * p, 0, -0.55 * p);
      this.armR.rotation.set(-0.7 * p, 0, 0.55 * p);
      this.applySkeletonPoseSpring(dt, true);
      this.clampFeetAnalytically();
      return;
    }

    if (enemy.aiState === 'windup') {
      const t = clamp(enemy.stateTimer / enemy.windupDuration, 0, 1);
      const draw = 1 - Math.pow(1 - t, 2.2);
      this.nockedArrow.visible = true;
      this.nockedArrow.position.z = 0.06 - draw * 0.22;

      if (enemy.attackVariant === 1) {
        this.pelvis.position.y = 0.78 - draw * 0.06;
        this.spine.rotation.set(0.18, 0.42 * draw, 0);
        this.armL.rotation.set(-1.38 * draw - 0.15, 0, -0.45 * draw - 0.12);
        this.elbowL.rotation.x = -0.18;
        this.armR.rotation.set(-1.32 * draw, 0, 0.58 * draw);
        this.elbowR.rotation.x = -1.45 * draw;
        this.legL.rotation.x = -0.35 * draw;
        this.kneeL.rotation.x = 0.55 * draw;
        this.legR.rotation.x = 0.22 * draw;
        this.kneeR.rotation.x = 0.42 * draw;
      } else {
        this.spine.rotation.set(-0.04 * draw, 0.58 * draw, 0);
        this.armL.rotation.set(-1.52 * draw - 0.12, 0.22 * draw, -0.18);
        this.elbowL.rotation.x = -0.08;
        this.armR.rotation.set(-1.55 * draw, -0.25 * draw, 0.42 * draw);
        this.elbowR.rotation.x = -1.68 * draw;
        this.legL.rotation.x = -0.18 * draw;
        this.kneeL.rotation.x = 0.22 * draw;
        this.legR.rotation.x = 0.18 * draw;
        this.kneeR.rotation.x = 0.22 * draw;
      }
      this.applySkeletonPoseSpring(dt, false);
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetAnalytically();
      return;
    }

    if (enemy.aiState === 'attack') {
      const t = clamp(enemy.stateTimer / enemy.attackDuration, 0, 1);
      const released = enemy.attackImpactApplied || t >= 0.25;
      this.nockedArrow.visible = !released;
      const recoil = Math.sin(Math.min(1, t * 2.2) * Math.PI);

      this.spine.rotation.set(-0.14 * recoil, 0.48 * (1 - t * 0.5), 0);
      this.armL.rotation.set(-1.55 - 0.24 * recoil, 0.15, -0.24 - 0.15 * recoil);
      this.elbowL.rotation.x = -0.14;
      this.armR.rotation.set(-1.1 + 0.65 * recoil, 0, 0.65 + 0.35 * recoil);
      this.elbowR.rotation.x = -0.55 * (1 - recoil * 0.5);
      this.bodyPivot.position.z = -recoil * 0.14;
      this.applySkeletonPoseSpring(dt, true);
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetAnalytically();
      return;
    }

    if (enemy.aiState === 'chase') {
      const s = Math.sin(enemy.gaitPhase);
      const c = Math.cos(enemy.gaitPhase);
      this.pelvis.position.y = 0.82 + Math.abs(c) * 0.045;
      this.spine.rotation.set(0.14, s * 0.14, 0);
      this.legL.rotation.x = s * 0.66;
      this.kneeL.rotation.x = Math.max(0.08, -s * 0.65 + 0.28);
      this.legR.rotation.x = -s * 0.66;
      this.kneeR.rotation.x = Math.max(0.08, s * 0.65 + 0.28);
      this.armL.rotation.set(-0.72 + s * 0.18, 0, -0.24);
      this.elbowL.rotation.x = -0.38;
      this.armR.rotation.set(-0.22 - s * 0.35, 0, 0.28);
      this.elbowR.rotation.x = -0.62;
      this.applySkeletonPoseSpring(dt, false);
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetAnalytically();
      return;
    }

    const sway = Math.sin(enemy.gaitPhase * 1.2);
    this.pelvis.position.y = 0.84 + sway * 0.015;
    this.spine.rotation.set(0.08 + sway * 0.03, 0.16, 0);
    this.armL.rotation.set(-0.62 + sway * 0.05, 0, -0.22);
    this.armR.rotation.set(-0.24 - sway * 0.05, 0, 0.26);
    this.applySkeletonPoseSpring(dt, false);
    this.applyHeadLookAt(enemy, dt);
    this.clampFeetAnalytically();
  }

  private applySkeletonPoseSpring(dt: number, isSnapState: boolean): void {
    const sp = this.sp;
    if (!this.poseInit || dt <= 0) {
      resetSpring(sp.pelvisY, this.pelvis.position.y);
      resetSpring(sp.pivotZ, this.bodyPivot.position.z);
      resetSpring(sp.spineX, this.spine.rotation.x);
      resetSpring(sp.spineY, this.spine.rotation.y);
      resetSpring(sp.armLX, this.armL.rotation.x);
      resetSpring(sp.armLY, this.armL.rotation.y);
      resetSpring(sp.armLZ, this.armL.rotation.z);
      resetSpring(sp.elbowLX, this.elbowL.rotation.x);
      resetSpring(sp.armRX, this.armR.rotation.x);
      resetSpring(sp.armRY, this.armR.rotation.y);
      resetSpring(sp.armRZ, this.armR.rotation.z);
      resetSpring(sp.elbowRX, this.elbowR.rotation.x);
      resetSpring(sp.legLX, this.legL.rotation.x);
      resetSpring(sp.kneeLX, this.kneeL.rotation.x);
      resetSpring(sp.legRX, this.legR.rotation.x);
      resetSpring(sp.kneeRX, this.kneeR.rotation.x);
      this.poseInit = true;
      return;
    }

    const baseK = isSnapState ? 290 : 175;
    const baseD = isSnapState ? 21.5 : 18.5;

    stepSpring(sp.pelvisY, this.pelvis.position.y, baseK * 1.1, baseD * 1.05, dt);
    stepSpring(sp.pivotZ, this.bodyPivot.position.z, baseK * 1.1, baseD * 1.05, dt);
    stepAngleSpring(sp.spineX, this.spine.rotation.x, baseK * 0.95, baseD * 0.92, dt);
    stepAngleSpring(sp.spineY, this.spine.rotation.y, baseK * 0.95, baseD * 0.92, dt);
    stepAngleSpring(sp.armLX, this.armL.rotation.x, baseK * 0.9, baseD * 0.88, dt);
    stepAngleSpring(sp.armLY, this.armL.rotation.y, baseK * 0.9, baseD * 0.88, dt);
    stepAngleSpring(sp.armLZ, this.armL.rotation.z, baseK * 0.9, baseD * 0.88, dt);
    stepAngleSpring(sp.elbowLX, this.elbowL.rotation.x, baseK * 0.78, baseD * 0.8, dt);
    stepAngleSpring(sp.armRX, this.armR.rotation.x, baseK * 0.9, baseD * 0.86, dt);
    stepAngleSpring(sp.armRY, this.armR.rotation.y, baseK * 0.9, baseD * 0.86, dt);
    stepAngleSpring(sp.armRZ, this.armR.rotation.z, baseK * 0.9, baseD * 0.86, dt);
    stepAngleSpring(sp.elbowRX, this.elbowR.rotation.x, baseK * 0.78, baseD * 0.78, dt);
    stepAngleSpring(sp.legLX, this.legL.rotation.x, baseK * 1.05, baseD * 1.0, dt);
    stepAngleSpring(sp.kneeLX, this.kneeL.rotation.x, baseK * 0.95, baseD * 0.95, dt);
    stepAngleSpring(sp.legRX, this.legR.rotation.x, baseK * 1.05, baseD * 1.0, dt);
    stepAngleSpring(sp.kneeRX, this.kneeR.rotation.x, baseK * 0.95, baseD * 0.95, dt);

    this.pelvis.position.y = sp.pelvisY.value;
    this.bodyPivot.position.z = sp.pivotZ.value;
    this.spine.rotation.set(sp.spineX.value, sp.spineY.value, 0);
    this.armL.rotation.set(sp.armLX.value, sp.armLY.value, sp.armLZ.value);
    this.elbowL.rotation.x = sp.elbowLX.value;
    this.armR.rotation.set(sp.armRX.value, sp.armRY.value, sp.armRZ.value);
    this.elbowR.rotation.x = sp.elbowRX.value;
    this.legL.rotation.x = sp.legLX.value;
    this.kneeL.rotation.x = sp.kneeLX.value;
    this.legR.rotation.x = sp.legRX.value;
    this.kneeR.rotation.x = sp.kneeRX.value;
  }

  public dispose(): void {
    // All geometries and materials are shared across skeleton archer instances!
  }
}
