import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { EnemySimState } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { computeMobHeadLookAt } from './headTracking';
import { RagdollClampArm, enforceRagdollAboveGround } from './ragdollGroundClamp';
import { ArticulatedRagdoll } from './ragdollPhysics';

/**
 * Upgraded Low-Poly Dark-Fantasy Cave Goblin Rig:
 * - Both articulated arms clearly silhouetted (spiked pauldron + clawed/buckler left arm, cleaver right arm)
 * - 4-point dynamic sole ground-clamp so feet never sink below the flagstones in any animation
 * - Universal immersive head-tracking (eyes locked onto hero without side-to-side head shaking)
 * - 2 distinct melee attack animations (Overhead Crushing Chop + Horizontal Gut-Slash)
 * - Free-body multi-joint ArticulatedRagdoll on death ("как упали, так и упали")
 */
export class GoblinRig {
  public readonly root = new THREE.Group();
  public readonly pickHitbox: THREE.Mesh;

  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly earL = new THREE.Group();
  private readonly earR = new THREE.Group();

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
  private readonly highlightMats: THREE.MeshStandardMaterial[] = [];
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly fangMat: THREE.MeshStandardMaterial;

  private readonly ragdoll = new ArticulatedRagdoll();
  private readonly seedHash: number;
  private idleClock = 0;
  private headYaw = 0;
  private headPitch = -0.2;

  constructor(enemyId: string, mats: PixelMaterialSet) {
    let h = 17;
    for (let i = 0; i < enemyId.length; i++) h = (h * 31 + enemyId.charCodeAt(i)) | 0;
    this.seedHash = Math.abs(h) + 1;

    const skinMat = mats.goblinSkin.clone();
    const ragsMat = mats.goblinRags.clone();
    const leatherMat = mats.darkBootsLeather.clone();
    const bladeMat = mats.hammeredIron.clone();
    const woodMat = mats.roughTimber.clone();
    this.highlightMats.push(skinMat, ragsMat, leatherMat, bladeMat, woodMat);

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#ffe04a',
      emissive: '#ffaa11',
      emissiveIntensity: 1.75,
      roughness: 0.25,
      flatShading: true,
    });
    this.fangMat = new THREE.MeshStandardMaterial({
      color: '#efe7d2',
      roughness: 0.65,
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
      new THREE.CylinderGeometry(0.56, 0.56, 1.42, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.pickHitbox.position.y = 0.72;
    this.pickHitbox.userData['enemyId'] = enemyId;
    this.root.add(this.pickHitbox);

    // Body Hierarchy (~0.78 scale of Wanderer, base pelvis raised to 0.625 to match leg length)
    this.root.add(this.bodyPivot);
    this.pelvis.position.y = 0.625;
    this.bodyPivot.add(this.pelvis);

    const hipsMesh = addShadowMesh(new THREE.CylinderGeometry(0.18, 0.2, 0.2, 7), ragsMat);
    this.pelvis.add(hipsMesh);

    const loinFront = addShadowMesh(new THREE.BoxGeometry(0.25, 0.24, 0.06), ragsMat);
    loinFront.position.set(0, -0.12, 0.15);
    const loinBack = addShadowMesh(new THREE.BoxGeometry(0.24, 0.22, 0.06), ragsMat);
    loinBack.position.set(0, -0.1, -0.15);
    const beltBand = addShadowMesh(new THREE.CylinderGeometry(0.205, 0.205, 0.06, 8), leatherMat);
    beltBand.position.y = 0.06;
    const beltPouch = addShadowMesh(new THREE.BoxGeometry(0.11, 0.12, 0.09), leatherMat);
    beltPouch.position.set(-0.2, 0.02, 0.04);
    this.pelvis.add(loinFront, loinBack, beltBand, beltPouch);

    // Hunched Spine, Ribs & Cross-Harness
    this.spine.position.y = 0.09;
    this.pelvis.add(this.spine);

    const torso = addShadowMesh(new THREE.CylinderGeometry(0.21, 0.155, 0.42, 7), skinMat);
    torso.position.y = 0.21;
    const chestHarness = addShadowMesh(new THREE.BoxGeometry(0.36, 0.09, 0.31), leatherMat);
    chestHarness.position.set(0, 0.25, 0);
    chestHarness.rotation.z = 0.42;
    const neckWrap = addShadowMesh(new THREE.CylinderGeometry(0.15, 0.19, 0.09, 7), ragsMat);
    neckWrap.position.set(0, 0.41, 0.02);
    this.spine.add(torso, chestHarness, neckWrap);

    // Expressive Goblin Head (brow ridge, hooked nose, jaw + white fangs, notched ears, glowing eyes)
    this.headGroup.position.set(0, 0.49, 0.08);
    this.spine.add(this.headGroup);

    const cranium = addShadowMesh(new THREE.DodecahedronGeometry(0.185, 0), skinMat);
    cranium.scale.set(1.08, 0.94, 1.12);
    const browRidge = addShadowMesh(new THREE.BoxGeometry(0.25, 0.055, 0.14), skinMat);
    browRidge.position.set(0, 0.072, 0.12);
    const jaw = addShadowMesh(new THREE.BoxGeometry(0.18, 0.075, 0.15), skinMat);
    jaw.position.set(0, -0.095, 0.1);
    const fangL = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.055, 4), this.fangMat);
    fangL.position.set(-0.045, -0.055, 0.175);
    const fangR = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.055, 4), this.fangMat);
    fangR.position.set(0.045, -0.055, 0.175);
    const nose = addShadowMesh(new THREE.ConeGeometry(0.044, 0.165, 5), skinMat);
    nose.position.set(0, -0.005, 0.2);
    nose.rotation.x = Math.PI * 0.58;
    this.headGroup.add(cranium, browRidge, jaw, fangL, fangR, nose);

    // Pointed Animated Ears
    const earGeo = new THREE.ConeGeometry(0.058, 0.28, 5);
    this.earL.position.set(-0.18, 0.03, -0.02);
    const earLMesh = addShadowMesh(earGeo, skinMat);
    earLMesh.position.set(-0.1, 0.02, 0);
    earLMesh.rotation.z = 1.32;
    this.earL.add(earLMesh);

    this.earR.position.set(0.18, 0.03, -0.02);
    const earRMesh = addShadowMesh(earGeo, skinMat);
    earRMesh.position.set(0.1, 0.02, 0);
    earRMesh.rotation.z = -1.32;
    this.earR.add(earRMesh);
    this.headGroup.add(this.earL, this.earR);

    // Glowing Amber Eyes
    const eyeGeo = new THREE.BoxGeometry(0.055, 0.032, 0.03);
    const eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeL.position.set(-0.068, 0.036, 0.165);
    eyeL.rotation.z = -0.18;
    const eyeR = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeR.position.set(0.068, 0.036, 0.165);
    eyeR.rotation.z = 0.18;
    this.headGroup.add(eyeL, eyeR);

    // Articulated Left Arm (-X side -> NEGATIVE rotation.z swings OUTWARD!)
    // + Spiked Scrap-Iron Pauldron + Forearm Scrap Buckler + Pale Claws
    this.armL.position.set(-0.225, 0.37, 0.02);
    const shoulderBallL = addShadowMesh(new THREE.DodecahedronGeometry(0.068, 0), skinMat);
    const pauldron = addShadowMesh(new THREE.DodecahedronGeometry(0.12, 0), bladeMat);
    pauldron.scale.set(1.15, 0.78, 1.05);
    pauldron.position.set(-0.02, 0.03, 0);
    const pSpike = addShadowMesh(new THREE.ConeGeometry(0.028, 0.12, 4), bladeMat);
    pSpike.position.set(-0.08, 0.1, 0);
    pSpike.rotation.z = 0.65;
    const upperArmL = addShadowMesh(new THREE.CylinderGeometry(0.062, 0.052, 0.26, 6), skinMat);
    upperArmL.position.y = -0.125;
    this.armL.add(shoulderBallL, pauldron, pSpike, upperArmL);

    this.elbowL.position.set(0, -0.25, 0);
    const forearmL = addShadowMesh(new THREE.CylinderGeometry(0.054, 0.046, 0.25, 6), skinMat);
    forearmL.position.y = -0.12;
    const bracerL = addShadowMesh(new THREE.CylinderGeometry(0.06, 0.055, 0.095, 6), leatherMat);
    bracerL.position.y = -0.16;
    const scrapGuardL = addShadowMesh(new THREE.BoxGeometry(0.045, 0.2, 0.16), woodMat);
    scrapGuardL.position.set(-0.065, -0.15, 0.02);
    const guardRimL = addShadowMesh(new THREE.BoxGeometry(0.05, 0.045, 0.175), bladeMat);
    guardRimL.position.set(-0.065, -0.15, 0.02);
    const clawL = addShadowMesh(new THREE.BoxGeometry(0.09, 0.075, 0.095), skinMat);
    clawL.position.y = -0.255;
    const clawTipL1 = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.06, 4), this.fangMat);
    clawTipL1.position.set(-0.02, -0.305, 0.03);
    clawTipL1.rotation.x = Math.PI;
    const clawTipL2 = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.06, 4), this.fangMat);
    clawTipL2.position.set(0.02, -0.305, 0.03);
    clawTipL2.rotation.x = Math.PI;
    this.elbowL.add(forearmL, bracerL, scrapGuardL, guardRimL, clawL, clawTipL1, clawTipL2);
    this.armL.add(this.elbowL);
    this.spine.add(this.armL);

    // Articulated Right Arm (+X side -> POSITIVE rotation.z swings OUTWARD!) + Curved Notched Cleaver
    this.armR.position.set(0.225, 0.37, 0.02);
    const shoulderBallR = addShadowMesh(new THREE.DodecahedronGeometry(0.068, 0), skinMat);
    const upperArmR = addShadowMesh(new THREE.CylinderGeometry(0.062, 0.052, 0.26, 6), skinMat);
    upperArmR.position.y = -0.125;
    this.armR.add(shoulderBallR, upperArmR);

    this.elbowR.position.set(0, -0.25, 0);
    const forearmR = addShadowMesh(new THREE.CylinderGeometry(0.054, 0.046, 0.25, 6), skinMat);
    forearmR.position.y = -0.12;
    const bracerR = addShadowMesh(new THREE.CylinderGeometry(0.06, 0.055, 0.095, 6), leatherMat);
    bracerR.position.y = -0.16;
    const clawR = addShadowMesh(new THREE.BoxGeometry(0.09, 0.075, 0.095), skinMat);
    clawR.position.y = -0.255;

    const cleaverGroup = new THREE.Group();
    cleaverGroup.position.set(0, -0.255, 0.05);
    cleaverGroup.rotation.x = Math.PI * 0.44;
    const hilt = addShadowMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 5), woodMat);
    const guard = addShadowMesh(new THREE.BoxGeometry(0.13, 0.028, 0.045), bladeMat);
    guard.position.y = 0.08;
    const bladeMain = addShadowMesh(new THREE.BoxGeometry(0.095, 0.36, 0.022), bladeMat);
    bladeMain.position.set(0.015, 0.27, 0);
    const bladeTip = addShadowMesh(new THREE.ConeGeometry(0.055, 0.15, 4), bladeMat);
    bladeTip.scale.set(1.0, 1.0, 0.35);
    bladeTip.position.set(0.025, 0.5, 0);
    bladeTip.rotation.z = -0.22;
    cleaverGroup.add(hilt, guard, bladeMain, bladeTip);

    this.elbowR.add(forearmR, bracerR, clawR, cleaverGroup);
    this.armR.add(this.elbowR);
    this.spine.add(this.armR);

    // Articulated Scurry Legs (Thigh + Shin + Clawed Foot + Sole Ground-Clamp Markers)
    const thighGeo = new THREE.CylinderGeometry(0.07, 0.054, 0.28, 6);
    const shinGeo = new THREE.CylinderGeometry(0.052, 0.04, 0.27, 6);
    const footGeo = new THREE.BoxGeometry(0.095, 0.055, 0.16);

    this.legL.position.set(-0.11, -0.05, 0);
    const thighL = addShadowMesh(thighGeo, skinMat);
    thighL.position.y = -0.13;
    this.kneeL.position.set(0, -0.27, 0);
    const shinL = addShadowMesh(shinGeo, skinMat);
    shinL.position.y = -0.13;
    const footL = addShadowMesh(footGeo, skinMat);
    footL.position.set(0, -0.26, 0.04);
    const soleLHeel = new THREE.Object3D();
    soleLHeel.position.set(0, -0.288, -0.04);
    const soleLToe = new THREE.Object3D();
    soleLToe.position.set(0, -0.288, 0.12);
    this.kneeL.add(shinL, footL, soleLHeel, soleLToe);
    this.legL.add(thighL, this.kneeL);
    this.pelvis.add(this.legL);

    this.legR.position.set(0.11, -0.05, 0);
    const thighR = addShadowMesh(thighGeo, skinMat);
    thighR.position.y = -0.13;
    this.kneeR.position.set(0, -0.27, 0);
    const shinR = addShadowMesh(shinGeo, skinMat);
    shinR.position.y = -0.13;
    const footR = addShadowMesh(footGeo, skinMat);
    footR.position.set(0, -0.26, 0.04);
    const soleRHeel = new THREE.Object3D();
    soleRHeel.position.set(0, -0.288, -0.04);
    const soleRToe = new THREE.Object3D();
    soleRToe.position.set(0, -0.288, 0.12);
    this.kneeR.add(shinR, footR, soleRHeel, soleRToe);
    this.legR.add(thighR, this.kneeR);
    this.pelvis.add(this.legR);

    this.soleMarkers.push(soleLHeel, soleLToe, soleRHeel, soleRToe);

    // Full-body ragdoll extremity markers so NO hand/elbow/head/foot clips below y = 0 on death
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
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0.625, 0);
    this.spine.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.earL.rotation.set(0, 0, 0);
    this.earR.rotation.set(0, 0, 0);
    // armL is -X -> -PI/2 is horizontally outward left; armR is +X -> +PI/2 is horizontally outward right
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

  private clampFeetToGround(): void {
    this.root.updateMatrixWorld(true);
    let minFootY = Infinity;
    for (const marker of this.soleMarkers) {
      marker.getWorldPosition(this.tmpWorldPos);
      if (this.tmpWorldPos.y < minFootY) {
        minFootY = this.tmpWorldPos.y;
      }
    }
    if (minFootY < 0.005) {
      this.bodyPivot.position.y += 0.005 - minFootY;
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

    // Per-instance emissive highlight
    for (const mat of this.highlightMats) {
      if (enemy.hitFlash > 0.04) {
        mat.emissive.set('#ff6b52');
        mat.emissiveIntensity = enemy.hitFlash * 0.92;
      } else if (showHover) {
        mat.emissive.set('#b8231a');
        mat.emissiveIntensity = 0.58;
      } else {
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      }
    }

    // === DEATH ARTICULATED FREE-BODY RAGDOLL ("как упали, так и упали") ===
    if (enemy.aiState === 'dead') {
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
      this.ragdoll.step(dt, 0.2);
      const r = this.ragdoll;
      const sink = enemy.deathTimer > 3.7 ? clamp((enemy.deathTimer - 3.7) / 0.8, 0, 1) * 0.6 : 0;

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

      // Guarantee NO hand/elbow/head/foot clips below y = 0 BEFORE post-3.7s despawn sink!
      enforceRagdollAboveGround(
        this.root,
        this.bodyPivot,
        1,
        this.ragdollMarkers,
        this.ragdollArms,
        0.038
      );
      if (sink > 0) {
        this.bodyPivot.position.y -= sink;
      }
      this.eyeMat.emissiveIntensity = Math.max(0, 1.5 - enemy.deathTimer * 2.5);
      return;
    }

    if (this.ragdoll.active) this.ragdoll.reset();

    // Base Living Pose Reset (NOTE: armL is -X so NEGATIVE Z is outward; armR is +X so POSITIVE Z is outward!)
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
    this.eyeMat.emissiveIntensity = showHover ? 2.6 : 1.75;

    if (enemy.aiState === 'hitstun') {
      const p = clamp(enemy.stateTimer / 0.2, 0, 1);
      this.spine.rotation.x = -0.38 * p;
      this.headGroup.rotation.set(-0.48 * p, this.headYaw * 0.5, 0);
      this.armL.rotation.set(-0.75 * p, 0, -0.68 * p);
      this.armR.rotation.set(-0.85 * p, 0, 0.68 * p);
      this.clampFeetToGround();
      return;
    }

    if (enemy.aiState === 'windup') {
      const t = clamp(enemy.stateTimer / enemy.windupDuration, 0, 1);
      this.eyeMat.emissiveIntensity = 2.85;
      if (enemy.attackVariant === 1) {
        // Variant 1 Windup: Sideways Gut-Slash coil (twist right, cleaver drawn back horizontally)
        this.pelvis.position.y = 0.61 - t * 0.05;
        this.spine.rotation.x = 0.28 + t * 0.14;
        this.spine.rotation.y = -t * 0.92;
        this.armR.rotation.set(-0.35 - t * 0.65, 0, 0.3 + t * 0.95);
        this.elbowR.rotation.set(-0.64 + t * 0.2, 0, -t * 0.85);
        this.armL.rotation.set(-0.45 - t * 0.45, 0, -0.34 - t * 0.18);
        this.elbowL.rotation.x = -0.85;
      } else {
        // Variant 0 Windup: High Overhead Crushing Chop
        this.pelvis.position.y = 0.61 - t * 0.06;
        this.spine.rotation.x = 0.28 - t * 0.52;
        this.spine.rotation.y = -t * 0.42;
        this.armR.rotation.set(-0.34 - t * 2.42, 0, 0.3 + t * 0.28);
        this.elbowR.rotation.x = -0.64 - t * 0.58;
        this.armL.rotation.set(-0.2 + t * 0.55, 0, -0.34 - t * 0.35);
      }
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetToGround();
      return;
    }

    if (enemy.aiState === 'attack') {
      const t = clamp(enemy.stateTimer / enemy.attackDuration, 0, 1);
      const snap = Math.sin(Math.min(1, t * 2.35) * Math.PI * 0.5);
      if (enemy.attackVariant === 1) {
        // Variant 1 Strike: Wide Horizontal Gut-Slash sweeping across from right to left!
        this.spine.rotation.x = 0.42 + snap * 0.18;
        this.spine.rotation.y = -0.92 + snap * 1.84;
        this.armR.rotation.set(-1.0 + snap * 0.35, 0, 1.25 - snap * 1.95);
        this.elbowR.rotation.set(-0.44 + snap * 0.25, 0, -0.85 + snap * 0.45);
        this.armL.rotation.set(-0.9 + snap * 1.25, 0, -0.52 - snap * 0.22);
        this.bodyPivot.position.z = Math.sin(t * Math.PI) * 0.36;
      } else {
        // Variant 0 Strike: Heavy Overhead Vertical Slam!
        this.spine.rotation.x = -0.24 + snap * 0.96;
        this.spine.rotation.y = -0.42 + snap * 0.88;
        this.armR.rotation.set(-2.76 + snap * 3.12, 0, 0.58 - snap * 0.72);
        this.elbowR.rotation.x = -1.22 + snap * 0.92;
        this.armL.rotation.set(0.35 - snap * 0.5, 0, -0.68 + snap * 0.2);
        this.bodyPivot.position.z = Math.sin(t * Math.PI) * 0.34;
      }
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetToGround();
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
      this.applyHeadLookAt(enemy, dt);
      this.clampFeetToGround();
      return;
    }

    // Idle crouch: twitching ears & breathing, head smoothly locked onto hero when in focus!
    const breath = Math.sin(enemy.gaitPhase * 1.45);
    const twitch = Math.sin(this.idleClock * 6.5) > 0.92 ? 0.22 : 0;
    this.pelvis.position.y = 0.615 + breath * 0.022;
    this.spine.rotation.x = 0.3 + breath * 0.04;
    this.earL.rotation.z = twitch;
    this.earR.rotation.z = -twitch;
    this.armL.rotation.set(-0.26 - breath * 0.06, 0, -0.36);
    this.armR.rotation.set(-0.34 + breath * 0.1, 0, 0.32);
    this.applyHeadLookAt(enemy, dt);
    this.clampFeetToGround();
  }

  public dispose(): void {
    this.highlightMats.forEach((m) => m.dispose());
    this.eyeMat.dispose();
    this.fangMat.dispose();
    (this.targetRing.material as THREE.Material).dispose();
    this.targetRing.geometry.dispose();
    (this.pickHitbox.material as THREE.Material).dispose();
    this.pickHitbox.geometry.dispose();
  }
}
