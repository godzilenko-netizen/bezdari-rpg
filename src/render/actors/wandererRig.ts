import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../core/math/vec2';
import { HeadgearStyle, InterpolatedPlayerView } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';

/**
 * Faceted Valheim-inspired 3D base character rig ("Странник Безднарей")
 * with full hierarchical limb joints, dynamic 3-segment cloak, belt lantern,
 * scabbard, and smooth 60+ FPS procedural skeletal animation.
 */
export class WandererRig {
  public readonly root = new THREE.Group();

  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly headPivot = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  private readonly capeRoot = new THREE.Group();
  private readonly capeMid = new THREE.Group();
  private readonly capeTip = new THREE.Group();

  private readonly lanternPivot = new THREE.Group();
  public readonly heroLight: THREE.PointLight;

  private readonly hoodMesh = new THREE.Group();
  private readonly helmMesh = new THREE.Group();
  private readonly bareHairMesh = new THREE.Group();
  private readonly contactShadow: THREE.Mesh;

  private prevYaw = 0;
  private smoothedTurnRate = 0;
  private smoothedCapeLift = 0;
  private idleClock = 0;

  constructor(mats: PixelMaterialSet) {
    // Soft grounded contact shadow disc so character always feels planted on stone
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 64;
    shadowCanvas.height = 64;
    const ctx = shadowCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
      grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.24)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 1.22),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.018;
    this.root.add(this.contactShadow);

    // === PELVIS & WAIST (y = 0.88m) ===
    this.pelvis.position.set(0, 0.88, 0);
    this.root.add(this.pelvis);

    const tunicSkirt = this.castMesh(
      new THREE.CylinderGeometry(0.21, 0.27, 0.28, 7),
      mats.quiltedLeather
    );
    tunicSkirt.position.y = -0.04;
    this.pelvis.add(tunicSkirt);

    const leatherBelt = this.castMesh(
      new THREE.CylinderGeometry(0.228, 0.232, 0.075, 8),
      mats.darkBootsLeather
    );
    leatherBelt.position.y = 0.05;
    this.pelvis.add(leatherBelt);

    const beltBuckle = this.castMesh(new THREE.BoxGeometry(0.09, 0.085, 0.04), mats.agedBronze);
    beltBuckle.position.set(0, 0.05, 0.225);
    this.pelvis.add(beltBuckle);

    // Side utility pouch (left-back hip)
    const pouch = this.castMesh(new THREE.BoxGeometry(0.11, 0.14, 0.09), mats.darkBootsLeather);
    pouch.position.set(0.21, 0.0, -0.08);
    pouch.rotation.z = -0.15;
    this.pelvis.add(pouch);

    // Sheathed Nordic Broadsword on left hip (adds iconic RPG silhouette)
    const scabbardGroup = new THREE.Group();
    scabbardGroup.position.set(0.25, 0.04, 0.02);
    scabbardGroup.rotation.set(0.58, 0.12, -0.18);
    const scabbardBody = this.castMesh(new THREE.BoxGeometry(0.05, 0.72, 0.085), mats.darkBootsLeather);
    scabbardBody.position.y = -0.22;
    const crossGuard = this.castMesh(new THREE.BoxGeometry(0.055, 0.04, 0.24), mats.hammeredIron);
    crossGuard.position.y = 0.16;
    const grip = this.castMesh(new THREE.CylinderGeometry(0.022, 0.024, 0.15, 6), mats.roughTimber);
    grip.position.y = 0.25;
    const pommel = this.castMesh(new THREE.OctahedronGeometry(0.042, 0), mats.agedBronze);
    pommel.position.y = 0.34;
    scabbardGroup.add(scabbardBody, crossGuard, grip, pommel);
    this.pelvis.add(scabbardGroup);

    // === BELT LANTERN & DIABLO II LIGHT RADIUS ===
    this.lanternPivot.position.set(-0.24, 0.04, 0.08);
    this.pelvis.add(this.lanternPivot);

    const lanternCap = this.castMesh(new THREE.ConeGeometry(0.075, 0.06, 6), mats.hammeredIron);
    lanternCap.position.y = -0.06;
    const lanternCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.042, 0.11, 6),
      mats.emberGlow
    );
    lanternCore.position.y = -0.13;
    const lanternBase = this.castMesh(new THREE.CylinderGeometry(0.058, 0.065, 0.035, 6), mats.hammeredIron);
    lanternBase.position.y = -0.195;
    this.lanternPivot.add(lanternCap, lanternCore, lanternBase);

    // Warm Diablo II Light Radius attached smoothly above/around the hero
    this.heroLight = new THREE.PointLight('#ffa44f', 3.6, 15.5, 1.45);
    this.heroLight.position.set(0, 2.45, 0.42);
    this.heroLight.castShadow = false; // Braziers + directional moonlight cast crisp architectural shadows
    this.root.add(this.heroLight);

    // === SPINE & CHEST ===
    this.spine.position.set(0, 0.09, 0);
    this.pelvis.add(this.spine);

    const chestTorso = this.castMesh(
      new THREE.CylinderGeometry(0.255, 0.205, 0.44, 7),
      mats.quiltedLeather
    );
    chestTorso.position.y = 0.22;
    chestTorso.scale.set(1.08, 1, 0.82);
    this.spine.add(chestTorso);

    // Forged Iron Breastplate / Gorget accent
    const gorget = this.castMesh(
      new THREE.CylinderGeometry(0.21, 0.265, 0.14, 7),
      mats.hammeredIron
    );
    gorget.position.y = 0.4;
    gorget.scale.set(1.12, 1, 0.86);
    this.spine.add(gorget);

    // Diagonal Leather Chest Baldric
    const strap = this.castMesh(new THREE.BoxGeometry(0.07, 0.46, 0.41), mats.darkBootsLeather);
    strap.position.set(0, 0.23, 0);
    strap.rotation.z = 0.56;
    this.spine.add(strap);

    // === LAYERED PAULDRONS (Key Top-Down Readability!) ===
    this.buildPauldron(mats, 1);
    this.buildPauldron(mats, -1);

    // === MULTI-SEGMENT FLOWING CLOAK ===
    this.capeRoot.position.set(0, 0.43, -0.17);
    this.spine.add(this.capeRoot);

    const capePanel1 = this.castMesh(new THREE.BoxGeometry(0.48, 0.32, 0.032), mats.cloakFabric);
    capePanel1.position.set(0, -0.15, -0.02);
    this.capeRoot.add(capePanel1);

    this.capeMid.position.set(0, -0.3, -0.02);
    this.capeRoot.add(this.capeMid);
    const capePanel2 = this.castMesh(new THREE.BoxGeometry(0.54, 0.34, 0.028), mats.cloakFabric);
    capePanel2.position.set(0, -0.16, -0.01);
    this.capeMid.add(capePanel2);

    this.capeTip.position.set(0, -0.32, -0.01);
    this.capeMid.add(this.capeTip);
    const capePanel3 = this.castMesh(new THREE.BoxGeometry(0.58, 0.28, 0.024), mats.cloakFabric);
    capePanel3.position.set(0, -0.13, 0);
    this.capeTip.add(capePanel3);

    // === HEAD & SWITCHABLE HEADGEAR ===
    this.headPivot.position.set(0, 0.48, 0.02);
    this.spine.add(this.headPivot);

    const neck = this.castMesh(new THREE.CylinderGeometry(0.085, 0.1, 0.09, 6), mats.skinTone);
    neck.position.y = 0.03;
    this.headPivot.add(neck);

    const cranium = this.castMesh(new THREE.DodecahedronGeometry(0.155, 0), mats.skinTone);
    cranium.position.set(0, 0.17, 0.01);
    cranium.scale.set(0.92, 1.08, 0.98);
    this.headPivot.add(cranium);

    // Nose & Brow ridge for crisp shadow catching
    const nose = this.castMesh(new THREE.ConeGeometry(0.032, 0.075, 4), mats.skinTone);
    nose.position.set(0, 0.165, 0.165);
    nose.rotation.x = Math.PI * 0.45;
    this.headPivot.add(nose);

    const eyeMat = new THREE.MeshBasicMaterial({ color: '#1b1512' });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.02), eyeMat);
    eyeL.position.set(0.052, 0.19, 0.145);
    const eyeR = eyeL.clone();
    eyeR.position.x = -0.052;
    this.headPivot.add(eyeL, eyeR);

    // Headgear 1: Dark Wanderer Hood
    const hoodDome = this.castMesh(new THREE.ConeGeometry(0.215, 0.34, 6), mats.cloakFabric);
    hoodDome.position.set(0, 0.24, -0.02);
    hoodDome.rotation.x = -0.22;
    const hoodCowl = this.castMesh(new THREE.CylinderGeometry(0.185, 0.235, 0.12, 6), mats.cloakFabric);
    hoodCowl.position.set(0, 0.08, -0.01);
    this.hoodMesh.add(hoodDome, hoodCowl);
    this.headPivot.add(this.hoodMesh);

    // Headgear 2: Nordic/Gothic Steel Nasal Helm
    const helmBowl = this.castMesh(
      new THREE.CylinderGeometry(0.165, 0.18, 0.18, 7),
      mats.hammeredIron
    );
    helmBowl.position.set(0, 0.22, 0);
    const helmTop = this.castMesh(new THREE.ConeGeometry(0.165, 0.11, 7), mats.hammeredIron);
    helmTop.position.set(0, 0.36, 0);
    const nasalGuard = this.castMesh(new THREE.BoxGeometry(0.032, 0.14, 0.04), mats.agedBronze);
    nasalGuard.position.set(0, 0.18, 0.175);
    this.helmMesh.add(helmBowl, helmTop, nasalGuard);
    this.headPivot.add(this.helmMesh);

    // Headgear 3: Bare rugged hair + leather headband
    const hairCap = this.castMesh(new THREE.DodecahedronGeometry(0.168, 0), mats.darkHair);
    hairCap.position.set(0, 0.21, -0.025);
    const headband = this.castMesh(new THREE.CylinderGeometry(0.162, 0.162, 0.036, 7), mats.agedBronze);
    headband.position.set(0, 0.22, 0.008);
    this.bareHairMesh.add(hairCap, headband);
    this.headPivot.add(this.bareHairMesh);

    // === ARMS ===
    this.buildArm(mats, this.leftShoulder, this.leftElbow, 1);
    this.buildArm(mats, this.rightShoulder, this.rightElbow, -1);

    // === LEGS ===
    this.buildLeg(mats, this.leftHip, this.leftKnee, 1);
    this.buildLeg(mats, this.rightHip, this.rightKnee, -1);

    this.applyHeadgear('hood');
  }

  private buildPauldron(mats: PixelMaterialSet, side: 1 | -1): void {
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
    this.spine.add(pGroup);
  }

  private buildArm(
    mats: PixelMaterialSet,
    shoulder: THREE.Group,
    elbow: THREE.Group,
    side: 1 | -1
  ): void {
    shoulder.position.set(side * 0.31, 0.39, 0);
    this.spine.add(shoulder);

    const upperArm = this.castMesh(
      new THREE.CylinderGeometry(0.072, 0.062, 0.27, 6),
      mats.quiltedLeather
    );
    upperArm.position.y = -0.13;
    shoulder.add(upperArm);

    elbow.position.set(0, -0.26, 0);
    shoulder.add(elbow);

    const vambrace = this.castMesh(
      new THREE.CylinderGeometry(0.066, 0.055, 0.24, 6),
      mats.darkBootsLeather
    );
    vambrace.position.y = -0.12;
    elbow.add(vambrace);

    const cuff = this.castMesh(new THREE.CylinderGeometry(0.072, 0.07, 0.05, 6), mats.hammeredIron);
    cuff.position.y = -0.04;
    elbow.add(cuff);

    const fist = this.castMesh(new THREE.BoxGeometry(0.082, 0.09, 0.095), mats.skinTone);
    fist.position.set(0, -0.26, 0.01);
    elbow.add(fist);
  }

  private buildLeg(
    mats: PixelMaterialSet,
    hip: THREE.Group,
    knee: THREE.Group,
    side: 1 | -1
  ): void {
    hip.position.set(side * 0.125, -0.06, 0);
    this.pelvis.add(hip);

    const thigh = this.castMesh(
      new THREE.CylinderGeometry(0.095, 0.078, 0.38, 6),
      mats.quiltedLeather
    );
    thigh.position.y = -0.19;
    hip.add(thigh);

    knee.position.set(0, -0.38, 0);
    hip.add(knee);

    const kneeCop = this.castMesh(new THREE.OctahedronGeometry(0.068, 0), mats.hammeredIron);
    kneeCop.position.set(0, 0.01, 0.055);
    knee.add(kneeCop);

    const shinBoot = this.castMesh(
      new THREE.CylinderGeometry(0.08, 0.068, 0.36, 6),
      mats.darkBootsLeather
    );
    shinBoot.position.y = -0.18;
    knee.add(shinBoot);

    const foot = this.castMesh(new THREE.BoxGeometry(0.125, 0.095, 0.235), mats.darkBootsLeather);
    foot.position.set(0, -0.395, 0.048);
    knee.add(foot);
  }

  private castMesh(geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(geom, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private applyHeadgear(style: HeadgearStyle): void {
    this.hoodMesh.visible = style === 'hood';
    this.helmMesh.visible = style === 'helm';
    this.bareHairMesh.visible = style === 'bare';
  }

  public update(view: InterpolatedPlayerView, dt: number, torchMultiplier: number): void {
    this.idleClock += dt;

    this.root.position.set(view.position.x, 0, view.position.z);
    this.root.rotation.y = view.facingAngle;

    const angularDelta = wrapAngle(view.facingAngle - this.prevYaw);
    this.prevYaw = view.facingAngle;
    const rawTurnRate = dt > 1e-4 ? clamp(angularDelta / dt, -8, 8) : 0;
    this.smoothedTurnRate = damp(this.smoothedTurnRate, rawTurnRate, 10, dt);

    this.applyHeadgear(view.headgear);
    this.capeRoot.visible = view.cloakVisible;
    this.lanternPivot.visible = view.lanternVisible;
    this.heroLight.intensity = (view.lanternVisible ? 3.65 : 1.35) * torchMultiplier;

    const run = clamp(view.strideBlend, 0, 1);
    const phase = view.gaitPhase;

    // 1. Grounded Pelvis Bounce & Idle Breathing
    const idleBreath = Math.sin(this.idleClock * 2.1) * 0.012 * (1 - run);
    const runBounce = -Math.cos(phase * 2) * 0.048 * run;
    this.pelvis.position.y = 0.88 + idleBreath + runBounce;
    this.pelvis.rotation.y = Math.sin(phase) * 0.08 * run;
    this.pelvis.rotation.z = -this.smoothedTurnRate * 0.024 * run;

    // 2. Spine Forward Lean & Counter-Twist
    this.spine.rotation.x = 0.03 * (1 - run) + 0.19 * run + Math.sin(this.idleClock * 2.1) * 0.015 * (1 - run);
    this.spine.rotation.y = -Math.sin(phase) * 0.14 * run;
    this.spine.rotation.z = -this.smoothedTurnRate * 0.035;

    // Head stays level & alert toward movement direction
    this.headPivot.rotation.x = -this.spine.rotation.x * 0.55;
    this.headPivot.rotation.y = Math.sin(this.idleClock * 1.1) * 0.05 * (1 - run) - this.spine.rotation.y * 0.6;

    // 3. Legs Kinematics (Hip swing + natural Knee flexion during forward recovery)
    const strideAmp = 0.68 * run;
    const leftSwing = Math.sin(phase);
    const rightSwing = Math.sin(phase + Math.PI);

    // Note: +Z is forward -> negative X rotation swings limb forward (+Z)
    this.leftHip.rotation.x = -leftSwing * strideAmp;
    this.rightHip.rotation.x = -rightSwing * strideAmp;

    const leftLift = Math.max(0, Math.cos(phase)) * run;
    const rightLift = Math.max(0, Math.cos(phase + Math.PI)) * run;
    this.leftKnee.rotation.x = 0.05 * (1 - run) + (leftLift * 0.92 + 0.08 * run);
    this.rightKnee.rotation.x = 0.05 * (1 - run) + (rightLift * 0.92 + 0.08 * run);

    // 4. Arms Counter-Swing + Relaxed Martial Guard
    const armAmp = 0.56 * run;
    const idleSway = Math.sin(this.idleClock * 1.8) * 0.03 * (1 - run);

    this.leftShoulder.rotation.x = rightSwing * armAmp + idleSway;
    this.leftShoulder.rotation.z = 0.11 + 0.05 * run;
    this.leftElbow.rotation.x = -0.26 - Math.max(0, -rightSwing) * 0.42 * run;

    this.rightShoulder.rotation.x = leftSwing * armAmp - idleSway;
    this.rightShoulder.rotation.z = -0.11 - 0.05 * run;
    this.rightElbow.rotation.x = -0.26 - Math.max(0, -leftSwing) * 0.42 * run;

    // 5. Multi-Segment Cloak Physics (Billow + Wave + Turn Sway)
    this.smoothedCapeLift = damp(this.smoothedCapeLift, run * 0.58, 7.5, dt);
    const capeWave = Math.sin(phase * 2 - 0.6) * 0.09 * run + Math.sin(this.idleClock * 1.7) * 0.025;
    this.capeRoot.rotation.x = 0.09 + this.smoothedCapeLift + capeWave * 0.5;
    this.capeRoot.rotation.z = clamp(-this.smoothedTurnRate * 0.065, -0.32, 0.32);
    this.capeMid.rotation.x = 0.05 + this.smoothedCapeLift * 0.38 + Math.sin(phase * 2 - 1.3) * 0.12 * run;
    this.capeTip.rotation.x = 0.04 + Math.sin(phase * 2 - 2.0) * 0.15 * run;

    // 6. Swinging Belt Lantern Inertia
    this.lanternPivot.rotation.x = run * 0.18 + Math.sin(phase * 2) * 0.12 * run;
    this.lanternPivot.rotation.z = -0.08 - clamp(this.smoothedTurnRate * 0.05, -0.25, 0.25);

    const shadowScale = 1 - Math.abs(runBounce) * 1.4;
    this.contactShadow.scale.setScalar(shadowScale);
  }
}
