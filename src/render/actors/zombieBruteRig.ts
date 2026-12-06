import * as THREE from 'three';
import { getEnemyPhysicsProfile } from '../../core/combat/impactProfile';
import { clamp } from '../../core/math/vec2';
import type { EnemySimState, StaticCollider } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { CombatBodyController } from './combatBodyController';
import { bakePart, getSharedMobOverlayMaterials, mergeBakedParts } from './mobRigShared';
import { createSpring, stepSpring } from './proceduralAnim';
import type { RagdollClampArm } from './ragdollGroundClamp';

interface SharedBruteGeoms {
  pelvisGeo: THREE.BufferGeometry;
  torsoSkinGeo: THREE.BufferGeometry;
  chainsStrapsGeo: THREE.BufferGeometry;
  riftCrystalsGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  upperArmGeo: THREE.BufferGeometry;
  forearmGeo: THREE.BufferGeometry;
  clubWoodGeo: THREE.BufferGeometry;
  clubChainGeo: THREE.BufferGeometry;
  thighGeo: THREE.BufferGeometry;
  shinFootGeo: THREE.BufferGeometry;
  corpseSkinMat: THREE.MeshStandardMaterial;
  ragsMat: THREE.MeshStandardMaterial;
  rustChainMat: THREE.MeshStandardMaterial;
  riftCrystalMat: THREE.MeshStandardMaterial;
  clubBarkMat: THREE.MeshStandardMaterial;
}

let _bruteCache: SharedBruteGeoms | null = null;

function getSharedBruteGeoms(): SharedBruteGeoms {
  if (_bruteCache) return _bruteCache;

  _bruteCache = {
    pelvisGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.82, 0.42, 0.56), 0, 0, 0),
      bakePart(new THREE.BoxGeometry(0.36, 0.34, 0.1), -0.2, -0.24, 0.26, 0, 0, 0.1),
      bakePart(new THREE.BoxGeometry(0.36, 0.34, 0.1), 0.2, -0.24, -0.26, 0, 0, -0.1),
    ]),
    // ~3.0m hypertrophied lopsided tank ribcage + massive dorsal hump!
    torsoSkinGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(1.18, 0.96, 0.72), 0, 0.52, 0.04, 0.16, 0, -0.05),
      bakePart(new THREE.DodecahedronGeometry(0.52, 0), -0.08, 0.94, -0.18, 0, 0, 0, 1.25, 0.95, 1.1),
      bakePart(new THREE.DodecahedronGeometry(0.34, 0), -0.58, 0.86, 0.02),
      bakePart(new THREE.DodecahedronGeometry(0.32, 0), 0.58, 0.82, 0.02),
    ]),
    // Rusty iron chains & leather straps across torso
    chainsStrapsGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(1.24, 0.12, 0.78), 0, 0.54, 0.04, 0.16, 0, 0.42),
      bakePart(new THREE.BoxGeometry(1.24, 0.11, 0.78), 0, 0.52, 0.04, 0.16, 0, -0.38),
      bakePart(new THREE.TorusGeometry(0.24, 0.05, 6, 10), -0.56, 0.86, 0.02, 0.4, 0.2, 0.5),
    ]),
    // Glowing dark-violet Rift crystals jutting from back & left shoulder!
    riftCrystalsGeo: mergeBakedParts([
      bakePart(new THREE.ConeGeometry(0.14, 0.68, 5), -0.18, 1.28, -0.28, -0.52, 0, 0.25),
      bakePart(new THREE.ConeGeometry(0.11, 0.52, 5), 0.14, 1.22, -0.34, -0.62, 0, -0.22),
      bakePart(new THREE.ConeGeometry(0.13, 0.58, 5), -0.64, 1.14, -0.04, -0.18, 0, 0.58),
      bakePart(new THREE.ConeGeometry(0.09, 0.38, 5), -0.46, 1.18, 0.1, 0.18, 0, 0.35),
    ]),
    headGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.42, 0.44, 0.44), 0, 0.2, 0.08),
      bakePart(new THREE.BoxGeometry(0.34, 0.18, 0.28), 0, 0.02, 0.18),
    ]),
    eyeGeo: mergeBakedParts([
      bakePart(new THREE.BoxGeometry(0.08, 0.05, 0.04), -0.1, 0.24, 0.3),
      bakePart(new THREE.BoxGeometry(0.08, 0.05, 0.04), 0.1, 0.24, 0.3),
    ]),
    upperArmGeo: bakePart(new THREE.CylinderGeometry(0.2, 0.17, 0.74, 7), 0, -0.34, 0),
    forearmGeo: bakePart(new THREE.CylinderGeometry(0.18, 0.15, 0.72, 7), 0, -0.34, 0),
    // ~2.4m Uprooted Tree-Trunk Club («Палка») extending along +Z from right hand!
    clubWoodGeo: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.11, 0.18, 2.38, 7), 0, 0, 0.98, Math.PI * 0.5, 0, 0),
      // Gnarled root-bulb & broken branch stubs at impact end
      bakePart(new THREE.DodecahedronGeometry(0.3, 0), 0, 0.02, 1.96, 0, 0, 0, 1.05, 0.95, 1.25),
      bakePart(new THREE.ConeGeometry(0.08, 0.34, 5), 0.24, 0.08, 1.82, 0, 0, -1.15),
      bakePart(new THREE.ConeGeometry(0.07, 0.3, 5), -0.22, -0.06, 2.02, 0.3, 0, 1.2),
    ]),
    clubChainGeo: mergeBakedParts([
      bakePart(new THREE.TorusGeometry(0.24, 0.045, 6, 10), 0, 0, 1.68, 0.15, 0, 0),
      bakePart(new THREE.TorusGeometry(0.27, 0.048, 6, 10), 0, 0, 1.88, -0.18, 0, 0),
      bakePart(new THREE.TorusGeometry(0.25, 0.045, 6, 10), 0, 0, 2.08, 0.12, 0, 0),
    ]),
    thighGeo: bakePart(new THREE.CylinderGeometry(0.22, 0.19, 0.62, 7), 0, -0.28, 0),
    shinFootGeo: mergeBakedParts([
      bakePart(new THREE.CylinderGeometry(0.19, 0.17, 0.62, 7), 0, -0.28, 0),
      bakePart(new THREE.BoxGeometry(0.28, 0.16, 0.44), 0, -0.54, 0.09),
    ]),
    corpseSkinMat: new THREE.MeshStandardMaterial({
      color: '#646E68',
      roughness: 0.86,
      metalness: 0.05,
      flatShading: true,
    }),
    ragsMat: new THREE.MeshStandardMaterial({
      color: '#2D2A26',
      roughness: 0.95,
      flatShading: true,
    }),
    rustChainMat: new THREE.MeshStandardMaterial({
      color: '#5C4033',
      roughness: 0.72,
      metalness: 0.58,
      flatShading: true,
    }),
    riftCrystalMat: new THREE.MeshStandardMaterial({
      color: '#9333EA',
      emissive: '#7F5AF0',
      emissiveIntensity: 1.65,
      roughness: 0.2,
      metalness: 0.35,
      flatShading: true,
    }),
    clubBarkMat: new THREE.MeshStandardMaterial({
      color: '#3E2F23',
      roughness: 0.94,
      flatShading: true,
    }),
  };

  return _bruteCache;
}

/**
 * Gate Mini-Boss: «Громила-таран» (Zombie_Brute_Club, ~3.0m tall):
 * - Pale scarred #646E68 corpse skin, rusty chains, glowing violet Rift crystals on back/shoulder,
 *   and a 2.4m uprooted tree-trunk club wrapped in rusty chains.
 * - Supports pre-aggro Village Gate bashing + 3 combat attacks (Basic Swing, Overhead Smash with 1.4s stuck-club recovery, Line Slam).
 */
export class ZombieBruteRig {
  public readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly elbowL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly elbowR = new THREE.Group();
  private readonly clubSocket = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly kneeL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly kneeR = new THREE.Group();
  private readonly targetRing: THREE.Mesh;
  private readonly crystalMesh: THREE.Mesh;
  private readonly bodyMeshes: THREE.Mesh[] = [];
  private readonly origMats: THREE.Material[] = [];
  private readonly ragdollMarkers: THREE.Object3D[] = [];
  private readonly ragdollArms: RagdollClampArm[] = [];
  public readonly bodyController: CombatBodyController;

  private readonly spPelvisY = createSpring(1.24);
  private readonly spPelvisZ = createSpring(0);
  private readonly spSpineX = createSpring(0.24);
  private readonly spSpineY = createSpring(0);
  private readonly spSpineZ = createSpring(-0.06);
  private readonly spHeadX = createSpring(-0.18);
  private readonly spHeadY = createSpring(0);
  private readonly spArmLX = createSpring(-0.35);
  private readonly spArmLZ = createSpring(0.22);
  private readonly spElbowLX = createSpring(-0.45);
  private readonly spArmRX = createSpring(-0.45);
  private readonly spArmRZ = createSpring(-0.22);
  private readonly spElbowRX = createSpring(-0.55);
  private readonly spClubX = createSpring(0.2);
  private readonly spClubY = createSpring(0);
  private readonly spLegLX = createSpring(0);
  private readonly spKneeLX = createSpring(0.14);
  private readonly spLegRX = createSpring(0);
  private readonly spKneeRX = createSpring(0.14);

  private clock = 0;

  constructor(_mats: PixelMaterialSet, enemyId = 'zombie_brute') {
    let h = 41;
    for (let i = 0; i < enemyId.length; i++) h = (h * 37 + enemyId.charCodeAt(i)) | 0;
    const seedHash = Math.abs(h) + 11;

    const sh = getSharedBruteGeoms();
    const ov = getSharedMobOverlayMaterials();

    this.targetRing = new THREE.Mesh(ov.targetRingGeo, ov.targetRingMat);
    this.targetRing.scale.setScalar(2.1);
    this.targetRing.position.y = 0.03;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    // Hip at 1.24m + 1.05m torso + 0.65m hump/head/crystals => ~3.0m imposing boss!
    this.root.add(this.bodyPivot);
    this.pelvis.position.y = 1.24;
    this.bodyPivot.add(this.pelvis);
    const pelvM = new THREE.Mesh(sh.pelvisGeo, sh.ragsMat);
    this.registerMesh(pelvM);
    this.pelvis.add(pelvM);

    this.spine.position.y = 0.14;
    this.pelvis.add(this.spine);
    const torsoM = new THREE.Mesh(sh.torsoSkinGeo, sh.corpseSkinMat);
    const chainsM = new THREE.Mesh(sh.chainsStrapsGeo, sh.rustChainMat);
    this.crystalMesh = new THREE.Mesh(sh.riftCrystalsGeo, sh.riftCrystalMat);
    this.registerMesh(torsoM);
    this.registerMesh(chainsM);
    this.spine.add(torsoM, chainsM, this.crystalMesh);

    this.head.position.set(0.04, 0.92, 0.28);
    this.spine.add(this.head);
    const headM = new THREE.Mesh(sh.headGeo, sh.corpseSkinMat);
    const eyesM = new THREE.Mesh(sh.eyeGeo, sh.riftCrystalMat);
    this.registerMesh(headM);
    this.head.add(headM, eyesM);

    // Left Arm
    this.armL.position.set(-0.68, 0.84, 0.06);
    this.spine.add(this.armL);
    const uArmL = new THREE.Mesh(sh.upperArmGeo, sh.corpseSkinMat);
    this.registerMesh(uArmL);
    this.armL.add(uArmL);

    this.elbowL.position.set(0, -0.68, 0);
    this.armL.add(this.elbowL);
    const fArmL = new THREE.Mesh(sh.forearmGeo, sh.corpseSkinMat);
    this.registerMesh(fArmL);
    this.elbowL.add(fArmL);

    // Right Arm + 2.4m Uprooted Tree-Trunk Club
    this.armR.position.set(0.68, 0.84, 0.06);
    this.spine.add(this.armR);
    const uArmR = new THREE.Mesh(sh.upperArmGeo, sh.corpseSkinMat);
    this.registerMesh(uArmR);
    this.armR.add(uArmR);

    this.elbowR.position.set(0, -0.68, 0);
    this.armR.add(this.elbowR);
    const fArmR = new THREE.Mesh(sh.forearmGeo, sh.corpseSkinMat);
    this.registerMesh(fArmR);
    this.elbowR.add(fArmR);

    this.clubSocket.position.set(0, -0.64, 0.06);
    this.elbowR.add(this.clubSocket);
    const clubWood = new THREE.Mesh(sh.clubWoodGeo, sh.clubBarkMat);
    const clubChain = new THREE.Mesh(sh.clubChainGeo, sh.rustChainMat);
    this.registerMesh(clubWood);
    this.registerMesh(clubChain);
    this.clubSocket.add(clubWood, clubChain);

    // Heavy Stumpy Legs
    this.legL.position.set(-0.26, -0.08, 0);
    this.pelvis.add(this.legL);
    const thL = new THREE.Mesh(sh.thighGeo, sh.ragsMat);
    this.registerMesh(thL);
    this.legL.add(thL);

    this.kneeL.position.set(0, -0.58, 0);
    this.legL.add(this.kneeL);
    const shL = new THREE.Mesh(sh.shinFootGeo, sh.corpseSkinMat);
    this.registerMesh(shL);
    this.kneeL.add(shL);

    this.legR.position.set(0.26, -0.08, 0);
    this.pelvis.add(this.legR);
    const thR = new THREE.Mesh(sh.thighGeo, sh.ragsMat);
    this.registerMesh(thR);
    this.legR.add(thR);

    this.kneeR.position.set(0, -0.58, 0);
    this.legR.add(this.kneeR);
    const shR = new THREE.Mesh(sh.shinFootGeo, sh.corpseSkinMat);
    this.registerMesh(shR);
    this.kneeR.add(shR);

    // Ragdoll floor-clearance markers & arm fold helpers (keeps Brute & 2.4m club above floor!)
    const pelvisMarker = new THREE.Object3D();
    this.pelvis.add(pelvisMarker);
    const spineTopMarker = new THREE.Object3D();
    spineTopMarker.position.set(0, 1.15, -0.1);
    this.spine.add(spineTopMarker);
    const headTopMarker = new THREE.Object3D();
    headTopMarker.position.set(0, 0.42, 0.08);
    this.head.add(headTopMarker);
    const elbowLMarker = new THREE.Object3D();
    this.elbowL.add(elbowLMarker);
    const handLMarker = new THREE.Object3D();
    handLMarker.position.set(0, -0.68, 0);
    this.elbowL.add(handLMarker);
    const elbowRMarker = new THREE.Object3D();
    this.elbowR.add(elbowRMarker);
    const handRMarker = new THREE.Object3D();
    handRMarker.position.set(0, -0.64, 0);
    this.elbowR.add(handRMarker);
    const clubTipMarker = new THREE.Object3D();
    clubTipMarker.position.set(0, 0, 2.1);
    this.clubSocket.add(clubTipMarker);
    const soleLHeel = new THREE.Object3D();
    soleLHeel.position.set(0, -0.62, -0.12);
    const soleLToe = new THREE.Object3D();
    soleLToe.position.set(0, -0.62, 0.3);
    this.kneeL.add(soleLHeel, soleLToe);
    const soleRHeel = new THREE.Object3D();
    soleRHeel.position.set(0, -0.62, -0.12);
    const soleRToe = new THREE.Object3D();
    soleRToe.position.set(0, -0.62, 0.3);
    this.kneeR.add(soleRHeel, soleRToe);

    this.ragdollMarkers.push(
      pelvisMarker,
      spineTopMarker,
      headTopMarker,
      elbowLMarker,
      handLMarker,
      elbowRMarker,
      handRMarker,
      clubTipMarker,
      soleLHeel,
      soleLToe,
      soleRHeel,
      soleRToe
    );
    this.ragdollArms.push(
      { shoulder: this.armL, elbow: this.elbowL, handMarker: handLMarker, elbowMarker: elbowLMarker },
      { shoulder: this.armR, elbow: this.elbowR, handMarker: handRMarker, elbowMarker: elbowRMarker }
    );

    this.bodyController = new CombatBodyController(
      {
        root: this.root,
        bodyPivot: this.bodyPivot,
        pelvis: this.pelvis,
        spine: this.spine,
        head: this.head,
        armL: this.armL,
        elbowL: this.elbowL,
        armR: this.armR,
        elbowR: this.elbowR,
        legL: this.legL,
        kneeL: this.kneeL,
        legR: this.legR,
        kneeR: this.kneeR,
        ragdollMarkers: this.ragdollMarkers,
        ragdollArms: this.ragdollArms,
        bodyMeshes: this.bodyMeshes,
      },
      getEnemyPhysicsProfile('zombie_brute'),
      seedHash,
      { x: 0.58, y: 0.52, z: 0.38 }
    );
  }

  private registerMesh(m: THREE.Mesh): void {
    m.castShadow = true;
    m.receiveShadow = true;
    this.bodyMeshes.push(m);
    this.origMats.push(m.material as THREE.Material);
  }

  public update(
    enemy: EnemySimState,
    dt: number,
    isHovered: boolean,
    highlightEnabled: boolean,
    colliders?: readonly StaticCollider[]
  ): void {
    this.clock += dt;
    const ov = getSharedMobOverlayMaterials();

    this.root.position.set(enemy.x, 0, enemy.z);
    this.root.rotation.y = enemy.facingAngle;
    this.root.scale.setScalar(enemy.scale);

    const isDead = enemy.aiState === 'dead';
    this.targetRing.visible = !isDead && isHovered && highlightEnabled;

    if (!isDead || !this.bodyController.isCharred) {
      const wantFlash = !isDead && enemy.hitFlash > 0.15;
      const wantHover = !isDead && !wantFlash && isHovered && highlightEnabled;
      for (let i = 0; i < this.bodyMeshes.length; i++) {
        this.bodyMeshes[i]!.material = wantFlash
          ? ov.hitFlashMat
          : wantHover
            ? ov.hoverMat
            : this.origMats[i]!;
      }
    }

    if (isDead) {
      this.crystalMesh.visible = enemy.deathTimer < 0.85 && !this.bodyController.isCharred;
      this.bodyController.stepDead(enemy, dt, colliders);
      return;
    }

    if (this.bodyController.isRagdollActive) {
      this.bodyController.reset();
    }
    this.bodyController.stepLiving(enemy, dt);

    this.crystalMesh.visible = true;
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.rotation.set(0, 0, 0);

    let tSpineX = 0.24 + Math.sin(this.clock * 1.5) * 0.045;
    let tSpineY = Math.sin(this.clock * 1.1) * 0.04;
    let tSpineZ = -0.06 + Math.cos(this.clock * 1.3) * 0.03;
    let tHeadX = -0.16 + Math.sin(this.clock * 1.5) * 0.04;
    let tHeadY = 0;
    let tArmLX = -0.32 + Math.sin(this.clock * 1.5) * 0.05;
    let tArmLZ = 0.24;
    let tElbowLX = -0.45;
    let tArmRX = -0.44;
    let tArmRZ = -0.22;
    let tElbowRX = -0.54;
    let tClubX = 0.24;
    let tClubY = 0;
    let tLegLX = 0;
    let tKneeLX = 0.14;
    let tLegRX = 0;
    let tKneeRX = 0.14;
    let tPelvisY = 1.24;
    let tPelvisZ = 0;

    if (enemy.brutePreAggroGateBash) {
      // Pre-aggro loop: hammering the closed Village Gates with heavy two-handed overhead swings!
      const ph = ((enemy.bruteGateBashPhase ?? 0) % 1.65) / 1.65;
      if (ph < 0.44) {
        const u = ph / 0.44;
        const ease = u * u * (3 - 2 * u);
        tSpineX = 0.18 - ease * 0.46;
        tHeadX = -0.38 * ease;
        tArmRX = -0.45 - ease * 2.08;
        tArmLX = -0.38 - ease * 1.9;
        tArmLZ = -0.25 * ease;
        tClubX = -0.42 * ease;
        tPelvisY = 1.24 + ease * 0.12;
      } else if (ph < 0.58) {
        tSpineX = 0.74;
        tHeadX = 0.16;
        tArmRX = -0.26;
        tArmLX = -0.32;
        tClubX = 0.56;
        tPelvisY = 1.04;
      } else {
        const r = (ph - 0.58) / 0.42;
        tSpineX = 0.74 * (1 - r) + 0.24 * r;
        tArmRX = -0.42;
        tClubX = 0.56 * (1 - r) + 0.24 * r;
        tPelvisY = 1.04 * (1 - r) + 1.24 * r;
      }
    } else if (enemy.aiState === 'chase') {
      // Colossal heavy stomping gait with pronounced shoulder roll & dragging tree-trunk club!
      const g = enemy.gaitPhase * 0.78;
      const s = Math.sin(g);
      tLegLX = s * 0.54;
      tKneeLX = Math.max(0.1, -s * 0.64);
      tLegRX = -s * 0.54;
      tKneeRX = Math.max(0.1, s * 0.64);
      tPelvisY = 1.24 - Math.abs(s) * 0.085;
      tPelvisZ = s * 0.085;
      tSpineX = 0.34 + Math.abs(s) * 0.05;
      tSpineY = -s * 0.16;
      tSpineZ = -0.06 - s * 0.09;
      tArmLX = -0.38 - s * 0.28;
      tArmRX = -0.34 + s * 0.16;
      tClubX = 0.38 + s * 0.14;
    } else {
      const atkKind = enemy.bruteAttackKind ?? 'club_swing';

      if (enemy.aiState === 'windup') {
        const u = clamp(enemy.stateTimer / Math.max(0.05, enemy.windupDuration), 0, 1);
        const ease = u * u * (3 - 2 * u);
        if (atkKind === 'overhead_smash') {
          // Special 1 Windup (1.3s): dramatic roaring overhead raise onto toes!
          tSpineX = 0.2 - ease * 0.64;
          tHeadX = -0.48 * ease;
          tArmRX = -0.45 - ease * 2.24;
          tArmRZ = 0.18 * ease;
          tElbowRX = -0.68;
          tArmLX = -0.38 - ease * 2.15;
          tArmLZ = -0.38 * ease;
          tElbowLX = -0.62;
          tClubX = -0.52 * ease;
          tPelvisY = 1.24 + ease * 0.18;
        } else if (atkKind === 'line_slam') {
          // Special 2 Windup (1.05s): Bull-Rush Ram Stance! Crouches low, paws ground, lowers club like a battering ram!
          const paw = Math.sin(this.clock * 11.5) * 0.22 * u;
          tSpineX = 0.26 + ease * 0.44;
          tSpineY = -0.26 * ease;
          tHeadX = 0.24 * ease;
          tArmRX = -0.55 - ease * 0.42;
          tArmRZ = -0.48 * ease;
          tElbowRX = -0.82;
          tArmLX = -0.62 - ease * 0.45;
          tArmLZ = 0.35;
          tClubX = 0.08 - 0.15 * ease;
          tClubY = -0.18 * ease;
          tLegRX = -0.52 * ease + paw;
          tKneeRX = 0.92 * ease + Math.max(0, paw);
          tLegLX = 0.44 * ease;
          tKneeLX = 0.58 * ease;
          tPelvisY = 1.24 - 0.28 * ease;
        } else {
          // Heavy Horizontal Club Cleave Windup: wide back-coil with torso twist
          tSpineX = 0.24 + ease * 0.1;
          tSpineY = -0.82 * ease;
          tSpineZ = -0.16 * ease;
          tArmRX = -0.95;
          tArmRZ = -0.88 * ease;
          tClubY = -0.55 * ease;
          tPelvisY = 1.24 - 0.08 * ease;
        }
      } else if (enemy.aiState === 'attack') {
        if (atkKind === 'overhead_smash') {
          // Colossal Earth-Shatter Slam deep into squat!
          tSpineX = 0.88;
          tHeadX = 0.22;
          tArmRX = -0.18;
          tArmLX = -0.24;
          tArmLZ = -0.32;
          tElbowRX = -0.14;
          tClubX = 0.72;
          tPelvisY = 0.94;
        } else if (atkKind === 'line_slam') {
          // Physical Bull-Rush Charge! Violent forward lean + rapid pounding strides + sweeping ram!
          const g = enemy.gaitPhase * 1.15;
          const s = Math.sin(g);
          tSpineX = 0.64;
          tSpineY = s * 0.24;
          tSpineZ = -s * 0.12;
          tHeadX = 0.28;
          tLegLX = s * 0.85;
          tKneeLX = Math.max(0.12, -s * 0.95);
          tLegRX = -s * 0.85;
          tKneeRX = Math.max(0.12, s * 0.95);
          tArmRX = -0.92;
          tArmRZ = 0.22;
          tArmLX = -1.05;
          tArmLZ = -0.18;
          tClubX = 0.14;
          tClubY = 0.22;
          tPelvisY = 1.04 - Math.abs(s) * 0.08;
          tPelvisZ = s * 0.1;
        } else {
          // Heavy Horizontal Club Cleave follow-through
          tSpineX = 0.42;
          tSpineY = 0.76;
          tSpineZ = 0.14;
          tArmRX = -0.74;
          tArmRZ = 0.62;
          tClubY = 0.78;
          tPelvisY = 1.12;
        }
      } else if (enemy.aiState === 'recovery') {
        const u = clamp(enemy.stateTimer / Math.max(0.05, enemy.recoveryDuration ?? 0.6), 0, 1);
        if (atkKind === 'overhead_smash') {
          // Club embedded in shattered ground -> Brute strains & yanks it free with both hands!
          const yank = Math.sin(this.clock * 20) * 0.1 * (1 - u);
          const pullFree = u > 0.74 ? (u - 0.74) / 0.26 : 0;
          tSpineX = (0.8 + yank) * (1 - pullFree) + 0.24 * pullFree;
          tHeadX = (0.12 + yank) * (1 - pullFree) - 0.16 * pullFree;
          tArmRX = -0.22 * (1 - pullFree) - 0.44 * pullFree;
          tArmLX = -0.28 * (1 - pullFree) - 0.32 * pullFree;
          tArmLZ = -0.32 * (1 - pullFree) + 0.24 * pullFree;
          tClubX = 0.74 * (1 - pullFree) + 0.24 * pullFree;
          tPelvisY = 0.98 * (1 - pullFree) + 1.24 * pullFree;
        } else if (atkKind === 'line_slam' && enemy.bruteWallStun) {
          // Staggered dizzy wall-crash recoil!
          const k = 1 - u;
          tSpineX = 0.46 * k + 0.24 * u;
          tSpineZ = Math.sin(this.clock * 7.5) * 0.14 * k;
          tHeadX = 0.22 * k - 0.16 * u;
          tHeadY = Math.sin(this.clock * 9.5) * 0.38 * k;
          tArmRX = -0.25;
          tArmLX = -0.22;
          tClubX = 0.42;
          tPelvisY = 1.08 * k + 1.24 * u;
        } else {
          const k = 1 - u;
          tSpineX = 0.24 + 0.38 * k;
          tSpineY = 0.46 * k;
          tClubX = 0.24 + 0.3 * k;
          tPelvisY = 1.24 - 0.12 * k;
        }
      }
    }

    // Weighted Brute inertia springs (heavier club drag & grounded pelvis!)
    const isSlam = enemy.aiState === 'attack';
    const stiffBody = isSlam ? 175 : 128;
    const dampBody = 0.85;
    const stiffArm = isSlam ? 215 : 142;
    const stiffClub = isSlam ? 190 : 112;

    this.pelvis.position.y = stepSpring(this.spPelvisY, tPelvisY, 150, 0.86, dt);
    this.pelvis.rotation.z = stepSpring(this.spPelvisZ, tPelvisZ, 120, 0.88, dt);
    this.head.rotation.set(
      stepSpring(this.spHeadX, tHeadX, 110, 0.86, dt),
      stepSpring(this.spHeadY, tHeadY, 110, 0.86, dt),
      -0.08
    );

    this.spine.rotation.set(
      stepSpring(this.spSpineX, tSpineX, stiffBody, dampBody, dt),
      stepSpring(this.spSpineY, tSpineY, stiffBody, dampBody, dt),
      stepSpring(this.spSpineZ, tSpineZ, stiffBody, dampBody, dt)
    );
    this.armL.rotation.set(
      stepSpring(this.spArmLX, tArmLX, stiffArm, dampBody, dt),
      0,
      stepSpring(this.spArmLZ, tArmLZ, stiffArm, dampBody, dt)
    );
    this.elbowL.rotation.set(stepSpring(this.spElbowLX, tElbowLX, stiffArm, dampBody, dt), 0, 0);
    this.armR.rotation.set(
      stepSpring(this.spArmRX, tArmRX, stiffArm, dampBody, dt),
      0,
      stepSpring(this.spArmRZ, tArmRZ, stiffArm, dampBody, dt)
    );
    this.elbowR.rotation.set(stepSpring(this.spElbowRX, tElbowRX, stiffArm, dampBody, dt), 0, 0);
    this.clubSocket.rotation.set(
      stepSpring(this.spClubX, tClubX, stiffClub, 0.84, dt),
      stepSpring(this.spClubY, tClubY, stiffClub, 0.84, dt),
      0
    );
    this.legL.rotation.x = stepSpring(this.spLegLX, tLegLX, 155, 0.85, dt);
    this.kneeL.rotation.x = stepSpring(this.spKneeLX, tKneeLX, 155, 0.85, dt);
    this.legR.rotation.x = stepSpring(this.spLegRX, tLegRX, 155, 0.85, dt);
    this.kneeR.rotation.x = stepSpring(this.spKneeRX, tKneeRX, 155, 0.85, dt);

    // Subtle heavy hit flinch (mass-scaled in CombatBodyController)
    this.bodyController.applyAdditiveHitReact();
  }

  public dispose(): void {
    // Shared geometries/materials cached at module level
  }
}
