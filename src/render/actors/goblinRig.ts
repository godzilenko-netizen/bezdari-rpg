import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { EnemySimState } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { ArticulatedRagdoll } from './ragdollPhysics';

/**
 * Upgraded Low-Poly Dark-Fantasy Cave Goblin Rig:
 * - Articulated upper/lower arms & thighs/shins for expressive predatory animations
 * - Spiked scrap-iron shoulder pauldron, leather chest harness, belt pouch, jagged brow,
 *   protruding jaw with fangs, notched pointed ears, glowing amber eyes & curved notched cleaver
 * - Full multi-joint ArticulatedRagdoll physics on death!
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

  private readonly targetRing: THREE.Mesh;
  private readonly highlightMats: THREE.MeshStandardMaterial[] = [];
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly fangMat: THREE.MeshStandardMaterial;

  private readonly ragdoll = new ArticulatedRagdoll();
  private readonly seedHash: number;
  private idleClock = 0;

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
      new THREE.CylinderGeometry(0.54, 0.54, 1.38, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.pickHitbox.position.y = 0.68;
    this.pickHitbox.userData['enemyId'] = enemyId;
    this.root.add(this.pickHitbox);

    // Body Hierarchy (~0.75 scale of Wanderer)
    this.root.add(this.bodyPivot);
    this.pelvis.position.y = 0.56;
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

    // Hunched Spine, Ribs, Cross-Harness & Spiked Scrap Pauldron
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

    // Articulated Left Arm + Spiked Scrap-Iron Pauldron
    this.armL.position.set(-0.24, 0.36, 0.02);
    const pauldron = addShadowMesh(new THREE.DodecahedronGeometry(0.115, 0), bladeMat);
    pauldron.scale.set(1.15, 0.78, 1.05);
    pauldron.position.set(-0.02, 0.03, 0);
    const pSpike = addShadowMesh(new THREE.ConeGeometry(0.028, 0.12, 4), bladeMat);
    pSpike.position.set(-0.08, 0.1, 0);
    pSpike.rotation.z = 0.65;
    const upperArmL = addShadowMesh(new THREE.CylinderGeometry(0.054, 0.046, 0.25, 6), skinMat);
    upperArmL.position.y = -0.12;
    this.armL.add(pauldron, pSpike, upperArmL);

    this.elbowL.position.set(0, -0.24, 0);
    const forearmL = addShadowMesh(new THREE.CylinderGeometry(0.045, 0.038, 0.24, 6), skinMat);
    forearmL.position.y = -0.11;
    const bracerL = addShadowMesh(new THREE.CylinderGeometry(0.052, 0.048, 0.09, 6), leatherMat);
    bracerL.position.y = -0.16;
    const clawL = addShadowMesh(new THREE.BoxGeometry(0.075, 0.065, 0.085), skinMat);
    clawL.position.y = -0.24;
    this.elbowL.add(forearmL, bracerL, clawL);
    this.armL.add(this.elbowL);
    this.spine.add(this.armL);

    // Articulated Right Arm + Curved Notched Goblin Cleaver
    this.armR.position.set(0.24, 0.36, 0.02);
    const upperArmR = addShadowMesh(new THREE.CylinderGeometry(0.054, 0.046, 0.25, 6), skinMat);
    upperArmR.position.y = -0.12;
    this.armR.add(upperArmR);

    this.elbowR.position.set(0, -0.24, 0);
    const forearmR = addShadowMesh(new THREE.CylinderGeometry(0.045, 0.038, 0.24, 6), skinMat);
    forearmR.position.y = -0.11;
    const bracerR = addShadowMesh(new THREE.CylinderGeometry(0.052, 0.048, 0.09, 6), leatherMat);
    bracerR.position.y = -0.16;
    const clawR = addShadowMesh(new THREE.BoxGeometry(0.075, 0.065, 0.085), skinMat);
    clawR.position.y = -0.24;

    const cleaverGroup = new THREE.Group();
    cleaverGroup.position.set(0, -0.24, 0.05);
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

    // Articulated Scurry Legs (Thigh + Shin + Clawed Foot)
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
    this.kneeL.add(shinL, footL);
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
    this.kneeR.add(shinR, footR);
    this.legR.add(thighR, this.kneeR);
    this.pelvis.add(this.legR);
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

    // === DEATH ARTICULATED RAGDOLL ===
    if (enemy.aiState === 'dead') {
      if (!this.ragdoll.active) {
        const relAngle = enemy.deathImpactAngle - enemy.facingAngle;
        this.ragdoll.trigger(
          Math.sin(relAngle),
          Math.cos(relAngle),
          enemy.deathImpulse || 4.0,
          this.seedHash + enemy.x * 13.7,
          0.56
        );
      }
      this.ragdoll.step(dt, 0.19);
      const r = this.ragdoll;
      const sink = enemy.deathTimer > 3.7 ? clamp((enemy.deathTimer - 3.7) / 0.8, 0, 1) * 0.6 : 0;

      this.bodyPivot.position.set(r.x, r.y - sink, r.z);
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
      this.eyeMat.emissiveIntensity = Math.max(0, 1.5 - enemy.deathTimer * 2.5);
      return;
    }

    if (this.ragdoll.active) this.ragdoll.reset();

    // Base Living Pose Reset
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0.56, 0);
    this.spine.rotation.set(0.32, 0, 0);
    this.headGroup.rotation.set(-0.22, 0, 0);
    this.earL.rotation.set(0, 0, 0);
    this.earR.rotation.set(0, 0, 0);
    this.armL.rotation.set(0.24, 0, 0.24);
    this.elbowL.rotation.set(-0.55, 0, 0);
    this.armR.rotation.set(-0.28, 0, -0.22);
    this.elbowR.rotation.set(-0.62, 0, 0);
    this.legL.rotation.set(-0.12, 0, 0.06);
    this.kneeL.rotation.set(0.28, 0, 0);
    this.legR.rotation.set(0.1, 0, -0.06);
    this.kneeR.rotation.set(0.24, 0, 0);
    this.eyeMat.emissiveIntensity = showHover ? 2.6 : 1.75;

    if (enemy.aiState === 'hitstun') {
      const p = clamp(enemy.stateTimer / 0.2, 0, 1);
      this.spine.rotation.x = -0.42 * p;
      this.headGroup.rotation.x = -0.5 * p;
      this.armL.rotation.set(-0.8 * p, 0, 0.65 * p);
      this.armR.rotation.set(-0.9 * p, 0, -0.65 * p);
      return;
    }

    if (enemy.aiState === 'windup') {
      const t = clamp(enemy.stateTimer / enemy.windupDuration, 0, 1);
      this.pelvis.position.y = 0.56 - t * 0.08;
      this.spine.rotation.x = 0.32 - t * 0.52;
      this.spine.rotation.y = -t * 0.68;
      this.armR.rotation.set(-0.3 - t * 2.25, 0, -0.22 - t * 0.35);
      this.elbowR.rotation.x = -0.62 - t * 0.65;
      this.armL.rotation.set(0.55 + t * 0.35, 0, 0.35);
      this.eyeMat.emissiveIntensity = 2.8;
      return;
    }

    if (enemy.aiState === 'attack') {
      const t = clamp(enemy.stateTimer / enemy.attackDuration, 0, 1);
      const snap = Math.sin(Math.min(1, t * 2.3) * Math.PI * 0.5);
      this.spine.rotation.x = -0.18 + snap * 0.92;
      this.spine.rotation.y = -0.68 + snap * 1.32;
      this.armR.rotation.set(-2.55 + snap * 2.95, 0, -0.55 + snap * 0.72);
      this.elbowR.rotation.x = -1.25 + snap * 0.95;
      this.bodyPivot.position.z = Math.sin(t * Math.PI) * 0.34;
      return;
    }

    if (enemy.aiState === 'chase') {
      const s = Math.sin(enemy.gaitPhase);
      const c = Math.cos(enemy.gaitPhase);
      this.pelvis.position.y = 0.51 + Math.abs(c) * 0.07;
      this.spine.rotation.x = 0.48 + Math.abs(s) * 0.08;
      this.spine.rotation.y = s * 0.22;
      this.earL.rotation.y = -0.35;
      this.earR.rotation.y = 0.35;
      this.legL.rotation.x = s * 0.82 - 0.15;
      this.kneeL.rotation.x = Math.max(0.15, -s * 0.75 + 0.42);
      this.legR.rotation.x = -s * 0.82 - 0.15;
      this.kneeR.rotation.x = Math.max(0.15, s * 0.75 + 0.42);
      this.armL.rotation.x = -s * 0.72 + 0.25;
      this.elbowL.rotation.x = -0.75;
      this.armR.rotation.x = s * 0.58 - 0.55;
      this.elbowR.rotation.x = -0.82;
      return;
    }

    // Shifty hunched idle crouch with twitching ears & cleaver tap
    const breath = Math.sin(enemy.gaitPhase * 1.45);
    const twitch = Math.sin(this.idleClock * 6.5) > 0.92 ? 0.22 : 0;
    this.pelvis.position.y = 0.54 + breath * 0.025;
    this.spine.rotation.x = 0.34 + breath * 0.04;
    this.headGroup.rotation.y = Math.sin(this.idleClock * 1.4) * 0.36;
    this.earL.rotation.z = twitch;
    this.earR.rotation.z = -twitch;
    this.armR.rotation.x = -0.32 + breath * 0.1;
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
