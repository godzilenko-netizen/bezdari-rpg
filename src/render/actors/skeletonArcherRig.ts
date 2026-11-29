import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { EnemySimState } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { computeMobHeadLookAt } from './headTracking';
import { RagdollClampArm, enforceRagdollAboveGround } from './ragdollGroundClamp';
import { ArticulatedRagdoll } from './ragdollPhysics';

/**
 * Low-Poly Dark-Fantasy Skeleton Archer Rig («Скелет-Лучник»):
 * - Articulated skeletal anatomy: pelvic bone, vertebrae, 3-rib ribcage, skull + jaw + soul-fire eyes,
 *   tattered dark ranger hood/mantle, leather quiver packed with feathered arrows on the back,
 *   curved dark yew recurve bow + bowstring in left hand, and nocked arrow in right hand during draw
 * - Universal head-tracking (eyes locked onto hero without side-to-side head shaking)
 * - 4-point dynamic sole ground-clamp so skeletal feet never sink below y = 0
 * - 2 distinct ranged attack animations (Aimed Power Shot + Low Crouched Quick-Shot)
 * - Free-body multi-joint death ragdoll with zero-clipping floor clamp!
 */
export class SkeletonArcherRig {
  public readonly root = new THREE.Group();
  public readonly pickHitbox: THREE.Mesh;

  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly headGroup = new THREE.Group();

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
  private readonly highlightMats: THREE.MeshStandardMaterial[] = [];
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly socketMat: THREE.MeshStandardMaterial;
  private readonly stringMat: THREE.MeshBasicMaterial;
  private readonly fletchMat: THREE.MeshStandardMaterial;

  private readonly ragdoll = new ArticulatedRagdoll();
  private readonly seedHash: number;
  private idleClock = 0;
  private headYaw = 0;
  private headPitch = -0.06;

  constructor(enemyId: string, mats: PixelMaterialSet) {
    let h = 31;
    for (let i = 0; i < enemyId.length; i++) h = (h * 37 + enemyId.charCodeAt(i)) | 0;
    this.seedHash = Math.abs(h) + 7;

    const boneMat = mats.agedBone.clone();
    const cloakMat = mats.skeletonCloak.clone();
    const quiverMat = mats.quiverLeather.clone();
    const bowWoodMat = mats.roughTimber.clone();
    const ironMat = mats.hammeredIron.clone();
    this.highlightMats.push(boneMat, cloakMat, quiverMat, bowWoodMat, ironMat);

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#9bf2ff',
      emissive: '#38d9f5',
      emissiveIntensity: 2.1,
      roughness: 0.2,
      flatShading: true,
    });
    this.socketMat = new THREE.MeshStandardMaterial({
      color: '#121318',
      roughness: 0.95,
      flatShading: true,
    });
    this.stringMat = new THREE.MeshBasicMaterial({ color: '#d8d2c5' });
    this.fletchMat = new THREE.MeshStandardMaterial({
      color: '#b83232',
      roughness: 0.85,
      flatShading: true,
    });

    const addShadowMesh = (geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(geom, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // Ground Crimson Target Ring (shown on hover)
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.64, 24),
      new THREE.MeshBasicMaterial({
        color: '#e53e3e',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.03;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    // Forgiving picking hitbox
    this.pickHitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 1.72, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.pickHitbox.position.y = 0.86;
    this.pickHitbox.userData['enemyId'] = enemyId;
    this.root.add(this.pickHitbox);

    // Body Hierarchy (~0.92 human height, exact pelvis Y = 0.84 to match bony leg length 0.83)
    this.root.add(this.bodyPivot);
    this.pelvis.position.y = 0.84;
    this.bodyPivot.add(this.pelvis);

    const pelvisBone = addShadowMesh(new THREE.CylinderGeometry(0.16, 0.135, 0.14, 7), boneMat);
    const belt = addShadowMesh(new THREE.CylinderGeometry(0.175, 0.175, 0.055, 8), quiverMat);
    belt.position.y = 0.05;
    const loinFront = addShadowMesh(new THREE.BoxGeometry(0.18, 0.3, 0.04), cloakMat);
    loinFront.position.set(0, -0.15, 0.12);
    const loinBack = addShadowMesh(new THREE.BoxGeometry(0.22, 0.34, 0.04), cloakMat);
    loinBack.position.set(0, -0.17, -0.12);
    this.pelvis.add(pelvisBone, belt, loinFront, loinBack);

    // === SPINE, RIBCAGE, TATTERED SHOULDER MANTLE & BACK QUIVER ===
    this.spine.position.y = 0.08;
    this.pelvis.add(this.spine);

    const spineCol = addShadowMesh(new THREE.CylinderGeometry(0.046, 0.052, 0.48, 6), boneMat);
    spineCol.position.y = 0.24;
    this.spine.add(spineCol);

    // 3 Sculpted Rib Arcs + Sternum
    for (let i = 0; i < 3; i++) {
      const y = 0.22 + i * 0.095;
      const w = 0.145 + i * 0.018;
      const rib = addShadowMesh(new THREE.CylinderGeometry(w, w * 0.94, 0.042, 8), boneMat);
      rib.position.set(0, y, 0.01);
      rib.scale.set(1.12, 1, 0.72);
      this.spine.add(rib);
    }
    const sternum = addShadowMesh(new THREE.BoxGeometry(0.055, 0.24, 0.045), boneMat);
    sternum.position.set(0, 0.32, 0.115);
    const clavicle = addShadowMesh(new THREE.BoxGeometry(0.42, 0.042, 0.055), boneMat);
    clavicle.position.set(0, 0.44, 0.03);
    this.spine.add(sternum, clavicle);

    // Tattered Dark Ranger Shoulder Mantle & Back Scarf
    const mantle = addShadowMesh(new THREE.CylinderGeometry(0.18, 0.26, 0.16, 8), cloakMat);
    mantle.position.set(0, 0.43, -0.01);
    mantle.scale.set(1.18, 1, 0.82);
    const backTatter = addShadowMesh(new THREE.BoxGeometry(0.32, 0.42, 0.035), cloakMat);
    backTatter.position.set(0, 0.22, -0.14);
    backTatter.rotation.x = 0.08;
    this.spine.add(mantle, backTatter);

    // Diagonal Leather Quiver + 4 Feathered Arrows on Back
    const quiverGroup = new THREE.Group();
    quiverGroup.position.set(0.06, 0.28, -0.175);
    quiverGroup.rotation.z = -0.34;
    const quiverTube = addShadowMesh(new THREE.CylinderGeometry(0.065, 0.05, 0.44, 7), quiverMat);
    quiverGroup.add(quiverTube);
    for (let a = 0; a < 4; a++) {
      const ox = ((a % 2) - 0.5) * 0.048;
      const oz = (Math.floor(a / 2) - 0.5) * 0.042;
      const shaft = addShadowMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.2, 4), bowWoodMat);
      shaft.position.set(ox, 0.28, oz);
      const fletch = addShadowMesh(new THREE.BoxGeometry(0.036, 0.075, 0.014), this.fletchMat);
      fletch.position.set(ox, 0.35, oz);
      quiverGroup.add(shaft, fletch);
    }
    this.spine.add(quiverGroup);

    // === SKULL, GLOWING SOUL-FIRE EYES & RANGER HOOD ===
    this.headGroup.position.set(0, 0.52, 0.02);
    this.spine.add(this.headGroup);

    const neckBone = addShadowMesh(new THREE.CylinderGeometry(0.036, 0.042, 0.09, 6), boneMat);
    neckBone.position.y = 0.03;
    const cranium = addShadowMesh(new THREE.DodecahedronGeometry(0.145, 0), boneMat);
    cranium.position.set(0, 0.165, 0.01);
    cranium.scale.set(0.92, 1.04, 1.02);
    const jaw = addShadowMesh(new THREE.BoxGeometry(0.125, 0.068, 0.115), boneMat);
    jaw.position.set(0, 0.065, 0.06);

    const socketGeo = new THREE.BoxGeometry(0.052, 0.048, 0.035);
    const socketL = new THREE.Mesh(socketGeo, this.socketMat);
    socketL.position.set(-0.048, 0.175, 0.13);
    const socketR = new THREE.Mesh(socketGeo, this.socketMat);
    socketR.position.set(0.048, 0.175, 0.13);

    const eyeGeo = new THREE.BoxGeometry(0.028, 0.024, 0.02);
    const eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeL.position.set(-0.048, 0.176, 0.148);
    const eyeR = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeR.position.set(0.048, 0.176, 0.148);

    // Tattered Ranger Hood framing the skull
    const hoodTop = addShadowMesh(new THREE.DodecahedronGeometry(0.178, 0), cloakMat);
    hoodTop.position.set(0, 0.195, -0.028);
    hoodTop.scale.set(1.06, 1.04, 1.08);
    const hoodPoint = addShadowMesh(new THREE.ConeGeometry(0.115, 0.24, 5), cloakMat);
    hoodPoint.position.set(0, 0.21, -0.17);
    hoodPoint.rotation.x = -Math.PI * 0.42;
    this.headGroup.add(neckBone, cranium, jaw, socketL, socketR, eyeL, eyeR, hoodTop, hoodPoint);

    // === LEFT ARM (-X side -> NEGATIVE rotation.z is outward) + CURVED RECURVE BOW ===
    this.armL.position.set(-0.24, 0.43, 0.01);
    const humerusL = addShadowMesh(new THREE.CylinderGeometry(0.034, 0.028, 0.29, 6), boneMat);
    humerusL.position.y = -0.145;
    const shoulderJointL = addShadowMesh(new THREE.OctahedronGeometry(0.046, 0), boneMat);
    this.armL.add(shoulderJointL, humerusL);

    this.elbowL.position.set(0, -0.29, 0);
    const elbowJointL = addShadowMesh(new THREE.OctahedronGeometry(0.038, 0), boneMat);
    const forearmL = addShadowMesh(new THREE.CylinderGeometry(0.03, 0.024, 0.27, 6), boneMat);
    forearmL.position.y = -0.135;
    const handL = addShadowMesh(new THREE.BoxGeometry(0.06, 0.072, 0.068), boneMat);
    handL.position.y = -0.285;

    // Curved Dark Yew Recurve Bow + Bowstring mounted in Left Hand!
    const bowGroup = new THREE.Group();
    bowGroup.position.set(0, -0.29, 0.05);
    bowGroup.rotation.x = Math.PI * 0.5;
    const bowGrip = addShadowMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 5), quiverMat);
    const bowLimbUp = addShadowMesh(new THREE.CylinderGeometry(0.016, 0.022, 0.44, 5), bowWoodMat);
    bowLimbUp.position.set(0, 0.28, -0.06);
    bowLimbUp.rotation.x = -0.28;
    const bowTipUp = addShadowMesh(new THREE.CylinderGeometry(0.011, 0.016, 0.18, 5), bowWoodMat);
    bowTipUp.position.set(0, 0.54, -0.14);
    bowTipUp.rotation.x = -0.52;
    const bowLimbDn = addShadowMesh(new THREE.CylinderGeometry(0.022, 0.016, 0.44, 5), bowWoodMat);
    bowLimbDn.position.set(0, -0.28, -0.06);
    bowLimbDn.rotation.x = 0.28;
    const bowTipDn = addShadowMesh(new THREE.CylinderGeometry(0.016, 0.011, 0.18, 5), bowWoodMat);
    bowTipDn.position.set(0, -0.54, -0.14);
    bowTipDn.rotation.x = 0.52;
    const bowString = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.18, 4), this.stringMat);
    bowString.position.set(0, 0, -0.18);

    // Nocked arrow mounted directly on the bow's arrow rest so it ALWAYS aims dead-straight forward!
    this.nockedArrow.position.set(0.03, 0.02, 0.02);
    const nShaft = addShadowMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.74, 5), bowWoodMat);
    nShaft.rotation.x = Math.PI * 0.5;
    nShaft.position.z = 0.08;
    const nHead = addShadowMesh(new THREE.ConeGeometry(0.024, 0.095, 4), ironMat);
    nHead.rotation.x = Math.PI * 0.5;
    nHead.position.z = 0.46;
    const nFletch = addShadowMesh(new THREE.BoxGeometry(0.045, 0.014, 0.09), this.fletchMat);
    nFletch.position.z = -0.26;
    this.nockedArrow.add(nShaft, nHead, nFletch);
    this.nockedArrow.visible = false;

    bowGroup.add(bowGrip, bowLimbUp, bowTipUp, bowLimbDn, bowTipDn, bowString, this.nockedArrow);

    this.elbowL.add(elbowJointL, forearmL, handL, bowGroup);
    this.armL.add(this.elbowL);
    this.spine.add(this.armL);

    // === RIGHT ARM (+X side -> POSITIVE rotation.z is outward) ===
    this.armR.position.set(0.24, 0.43, 0.01);
    const humerusR = addShadowMesh(new THREE.CylinderGeometry(0.034, 0.028, 0.29, 6), boneMat);
    humerusR.position.y = -0.145;
    const shoulderJointR = addShadowMesh(new THREE.OctahedronGeometry(0.046, 0), boneMat);
    this.armR.add(shoulderJointR, humerusR);

    this.elbowR.position.set(0, -0.29, 0);
    const elbowJointR = addShadowMesh(new THREE.OctahedronGeometry(0.038, 0), boneMat);
    const forearmR = addShadowMesh(new THREE.CylinderGeometry(0.03, 0.024, 0.27, 6), boneMat);
    forearmR.position.y = -0.135;
    const handR = addShadowMesh(new THREE.BoxGeometry(0.06, 0.072, 0.068), boneMat);
    handR.position.y = -0.285;

    this.elbowR.add(elbowJointR, forearmR, handR);
    this.armR.add(this.elbowR);
    this.spine.add(this.armR);

    // === BONY LEGS (Femur + Kneecap + Tibia + Skeletal Foot + 4-Point Sole Markers) ===
    const femurGeo = new THREE.CylinderGeometry(0.042, 0.034, 0.36, 6);
    const tibiaGeo = new THREE.CylinderGeometry(0.034, 0.026, 0.36, 6);
    const kneeCapGeo = new THREE.OctahedronGeometry(0.042, 0);
    const footGeo = new THREE.BoxGeometry(0.088, 0.052, 0.19);

    this.legL.position.set(-0.1, -0.05, 0);
    const femurL = addShadowMesh(femurGeo, boneMat);
    femurL.position.y = -0.18;
    this.kneeL.position.set(0, -0.37, 0);
    const kneeCapL = addShadowMesh(kneeCapGeo, boneMat);
    kneeCapL.position.set(0, 0, 0.03);
    const tibiaL = addShadowMesh(tibiaGeo, boneMat);
    tibiaL.position.y = -0.18;
    const footL = addShadowMesh(footGeo, boneMat);
    footL.position.set(0, -0.375, 0.045);
    const soleLHeel = new THREE.Object3D();
    soleLHeel.position.set(0, -0.402, -0.05);
    const soleLToe = new THREE.Object3D();
    soleLToe.position.set(0, -0.402, 0.14);
    this.kneeL.add(kneeCapL, tibiaL, footL, soleLHeel, soleLToe);
    this.legL.add(femurL, this.kneeL);
    this.pelvis.add(this.legL);

    this.legR.position.set(0.1, -0.05, 0);
    const femurR = addShadowMesh(femurGeo, boneMat);
    femurR.position.y = -0.18;
    this.kneeR.position.set(0, -0.37, 0);
    const kneeCapR = addShadowMesh(kneeCapGeo, boneMat);
    kneeCapR.position.set(0, 0, 0.03);
    const tibiaR = addShadowMesh(tibiaGeo, boneMat);
    tibiaR.position.y = -0.18;
    const footR = addShadowMesh(footGeo, boneMat);
    footR.position.set(0, -0.375, 0.045);
    const soleRHeel = new THREE.Object3D();
    soleRHeel.position.set(0, -0.402, -0.05);
    const soleRToe = new THREE.Object3D();
    soleRToe.position.set(0, -0.402, 0.14);
    this.kneeR.add(kneeCapR, tibiaR, footR, soleRHeel, soleRToe);
    this.legR.add(femurR, this.kneeR);
    this.pelvis.add(this.legR);

    this.soleMarkers.push(soleLHeel, soleLToe, soleRHeel, soleRToe);

    // Full-body ragdoll extremity markers for zero-clipping floor clamp on death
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

  private clampFeetToGround(): void {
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
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.targetRing.visible = false;
    this.nockedArrow.visible = false;
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0.84, 0);
    this.spine.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    // armL is -X -> -PI/2 horizontally outward left; armR is +X -> +PI/2 horizontally outward right
    this.armL.rotation.set(0, 0, -Math.PI * 0.48);
    this.elbowL.rotation.set(0, 0, 0);
    this.armR.rotation.set(0, 0, Math.PI * 0.48);
    this.elbowR.rotation.set(0, 0, 0);
    this.legL.rotation.set(0, 0, 0);
    this.kneeL.rotation.set(0, 0, 0);
    this.legR.rotation.set(0, 0, 0);
    this.kneeR.rotation.set(0, 0, 0);
    this.clampFeetToGround();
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

    for (const mat of this.highlightMats) {
      if (enemy.hitFlash > 0.04) {
        mat.emissive.set('#ff6b52');
        mat.emissiveIntensity = enemy.hitFlash * 0.92;
      } else if (showHover) {
        mat.emissive.set('#b8231a');
        mat.emissiveIntensity = 0.55;
      } else {
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      }
    }

    // === DEATH ARTICULATED FREE-BODY RAGDOLL (ZERO FLOOR CLIPPING!) ===
    if (enemy.aiState === 'dead') {
      this.nockedArrow.visible = false;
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
      this.ragdoll.step(dt, 0.22);
      const r = this.ragdoll;
      const sink = enemy.deathTimer > 3.7 ? clamp((enemy.deathTimer - 3.7) / 0.8, 0, 1) * 0.65 : 0;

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
      if (sink > 0) {
        this.bodyPivot.position.y -= sink;
      }
      this.eyeMat.emissiveIntensity = Math.max(0, 2.0 - enemy.deathTimer * 3.0);
      return;
    }

    if (this.ragdoll.active) this.ragdoll.reset();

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
    this.eyeMat.emissiveIntensity = showHover ? 2.9 : 2.1;

    if (enemy.aiState === 'hitstun') {
      const p = clamp(enemy.stateTimer / 0.2, 0, 1);
      this.spine.rotation.x = -0.35 * p;
      this.headGroup.rotation.set(-0.42 * p, this.headYaw * 0.5, 0);
      this.armL.rotation.set(-0.8 * p, 0, -0.55 * p);
      this.armR.rotation.set(-0.7 * p, 0, 0.55 * p);
      this.clampFeetToGround();
      return;
    }

    if (enemy.aiState === 'windup') {
      // Drawing the bowstring & aiming directly at the hero!
      const t = clamp(enemy.stateTimer / enemy.windupDuration, 0, 1);
      const draw = 1 - Math.pow(1 - t, 2.2);
      this.nockedArrow.visible = true;
      this.nockedArrow.position.z = 0.06 - draw * 0.22;
      this.eyeMat.emissiveIntensity = 2.6 + draw * 0.8;

      if (enemy.attackVariant === 1) {
        // Variant 1: Low Crouched Quick-Shot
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
        // Variant 0: Classic High Aimed Power Shot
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
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetToGround();
      return;
    }

    if (enemy.aiState === 'attack') {
      // Snap release & bow recoil!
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
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetToGround();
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
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetToGround();
      return;
    }

    // Idle skeletal sway with head smoothly locked onto hero
    const sway = Math.sin(enemy.gaitPhase * 1.2);
    this.pelvis.position.y = 0.84 + sway * 0.015;
    this.spine.rotation.set(0.08 + sway * 0.03, 0.16, 0);
    this.armL.rotation.set(-0.62 + sway * 0.05, 0, -0.22);
    this.armR.rotation.set(-0.24 - sway * 0.05, 0, 0.26);
    this.applyHeadLookAt(enemy, dt);
    this.clampFeetToGround();
  }

  public dispose(): void {
    this.highlightMats.forEach((m) => m.dispose());
    this.eyeMat.dispose();
    this.socketMat.dispose();
    this.stringMat.dispose();
    this.fletchMat.dispose();
    (this.targetRing.material as THREE.Material).dispose();
    this.targetRing.geometry.dispose();
    (this.pickHitbox.material as THREE.Material).dispose();
    this.pickHitbox.geometry.dispose();
  }
}
