import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../core/math/vec2';
import { InterpolatedPlayerView } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';

/**
 * Modular 3D Paperdoll Rig ("Попаданец Безднарей") with:
 * - Zero-clipping anatomical bare body vs equipped armor layers
 * - Wooden Sword (right hand) & Oak Buckler Shield (left forearm)
 * - In-World Spatial Mobility Arcs under feet (2 ice-blue Dodge arcs + golden Sprint arc per Manual Sec 7)
 * - Sprint Vulnerability Rim indicator
 */
export class WandererRig {
  public readonly root = new THREE.Group();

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

  // Toggleable Paperdoll Visual Groups
  private readonly bareTorsoGroup = new THREE.Group();
  private readonly chestArmorGroup = new THREE.Group();
  private readonly boxersPelvisMesh: THREE.Mesh;
  private readonly tunicSkirtGroup = new THREE.Group();
  private readonly beltStrapGroup = new THREE.Group();

  private readonly helmGroup = new THREE.Group();
  private readonly bareHairGroup = new THREE.Group();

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
  private readonly oakBucklerGroup = new THREE.Group();
  private readonly slashTrailMesh: THREE.Mesh;
  private readonly slashTrailMat: THREE.MeshBasicMaterial;
  private readonly contactShadow: THREE.Mesh;

  // Manual Section 7: In-World Mobility Arcs under feet + Sprint Vulnerability Ring
  private readonly footHudGroup = new THREE.Group();
  private readonly dodgeArcMats: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial];
  private readonly staminaArcMesh: THREE.Mesh;
  private readonly staminaArcMat: THREE.MeshBasicMaterial;
  private readonly sprintVulnerabilityRing: THREE.Mesh;
  private readonly sprintVulnerabilityMat: THREE.MeshBasicMaterial;

  private prevYaw = 0;
  private smoothedTurnRate = 0;
  private smoothedCapeLift = 0;
  private idleClock = 0;

  constructor(
    private readonly mats: PixelMaterialSet,
    private readonly showWorldIndicators = true
  ) {
    // Contact shadow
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

    // === IN-WORLD MOBILITY ARCS UNDER FEET (Manual Section 7) ===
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

    // Tumble pivot
    this.tumblePivot.position.set(0, 0.88, 0);
    this.root.add(this.tumblePivot);
    this.tumblePivot.add(this.pelvis);

    // === 1. PELVIS ===
    this.boxersPelvisMesh = this.castMesh(
      new THREE.CylinderGeometry(0.195, 0.215, 0.2, 7),
      mats.linenUnderwear
    );
    this.boxersPelvisMesh.position.y = -0.01;
    this.boxersPelvisMesh.scale.set(1.06, 1, 0.84);
    this.pelvis.add(this.boxersPelvisMesh);

    const tunicSkirt = this.castMesh(
      new THREE.CylinderGeometry(0.21, 0.27, 0.28, 7),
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

    // Belt Lantern + Hero Light Radius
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

    // === 4. HEAD & HELM ===
    this.headPivot.position.set(0, 0.47, 0.02);
    this.spine.add(this.headPivot);

    const neck = this.castMesh(new THREE.CylinderGeometry(0.085, 0.1, 0.09, 6), mats.skinTone);
    neck.position.y = 0.03;
    const cranium = this.castMesh(new THREE.DodecahedronGeometry(0.155, 0), mats.skinTone);
    cranium.position.set(0, 0.17, 0.01);
    cranium.scale.set(0.92, 1.08, 0.98);
    const nose = this.castMesh(new THREE.ConeGeometry(0.032, 0.075, 4), mats.skinTone);
    nose.position.set(0, 0.165, 0.165);
    nose.rotation.x = Math.PI * 0.45;

    const eyeMat = new THREE.MeshBasicMaterial({ color: '#1b1512' });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.02), eyeMat);
    eyeL.position.set(0.052, 0.19, 0.145);
    const eyeR = eyeL.clone();
    eyeR.position.x = -0.052;
    this.headPivot.add(neck, cranium, nose, eyeL, eyeR);

    const hairCap = this.castMesh(new THREE.DodecahedronGeometry(0.166, 0), mats.darkHair);
    hairCap.position.set(0, 0.215, -0.025);
    this.bareHairGroup.add(hairCap);
    this.headPivot.add(this.bareHairGroup);

    const helmBowl = this.castMesh(
      new THREE.CylinderGeometry(0.168, 0.182, 0.18, 7),
      mats.hammeredIron
    );
    helmBowl.position.set(0, 0.22, 0);
    const helmTop = this.castMesh(new THREE.ConeGeometry(0.168, 0.11, 7), mats.hammeredIron);
    helmTop.position.set(0, 0.36, 0);
    const nasalGuard = this.castMesh(new THREE.BoxGeometry(0.032, 0.14, 0.04), mats.agedBronze);
    nasalGuard.position.set(0, 0.18, 0.175);
    this.helmGroup.add(helmBowl, helmTop, nasalGuard);
    this.headPivot.add(this.helmGroup);

    // === 5. ARMS, SHIELD & WEAPON ===
    const leftArmParts = this.buildArm(mats, this.leftShoulder, this.leftElbow, 1);
    this.leftUpperArmMesh = leftArmParts.upperArm;
    this.leftForearmMesh = leftArmParts.forearm;
    this.leftGloveCuff = leftArmParts.cuff;

    // Oak Buckler Shield attached to outer left forearm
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
    this.rightHandSocket.add(this.woodenSwordGroup);

    this.slashTrailMat = new THREE.MeshBasicMaterial({
      color: '#ffdf9e',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const arcGeo = new THREE.RingGeometry(
      1.36,
      1.86,
      20,
      1,
      -Math.PI * 0.5 - Math.PI * 0.34,
      Math.PI * 0.68
    );
    this.slashTrailMesh = new THREE.Mesh(arcGeo, this.slashTrailMat);
    this.slashTrailMesh.rotation.x = -Math.PI / 2;
    this.slashTrailMesh.position.set(0, 1.05, 0.12);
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

    const rightLegParts = this.buildLeg(
      mats,
      this.rightHip,
      this.rightKnee,
      this.rightBareFootGroup,
      this.rightBootGroup,
      -1
    );
    this.rightLowerThighMesh = rightLegParts.lowerThigh;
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
      new THREE.CylinderGeometry(0.096, 0.09, 0.18, 6),
      mats.linenUnderwear
    );
    boxerLeg.position.y = -0.085;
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

    return { lowerThigh };
  }

  private castMesh(geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(geom, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private syncPaperdollLayers(view: InterpolatedPlayerView): void {
    this.bareTorsoGroup.visible = !view.hasChest;
    this.chestArmorGroup.visible = view.hasChest;
    this.boxersPelvisMesh.visible = !view.hasChest;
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

    const thighMat = view.hasChest ? this.mats.quiltedLeather : this.mats.skinTone;
    this.leftLowerThighMesh.material = thighMat;
    this.rightLowerThighMesh.material = thighMat;

    this.leftBareFootGroup.visible = !view.hasBoots;
    this.rightBareFootGroup.visible = !view.hasBoots;
    this.leftBootGroup.visible = view.hasBoots;
    this.rightBootGroup.visible = view.hasBoots;

    this.helmGroup.visible = view.hasHelm;
    this.bareHairGroup.visible = !view.hasHelm;
    this.capeRoot.visible = view.hasCloak;
    this.woodenSwordGroup.visible = view.mainHandDefId === 'wooden_sword';
    this.oakBucklerGroup.visible = view.hasShield;
  }

  private updateSpatialFootIndicators(view: InterpolatedPlayerView): void {
    if (!this.showWorldIndicators) return;

    // Keep spatial arcs locked to screen-isometric orientation instead of spinning with hero yaw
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

    // Pulsing vulnerability outline when sprinting (Manual Section 7)
    this.sprintVulnerabilityMat.opacity = view.isSprinting
      ? 0.32 + Math.sin(this.idleClock * 12) * 0.12
      : 0;
  }

  public update(view: InterpolatedPlayerView, dt: number, torchMultiplier: number): void {
    this.idleClock += dt;
    this.syncPaperdollLayers(view);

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

    // === BASE IDLE BREATHING (PLANTED FEET) + WASD LOCOMOTION ===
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
    this.leftShoulder.rotation.set(rightSwing * armAmp, 0, 0.11 + idleArmBreath + 0.05 * runClamped);
    this.leftElbow.rotation.x = -0.22 - Math.max(0, -rightSwing) * 0.42 * runClamped;

    this.rightShoulder.rotation.set(leftSwing * armAmp, 0, -0.11 - idleArmBreath - 0.05 * runClamped);
    this.rightElbow.rotation.x = -0.26 - Math.max(0, -leftSwing) * 0.42 * runClamped;

    // === STATE B: RANDOM IDLE FIDGETS (FEET LOCKED ON STONE) ===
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

    // === STATE C: LMB ATTACK ===
    if (view.isAttacking) {
      const t = view.attackProgress;
      const swingEnvelope = Math.sin(t * Math.PI);

      if (view.isUnarmedSwing) {
        const punchThrust = t < 0.38 ? t / 0.38 : 1 - (t - 0.38) / 0.62;
        if (view.comboIndex === 0) {
          this.spine.rotation.y = 0.42 * punchThrust;
          this.rightShoulder.rotation.set(-1.48 * punchThrust, 0, -0.12);
          this.rightElbow.rotation.x = -0.9 * (1 - punchThrust);
          this.leftShoulder.rotation.set(-0.65 * swingEnvelope, 0, 0.25);
          this.leftElbow.rotation.x = -1.2 * swingEnvelope;
        } else {
          this.spine.rotation.y = -0.42 * punchThrust;
          this.leftShoulder.rotation.set(-1.48 * punchThrust, 0, 0.12);
          this.leftElbow.rotation.x = -0.9 * (1 - punchThrust);
          this.rightShoulder.rotation.set(-0.65 * swingEnvelope, 0, -0.25);
          this.rightElbow.rotation.x = -1.2 * swingEnvelope;
        }
      } else {
        const dir = view.comboIndex === 0 ? 1 : -1;
        let sweep: number;
        if (t < 0.24) {
          sweep = -1.0 * (t / 0.24);
        } else if (t < 0.62) {
          const k = (t - 0.24) / 0.38;
          sweep = -1.0 + 2.15 * (1 - Math.pow(1 - k, 2));
        } else {
          const k = (t - 0.62) / 0.38;
          sweep = 1.15 * (1 - k * 0.45);
        }

        this.spine.rotation.y = sweep * 0.52 * dir;
        this.spine.rotation.x += 0.16 * swingEnvelope;

        this.rightShoulder.rotation.x = -1.25 * swingEnvelope - 0.15;
        this.rightShoulder.rotation.y = sweep * 0.72 * dir;
        this.rightShoulder.rotation.z = -0.58 * swingEnvelope;
        this.rightElbow.rotation.x = -0.28;
        this.rightHandSocket.rotation.z = dir * 1.15;
        this.rightHandSocket.rotation.x = 0.28;

        if (t >= 0.24 && t <= 0.64) {
          const arcAlpha = Math.sin(((t - 0.24) / 0.4) * Math.PI);
          this.slashTrailMat.opacity = arcAlpha * 0.44;
          this.slashTrailMesh.rotation.z = sweep * 0.28 * dir;
          this.slashTrailMesh.scale.set(dir, 1, 1);
        }
      }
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

    this.contactShadow.scale.setScalar(1 - Math.abs(runBounce) * 1.4);
  }
}
