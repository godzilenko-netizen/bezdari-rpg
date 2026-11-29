import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../core/math/vec2';
import { CharacterAppearanceId, InterpolatedPlayerView } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { ArticulatedRagdoll } from './ragdollPhysics';

function createCurvedPortraitGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.208, 0.236, 12, 12);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);
    const nx = rawX / 0.104;
    const ny = rawY / 0.118;

    const jawTaper = ny < 0 ? 1 - Math.pow(-ny, 1.55) * 0.34 : 1 - Math.pow(ny, 2.0) * 0.16;
    const x = rawX * jawTaper;
    pos.setX(i, x);

    const radSq = nx * nx * 0.92 + ny * ny * 0.82;
    const dome = Math.max(0, 1 - radSq);
    let z = Math.sqrt(dome) * 0.062 - Math.max(0, radSq - 0.72) * 0.055;

    const noseDistSq = (nx / 0.24) ** 2 + ((ny - 0.02) / 0.28) ** 2;
    if (noseDistSq < 1) {
      z += (1 - noseDistSq) * 0.022;
    }

    pos.setZ(i, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Modular 3D Paperdoll Rig with:
 * - Leva Jr's iconic 128x64 NearestFilter Shrek Boxer-Shorts + Bleached Curtain Hair + 48x48 Pixel Face + ~90% Stature
 * - Universal Crisp 3-Hit Kinetic LMB & Active Skill Animations (Unarmed Martial Arts, 1H Sword, Monk Quarterstaff)
 * - 3D Orbiting Qi Resonance Spheres around the waist
 */
export class WandererRig {
  public readonly root = new THREE.Group();
  private readonly modelScaleGroup = new THREE.Group();

  private readonly tumblePivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly headPivot = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();
  private readonly rightHandSocket = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  private readonly capeRoot = new THREE.Group();
  private readonly capeMid = new THREE.Group();
  private readonly capeTip = new THREE.Group();

  private readonly lanternPivot = new THREE.Group();
  public readonly heroLight: THREE.PointLight;

  private readonly bareTorsoGroup = new THREE.Group();
  private readonly chestArmorGroup = new THREE.Group();
  private readonly boxersPelvisMesh: THREE.Mesh;
  private readonly leftBoxerLegMesh: THREE.Mesh;
  private readonly rightBoxerLegMesh: THREE.Mesh;
  private readonly tunicSkirtGroup = new THREE.Group();
  private readonly beltStrapGroup = new THREE.Group();

  private readonly helmGroup = new THREE.Group();
  private readonly wandererFaceFeatures = new THREE.Group();
  private readonly wandererHairGroup = new THREE.Group();
  private readonly levaFaceGroup = new THREE.Group();
  private readonly levaHairGroup = new THREE.Group();

  private readonly leftUpperArmMesh: THREE.Mesh;
  private readonly rightUpperArmMesh: THREE.Mesh;
  private readonly leftForearmMesh: THREE.Mesh;
  private readonly rightForearmMesh: THREE.Mesh;
  private readonly leftGloveCuff: THREE.Mesh;
  private readonly rightGloveCuff: THREE.Mesh;

  private readonly leftLowerThighMesh: THREE.Mesh;
  private readonly rightLowerThighMesh: THREE.Mesh;
  private readonly leftBareFootGroup = new THREE.Group();
  private readonly rightBareFootGroup = new THREE.Group();
  private readonly leftBootGroup = new THREE.Group();
  private readonly rightBootGroup = new THREE.Group();

  private readonly woodenSwordGroup = new THREE.Group();
  private readonly quarterstaffGroup = new THREE.Group();
  private readonly oakBucklerGroup = new THREE.Group();
  private readonly slashTrailMesh: THREE.Mesh;
  private readonly slashTrailMat: THREE.MeshBasicMaterial;
  private readonly contactShadow: THREE.Mesh;

  // 3D Orbiting Monk Qi Resonance Spheres!
  private readonly qiOrbitGroup = new THREE.Group();
  private readonly qiSphereMeshes: THREE.Mesh[] = [];

  // 3D Knockdown Stun Halo + Hero Death Ragdoll
  private readonly stunHaloGroup = new THREE.Group();
  private readonly ragdoll = new ArticulatedRagdoll();

  private readonly footHudGroup = new THREE.Group();
  private readonly dodgeArcMats: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial];
  private readonly staminaArcMesh: THREE.Mesh;
  private readonly staminaArcMat: THREE.MeshBasicMaterial;
  private readonly sprintVulnerabilityRing: THREE.Mesh;
  private readonly sprintVulnerabilityMat: THREE.MeshBasicMaterial;

  private currentAppearance: CharacterAppearanceId | null = null;
  private prevYaw = 0;
  private smoothedTurnRate = 0;
  private smoothedCapeLift = 0;
  private idleClock = 0;

  public setFootArcsVisible(visible: boolean): void {
    this.footHudGroup.visible = this.showWorldIndicators && visible;
  }

  constructor(
    private readonly mats: PixelMaterialSet,
    private readonly showWorldIndicators = true
  ) {
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 64;
    shadowCanvas.height = 64;
    const ctx = shadowCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
      grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.22)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 1.18),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.018;
    this.root.add(this.contactShadow);

    // === IN-WORLD MOBILITY ARCS ===
    this.dodgeArcMats = [
      new THREE.MeshBasicMaterial({
        color: '#90cdf4',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      new THREE.MeshBasicMaterial({
        color: '#90cdf4',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ];
    const dodgeArcL = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.69, 14, 1, Math.PI * 0.56, Math.PI * 0.36),
      this.dodgeArcMats[0]
    );
    dodgeArcL.rotation.x = -Math.PI / 2;
    const dodgeArcR = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.69, 14, 1, Math.PI * 0.08, Math.PI * 0.36),
      this.dodgeArcMats[1]
    );
    dodgeArcR.rotation.x = -Math.PI / 2;

    this.staminaArcMat = new THREE.MeshBasicMaterial({
      color: '#ecc94b',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.staminaArcMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.74, 0.8, 20, 1, -Math.PI * 0.85, Math.PI * 0.7),
      this.staminaArcMat
    );
    this.staminaArcMesh.rotation.x = -Math.PI / 2;

    this.sprintVulnerabilityMat = new THREE.MeshBasicMaterial({
      color: '#e53e3e',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sprintVulnerabilityRing = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.56, 20),
      this.sprintVulnerabilityMat
    );
    this.sprintVulnerabilityRing.rotation.x = -Math.PI / 2;

    this.footHudGroup.position.y = 0.028;
    this.footHudGroup.visible = showWorldIndicators;
    this.footHudGroup.add(dodgeArcL, dodgeArcR, this.staminaArcMesh, this.sprintVulnerabilityRing);
    this.root.add(this.footHudGroup);

    // Knockdown Stun Sparks Halo above head
    const starMat = new THREE.MeshBasicMaterial({ color: '#ffd54f' });
    const starGeo = new THREE.OctahedronGeometry(0.055, 0);
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(starGeo, starMat);
      const a = (i / 3) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28);
      this.stunHaloGroup.add(s);
    }
    this.stunHaloGroup.position.set(0, 0.44, 0);
    this.stunHaloGroup.visible = false;
    this.headPivot.add(this.stunHaloGroup);

    // === 3D ORBITING QI RESONANCE SPHERES ===
    this.qiOrbitGroup.position.y = 1.02;
    const qiGeo = new THREE.OctahedronGeometry(0.078, 0);
    const qiMat = new THREE.MeshBasicMaterial({ color: '#7ee8ff' });
    const qiCoreMat = new THREE.MeshBasicMaterial({
      color: '#ffe082',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 6; i++) {
      const orb = new THREE.Mesh(qiGeo, qiMat);
      const halo = new THREE.Mesh(new THREE.OctahedronGeometry(0.115, 0), qiCoreMat);
      orb.add(halo);
      orb.visible = false;
      this.qiSphereMeshes.push(orb);
      this.qiOrbitGroup.add(orb);
    }
    this.root.add(this.qiOrbitGroup);

    this.root.add(this.modelScaleGroup);

    this.tumblePivot.position.set(0, 0.88, 0);
    this.modelScaleGroup.add(this.tumblePivot);
    this.tumblePivot.add(this.pelvis);

    // === 1. PELVIS (14 radial segments so Leva Jr's Shrek boxer-shorts wrap super cleanly!) ===
    this.boxersPelvisMesh = this.castMesh(
      new THREE.CylinderGeometry(0.204, 0.222, 0.23, 14),
      mats.linenUnderwear
    );
    this.boxersPelvisMesh.position.y = -0.015;
    this.boxersPelvisMesh.scale.set(1.06, 1, 0.86);
    this.pelvis.add(this.boxersPelvisMesh);

    const tunicSkirt = this.castMesh(
      new THREE.CylinderGeometry(0.21, 0.27, 0.28, 8),
      mats.quiltedLeather
    );
    tunicSkirt.position.y = -0.04;
    this.tunicSkirtGroup.add(tunicSkirt);
    this.pelvis.add(this.tunicSkirtGroup);

    const leatherBelt = this.castMesh(
      new THREE.CylinderGeometry(0.226, 0.23, 0.075, 8),
      mats.darkBootsLeather
    );
    leatherBelt.position.y = 0.055;
    const beltBuckle = this.castMesh(new THREE.BoxGeometry(0.09, 0.085, 0.04), mats.agedBronze);
    beltBuckle.position.set(0, 0.055, 0.22);
    const pouch = this.castMesh(new THREE.BoxGeometry(0.11, 0.14, 0.09), mats.darkBootsLeather);
    pouch.position.set(0.21, 0.0, -0.08);
    pouch.rotation.z = -0.15;
    this.beltStrapGroup.add(leatherBelt, beltBuckle, pouch);
    this.pelvis.add(this.beltStrapGroup);

    // Belt Lantern + Hero Light
    this.lanternPivot.position.set(-0.235, 0.04, 0.08);
    const lanternCap = this.castMesh(new THREE.ConeGeometry(0.075, 0.06, 6), mats.hammeredIron);
    lanternCap.position.y = -0.06;
    const lanternCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.042, 0.11, 6),
      mats.emberGlow
    );
    lanternCore.position.y = -0.13;
    const lanternBase = this.castMesh(
      new THREE.CylinderGeometry(0.058, 0.065, 0.035, 6),
      mats.hammeredIron
    );
    lanternBase.position.y = -0.195;
    this.lanternPivot.add(lanternCap, lanternCore, lanternBase);
    this.pelvis.add(this.lanternPivot);

    this.heroLight = new THREE.PointLight('#ffa44f', 1.4, 15.5, 1.45);
    this.heroLight.position.set(0, 2.45, 0.42);
    if (showWorldIndicators) {
      this.root.add(this.heroLight);
    }

    // === 2. SPINE ===
    this.spine.position.set(0, 0.09, 0);
    this.pelvis.add(this.spine);

    const bareAbdomen = this.castMesh(
      new THREE.CylinderGeometry(0.205, 0.185, 0.22, 7),
      mats.skinTone
    );
    bareAbdomen.position.y = 0.11;
    bareAbdomen.scale.set(1.05, 1, 0.78);

    const bareChest = this.castMesh(
      new THREE.CylinderGeometry(0.245, 0.205, 0.24, 7),
      mats.skinTone
    );
    bareChest.position.y = 0.32;
    bareChest.scale.set(1.12, 1, 0.82);
    this.bareTorsoGroup.add(bareAbdomen, bareChest);
    this.spine.add(this.bareTorsoGroup);

    const chestTorso = this.castMesh(
      new THREE.CylinderGeometry(0.258, 0.208, 0.44, 7),
      mats.quiltedLeather
    );
    chestTorso.position.y = 0.22;
    chestTorso.scale.set(1.08, 1, 0.83);

    const gorget = this.castMesh(
      new THREE.CylinderGeometry(0.21, 0.268, 0.14, 7),
      mats.hammeredIron
    );
    gorget.position.y = 0.4;
    gorget.scale.set(1.12, 1, 0.86);

    const strap = this.castMesh(new THREE.BoxGeometry(0.07, 0.46, 0.42), mats.darkBootsLeather);
    strap.position.set(0, 0.23, 0);
    strap.rotation.z = 0.56;

    this.chestArmorGroup.add(chestTorso, gorget, strap);
    this.chestArmorGroup.add(this.createPauldron(mats, 1), this.createPauldron(mats, -1));
    this.spine.add(this.chestArmorGroup);

    // === 3. CLOAK ===
    this.capeRoot.position.set(0, 0.43, -0.165);
    this.spine.add(this.capeRoot);

    const capePanel1 = this.castMesh(new THREE.BoxGeometry(0.48, 0.32, 0.03), mats.cloakFabric);
    capePanel1.position.set(0, -0.15, -0.02);
    this.capeRoot.add(capePanel1);

    this.capeMid.position.set(0, -0.3, -0.02);
    this.capeRoot.add(this.capeMid);
    const capePanel2 = this.castMesh(new THREE.BoxGeometry(0.54, 0.34, 0.026), mats.cloakFabric);
    capePanel2.position.set(0, -0.16, -0.01);
    this.capeMid.add(capePanel2);

    this.capeTip.position.set(0, -0.32, -0.01);
    this.capeMid.add(this.capeTip);
    const capePanel3 = this.castMesh(new THREE.BoxGeometry(0.58, 0.28, 0.022), mats.cloakFabric);
    capePanel3.position.set(0, -0.13, 0);
    this.capeTip.add(capePanel3);

    // === 4. HEAD, FACE & HAIR ===
    this.headPivot.position.set(0, 0.47, 0.02);
    this.spine.add(this.headPivot);

    const neck = this.castMesh(new THREE.CylinderGeometry(0.082, 0.098, 0.09, 6), mats.skinTone);
    neck.position.y = 0.03;
    const cranium = this.castMesh(new THREE.DodecahedronGeometry(0.154, 0), mats.skinTone);
    cranium.position.set(0, 0.172, 0.006);
    cranium.scale.set(0.92, 1.08, 0.96);
    this.headPivot.add(neck, cranium);

    const nose = this.castMesh(new THREE.ConeGeometry(0.032, 0.075, 4), mats.skinTone);
    nose.position.set(0, 0.165, 0.162);
    nose.rotation.x = Math.PI * 0.45;
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#1b1512' });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.02), eyeMat);
    eyeL.position.set(0.052, 0.19, 0.145);
    const eyeR = eyeL.clone();
    eyeR.position.x = -0.052;
    this.wandererFaceFeatures.add(nose, eyeL, eyeR);
    this.headPivot.add(this.wandererFaceFeatures);

    const hairCap = this.castMesh(new THREE.DodecahedronGeometry(0.166, 0), mats.darkHair);
    hairCap.position.set(0, 0.215, -0.025);
    this.wandererHairGroup.add(hairCap);
    this.headPivot.add(this.wandererHairGroup);

    const levaPortraitMesh = new THREE.Mesh(createCurvedPortraitGeometry(), mats.levaFace);
    levaPortraitMesh.position.set(0, 0.168, 0.102);
    levaPortraitMesh.receiveShadow = true;
    this.levaFaceGroup.add(levaPortraitMesh);
    this.headPivot.add(this.levaFaceGroup);

    this.buildLevaJuniorHair(mats);
    this.headPivot.add(this.levaHairGroup);

    const helmBowl = this.castMesh(
      new THREE.CylinderGeometry(0.168, 0.184, 0.18, 7),
      mats.hammeredIron
    );
    helmBowl.position.set(0, 0.22, 0);
    const helmTop = this.castMesh(new THREE.ConeGeometry(0.168, 0.11, 7), mats.hammeredIron);
    helmTop.position.set(0, 0.36, 0);
    const nasalGuard = this.castMesh(new THREE.BoxGeometry(0.028, 0.13, 0.04), mats.agedBronze);
    nasalGuard.position.set(0, 0.185, 0.18);
    this.helmGroup.add(helmBowl, helmTop, nasalGuard);
    this.headPivot.add(this.helmGroup);

    // === 5. ARMS, SHIELD, SWORD & MONK QUARTERSTAFF ===
    const leftArmParts = this.buildArm(mats, this.leftShoulder, this.leftElbow, 1);
    this.leftUpperArmMesh = leftArmParts.upperArm;
    this.leftForearmMesh = leftArmParts.forearm;
    this.leftGloveCuff = leftArmParts.cuff;

    this.buildOakBucklerMesh(mats);
    this.oakBucklerGroup.position.set(0.085, -0.14, 0.03);
    this.oakBucklerGroup.rotation.z = Math.PI * 0.5;
    this.leftElbow.add(this.oakBucklerGroup);

    const rightArmParts = this.buildArm(mats, this.rightShoulder, this.rightElbow, -1);
    this.rightUpperArmMesh = rightArmParts.upperArm;
    this.rightForearmMesh = rightArmParts.forearm;
    this.rightGloveCuff = rightArmParts.cuff;

    this.rightHandSocket.position.set(0, -0.26, 0.03);
    this.rightElbow.add(this.rightHandSocket);
    this.buildWoodenSwordMesh(mats);
    this.buildMonkQuarterstaffMesh(mats);
    this.rightHandSocket.add(this.woodenSwordGroup, this.quarterstaffGroup);

    this.slashTrailMat = new THREE.MeshBasicMaterial({
      color: '#ffdf9e',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const arcGeo = new THREE.RingGeometry(
      1.18,
      1.86,
      22,
      1,
      -Math.PI * 0.5 - Math.PI * 0.36,
      Math.PI * 0.72
    );
    this.slashTrailMesh = new THREE.Mesh(arcGeo, this.slashTrailMat);
    this.slashTrailMesh.rotation.x = -Math.PI / 2;
    this.slashTrailMesh.position.set(0, 1.04, 0.16);
    this.root.add(this.slashTrailMesh);

    // === 6. LEGS ===
    const leftLegParts = this.buildLeg(
      mats,
      this.leftHip,
      this.leftKnee,
      this.leftBareFootGroup,
      this.leftBootGroup,
      1
    );
    this.leftLowerThighMesh = leftLegParts.lowerThigh;
    this.leftBoxerLegMesh = leftLegParts.boxerLeg;

    const rightLegParts = this.buildLeg(
      mats,
      this.rightHip,
      this.rightKnee,
      this.rightBareFootGroup,
      this.rightBootGroup,
      -1
    );
    this.rightLowerThighMesh = rightLegParts.lowerThigh;
    this.rightBoxerLegMesh = rightLegParts.boxerLeg;
  }

  private buildLevaJuniorHair(mats: PixelMaterialSet): void {
    const darkRootPart = this.castMesh(new THREE.DodecahedronGeometry(0.148, 0), mats.darkHair);
    darkRootPart.position.set(0, 0.238, -0.012);
    darkRootPart.scale.set(0.76, 0.88, 0.96);

    const darkNape = this.castMesh(
      new THREE.CylinderGeometry(0.105, 0.122, 0.13, 6),
      mats.darkHair
    );
    darkNape.position.set(0, 0.105, -0.088);
    darkNape.rotation.x = 0.2;

    const mainBlondeCap = this.castMesh(
      new THREE.DodecahedronGeometry(0.168, 0),
      mats.levaBlondeHair
    );
    mainBlondeCap.position.set(0, 0.222, -0.018);
    mainBlondeCap.scale.set(1.04, 0.94, 1.06);

    const crownLeftWave = this.castMesh(
      new THREE.DodecahedronGeometry(0.118, 0),
      mats.levaBlondeHair
    );
    crownLeftWave.position.set(-0.062, 0.258, 0.025);
    crownLeftWave.scale.set(1.02, 0.72, 1.16);
    crownLeftWave.rotation.z = 0.24;

    const crownRightWave = this.castMesh(
      new THREE.DodecahedronGeometry(0.118, 0),
      mats.levaBlondeHair
    );
    crownRightWave.position.set(0.062, 0.26, 0.025);
    crownRightWave.scale.set(1.02, 0.74, 1.16);
    crownRightWave.rotation.z = -0.22;

    const bangLeft = this.castMesh(new THREE.ConeGeometry(0.068, 0.16, 5), mats.levaBlondeHair);
    bangLeft.position.set(-0.074, 0.246, 0.122);
    bangLeft.rotation.set(Math.PI * 0.88, 0.18, -0.38);
    bangLeft.scale.set(1.0, 1.0, 0.45);

    const bangRight = this.castMesh(new THREE.ConeGeometry(0.068, 0.16, 5), mats.levaBlondeHair);
    bangRight.position.set(0.074, 0.246, 0.122);
    bangRight.rotation.set(Math.PI * 0.88, -0.18, 0.38);
    bangRight.scale.set(1.0, 1.0, 0.45);

    const centerForeheadWisp = this.castMesh(
      new THREE.ConeGeometry(0.042, 0.115, 4),
      mats.levaBlondeHair
    );
    centerForeheadWisp.position.set(0.01, 0.266, 0.136);
    centerForeheadWisp.rotation.set(Math.PI * 0.9, 0, 0.1);
    centerForeheadWisp.scale.set(0.85, 1.0, 0.38);

    for (const side of [-1, 1] as const) {
      const templeLock = this.castMesh(
        new THREE.ConeGeometry(0.068, 0.21, 5),
        mats.levaBlondeHair
      );
      templeLock.position.set(side * 0.134, 0.182, 0.028);
      templeLock.rotation.set(0.12, side * 0.18, side * (Math.PI - 0.16));
      templeLock.scale.set(0.72, 1.0, 1.15);

      const earFlick = this.castMesh(
        new THREE.ConeGeometry(0.048, 0.12, 4),
        mats.levaBlondeHair
      );
      earFlick.position.set(side * 0.152, 0.132, -0.015);
      earFlick.rotation.z = side * 2.62;
      earFlick.rotation.x = -0.18;

      this.levaHairGroup.add(templeLock, earFlick);
    }

    this.levaHairGroup.add(
      darkRootPart,
      darkNape,
      mainBlondeCap,
      crownLeftWave,
      crownRightWave,
      bangLeft,
      bangRight,
      centerForeheadWisp
    );
  }

  private createPauldron(mats: PixelMaterialSet, side: 1 | -1): THREE.Group {
    const pGroup = new THREE.Group();
    pGroup.position.set(side * 0.31, 0.41, 0);
    pGroup.rotation.z = -side * 0.28;
    const plate = this.castMesh(
      new THREE.CylinderGeometry(0.115, 0.155, 0.13, 6),
      mats.hammeredIron
    );
    const rim = this.castMesh(new THREE.BoxGeometry(0.18, 0.028, 0.2), mats.agedBronze);
    rim.position.y = -0.055;
    pGroup.add(plate, rim);
    return pGroup;
  }

  private buildArm(
    mats: PixelMaterialSet,
    shoulder: THREE.Group,
    elbow: THREE.Group,
    side: 1 | -1
  ) {
    shoulder.position.set(side * 0.295, 0.39, 0);
    this.spine.add(shoulder);

    const upperArm = this.castMesh(
      new THREE.CylinderGeometry(0.068, 0.058, 0.27, 6),
      mats.skinTone
    );
    upperArm.position.y = -0.13;
    shoulder.add(upperArm);

    elbow.position.set(0, -0.26, 0);
    shoulder.add(elbow);

    const forearm = this.castMesh(
      new THREE.CylinderGeometry(0.062, 0.052, 0.24, 6),
      mats.skinTone
    );
    forearm.position.y = -0.12;
    elbow.add(forearm);

    const cuff = this.castMesh(
      new THREE.CylinderGeometry(0.072, 0.068, 0.05, 6),
      mats.hammeredIron
    );
    cuff.position.y = -0.04;
    elbow.add(cuff);

    const fist = this.castMesh(new THREE.BoxGeometry(0.08, 0.088, 0.092), mats.skinTone);
    fist.position.set(0, -0.26, 0.01);
    elbow.add(fist);

    return { upperArm, forearm, cuff };
  }

  private buildOakBucklerMesh(mats: PixelMaterialSet): void {
    const disc = this.castMesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 8), mats.roughTimber);
    const rim = this.castMesh(new THREE.CylinderGeometry(0.295, 0.295, 0.032, 8), mats.hammeredIron);
    const boss = this.castMesh(new THREE.ConeGeometry(0.08, 0.08, 6), mats.agedBronze);
    boss.position.y = -0.045;
    boss.rotation.x = Math.PI;
    this.oakBucklerGroup.add(disc, rim, boss);
  }

  private buildWoodenSwordMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const pommel = this.castMesh(new THREE.OctahedronGeometry(0.042, 0), mats.roughTimber);
    pommel.position.y = -0.12;
    const grip = this.castMesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.18, 6),
      mats.darkBootsLeather
    );
    grip.position.y = -0.01;
    const guard = this.castMesh(new THREE.BoxGeometry(0.24, 0.045, 0.055), mats.roughTimber);
    guard.position.y = 0.09;
    const blade = this.castMesh(new THREE.BoxGeometry(0.082, 0.86, 0.028), mats.roughTimber);
    blade.position.y = 0.54;
    const tip = this.castMesh(new THREE.ConeGeometry(0.058, 0.16, 4), mats.roughTimber);
    tip.position.y = 1.04;
    tip.rotation.y = Math.PI / 4;
    tip.scale.set(1, 1, 0.42);

    holder.add(pommel, grip, guard, blade, tip);
    this.woodenSwordGroup.add(holder);
  }

  private buildMonkQuarterstaffMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const shaft = this.castMesh(
      new THREE.CylinderGeometry(0.026, 0.026, 1.88, 6),
      mats.roughTimber
    );
    shaft.position.y = 0.25;
    const gripWrap = this.castMesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6),
      mats.linenUnderwear
    );
    gripWrap.position.y = 0.05;
    const capTop = this.castMesh(
      new THREE.CylinderGeometry(0.038, 0.032, 0.12, 6),
      mats.agedBronze
    );
    capTop.position.y = 1.18;
    const gemTop = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), mats.arcaneCrystal);
    gemTop.position.y = 1.27;
    const capBot = capTop.clone();
    capBot.position.y = -0.68;

    holder.add(shaft, gripWrap, capTop, gemTop, capBot);
    this.quarterstaffGroup.add(holder);
  }

  private buildLeg(
    mats: PixelMaterialSet,
    hip: THREE.Group,
    knee: THREE.Group,
    bareFootGroup: THREE.Group,
    bootGroup: THREE.Group,
    side: 1 | -1
  ) {
    hip.position.set(side * 0.122, -0.06, 0);
    this.pelvis.add(hip);

    const boxerLeg = this.castMesh(
      new THREE.CylinderGeometry(0.1, 0.094, 0.175, 10),
      mats.linenUnderwear
    );
    boxerLeg.position.y = -0.08;
    hip.add(boxerLeg);

    const lowerThigh = this.castMesh(
      new THREE.CylinderGeometry(0.086, 0.074, 0.21, 6),
      mats.skinTone
    );
    lowerThigh.position.y = -0.275;
    hip.add(lowerThigh);

    knee.position.set(0, -0.38, 0);
    hip.add(knee);

    const bareCalf = this.castMesh(
      new THREE.CylinderGeometry(0.072, 0.056, 0.36, 6),
      mats.skinTone
    );
    bareCalf.position.y = -0.18;
    const bareFoot = this.castMesh(new THREE.BoxGeometry(0.105, 0.068, 0.215), mats.skinTone);
    bareFoot.position.set(0, -0.4, 0.045);
    bareFootGroup.add(bareCalf, bareFoot);
    knee.add(bareFootGroup);

    const kneeCop = this.castMesh(new THREE.OctahedronGeometry(0.068, 0), mats.hammeredIron);
    kneeCop.position.set(0, 0.01, 0.055);
    const shinBoot = this.castMesh(
      new THREE.CylinderGeometry(0.082, 0.07, 0.36, 6),
      mats.darkBootsLeather
    );
    shinBoot.position.y = -0.18;
    const bootFoot = this.castMesh(
      new THREE.BoxGeometry(0.126, 0.096, 0.24),
      mats.darkBootsLeather
    );
    bootFoot.position.set(0, -0.395, 0.048);
    bootGroup.add(kneeCop, shinBoot, bootFoot);
    knee.add(bootGroup);

    return { lowerThigh, boxerLeg };
  }

  private castMesh(geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(geom, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private syncAnthropometryAndPaperdoll(view: InterpolatedPlayerView): void {
    const isLeva = view.appearanceId === 'leva_junior';

    if (this.currentAppearance !== view.appearanceId) {
      this.currentAppearance = view.appearanceId;
      if (isLeva) {
        this.modelScaleGroup.scale.set(0.92, 0.895, 0.92);
        this.bareTorsoGroup.scale.set(0.89, 0.99, 0.88);
        this.headPivot.scale.set(1.06, 1.07, 1.05);
        this.leftShoulder.position.set(0.268, 0.385, 0);
        this.rightShoulder.position.set(-0.268, 0.385, 0);
      } else {
        this.modelScaleGroup.scale.set(1, 1, 1);
        this.bareTorsoGroup.scale.set(1, 1, 1);
        this.headPivot.scale.set(1, 1, 1);
        this.leftShoulder.position.set(0.295, 0.39, 0);
        this.rightShoulder.position.set(-0.295, 0.39, 0);
      }
    }

    this.wandererFaceFeatures.visible = !isLeva;
    this.levaFaceGroup.visible = isLeva;
    this.helmGroup.visible = view.hasHelm;
    this.wandererHairGroup.visible = !isLeva && !view.hasHelm;
    this.levaHairGroup.visible = isLeva && !view.hasHelm;

    // Leva Jr wears his iconic bright-lime pixel Shrek boxer-briefs with bare thighs below!
    const shortsMat = isLeva ? this.mats.monkDarkShorts : this.mats.linenUnderwear;
    this.boxersPelvisMesh.material = shortsMat;
    this.leftBoxerLegMesh.material = shortsMat;
    this.rightBoxerLegMesh.material = shortsMat;

    this.bareTorsoGroup.visible = !view.hasChest;
    this.chestArmorGroup.visible = view.hasChest;
    this.boxersPelvisMesh.visible = !view.hasChest;
    this.leftBoxerLegMesh.visible = !view.hasChest;
    this.rightBoxerLegMesh.visible = !view.hasChest;
    this.tunicSkirtGroup.visible = view.hasChest;
    this.beltStrapGroup.visible = view.hasChest || view.hasBeltLantern;
    this.lanternPivot.visible = view.hasBeltLantern;

    const upperMat = view.hasChest ? this.mats.quiltedLeather : this.mats.skinTone;
    this.leftUpperArmMesh.material = upperMat;
    this.rightUpperArmMesh.material = upperMat;

    const foreMat = view.hasGloves ? this.mats.darkBootsLeather : this.mats.skinTone;
    this.leftForearmMesh.material = foreMat;
    this.rightForearmMesh.material = foreMat;
    this.leftGloveCuff.visible = view.hasGloves;
    this.rightGloveCuff.visible = view.hasGloves;

    // Bare skin thighs below the Shrek boxer-briefs when unarmored!
    const thighMat = view.hasChest ? this.mats.quiltedLeather : this.mats.skinTone;
    this.leftLowerThighMesh.material = thighMat;
    this.rightLowerThighMesh.material = thighMat;

    this.leftBareFootGroup.visible = !view.hasBoots;
    this.rightBareFootGroup.visible = !view.hasBoots;
    this.leftBootGroup.visible = view.hasBoots;
    this.rightBootGroup.visible = view.hasBoots;

    this.capeRoot.visible = view.hasCloak;
    this.woodenSwordGroup.visible = view.mainHandVisual === 'sword';
    this.quarterstaffGroup.visible = view.mainHandVisual === 'quarterstaff';
    this.oakBucklerGroup.visible = view.hasShield;

    // Update 3D Orbiting Qi Resonance Spheres!
    const activeOrbs = clamp(view.qiCharges, 0, this.qiSphereMeshes.length);
    for (let i = 0; i < this.qiSphereMeshes.length; i++) {
      const m = this.qiSphereMeshes[i]!;
      if (i < activeOrbs) {
        m.visible = true;
        const a = (i / Math.max(1, activeOrbs)) * Math.PI * 2 + this.idleClock * 2.8;
        m.position.set(
          Math.cos(a) * 0.56,
          Math.sin(this.idleClock * 4.2 + i * 1.4) * 0.08,
          Math.sin(a) * 0.56
        );
        m.rotation.y = this.idleClock * 3.5;
      } else {
        m.visible = false;
      }
    }
  }

  private updateSpatialFootIndicators(view: InterpolatedPlayerView): void {
    if (!this.showWorldIndicators) return;

    this.footHudGroup.rotation.y = -view.facingAngle + Math.PI * 0.25;

    const dodgeRecharging = view.dodgeCharges < view.dodgeMaxCharges;
    for (let i = 0; i < 2; i++) {
      const mat = this.dodgeArcMats[i]!;
      if (i < view.dodgeCharges) {
        mat.color.set('#bee3f8');
        mat.opacity = dodgeRecharging ? 0.52 : 0.16;
      } else if (i === view.dodgeCharges) {
        mat.color.set('#4299e1');
        mat.opacity = 0.18 + view.dodgeRechargeProgress * 0.35;
      } else {
        mat.opacity = 0.08;
      }
    }

    const stamRatio = view.maxStamina > 0 ? clamp(view.stamina / view.maxStamina, 0, 1) : 1;
    const showStam = view.isSprinting || stamRatio < 0.99;
    this.staminaArcMat.opacity = showStam ? 0.65 : 0;
    this.staminaArcMesh.scale.setScalar(0.85 + stamRatio * 0.15);

    this.sprintVulnerabilityMat.opacity = view.isSprinting
      ? 0.32 + Math.sin(this.idleClock * 12) * 0.12
      : 0;
  }

  public update(view: InterpolatedPlayerView, dt: number, torchMultiplier: number): void {
    this.idleClock += dt;
    this.syncAnthropometryAndPaperdoll(view);

    this.root.position.set(view.position.x, 0, view.position.z);
    this.root.rotation.y = view.facingAngle;
    this.updateSpatialFootIndicators(view);

    const angularDelta = wrapAngle(view.facingAngle - this.prevYaw);
    this.prevYaw = view.facingAngle;
    const rawTurnRate = dt > 1e-4 ? clamp(angularDelta / dt, -8, 8) : 0;
    this.smoothedTurnRate = damp(this.smoothedTurnRate, rawTurnRate, 10, dt);

    this.heroLight.intensity = (view.hasBeltLantern ? 3.85 : 1.35) * torchMultiplier;
    this.heroLight.color.set(view.hasBeltLantern ? '#ffa44f' : '#8ea8cc');

    this.tumblePivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0, 0);
    this.pelvis.rotation.set(0, 0, 0);
    this.spine.scale.set(1, 1, 1);
    this.leftElbow.rotation.set(0, 0, 0);
    this.rightElbow.rotation.set(0, 0, 0);
    this.rightHandSocket.rotation.set(0, 0, 0);
    this.slashTrailMat.opacity = 0;
    this.stunHaloGroup.visible = false;

    // === STATE 0: HERO DEATH ARTICULATED RAGDOLL ===
    if (view.isDead) {
      if (!this.ragdoll.active) {
        const relAngle = view.deathImpactAngle - view.facingAngle;
        this.ragdoll.trigger(
          Math.sin(relAngle),
          Math.cos(relAngle),
          4.2,
          view.position.x * 19.3 + view.position.z * 7.1 + 11,
          0.88
        );
      }
      this.ragdoll.step(dt, 0.24);
      const r = this.ragdoll;
      this.tumblePivot.position.set(r.x, r.y, r.z);
      this.tumblePivot.rotation.set(r.rotX, r.rotY, r.rotZ);
      this.spine.rotation.set(r.joints.spine.rx, 0, r.joints.spine.rz);
      this.headPivot.rotation.set(r.joints.head.rx, 0, r.joints.head.rz);
      this.leftShoulder.rotation.set(r.joints.armL.rx, 0, r.joints.armL.rz);
      this.leftElbow.rotation.set(r.joints.elbowL.rx, 0, r.joints.elbowL.rz);
      this.rightShoulder.rotation.set(r.joints.armR.rx, 0, r.joints.armR.rz);
      this.rightElbow.rotation.set(r.joints.elbowR.rx, 0, r.joints.elbowR.rz);
      this.leftHip.rotation.set(r.joints.legL.rx, 0, r.joints.legL.rz);
      this.leftKnee.rotation.set(r.joints.kneeL.rx, 0, r.joints.kneeL.rz);
      this.rightHip.rotation.set(r.joints.legR.rx, 0, r.joints.legR.rz);
      this.rightKnee.rotation.set(r.joints.kneeR.rx, 0, r.joints.kneeR.rz);
      this.capeRoot.rotation.set(0.2, 0, 0);
      this.contactShadow.scale.set(1.45, 1.45, 1);
      return;
    }

    if (this.ragdoll.active) {
      this.ragdoll.reset();
    }

    // === STATE 0B: SPRINT KNOCKDOWN (4.0s FALL -> DAZED ON BACK -> GET UP) ===
    if (view.isKnockedDown) {
      const p = view.knockdownProgress;
      this.stunHaloGroup.visible = p < 0.88;
      this.stunHaloGroup.rotation.y = this.idleClock * 5.2;

      if (p < 0.14) {
        // Phase 1 (0..0.56s): Whipped backward onto back with crisp floor bounce
        const t = p / 0.14;
        const ease = 1 - Math.pow(1 - t, 3);
        const bounce = t > 0.7 ? Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.12 : 0;
        this.tumblePivot.position.set(0, 0.88 - ease * 0.64 + bounce, -ease * 0.25);
        this.tumblePivot.rotation.set(-ease * Math.PI * 0.49, 0, ease * 0.12);
        this.spine.rotation.set(-0.25 * (1 - t), 0, 0);
        this.headPivot.rotation.set(0.45 * ease, 0, 0.15 * ease);
        this.leftShoulder.rotation.set(-1.35 * ease, 0, 1.15 * ease);
        this.rightShoulder.rotation.set(-1.15 * ease, 0, -1.25 * ease);
        this.leftElbow.rotation.x = -0.5 * ease;
        this.rightElbow.rotation.x = -0.6 * ease;
        this.leftHip.rotation.set(-0.65 * Math.sin(t * Math.PI), 0, 0.22 * ease);
        this.rightHip.rotation.set(-0.45 * Math.sin(t * Math.PI), 0, -0.24 * ease);
        this.leftKnee.rotation.x = 0.55 * ease;
        this.rightKnee.rotation.x = 0.35 * ease;
      } else if (p < 0.72) {
        // Phase 2 (0.56..2.88s): Lying dazed on back, panting & groggy head roll
        const pant = Math.sin(this.idleClock * 6.0);
        const grog = Math.sin(this.idleClock * 2.4);
        this.tumblePivot.position.set(0, 0.24 + pant * 0.014, -0.25);
        this.tumblePivot.rotation.set(-Math.PI * 0.49, 0, 0.12);
        this.spine.rotation.set(0.06 + pant * 0.04, 0, 0);
        this.headPivot.rotation.set(0.32, grog * 0.42, 0.15);
        this.leftShoulder.rotation.set(-0.25 + pant * 0.05, 0, 1.18);
        this.rightShoulder.rotation.set(-0.2 - pant * 0.05, 0, -1.22);
        this.leftElbow.rotation.x = -0.52;
        this.rightElbow.rotation.x = -0.62;
        this.leftHip.rotation.set(-0.18, 0, 0.24);
        this.rightHip.rotation.set(-0.32, 0, -0.22);
        this.leftKnee.rotation.x = 0.65;
        this.rightKnee.rotation.x = 0.42;
      } else {
        // Phase 3 (2.88..4.00s): Plant hand -> push to one knee -> stand upright
        const t = (p - 0.72) / 0.28;
        const smooth = t * t * (3 - 2 * t);
        const kneelArc = Math.sin(t * Math.PI);
        this.tumblePivot.position.set(0, 0.24 + smooth * 0.64, -0.25 * (1 - smooth));
        this.tumblePivot.rotation.set(-Math.PI * 0.49 * (1 - smooth), 0, 0.12 * (1 - smooth));
        this.spine.rotation.set(0.45 * kneelArc, 0, 0);
        this.headPivot.rotation.set(-0.2 * kneelArc, 0, 0);
        this.rightShoulder.rotation.set(-1.1 * kneelArc, 0, -0.35 * (1 - smooth));
        this.rightElbow.rotation.x = -0.45 * kneelArc;
        this.leftShoulder.rotation.set(-0.5 * kneelArc, 0, 0.45 * (1 - smooth));
        this.leftHip.rotation.set(-0.95 * kneelArc, 0, 0.1 * (1 - smooth));
        this.leftKnee.rotation.x = 1.25 * kneelArc;
        this.rightHip.rotation.set(-0.35 * kneelArc, 0, -0.1 * (1 - smooth));
        this.rightKnee.rotation.x = 0.65 * kneelArc;
      }

      this.capeRoot.rotation.set(0.25, 0, 0);
      this.contactShadow.scale.set(1.35, 1.35, 1);
      return;
    }

    // === STATE A: DODGE ROLL ===
    if (view.isDodging) {
      const p = view.dodgeProgress;
      const tuck = Math.sin(p * Math.PI);
      this.tumblePivot.position.set(0, 0.56 + tuck * 0.16, 0);
      this.tumblePivot.rotation.x = p * Math.PI * 2;

      this.spine.rotation.set(0.55 * tuck, 0, 0);
      this.headPivot.rotation.set(0.45 * tuck, 0, 0);

      this.leftHip.rotation.x = -1.25 * tuck;
      this.rightHip.rotation.x = -1.15 * tuck;
      this.leftKnee.rotation.x = 1.55 * tuck;
      this.rightKnee.rotation.x = 1.45 * tuck;

      this.leftShoulder.rotation.set(-0.95 * tuck, 0, 0.25);
      this.rightShoulder.rotation.set(-0.95 * tuck, 0, -0.25);
      this.leftElbow.rotation.x = -1.1 * tuck;
      this.rightElbow.rotation.x = -1.1 * tuck;

      this.capeRoot.rotation.set(0.85, 0, 0);
      this.capeMid.rotation.set(0.45, 0, 0);
      this.contactShadow.scale.setScalar(0.82);
      return;
    }

    const run = clamp(view.strideBlend, 0, 1.15);
    const runClamped = clamp(run, 0, 1);
    const phase = view.gaitPhase;
    const isLevaMonkUnarmed =
      view.appearanceId === 'leva_junior' && view.mainHandVisual === 'none' && !view.hasShield;

    // === BASE IDLE BREATHING + WASD LOCOMOTION ===
    const breathWave = Math.sin(this.idleClock * 2.25);
    const runBounce = -Math.cos(phase * 2) * 0.052 * runClamped;

    this.tumblePivot.position.set(0, 0.88 + runBounce, 0);
    this.pelvis.rotation.y = Math.sin(phase) * 0.08 * runClamped;
    this.pelvis.rotation.z = -this.smoothedTurnRate * 0.024 * runClamped;

    const chestExpand = 1 + breathWave * 0.024 * (1 - runClamped);
    const sprintLean = view.isSprinting ? 0.27 : 0.19;
    this.spine.scale.set(chestExpand, 1 + breathWave * 0.014 * (1 - runClamped), chestExpand);
    this.spine.rotation.x =
      0.025 * (1 - runClamped) + sprintLean * runClamped - breathWave * 0.018 * (1 - runClamped);
    this.spine.rotation.y = -Math.sin(phase) * 0.14 * runClamped;
    this.spine.rotation.z = -this.smoothedTurnRate * 0.035 * runClamped;

    this.headPivot.rotation.x = -this.spine.rotation.x * 0.5 + breathWave * 0.02 * (1 - runClamped);
    this.headPivot.rotation.y =
      Math.sin(this.idleClock * 0.85) * 0.05 * (1 - runClamped) - this.spine.rotation.y * 0.6;
    this.headPivot.rotation.z = 0;

    const strideAmp = (view.isSprinting ? 0.78 : 0.68) * runClamped;
    const leftSwing = Math.sin(phase);
    const rightSwing = Math.sin(phase + Math.PI);
    this.leftHip.rotation.set(-leftSwing * strideAmp, 0, 0);
    this.rightHip.rotation.set(-rightSwing * strideAmp, 0, 0);

    const leftLift = Math.max(0, Math.cos(phase)) * runClamped;
    const rightLift = Math.max(0, Math.cos(phase + Math.PI)) * runClamped;
    this.leftKnee.rotation.x = leftLift * 0.92 + 0.08 * runClamped;
    this.rightKnee.rotation.x = rightLift * 0.92 + 0.08 * runClamped;

    const armAmp = (view.isSprinting ? 0.68 : 0.56) * runClamped;
    const idleArmBreath = (breathWave * 0.028 + 0.04) * (1 - runClamped);

    if (isLevaMonkUnarmed && runClamped < 0.15) {
      const monkBlend = 1 - runClamped / 0.15;
      this.leftShoulder.rotation.set(-0.34 * monkBlend, 0.18 * monkBlend, 0.16 + idleArmBreath);
      this.leftElbow.rotation.x = -0.92 * monkBlend - 0.22 * (1 - monkBlend);
      this.rightShoulder.rotation.set(-0.26 * monkBlend, -0.18 * monkBlend, -0.16 - idleArmBreath);
      this.rightElbow.rotation.x = -0.86 * monkBlend - 0.26 * (1 - monkBlend);
    } else {
      this.leftShoulder.rotation.set(
        rightSwing * armAmp,
        0,
        0.11 + idleArmBreath + 0.05 * runClamped
      );
      this.leftElbow.rotation.x = -0.22 - Math.max(0, -rightSwing) * 0.42 * runClamped;

      this.rightShoulder.rotation.set(
        leftSwing * armAmp,
        0,
        -0.11 - idleArmBreath - 0.05 * runClamped
      );
      this.rightElbow.rotation.x = -0.26 - Math.max(0, -leftSwing) * 0.42 * runClamped;
    }

    // === STATE B: RANDOM IDLE FIDGETS ===
    if (!view.isAttacking && runClamped < 0.08 && view.activeFidget !== 'none') {
      const fp = view.fidgetProgress;
      const env =
        Math.sin(clamp(fp / 0.18, 0, 1) * Math.PI * 0.5) *
        Math.sin(clamp((1 - fp) / 0.2, 0, 1) * Math.PI * 0.5);

      if (view.activeFidget === 'scratch_butt') {
        const scratchOsc = Math.sin(fp * Math.PI * 10.0);
        this.spine.rotation.z = 0.07 * env + scratchOsc * 0.015 * env;
        this.spine.rotation.y = -0.12 * env;
        this.headPivot.rotation.x = -0.14 * env;
        this.headPivot.rotation.y = 0.22 * env;
        this.headPivot.rotation.z = -0.08 * env;

        this.rightShoulder.rotation.x = (0.72 + scratchOsc * 0.09) * env;
        this.rightShoulder.rotation.z = 0.16 * env;
        this.rightElbow.rotation.x = (-0.68 + scratchOsc * 0.18) * env;
        this.rightElbow.rotation.z = 0.32 * env;
      } else if (view.activeFidget === 'inspect_hand') {
        const turnPalm = Math.sin(fp * Math.PI * 3.0);
        this.spine.rotation.x += 0.08 * env;
        this.headPivot.rotation.x = 0.34 * env;
        this.headPivot.rotation.y = (0.24 + turnPalm * 0.1) * env;
        this.headPivot.rotation.z = 0.08 * turnPalm * env;

        this.leftShoulder.rotation.x = -0.88 * env;
        this.leftShoulder.rotation.z = -0.24 * env;
        this.leftElbow.rotation.x = -1.12 * env;
        this.leftElbow.rotation.y = turnPalm * 0.85 * env;
      }
    }

    // === STATE C: UNIVERSAL 3-HIT KINETIC LMB & ACTIVE SKILL ANIMATIONS ===
    if (view.isAttacking) {
      this.applyUniversalAttackPose(view, runClamped);
    }

    // === CLOAK & LANTERN ===
    this.smoothedCapeLift = damp(this.smoothedCapeLift, runClamped * 0.58, 7.5, dt);
    const capeWave =
      Math.sin(phase * 2 - 0.6) * 0.09 * runClamped + Math.sin(this.idleClock * 1.7) * 0.025;
    this.capeRoot.rotation.x = 0.09 + this.smoothedCapeLift + capeWave * 0.5;
    this.capeRoot.rotation.z = clamp(-this.smoothedTurnRate * 0.065, -0.32, 0.32);
    this.capeMid.rotation.x =
      0.05 + this.smoothedCapeLift * 0.38 + Math.sin(phase * 2 - 1.3) * 0.12 * runClamped;
    this.capeTip.rotation.x = 0.04 + Math.sin(phase * 2 - 2.0) * 0.15 * runClamped;

    this.lanternPivot.rotation.x = runClamped * 0.18 + Math.sin(phase * 2) * 0.12 * runClamped;
    this.lanternPivot.rotation.z = -0.08 - clamp(this.smoothedTurnRate * 0.05, -0.25, 0.25);

    this.contactShadow.scale.setScalar((isLevaMonkUnarmed ? 0.9 : 1) - Math.abs(runBounce) * 1.4);
  }

  /**
   * Full-body 3-stage kinetic attack curves (Pelvis -> Spine -> Shoulders -> Forearms -> Trail):
   * - Wind-up coil (0..0.34)
   * - Explosive strike snap across Hit Frame 0.40 (0.34..0.54)
   * - Weighted follow-through & recovery (0.54..1.0)
   */
  private applyUniversalAttackPose(view: InterpolatedPlayerView, runClamped: number): void {
    const t = view.attackProgress;
    const pat = view.activeSkillPattern;

    // 3-phase normalized strike curve: -1 (coiled wind-up) -> +1 (full extension at ~0.46) -> 0 (recovery)
    let snap: number;
    if (t < 0.32) {
      snap = -0.65 * Math.sin((t / 0.32) * Math.PI * 0.5);
    } else if (t < 0.52) {
      const k = (t - 0.32) / 0.2;
      snap = -0.65 + 1.65 * (1 - Math.pow(1 - k, 2.4));
    } else {
      const k = (t - 0.52) / 0.48;
      snap = 1.0 * (1 - k * k);
    }
    const env = Math.sin(t * Math.PI);

    // Special Active Skill Spin / Nova poses!
    if (pat === 'frost_whirl' || pat === 'qi_nova' || pat === 'seven_strikes') {
      const spinAngle = t * Math.PI * 2;
      this.pelvis.rotation.y += spinAngle;
      this.spine.rotation.x += 0.22 * env;
      this.leftShoulder.rotation.set(-1.35 * env, 0.3, 0.65 * env);
      this.rightShoulder.rotation.set(-1.35 * env, -0.3, -0.65 * env);
      this.leftElbow.rotation.x = -0.2;
      this.rightElbow.rotation.x = -0.2;
      this.slashTrailMat.color.set(pat === 'frost_whirl' ? '#63e6be' : '#7ee8ff');
      this.slashTrailMat.opacity = env * 0.58;
      this.slashTrailMesh.rotation.z = spinAngle;
      return;
    }

    // Combat stance lunge on legs when standing
    if (runClamped < 0.25) {
      const stance = (1 - runClamped / 0.25) * env;
      this.tumblePivot.position.y -= 0.045 * stance;
      this.leftHip.rotation.x = -0.28 * stance;
      this.leftKnee.rotation.x = 0.42 * stance;
      this.rightHip.rotation.x = 0.22 * stance;
      this.rightKnee.rotation.x = 0.18 * stance;
    }

    if (view.isUnarmedSwing || pat === 'dash_palm') {
      // === UNIVERSAL 3-HIT MARTIAL / FIST COMBO (Jab -> Power Cross -> Spinning Hook/Palm!) ===
      const hitIdx = pat === 'dash_palm' ? 2 : view.comboIndex;
      const ext = Math.max(0, snap);
      const coil = Math.max(0, -snap);

      if (hitIdx === 0) {
        // Hit 1: Snappy Left Lead Jab + Right Guard Tucked by Chin
        this.pelvis.rotation.y = -0.28 * ext + 0.18 * coil;
        this.spine.rotation.y = -0.48 * ext + 0.26 * coil;
        this.spine.rotation.x += 0.18 * ext;
        this.headPivot.rotation.y = 0.42 * ext;

        this.leftShoulder.rotation.set(-1.52 * ext - 0.35 * coil, -0.22 * ext, 0.12);
        this.leftElbow.rotation.x = -1.15 * (1 - ext * 0.92);

        this.rightShoulder.rotation.set(-0.55 * env, -0.25 * env, -0.28);
        this.rightElbow.rotation.x = -1.35 * env;
      } else if (hitIdx === 1) {
        // Hit 2: Heavy Right Rear Cross with full hip-to-shoulder torque!
        this.pelvis.rotation.y = 0.34 * ext - 0.22 * coil;
        this.spine.rotation.y = 0.58 * ext - 0.34 * coil;
        this.spine.rotation.x += 0.22 * ext;
        this.headPivot.rotation.y = -0.48 * ext;

        this.rightShoulder.rotation.set(-1.56 * ext - 0.35 * coil, 0.24 * ext, -0.12);
        this.rightElbow.rotation.x = -1.18 * (1 - ext * 0.94);

        this.leftShoulder.rotation.set(-0.58 * env, 0.25 * env, 0.28);
        this.leftElbow.rotation.x = -1.35 * env;
      } else {
        // Hit 3 (or Wind Palm Dash): Wide Horizontal Palm-Hook / Qi Finisher!
        const sweep = -1.1 * coil + 1.35 * ext;
        this.pelvis.rotation.y = sweep * 0.38;
        this.spine.rotation.y = sweep * 0.68;
        this.spine.rotation.x += 0.25 * env;
        this.headPivot.rotation.y = -sweep * 0.55;

        this.rightShoulder.rotation.set(-1.42 * env, sweep * 0.55, -0.52 * env);
        this.rightElbow.rotation.x = -0.32 * (1 - ext * 0.6);
        this.leftShoulder.rotation.set(-0.75 * env, 0.2, 0.42 * env);
        this.leftElbow.rotation.x = -1.1 * env;
      }

      if (t >= 0.3 && t <= 0.62) {
        const a = Math.sin(((t - 0.3) / 0.32) * Math.PI);
        this.slashTrailMat.color.set(
          pat === 'thunder_cone' ? '#f6e05e' : pat === 'dash_palm' ? '#68d391' : '#bee3f8'
        );
        this.slashTrailMat.opacity = a * (hitIdx === 2 ? 0.48 : 0.26);
        this.slashTrailMesh.scale.set(hitIdx === 0 ? -0.78 : 0.78, 0.78, 0.78);
        this.slashTrailMesh.rotation.z = (ext - 0.3) * (hitIdx === 0 ? -0.45 : 0.45);
      }
      return;
    }

    // === UNIVERSAL 3-HIT WEAPON / QUARTERSTAFF COMBO ===
    const wHit = view.comboIndex;
    const isStaff = view.mainHandVisual === 'quarterstaff';
    const dir = wHit === 1 ? -1 : 1;

    if (wHit === 2) {
      // Hit 3: Overhead Crushing Vertical Cleave / Staff Slam!
      const over = snap;
      this.pelvis.rotation.x = 0.14 * Math.max(0, over);
      this.spine.rotation.x += -0.28 * Math.max(0, -over) + 0.38 * Math.max(0, over);
      this.spine.rotation.y = 0.18 * over;

      this.rightShoulder.rotation.set(-2.35 * (1 - Math.max(0, over) * 0.58) * env, 0, -0.18);
      this.rightElbow.rotation.x = -0.35 + 0.25 * Math.max(0, over);
      this.rightHandSocket.rotation.x = 0.55 * Math.max(0, over);
    } else {
      // Hit 1 (Forehand Diagonal Cleave) & Hit 2 (Backhand Horizontal Slash)
      const arc = snap * 1.25 * dir;
      this.pelvis.rotation.y = arc * 0.28;
      this.spine.rotation.y = arc * 0.52;
      this.spine.rotation.x += 0.18 * env;
      this.headPivot.rotation.y = -arc * 0.42;

      this.rightShoulder.rotation.x = -1.32 * env - 0.12;
      this.rightShoulder.rotation.y = arc * 0.68;
      this.rightShoulder.rotation.z = isStaff ? -0.35 * env : -0.48 * env;
      this.rightElbow.rotation.x = -0.22;
      this.rightHandSocket.rotation.z = dir * (isStaff ? 0.95 : 1.12);
      this.rightHandSocket.rotation.x = 0.24;

      // Left arm counterbalance (or shield brace)
      this.leftShoulder.rotation.x = -0.45 * env;
      this.leftShoulder.rotation.y = -arc * 0.25;
      this.leftElbow.rotation.x = -0.65 * env;
    }

    if (t >= 0.28 && t <= 0.64) {
      const arcAlpha = Math.sin(((t - 0.28) / 0.36) * Math.PI);
      this.slashTrailMat.color.set(pat === 'thunder_cone' ? '#f6e05e' : '#ffdf9e');
      this.slashTrailMat.opacity = arcAlpha * 0.48;
      this.slashTrailMesh.scale.set(dir * (isStaff ? 1.12 : 1), isStaff ? 1.12 : 1, 1);
      this.slashTrailMesh.rotation.z = snap * 0.34 * dir;
    }
  }
}
