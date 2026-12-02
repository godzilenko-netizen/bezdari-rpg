import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { EnemySimState } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { bakePart, getSharedMobOverlayMaterials, mergeBakedParts } from './mobRigShared';
import { createSpring, stepSpring } from './proceduralAnim';

interface SharedZombieGeoms {
  pelvisGeo: THREE.BufferGeometry;
  torsoSkinGeo: THREE.BufferGeometry;
  torsoRagsGeo: THREE.BufferGeometry;
  riftVeinsGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  upperArmGeo: THREE.BufferGeometry;
  forearmClawGeo: THREE.BufferGeometry;
  ragStripGeo: THREE.BufferGeometry;
  thighGeo: THREE.BufferGeometry;
  shinFootGeo: THREE.BufferGeometry;
  skinMat: THREE.MeshStandardMaterial;
  ragsDarkMat: THREE.MeshStandardMaterial;
  ragsMudMat: THREE.MeshStandardMaterial;
  riftGlowMat: THREE.MeshStandardMaterial;
  eyeDeadMat: THREE.MeshStandardMaterial;
}

let _zombieCache: SharedZombieGeoms | null = null;

function getSharedZombieGeoms(): SharedZombieGeoms {
  if (_zombieCache) return _zombieCache;

  _zombieCache = {
    pelvisGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.36, 0.2, 0.24), 0, 0, 0),
      bakePart(new THREE.BoxGeometry(0.16, 0.22, 0.05), -0.1, -0.14, 0.12, 0, 0, 0.08),
      bakePart(new THREE.BoxGeometry(0.15, 0.2, 0.05), 0.1, -0.13, -0.12, 0, 0, -0.09),
    ]),
    torsoSkinGeo: mergeBakedParts([
      // Hunched ~1.75m upper ribcage & exposed decaying neck
      bakePart(new THREE.BoxGeometry(0.42, 0.5, 0.26), 0, 0.25, 0, 0.14, 0, 0),
      bakePart(new THREE.CylinderGeometry(0.085, 0.1, 0.16, 6), 0, 0.54, 0.06, 0.22, 0, 0),
    ]),
    torsoRagsGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.45, 0.42, 0.29), 0, 0.21, 0, 0.14, 0, 0),
      bakePart(new THREE.BoxGeometry(0.12, 0.26, 0.05), -0.14, -0.02, 0.15, 0.1, 0, 0.12),
      bakePart(new THREE.BoxGeometry(0.11, 0.24, 0.05), 0.13, -0.01, 0.15, 0.08, 0, -0.1),
    ]),
    // Glowing cyan-violet Rift veins on neck & shoulders for crisp night silhouette readability!
    riftVeinsGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.16, 0.035, 0.045), -0.15, 0.48, 0.08, 0.2, 0.2, -0.35),
      bakePart(new THREE.BoxGeometry(0.18, 0.035, 0.045), 0.14, 0.47, 0.07, 0.2, -0.2, 0.38),
      bakePart(new THREE.BoxGeometry(0.04, 0.15, 0.045), 0.03, 0.52, 0.11, 0.2, 0, 0.15),
      bakePart(new THREE.BoxGeometry(0.22, 0.035, 0.045), 0, 0.41, -0.13, 0, 0, 0.22),
    ]),
    headGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.26, 0.28, 0.26), 0, 0.14, 0.02),
      bakePart(new THREE.BoxGeometry(0.18, 0.09, 0.16), 0, 0.02, 0.08),
    ]),
    eyeGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.048, 0.034, 0.03), -0.062, 0.16, 0.145),
      bakePart(new THREE.BoxGeometry(0.048, 0.034, 0.03), 0.062, 0.16, 0.145),
    ]),
    upperArmGeo: bakePart(new THREE.CylinderGeometry(0.075, 0.065, 0.34, 6), 0, -0.16, 0),
    forearmClawGeo: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.062, 0.052, 0.32, 6), 0, -0.15, 0),
      bakePart(new THREE.ConeGeometry(0.022, 0.11, 4), -0.03, -0.34, 0.02, Math.PI * 0.88, 0, 0),
      bakePart(new THREE.ConeGeometry(0.024, 0.12, 4), 0.0, -0.35, 0.025, Math.PI * 0.88, 0, 0),
      bakePart(new THREE.ConeGeometry(0.022, 0.11, 4), 0.03, -0.34, 0.02, Math.PI * 0.88, 0, 0),
    ]),
    ragStripGeo: bakePart(new THREE.BoxGeometry(0.07, 0.22, 0.03), 0, -0.22, -0.05, 0.18, 0, 0),
    thighGeo: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.095, 0.08, 0.42, 6), 0, -0.2, 0),
      bakePart(new THREE.BoxGeometry(0.09, 0.18, 0.04), 0, -0.34, 0.08, 0.12, 0, 0),
    ]),
    shinFootGeo: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.075, 0.062, 0.42, 6), 0, -0.2, 0),
      bakePart(new THREE.BoxGeometry(0.12, 0.08, 0.24), 0, -0.4, 0.05),
    ]),
    skinMat: new THREE.MeshStandardMaterial({
      color: '#5A6658',
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    }),
    ragsDarkMat: new THREE.MeshStandardMaterial({
      color: '#3B332B',
      roughness: 0.95,
      flatShading: true,
    }),
    ragsMudMat: new THREE.MeshStandardMaterial({
      color: '#2D2A26',
      roughness: 0.96,
      flatShading: true,
    }),
    riftGlowMat: new THREE.MeshStandardMaterial({
      color: '#67E8F9',
      emissive: '#7F5AF0',
      emissiveIntensity: 1.45,
      roughness: 0.25,
    }),
    eyeDeadMat: new THREE.MeshStandardMaterial({
      color: '#27272a',
      roughness: 0.9,
    }),
  };

  return _zombieCache;
}

/**
 * Night Zombie («Бродячий мертвец» / Zombie_Basic, ~1.75m):
 * - Hunched spine, sideways-tilted head, decaying #5A6658 skin, tattered #3B332B / #2D2A26 peasant rags
 * - Dimly glowing cyan-violet eyes & Rift veins on neck/shoulders for clear night forest readability
 * - 4 distinct animated phases via 2nd-order Damped Springs (Idle, Limping Shamble, 0.6/0.1/0.7 Swipe, Hit/Death)
 */
export class ZombieBasicRig {
  public readonly root = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly elbowL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly elbowR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly kneeL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly kneeR = new THREE.Group();
  private readonly targetRing: THREE.Mesh;
  private readonly eyeMesh: THREE.Mesh;
  private readonly veinsMesh: THREE.Mesh;
  private readonly bodyMeshes: THREE.Mesh[] = [];
  private readonly origMats: THREE.Material[] = [];

  // Damped springs (zero GC in update!)
  private readonly spSpineX = createSpring(0.34);
  private readonly spSpineY = createSpring(0);
  private readonly spSpineZ = createSpring(0.06);
  private readonly spHeadX = createSpring(-0.12);
  private readonly spHeadZ = createSpring(-0.26);
  private readonly spArmLX = createSpring(-0.28);
  private readonly spArmRX = createSpring(-0.34);
  private readonly spArmRZ = createSpring(-0.14);
  private readonly spElbowRX = createSpring(-0.55);
  private readonly spLegLX = createSpring(0);
  private readonly spKneeLX = createSpring(0.18);
  private readonly spLegRX = createSpring(0);
  private readonly spKneeRX = createSpring(0.12);

  private clock = 0;
  private corpseBloodSpawned = false;
  private pendingBloodPos: { x: number; z: number } | null = null;

  constructor(_mats: PixelMaterialSet) {
    const sh = getSharedZombieGeoms();
    const ov = getSharedMobOverlayMaterials();

    this.targetRing = new THREE.Mesh(ov.targetRingGeo, ov.targetRingMat);
    this.targetRing.position.y = 0.025;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    this.pelvis.position.y = 0.88;
    this.root.add(this.pelvis);
    const pelvM = new THREE.Mesh(sh.pelvisGeo, sh.ragsMudMat);
    this.registerMesh(pelvM);
    this.pelvis.add(pelvM);

    this.spine.position.y = 0.08;
    this.pelvis.add(this.spine);
    const torsoSkin = new THREE.Mesh(sh.torsoSkinGeo, sh.skinMat);
    const torsoRags = new THREE.Mesh(sh.torsoRagsGeo, sh.ragsDarkMat);
    this.veinsMesh = new THREE.Mesh(sh.riftVeinsGeo, sh.riftGlowMat);
    this.registerMesh(torsoSkin);
    this.registerMesh(torsoRags);
    this.spine.add(torsoSkin, torsoRags, this.veinsMesh);

    this.head.position.set(0, 0.56, 0.08);
    this.spine.add(this.head);
    const headM = new THREE.Mesh(sh.headGeo, sh.skinMat);
    this.eyeMesh = new THREE.Mesh(sh.eyeGeo, sh.riftGlowMat);
    this.registerMesh(headM);
    this.head.add(headM, this.eyeMesh);

    // Arms
    this.armL.position.set(-0.26, 0.45, 0.05);
    this.spine.add(this.armL);
    const uArmL = new THREE.Mesh(sh.upperArmGeo, sh.skinMat);
    const stripL = new THREE.Mesh(sh.ragStripGeo, sh.ragsDarkMat);
    this.registerMesh(uArmL);
    this.registerMesh(stripL);
    this.armL.add(uArmL, stripL);

    this.elbowL.position.set(0, -0.32, 0);
    this.armL.add(this.elbowL);
    const fArmL = new THREE.Mesh(sh.forearmClawGeo, sh.skinMat);
    this.registerMesh(fArmL);
    this.elbowL.add(fArmL);

    this.armR.position.set(0.26, 0.45, 0.05);
    this.spine.add(this.armR);
    const uArmR = new THREE.Mesh(sh.upperArmGeo, sh.skinMat);
    const stripR = new THREE.Mesh(sh.ragStripGeo, sh.ragsDarkMat);
    this.registerMesh(uArmR);
    this.registerMesh(stripR);
    this.armR.add(uArmR, stripR);

    this.elbowR.position.set(0, -0.32, 0);
    this.armR.add(this.elbowR);
    const fArmR = new THREE.Mesh(sh.forearmClawGeo, sh.skinMat);
    this.registerMesh(fArmR);
    this.elbowR.add(fArmR);

    // Legs (~0.88m hip height -> total standing height ~1.74m)
    this.legL.position.set(-0.12, -0.04, 0);
    this.pelvis.add(this.legL);
    const thL = new THREE.Mesh(sh.thighGeo, sh.ragsMudMat);
    this.registerMesh(thL);
    this.legL.add(thL);

    this.kneeL.position.set(0, -0.4, 0);
    this.legL.add(this.kneeL);
    const shL = new THREE.Mesh(sh.shinFootGeo, sh.skinMat);
    this.registerMesh(shL);
    this.kneeL.add(shL);

    this.legR.position.set(0.12, -0.04, 0);
    this.pelvis.add(this.legR);
    const thR = new THREE.Mesh(sh.thighGeo, sh.ragsMudMat);
    this.registerMesh(thR);
    this.legR.add(thR);

    this.kneeR.position.set(0, -0.4, 0);
    this.legR.add(this.kneeR);
    const shR = new THREE.Mesh(sh.shinFootGeo, sh.skinMat);
    this.registerMesh(shR);
    this.kneeR.add(shR);
  }

  private registerMesh(m: THREE.Mesh): void {
    m.castShadow = true;
    m.receiveShadow = true;
    this.bodyMeshes.push(m);
    this.origMats.push(m.material as THREE.Material);
  }

  public consumeLandedCorpseBloodPoint(): { x: number; z: number } | null {
    const pt = this.pendingBloodPos;
    this.pendingBloodPos = null;
    return pt;
  }

  public update(
    enemy: EnemySimState,
    dt: number,
    isHovered: boolean,
    highlightEnabled: boolean
  ): void {
    this.clock += dt;
    const sh = getSharedZombieGeoms();
    const ov = getSharedMobOverlayMaterials();

    this.root.position.set(enemy.x, 0, enemy.z);
    this.root.rotation.y = enemy.facingAngle;
    this.root.scale.setScalar(enemy.scale);

    const isDead = enemy.aiState === 'dead';
    this.targetRing.visible = !isDead && isHovered && highlightEnabled;
    this.eyeMesh.material = isDead ? sh.eyeDeadMat : sh.riftGlowMat;
    this.veinsMesh.visible = !isDead;

    // Hit flash / hover highlight material swap (zero allocation)
    const wantFlash = !isDead && enemy.hitFlash > 0.15;
    const wantHover = !isDead && !wantFlash && isHovered && highlightEnabled;
    for (let i = 0; i < this.bodyMeshes.length; i++) {
      this.bodyMeshes[i]!.material = wantFlash
        ? ov.hitFlashMat
        : wantHover
          ? ov.hoverMat
          : this.origMats[i]!;
    }

    if (isDead) {
      // Fall onto knees -> topple sideways onto ground cleanly above y = 0
      const t = clamp(enemy.deathTimer / 0.72, 0, 1);
      const kneePhase = clamp(t / 0.45, 0, 1);
      const sidePhase = clamp((t - 0.35) / 0.65, 0, 1);
      this.pelvis.position.y = 0.88 - kneePhase * 0.46 - sidePhase * 0.27;
      this.pelvis.rotation.z = sidePhase * 1.48;
      this.pelvis.rotation.x = kneePhase * 0.35 * (1 - sidePhase * 0.6);
      this.legL.rotation.x = -0.35 * kneePhase;
      this.kneeL.rotation.x = 1.35 * kneePhase;
      this.legR.rotation.x = -0.25 * kneePhase;
      this.kneeR.rotation.x = 1.2 * kneePhase;
      this.armR.rotation.z = -0.65 * sidePhase;
      this.armL.rotation.x = -0.75 * kneePhase;

      if (!this.corpseBloodSpawned && t >= 0.75) {
        this.corpseBloodSpawned = true;
        this.pendingBloodPos = { x: enemy.x, z: enemy.z };
      }
      return;
    }

    this.pelvis.rotation.set(0, 0, 0);

    // Target pose calculation: sluggish, eerie, authentic undead weight (no snappy cartoon swings!)
    let tSpineX = 0.36 + Math.sin(this.clock * 1.35) * 0.035;
    let tSpineY = Math.sin(this.clock * 0.95) * 0.04;
    let tSpineZ = 0.09 + Math.cos(this.clock * 1.1) * 0.03;
    // Slow eerie head tilt instead of high-frequency twitch
    let tHeadX = -0.1 + Math.sin(this.clock * 1.2) * 0.035;
    let tHeadZ = -0.26 + Math.sin(this.clock * 0.75) * 0.07;
    // Left arm hangs slack/dead at side; right arm loosely droops slightly forward
    let tArmLX = -0.14 + Math.sin(this.clock * 1.15) * 0.03;
    let tArmRX = -0.24 + Math.cos(this.clock * 1.25) * 0.035;
    let tArmRZ = -0.1;
    let tElbowRX = -0.34;
    let tLegLX = 0;
    let tKneeLX = 0.14;
    let tLegRX = 0;
    let tKneeRX = 0.08;
    let pelvisBob = 0;

    if (enemy.aiState === 'chase') {
      // Heavy limping shamble: torso lurches sideways over the good right leg while dragging left foot
      const g = enemy.gaitPhase * 0.86;
      const rightStep = Math.sin(g);
      const leftDrag = Math.sin(g + Math.PI) * 0.42 - 0.1;
      tLegRX = rightStep * 0.48;
      tKneeRX = Math.max(0.08, -rightStep * 0.52);
      tLegLX = leftDrag * 0.36;
      tKneeLX = 0.28 + Math.max(0, -leftDrag) * 0.28;
      pelvisBob = Math.abs(rightStep) * 0.04 - Math.max(0, leftDrag) * 0.065;
      tSpineZ = 0.15 + rightStep * 0.13;
      tSpineY = -rightStep * 0.08;
      tSpineX = 0.46 + Math.abs(rightStep) * 0.04;
      // Limp left arm drags near thigh; right arm reaches weakly forward with minimal passive sway!
      tArmLX = -0.22 + rightStep * 0.06;
      tArmRX = -0.58 + rightStep * 0.07;
      tElbowRX = -0.44;
      tHeadZ = -0.3 - rightStep * 0.06;
    } else if (enemy.aiState === 'windup') {
      // Compact hunched claw wind-up (0.6s): pulls torso & both arms tightly into a clumsy lunge coil
      const u = clamp(enemy.stateTimer / Math.max(0.05, enemy.windupDuration), 0, 1);
      const ease = u * u * (3 - 2 * u);
      tSpineX = 0.34 - ease * 0.16;
      tSpineY = -0.36 * ease;
      tSpineZ = 0.06 - 0.12 * ease;
      tArmRX = -0.28 - 0.96 * ease; // compact ~70deg raise, NOT 130deg behind head!
      tArmRZ = -0.34 * ease;
      tElbowRX = -0.78;
      tArmLX = -0.24 - 0.58 * ease;
      tHeadX = -0.18 * ease;
    } else if (enemy.aiState === 'attack') {
      // Heavy clumsy forward torso-lunge swipe
      tSpineX = 0.62;
      tSpineY = 0.38;
      tSpineZ = 0.18;
      tArmRX = -0.34;
      tArmRZ = 0.34;
      tElbowRX = -0.26;
      tArmLX = -0.18;
      pelvisBob = -0.06;
    } else if (enemy.aiState === 'recovery') {
      // Slumped forward pause regaining balance
      const u = clamp(enemy.stateTimer / Math.max(0.05, enemy.recoveryDuration ?? 0.7), 0, 1);
      const k = 1 - u;
      tSpineX = 0.36 + 0.26 * k;
      tSpineY = 0.28 * k;
      tArmRX = -0.26 + 0.14 * k;
      tArmRZ = -0.1 + 0.28 * k;
      tElbowRX = -0.36;
      pelvisBob = -0.04 * k;
    }

    // Subtle heavy torso recoil on hit
    if (enemy.hitFlash > 0.05) {
      tSpineX -= enemy.hitFlash * 0.24;
      tSpineY += enemy.hitFlash * 0.2;
      tArmRX += enemy.hitFlash * 0.18;
    }

    this.pelvis.position.y = 0.88 + pelvisBob;

    // Heavily damped, sluggish springs for eerie undead weight (zero robotic jitter!)
    const stiffBody = 92;
    const dampBody = 0.92;
    const stiffArm = enemy.aiState === 'attack' ? 145 : 86;
    const dampArm = 0.91;
    this.spine.rotation.set(
      stepSpring(this.spSpineX, tSpineX, stiffBody, dampBody, dt),
      stepSpring(this.spSpineY, tSpineY, stiffBody, dampBody, dt),
      stepSpring(this.spSpineZ, tSpineZ, stiffBody, dampBody, dt)
    );
    this.head.rotation.set(
      stepSpring(this.spHeadX, tHeadX, 74, 0.92, dt),
      0,
      stepSpring(this.spHeadZ, tHeadZ, 74, 0.92, dt)
    );
    this.armL.rotation.set(stepSpring(this.spArmLX, tArmLX, 78, 0.93, dt), 0, 0.12);
    this.elbowL.rotation.set(-0.28, 0, 0);
    this.armR.rotation.set(
      stepSpring(this.spArmRX, tArmRX, stiffArm, dampArm, dt),
      0,
      stepSpring(this.spArmRZ, tArmRZ, stiffArm, dampArm, dt)
    );
    this.elbowR.rotation.set(stepSpring(this.spElbowRX, tElbowRX, stiffArm, dampArm, dt), 0, 0);
    this.legL.rotation.x = stepSpring(this.spLegLX, tLegLX, 108, 0.9, dt);
    this.kneeL.rotation.x = stepSpring(this.spKneeLX, tKneeLX, 108, 0.9, dt);
    this.legR.rotation.x = stepSpring(this.spLegRX, tLegRX, 108, 0.9, dt);
    this.kneeR.rotation.x = stepSpring(this.spKneeRX, tKneeRX, 108, 0.9, dt);
  }

  public dispose(): void {
    // Shared geometries/materials live in module cache for fast zero-GC spawning
  }
}
