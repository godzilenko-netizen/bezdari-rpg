import * as THREE from 'three';
import { ArmorVisualId, WeaponTier } from '../../core/items/itemDefinitions';
import { clamp, damp, wrapAngle } from '../../core/math/vec2';
import { CharacterAppearanceId, InterpolatedPlayerView } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { HeroArmorRigSet } from './heroArmorMeshes';
import {
  CombatPhaseCurves,
  LegIKResult,
  MainHandVisualKind,
  RunningFootTarget,
  SpringScalar,
  TwoHandedWeaponPose,
  WEAPON_SPRING_PROFILES,
  WeaponRibbonTrail,
  createSpring,
  createTwoHandedWeaponPose,
  evaluateCombatPhaseCurves,
  evaluateRunningFootTarget,
  evaluateTwoHandedCarryPose,
  evaluateTwoHandedWeaponPose,
  pushOutOfTorsoCapsule,
  resetSpring,
  solveTwoBoneLegIK,
  stepAngleSpring,
  stepSpring,
} from './proceduralAnim';
import { RagdollClampArm, enforceRagdollAboveGround } from './ragdollGroundClamp';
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
  private readonly leftHandSocket = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();
  private readonly rightHandSocket = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly leftAnkle = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly rightAnkle = new THREE.Group();

  private readonly capeRoot = new THREE.Group();
  private readonly capeMid = new THREE.Group();
  private readonly capeTip = new THREE.Group();

  public readonly heroLight: THREE.PointLight;

  private readonly bareTorsoGroup = new THREE.Group();
  private readonly chestBloodAnchor = new THREE.Group();
  private readonly boxersPelvisMesh: THREE.Mesh;
  private readonly leftBoxerLegMesh: THREE.Mesh;
  private readonly rightBoxerLegMesh: THREE.Mesh;

  private readonly armorRigSet: HeroArmorRigSet;
  private readonly wandererFaceFeatures = new THREE.Group();
  private readonly wandererHairGroup = new THREE.Group();
  private readonly levaFaceGroup = new THREE.Group();
  private readonly levaHairGroup = new THREE.Group();

  private readonly leftUpperArmMesh: THREE.Mesh;
  private readonly rightUpperArmMesh: THREE.Mesh;
  private readonly leftForearmMesh: THREE.Mesh;
  private readonly rightForearmMesh: THREE.Mesh;
  private readonly leftHandMesh: THREE.Mesh;
  private readonly rightHandMesh: THREE.Mesh;

  private readonly leftLowerThighMesh: THREE.Mesh;
  private readonly rightLowerThighMesh: THREE.Mesh;
  private readonly leftBareShinGroup = new THREE.Group();
  private readonly rightBareShinGroup = new THREE.Group();
  private readonly leftBareFootGroup = new THREE.Group();
  private readonly rightBareFootGroup = new THREE.Group();

  private readonly woodenSwordGroup = new THREE.Group();
  private readonly quarterstaffGroup = new THREE.Group();
  private readonly quarterstaffLeftGrip = new THREE.Object3D();
  private readonly maceGroup = new THREE.Group();
  private readonly greathammerGroup = new THREE.Group();
  private readonly greathammerLeftGrip = new THREE.Object3D();
  private readonly daggerGroup = new THREE.Group();
  private readonly bowGroup = new THREE.Group();
  private readonly bowArrowMesh = new THREE.Group();
  private readonly bowStringGrip = new THREE.Object3D();
  private readonly wandGroup = new THREE.Group();
  private readonly mageStaffGroup = new THREE.Group();
  private readonly mageStaffCrystal = new THREE.Group();
  private readonly mageStaffLeftGrip = new THREE.Object3D();
  private readonly oakBucklerGroup = new THREE.Group();
  private readonly focusGroup = new THREE.Group();
  private readonly focusOrbSpin = new THREE.Group();
  private readonly quiverGroup = new THREE.Group();
  private readonly weaponRibbon = new WeaponRibbonTrail(20);
  public readonly weaponTrailMesh: THREE.Mesh = this.weaponRibbon.mesh;
  private readonly weaponTrailMarkers: Partial<
    Record<MainHandVisualKind, { hilt: THREE.Object3D; tip: THREE.Object3D }>
  > = {};
  private readonly leftFistHiltMarker = new THREE.Object3D();
  private readonly leftFistTipMarker = new THREE.Object3D();
  private readonly rightFistHiltMarker = new THREE.Object3D();
  private readonly rightFistTipMarker = new THREE.Object3D();
  private readonly trailHiltWorld = new THREE.Vector3();
  private readonly trailTipWorld = new THREE.Vector3();
  private activeTrailColorHex = '#ffdf9e';
  private activeTrailLifetime = 0.16;
  private readonly contactShadow: THREE.Mesh;

  // Scratch vectors/matrices for zero-GC analytical 2-bone arm IK, Weapon-Driven 2H IK & Torso Anti-Clipping
  private readonly ikInvSpine = new THREE.Matrix4();
  private readonly ikMat4 = new THREE.Matrix4();
  private readonly ikQuat = new THREE.Quaternion();
  private readonly ikTargetSpine = new THREE.Vector3();
  private readonly ikVec = new THREE.Vector3();
  private readonly ikDir = new THREE.Vector3();
  private readonly ikPole = new THREE.Vector3();
  private readonly ikEPerp = new THREE.Vector3();
  private readonly ikColX = new THREE.Vector3();
  private readonly ikColY = new THREE.Vector3();
  private readonly ikColZ = new THREE.Vector3();
  private readonly twoHandPose: TwoHandedWeaponPose = createTwoHandedWeaponPose();
  private readonly armCheckHand = new THREE.Vector3();
  private readonly armCheckElbow = new THREE.Vector3();
  private readonly armCheckMid = new THREE.Vector3();
  private readonly armCheckUpper = new THREE.Vector3();
  private readonly handInvElbow = new THREE.Matrix4();
  private readonly handBasisMat = new THREE.Matrix4();
  private readonly handBasisQuat = new THREE.Quaternion();
  private readonly weaponDirWorld = new THREE.Vector3();
  private readonly weaponUpWorld = new THREE.Vector3();
  private readonly weaponDirLocal = new THREE.Vector3();
  private readonly weaponUpLocal = new THREE.Vector3();
  private readonly weaponRightLocal = new THREE.Vector3();
  private readonly spineNormalMat = new THREE.Matrix3();
  private readonly elbowNormalMat = new THREE.Matrix3();

  // Scratch objects for zero-GC analytical 2-bone Leg IK & World-Space Foot Locking
  private readonly legInvPelvis = new THREE.Matrix4();
  private readonly legTargetWorld = new THREE.Vector3();
  private readonly legTargetLocal = new THREE.Vector3();
  private readonly legIkOut: LegIKResult = { hipPitch: 0, hipRoll: 0, kneePitch: 0.08 };
  private readonly runFootOut: RunningFootTarget = {
    lx: 0,
    wy: 0.086,
    lz: 0,
    anklePitch: 0,
    isAirborne: false,
  };
  private readonly combatCurvesOut: CombatPhaseCurves = {
    coil: 0,
    ext: 0,
    followThrough: 0,
    env: 0,
  };
  private readonly leftFootLock = {
    initialized: false,
    lockedX: 0,
    lockedZ: 0,
    startX: 0,
    startZ: 0,
    targetX: 0,
    targetZ: 0,
    stepProgress: 0,
    isStepping: false,
  };
  private readonly rightFootLock = {
    initialized: false,
    lockedX: 0,
    lockedZ: 0,
    startX: 0,
    startZ: 0,
    targetX: 0,
    targetZ: 0,
    stepProgress: 0,
    isStepping: false,
  };

  // Tiered 3D weapon & off-hand material swap buckets (zero per-frame allocations)
  private readonly weaponMetalMeshes: THREE.Mesh[] = [];
  private readonly weaponTrimMeshes: THREE.Mesh[] = [];
  private readonly weaponRuneMeshes: THREE.Mesh[] = [];
  private readonly offHandMetalMeshes: THREE.Mesh[] = [];
  private readonly offHandTrimMeshes: THREE.Mesh[] = [];
  private readonly offHandRuneMeshes: THREE.Mesh[] = [];
  private lastMainHandTier: WeaponTier | 0 = 0;
  private lastOffHandTier: WeaponTier | 0 = 0;

  // 2nd-Order Damped Spring Solver state (hierarchical chain lag + weapon weight + overshoot)
  private poseInitialized = false;
  private smoothedStride = 0;
  private prevPosInitialized = false;
  private prevWorldX = 0;
  private prevWorldZ = 0;
  private velX = 0;
  private velZ = 0;
  private prevVelX = 0;
  private prevVelZ = 0;
  private lastMainHandVisual: MainHandVisualKind = 'none';
  private lastComboIndex = 0;
  private lastIsUnarmedSwing = false;

  private readonly accelPitchSpring: SpringScalar = createSpring(0);
  private readonly bankRollSpring: SpringScalar = createSpring(0);
  private readonly splitYawSpring: SpringScalar = createSpring(0);
  private readonly capeRootXSpring: SpringScalar = createSpring(0.09);
  private readonly capeRootZSpring: SpringScalar = createSpring(0);
  private readonly capeMidXSpring: SpringScalar = createSpring(0.05);
  private readonly capeTipXSpring: SpringScalar = createSpring(0.04);

  private readonly sp = {
    tumbleY: createSpring(0.905),
    pelvisPosX: createSpring(0),
    pelvisX: createSpring(0),
    pelvisY: createSpring(0),
    pelvisZ: createSpring(0),
    spineX: createSpring(0),
    spineY: createSpring(0),
    spineZ: createSpring(0),
    headX: createSpring(0),
    headY: createSpring(0),
    headZ: createSpring(0),
    lShX: createSpring(0),
    lShY: createSpring(0),
    lShZ: createSpring(0.11),
    lElX: createSpring(-0.22),
    lElY: createSpring(0),
    lElZ: createSpring(0),
    lHdX: createSpring(0),
    lHdY: createSpring(0),
    lHdZ: createSpring(0),
    rShX: createSpring(0),
    rShY: createSpring(0),
    rShZ: createSpring(-0.11),
    rElX: createSpring(-0.26),
    rElY: createSpring(0),
    rElZ: createSpring(0),
    rHdX: createSpring(0),
    rHdY: createSpring(0),
    rHdZ: createSpring(0),
    lHipX: createSpring(0),
    lHipZ: createSpring(0),
    lKneeX: createSpring(0.08),
    lAnkleX: createSpring(0),
    rHipX: createSpring(0),
    rHipZ: createSpring(0),
    rKneeX: createSpring(0.08),
    rAnkleX: createSpring(0),
  };

  // 3D Orbiting Monk Qi Resonance Spheres!
  private readonly qiOrbitGroup = new THREE.Group();
  private readonly qiSphereMeshes: THREE.Mesh[] = [];

  // 3D Knockdown Stun Halo + Free-Body Death Ragdoll (Death ONLY!) + Foot & Ragdoll Floor-Clamp
  private readonly stunHaloGroup = new THREE.Group();
  private readonly ragdoll = new ArticulatedRagdoll();
  private readonly soleMarkers: THREE.Object3D[] = [];
  private readonly ragdollMarkers: THREE.Object3D[] = [];
  private readonly ragdollArms: RagdollClampArm[] = [];
  private readonly tmpWorldPos = new THREE.Vector3();

  // Simulative Weapon & Armor Blood Splatters (drip downward, dry & fade over time!)
  private readonly weaponBloodMat: THREE.MeshStandardMaterial;
  private readonly bodyBloodMat: THREE.MeshStandardMaterial;
  private readonly weaponBloodDecals: Array<{ mesh: THREE.Mesh; baseY: number; dripDist: number }> = [];
  private readonly bodyBloodDecals: Array<{ mesh: THREE.Mesh; baseY: number; dripDist: number }> = [];
  private weaponBlood = 0;
  private bodyBlood = 0;
  private weaponDripSlide = 0;
  private bodyDripSlide = 0;
  private bloodDripCooldown = 0.5;
  private wasDeadPrevFrame = false;

  private readonly footHudGroup = new THREE.Group();
  private readonly dodgeArcMats: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial];
  private readonly staminaArcMesh: THREE.Mesh;
  private readonly staminaArcMat: THREE.MeshBasicMaterial;
  private readonly sprintVulnerabilityRing: THREE.Mesh;
  private readonly sprintVulnerabilityMat: THREE.MeshBasicMaterial;

  private currentAppearance: CharacterAppearanceId | null = null;
  private prevYaw = 0;
  private smoothedTurnRate = 0;
  private idleClock = 0;
  private hurtFlinchTimer = 0;
  private hurtFlinchDur = 0.24;
  private hurtFlinchWorldAngle = 0;
  private hurtFlinchHeavy = false;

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

    // Glossy wet crimson materials for simulative weapon & armor blood splatters (no Z-fighting!)
    this.weaponBloodMat = new THREE.MeshStandardMaterial({
      color: '#7d0812',
      emissive: '#2e0306',
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.bodyBloodMat = this.weaponBloodMat.clone();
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

    this.tumblePivot.position.set(0, 0.905, 0);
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

    // Subtle soft hero ambient light (no belt/lantern visual on the character)
    this.heroLight = new THREE.PointLight('#d8d0c4', 1.65, 15.5, 1.45);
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
    this.spine.add(this.bareTorsoGroup, this.chestBloodAnchor);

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

    // === 5. ARMS, OFF-HANDS (SHIELD / FOCUS / QUIVER) & ALL 8 WEAPON CLASSES ===
    const leftArmParts = this.buildArm(mats, this.leftShoulder, this.leftElbow, 1);
    this.leftUpperArmMesh = leftArmParts.upperArm;
    this.leftForearmMesh = leftArmParts.forearm;
    this.leftHandMesh = leftArmParts.hand;

    this.leftHandSocket.position.set(0, -0.26, 0.03);
    this.leftElbow.add(this.leftHandSocket);

    this.buildOakBucklerMesh(mats);
    this.oakBucklerGroup.position.set(0.085, -0.14, 0.03);
    this.oakBucklerGroup.rotation.z = Math.PI * 0.5;
    this.leftElbow.add(this.oakBucklerGroup);

    this.buildFocusMesh(mats);
    this.focusGroup.position.set(0.08, -0.02, 0.09);
    this.leftHandSocket.add(this.focusGroup);

    this.buildBowMesh(mats);
    this.leftHandSocket.add(this.bowGroup);

    this.buildQuiverMesh(mats);
    this.quiverGroup.position.set(-0.08, 0.24, -0.22);
    this.quiverGroup.rotation.set(0.14, 0.05, -0.44);
    this.spine.add(this.quiverGroup);

    const rightArmParts = this.buildArm(mats, this.rightShoulder, this.rightElbow, -1);
    this.rightUpperArmMesh = rightArmParts.upperArm;
    this.rightForearmMesh = rightArmParts.forearm;
    this.rightHandMesh = rightArmParts.hand;

    this.rightHandSocket.position.set(0, -0.26, 0.03);
    this.rightElbow.add(this.rightHandSocket);
    this.buildWoodenSwordMesh(mats);
    this.buildMonkQuarterstaffMesh(mats);
    this.buildMaceMesh(mats);
    this.buildGreathammerMesh(mats);
    this.buildDaggerMesh(mats);
    this.buildWandMesh(mats);
    this.buildMageStaffMesh(mats);
    this.rightHandSocket.add(
      this.woodenSwordGroup,
      this.quarterstaffGroup,
      this.maceGroup,
      this.greathammerGroup,
      this.daggerGroup,
      this.wandGroup,
      this.mageStaffGroup
    );

    // Unarmed martial fist trail markers for dynamic WeaponRibbonTrail
    this.leftFistHiltMarker.position.set(0, -0.04, -0.02);
    this.leftFistTipMarker.position.set(0, -0.04, 0.28);
    this.leftHandSocket.add(this.leftFistHiltMarker, this.leftFistTipMarker);

    this.rightFistHiltMarker.position.set(0, -0.04, -0.02);
    this.rightFistTipMarker.position.set(0, -0.04, 0.28);
    this.rightHandSocket.add(this.rightFistHiltMarker, this.rightFistTipMarker);

    // === 6. LEGS (Hip -> Knee -> Ankle -> Foot) ===
    const leftLegParts = this.buildLeg(
      mats,
      this.leftHip,
      this.leftKnee,
      this.leftAnkle,
      this.leftBareShinGroup,
      this.leftBareFootGroup,
      1
    );
    this.leftLowerThighMesh = leftLegParts.lowerThigh;
    this.leftBoxerLegMesh = leftLegParts.boxerLeg;

    const rightLegParts = this.buildLeg(
      mats,
      this.rightHip,
      this.rightKnee,
      this.rightAnkle,
      this.rightBareShinGroup,
      this.rightBareFootGroup,
      -1
    );
    this.rightLowerThighMesh = rightLegParts.lowerThigh;
    this.rightBoxerLegMesh = rightLegParts.boxerLeg;

    // === 7. MODULAR 4-SLOT 3D ARMOR SYSTEM (T5 6-ARCHETYPES + RESERVED STR T4) ===
    this.armorRigSet = new HeroArmorRigSet(mats, {
      headPivot: this.headPivot,
      spine: this.spine,
      pelvis: this.pelvis,
      leftElbow: this.leftElbow,
      rightElbow: this.rightElbow,
      leftKnee: this.leftKnee,
      rightKnee: this.rightKnee,
      leftAnkle: this.leftAnkle,
      rightAnkle: this.rightAnkle,
    });

    // Extremity markers for zero-clipping Death Ragdoll floor clamp
    const pelvisMarker = new THREE.Object3D();
    pelvisMarker.position.set(0, 0, 0);
    this.pelvis.add(pelvisMarker);

    const headTopMarker = new THREE.Object3D();
    headTopMarker.position.set(0, 0.28, 0);
    this.headPivot.add(headTopMarker);

    const elbowLMarker = new THREE.Object3D();
    elbowLMarker.position.set(0, 0, 0);
    this.leftElbow.add(elbowLMarker);
    const handLMarker = new THREE.Object3D();
    handLMarker.position.set(0, -0.28, 0);
    this.leftElbow.add(handLMarker);

    const elbowRMarker = new THREE.Object3D();
    elbowRMarker.position.set(0, 0, 0);
    this.rightElbow.add(elbowRMarker);
    const handRMarker = new THREE.Object3D();
    handRMarker.position.set(0, -0.28, 0);
    this.rightElbow.add(handRMarker);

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
      {
        shoulder: this.leftShoulder,
        elbow: this.leftElbow,
        handMarker: handLMarker,
        elbowMarker: elbowLMarker,
      },
      {
        shoulder: this.rightShoulder,
        elbow: this.rightElbow,
        handMarker: handRMarker,
        elbowMarker: elbowRMarker,
      }
    );

    this.buildBloodSplatterDecals();
  }

  private buildBloodSplatterDecals(): void {
    const makeBlobGeo = (rx: number, ry: number, seed: number): THREE.ShapeGeometry => {
      const shape = new THREE.Shape();
      const segs = 12;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const n = 1 + Math.sin(a * 3 + seed) * 0.22 + Math.cos(a * 5 - seed * 1.3) * 0.12;
        const x = Math.cos(a) * rx * n;
        const y = Math.sin(a) * ry * n;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      return new THREE.ShapeGeometry(shape);
    };

    const addWeaponStain = (
      parent: THREE.Object3D,
      rx: number,
      ry: number,
      x: number,
      y: number,
      z: number,
      rotY: number,
      dripDist: number,
      seed: number
    ) => {
      const m = new THREE.Mesh(makeBlobGeo(rx, ry, seed), this.weaponBloodMat);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      m.visible = false;
      parent.add(m);
      this.weaponBloodDecals.push({ mesh: m, baseY: y, dripDist });
    };

    const addBodyStain = (
      parent: THREE.Object3D,
      rx: number,
      ry: number,
      x: number,
      y: number,
      z: number,
      rotY: number,
      dripDist: number,
      seed: number
    ) => {
      const m = new THREE.Mesh(makeBlobGeo(rx, ry, seed), this.bodyBloodMat);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      m.visible = false;
      parent.add(m);
      this.bodyBloodDecals.push({ mesh: m, baseY: y, dripDist });
    };

    // 1. Wooden Sword blade stains (front & back faces of blade inside holder)
    const swordHolder = this.woodenSwordGroup.children[0];
    if (swordHolder) {
      addWeaponStain(swordHolder, 0.036, 0.14, 0.004, 0.82, 0.017, 0, 0.14, 1.1);
      addWeaponStain(swordHolder, 0.032, 0.11, -0.008, 0.56, 0.017, 0, 0.12, 2.3);
      addWeaponStain(swordHolder, 0.036, 0.14, 0.004, 0.82, -0.017, Math.PI, 0.14, 1.7);
      addWeaponStain(swordHolder, 0.03, 0.1, 0.008, 0.52, -0.017, Math.PI, 0.12, 3.1);
    }

    // 2. Monk Quarterstaff striking-end blood streaks
    const staffHolder = this.quarterstaffGroup.children[0];
    if (staffHolder) {
      addWeaponStain(staffHolder, 0.026, 0.15, 0, 0.96, 0.029, 0, 0.14, 4.2);
      addWeaponStain(staffHolder, 0.026, 0.14, 0, 0.92, -0.029, Math.PI, 0.14, 5.1);
    }

    // 3. Bare Fist / Gauntlet knuckle splatters (visible during unarmed combat!)
    addWeaponStain(this.rightElbow, 0.038, 0.042, 0, -0.255, 0.058, 0, 0.025, 6.1);
    addWeaponStain(this.leftElbow, 0.036, 0.04, 0, -0.255, 0.058, 0, 0.025, 6.9);

    // 4. Chest Armor splatters (flush on front torso across all T5 & T4 chest armor sets)
    addBodyStain(this.chestBloodAnchor, 0.072, 0.095, -0.05, 0.3, 0.218, -0.18, 0.068, 7.4);
    addBodyStain(this.chestBloodAnchor, 0.052, 0.075, 0.08, 0.22, 0.214, 0.22, 0.058, 8.2);
    addBodyStain(this.chestBloodAnchor, 0.04, 0.055, -0.01, 0.14, 0.205, 0, 0.045, 9.1);

    // 5. Bare Torso splatters (Wanderer unarmored & Лёва младший!)
    addBodyStain(this.bareTorsoGroup, 0.068, 0.088, -0.045, 0.31, 0.202, -0.16, 0.065, 10.3);
    addBodyStain(this.bareTorsoGroup, 0.048, 0.068, 0.075, 0.21, 0.192, 0.2, 0.052, 11.4);
    addBodyStain(this.bareTorsoGroup, 0.038, 0.052, -0.01, 0.12, 0.175, 0, 0.042, 12.1);

    // 6. Oak Buckler front shield face splatters
    const shieldStain = new THREE.Mesh(makeBlobGeo(0.088, 0.11, 13.7), this.bodyBloodMat);
    shieldStain.position.set(0.04, -0.024, 0.03);
    shieldStain.rotation.x = Math.PI * 0.5;
    shieldStain.visible = false;
    this.oakBucklerGroup.add(shieldStain);
    this.bodyBloodDecals.push({ mesh: shieldStain, baseY: -0.024, dripDist: 0.0 });
  }

  public addBloodSplatter(isKill: boolean): void {
    this.weaponBlood = clamp(this.weaponBlood + (isKill ? 0.62 : 0.3), 0, 1);
    this.bodyBlood = clamp(this.bodyBlood + (isKill ? 0.48 : 0.2), 0, 1);
    this.weaponDripSlide *= 0.35;
    this.bodyDripSlide *= 0.35;
    this.syncBloodDecalVisuals();
  }

  public clearBloodStains(): void {
    this.weaponBlood = 0;
    this.bodyBlood = 0;
    this.weaponDripSlide = 0;
    this.bodyDripSlide = 0;
    this.syncBloodDecalVisuals();
  }

  public getBloodStainLevels(): { weaponBlood: number; bodyBlood: number } {
    return { weaponBlood: this.weaponBlood, bodyBlood: this.bodyBlood };
  }

  private syncBloodDecalVisuals(): void {
    const showW = this.weaponBlood > 0.015;
    this.weaponBloodMat.opacity = showW ? Math.min(0.94, this.weaponBlood * 1.12) : 0;
    this.weaponBloodMat.roughness = 0.14 + (1 - this.weaponBlood) * 0.68;
    for (const d of this.weaponBloodDecals) {
      d.mesh.visible = showW;
      if (showW) {
        d.mesh.position.y = d.baseY - this.weaponDripSlide * d.dripDist;
        d.mesh.scale.set(
          0.75 + this.weaponBlood * 0.3,
          0.85 + this.weaponBlood * 0.25 + this.weaponDripSlide * 0.38,
          1
        );
      }
    }

    const showB = this.bodyBlood > 0.015;
    this.bodyBloodMat.opacity = showB ? Math.min(0.9, this.bodyBlood * 1.05) : 0;
    this.bodyBloodMat.roughness = 0.16 + (1 - this.bodyBlood) * 0.66;
    for (const d of this.bodyBloodDecals) {
      d.mesh.visible = showB;
      if (showB) {
        d.mesh.position.y = d.baseY - this.bodyDripSlide * d.dripDist;
        d.mesh.scale.set(
          0.75 + this.bodyBlood * 0.3,
          0.85 + this.bodyBlood * 0.25 + this.bodyDripSlide * 0.35,
          1
        );
      }
    }
  }

  private tickBloodDripping(
    dt: number,
    onBloodDrip?: (x: number, y: number, z: number) => void
  ): void {
    if (this.weaponBlood <= 0 && this.bodyBlood <= 0) return;

    // Gradually drip downward, dry, and fade away over ~22-26 seconds
    this.weaponBlood = Math.max(0, this.weaponBlood - dt / 22.0);
    this.bodyBlood = Math.max(0, this.bodyBlood - dt / 26.0);
    if (this.weaponBlood > 0) this.weaponDripSlide = Math.min(1, this.weaponDripSlide + dt * 0.075);
    if (this.bodyBlood > 0) this.bodyDripSlide = Math.min(1, this.bodyDripSlide + dt * 0.065);
    this.syncBloodDecalVisuals();

    // Physical blood droplets dripping off the hero's bloody weapon/armor onto the stones!
    if (onBloodDrip && (this.weaponBlood > 0.22 || this.bodyBlood > 0.28)) {
      this.bloodDripCooldown -= dt;
      if (this.bloodDripCooldown <= 0) {
        this.bloodDripCooldown = 0.42 + Math.random() * 0.55;
        const dripFromWeapon = this.weaponBlood >= this.bodyBlood;
        const src = dripFromWeapon ? this.rightHandSocket : this.spine;
        src.getWorldPosition(this.tmpWorldPos);
        onBloodDrip(this.tmpWorldPos.x, this.tmpWorldPos.y, this.tmpWorldPos.z);
      }
    }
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

  private buildArm(
    mats: PixelMaterialSet,
    shoulder: THREE.Group,
    elbow: THREE.Group,
    side: 1 | -1
  ) {
    shoulder.position.set(side * 0.255, 0.375, 0);
    this.spine.add(shoulder);

    // Single seamless rounded-top capsule upper arm (zero pinched shoulder sphere seam!)
    const upperArm = this.castMesh(
      new THREE.CapsuleGeometry(0.062, 0.18, 8, 12),
      mats.skinTone
    );
    upperArm.position.y = -0.125;
    shoulder.add(upperArm);

    elbow.position.set(0, -0.255, 0);
    shoulder.add(elbow);

    const forearm = this.castMesh(
      new THREE.CylinderGeometry(0.06, 0.05, 0.235, 12),
      mats.skinTone
    );
    forearm.position.y = -0.118;
    elbow.add(forearm);

    // Smoothly sculpted rounded hand (material swaps cleanly for gloves — zero box-vs-sphere clipping!)
    const hand = this.castMesh(
      new THREE.CapsuleGeometry(0.044, 0.032, 6, 10),
      mats.skinTone
    );
    hand.scale.set(0.95, 1.0, 1.08);
    hand.position.set(0, -0.258, 0.008);
    elbow.add(hand);

    return { upperArm, forearm, hand };
  }

  private buildOakBucklerMesh(mats: PixelMaterialSet): void {
    const disc = this.castMesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 10), mats.roughTimber);
    const rim = this.castMesh(new THREE.CylinderGeometry(0.295, 0.295, 0.032, 10), mats.hammeredIron);
    const boss = this.castMesh(new THREE.ConeGeometry(0.08, 0.08, 6), mats.agedBronze);
    boss.position.y = -0.045;
    boss.rotation.x = Math.PI;
    const runeCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), mats.sacredRuneGlow);
    runeCrest.position.y = -0.068;
    runeCrest.scale.set(1.1, 0.55, 1.1);
    runeCrest.visible = false;
    this.offHandMetalMeshes.push(disc, rim);
    this.offHandTrimMeshes.push(boss);
    this.offHandRuneMeshes.push(runeCrest);
    this.oakBucklerGroup.add(disc, rim, boss, runeCrest);
  }

  private buildWoodenSwordMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const pommel = this.castMesh(new THREE.OctahedronGeometry(0.042, 0), mats.agedBronze);
    pommel.position.y = -0.12;
    const grip = this.castMesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.18, 6),
      mats.darkBootsLeather
    );
    grip.position.y = -0.01;
    const guard = this.castMesh(new THREE.BoxGeometry(0.24, 0.045, 0.055), mats.agedBronze);
    guard.position.y = 0.09;
    const blade = this.castMesh(new THREE.BoxGeometry(0.082, 0.86, 0.028), mats.hammeredIron);
    blade.position.y = 0.54;
    const tip = this.castMesh(new THREE.ConeGeometry(0.058, 0.16, 4), mats.hammeredIron);
    tip.position.y = 1.04;
    tip.rotation.y = Math.PI / 4;
    tip.scale.set(1, 1, 0.42);
    const runeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.56, 0.034), mats.sacredRuneGlow);
    runeStrip.position.y = 0.52;
    runeStrip.visible = false;

    const hiltMarker = new THREE.Object3D();
    hiltMarker.position.set(0, 0.14, 0);
    const tipMarker = new THREE.Object3D();
    tipMarker.position.set(0, 1.12, 0);
    this.weaponTrailMarkers.sword = { hilt: hiltMarker, tip: tipMarker };

    this.weaponMetalMeshes.push(blade, tip);
    this.weaponTrimMeshes.push(pommel, guard);
    this.weaponRuneMeshes.push(runeStrip);
    holder.add(pommel, grip, guard, blade, tip, runeStrip, hiltMarker, tipMarker);
    this.woodenSwordGroup.add(holder);
  }

  private buildMonkQuarterstaffMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const shaft = this.castMesh(
      new THREE.CylinderGeometry(0.026, 0.026, 1.66, 8),
      mats.roughTimber
    );
    shaft.position.y = 0.16;
    const gripWrap = this.castMesh(
      new THREE.CylinderGeometry(0.031, 0.031, 0.46, 8),
      mats.linenUnderwear
    );
    gripWrap.position.y = -0.06;
    const capTop = this.castMesh(
      new THREE.CylinderGeometry(0.038, 0.032, 0.12, 8),
      mats.agedBronze
    );
    capTop.position.y = 0.98;
    const gemTop = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), mats.arcaneCrystal);
    gemTop.position.y = 1.07;
    const capBot = capTop.clone();
    capBot.position.y = -0.66;
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.008, 6, 12), mats.sacredRuneGlow);
    runeRing.rotation.x = Math.PI * 0.5;
    runeRing.position.y = 0.92;
    runeRing.visible = false;

    this.weaponTrimMeshes.push(capTop, capBot);
    this.weaponRuneMeshes.push(runeRing);

    // Lower off-hand grip anchor for true 2-handed martial stance & combo IK
    this.quarterstaffLeftGrip.position.set(0, -0.32, 0);

    const hiltMarker = new THREE.Object3D();
    hiltMarker.position.set(0, 0.32, 0);
    const tipMarker = new THREE.Object3D();
    tipMarker.position.set(0, 1.12, 0);
    this.weaponTrailMarkers.quarterstaff = { hilt: hiltMarker, tip: tipMarker };

    holder.add(
      shaft,
      gripWrap,
      capTop,
      gemTop,
      capBot,
      runeRing,
      this.quarterstaffLeftGrip,
      hiltMarker,
      tipMarker
    );
    this.quarterstaffGroup.add(holder);
  }

  private buildMaceMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const pommel = this.castMesh(new THREE.OctahedronGeometry(0.036, 0), mats.agedBronze);
    pommel.position.y = -0.12;
    const haft = this.castMesh(new THREE.CylinderGeometry(0.022, 0.025, 0.62, 8), mats.roughTimber);
    haft.position.y = 0.2;
    const grip = this.castMesh(new THREE.CylinderGeometry(0.026, 0.026, 0.22, 8), mats.darkBootsLeather);
    grip.position.y = 0.02;
    const collar = this.castMesh(new THREE.CylinderGeometry(0.04, 0.03, 0.07, 8), mats.agedBronze);
    collar.position.y = 0.5;
    const core = this.castMesh(new THREE.CylinderGeometry(0.055, 0.048, 0.22, 8), mats.hammeredIron);
    core.position.y = 0.64;

    const flangeGeo = new THREE.BoxGeometry(0.02, 0.2, 0.16);
    for (let i = 0; i < 3; i++) {
      const f = this.castMesh(flangeGeo, mats.hammeredIron);
      f.position.y = 0.64;
      f.rotation.y = (i * Math.PI) / 3;
      this.weaponMetalMeshes.push(f);
      holder.add(f);
    }
    const spike = this.castMesh(new THREE.ConeGeometry(0.035, 0.11, 6), mats.hammeredIron);
    spike.position.y = 0.8;
    const runeBand = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.008, 6, 12), mats.sacredRuneGlow);
    runeBand.rotation.x = Math.PI * 0.5;
    runeBand.position.y = 0.55;
    runeBand.visible = false;

    const hiltMarker = new THREE.Object3D();
    hiltMarker.position.set(0, 0.34, 0);
    const tipMarker = new THREE.Object3D();
    tipMarker.position.set(0, 0.86, 0);
    this.weaponTrailMarkers.mace = { hilt: hiltMarker, tip: tipMarker };

    this.weaponMetalMeshes.push(core, spike);
    this.weaponTrimMeshes.push(pommel, collar);
    this.weaponRuneMeshes.push(runeBand);
    holder.add(pommel, haft, grip, collar, core, spike, runeBand, hiltMarker, tipMarker);
    this.maceGroup.add(holder);
  }

  private buildGreathammerMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const pommel = this.castMesh(new THREE.CylinderGeometry(0.032, 0.038, 0.09, 8), mats.agedBronze);
    pommel.position.y = -0.46;
    const haft = this.castMesh(new THREE.CylinderGeometry(0.026, 0.028, 1.32, 8), mats.roughTimber);
    haft.position.y = 0.18;
    const grip = this.castMesh(new THREE.CylinderGeometry(0.032, 0.032, 0.48, 8), mats.darkBootsLeather);
    grip.position.y = -0.08;
    const collar = this.castMesh(new THREE.CylinderGeometry(0.048, 0.036, 0.1, 8), mats.agedBronze);
    collar.position.y = 0.74;

    // Massive beveled forged warhammer head
    const headBody = this.castMesh(new THREE.BoxGeometry(0.15, 0.17, 0.34), mats.hammeredIron);
    headBody.position.set(0, 0.86, 0.02);
    const faceFront = this.castMesh(new THREE.BoxGeometry(0.17, 0.19, 0.06), mats.agedBronze);
    faceFront.position.set(0, 0.86, 0.19);
    const backSpike = this.castMesh(new THREE.ConeGeometry(0.056, 0.17, 4), mats.hammeredIron);
    backSpike.rotation.x = -Math.PI * 0.5;
    backSpike.rotation.y = Math.PI * 0.25;
    backSpike.position.set(0, 0.86, -0.21);
    const crownSpike = this.castMesh(new THREE.ConeGeometry(0.042, 0.11, 4), mats.agedBronze);
    crownSpike.position.set(0, 0.99, 0.02);
    const runeCore = new THREE.Mesh(new THREE.BoxGeometry(0.162, 0.045, 0.18), mats.sacredRuneGlow);
    runeCore.position.set(0, 0.86, 0.02);
    runeCore.visible = false;

    this.weaponMetalMeshes.push(headBody, backSpike);
    this.weaponTrimMeshes.push(pommel, collar, faceFront, crownSpike);
    this.weaponRuneMeshes.push(runeCore);

    // Lower grip anchor for left-hand 2-bone IK
    this.greathammerLeftGrip.position.set(0, -0.3, 0);

    const hiltMarker = new THREE.Object3D();
    hiltMarker.position.set(0, 0.42, 0);
    const tipMarker = new THREE.Object3D();
    tipMarker.position.set(0, 1.04, 0.08);
    this.weaponTrailMarkers.greathammer = { hilt: hiltMarker, tip: tipMarker };

    holder.add(
      pommel,
      haft,
      grip,
      collar,
      headBody,
      faceFront,
      backSpike,
      crownSpike,
      runeCore,
      this.greathammerLeftGrip,
      hiltMarker,
      tipMarker
    );
    this.greathammerGroup.add(holder);
  }

  private buildDaggerMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const pommel = this.castMesh(new THREE.OctahedronGeometry(0.03, 0), mats.agedBronze);
    pommel.position.y = -0.1;
    const grip = this.castMesh(new THREE.CylinderGeometry(0.018, 0.02, 0.15, 6), mats.darkBootsLeather);
    grip.position.y = -0.01;
    const guard = this.castMesh(new THREE.BoxGeometry(0.16, 0.028, 0.038), mats.agedBronze);
    guard.position.y = 0.075;
    const blade = this.castMesh(new THREE.BoxGeometry(0.052, 0.38, 0.018), mats.hammeredIron);
    blade.position.y = 0.28;
    const tip = this.castMesh(new THREE.ConeGeometry(0.038, 0.14, 4), mats.hammeredIron);
    tip.position.y = 0.54;
    tip.rotation.y = Math.PI * 0.25;
    tip.scale.set(1, 1, 0.38);
    const runeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.28, 0.024), mats.sacredRuneGlow);
    runeEdge.position.y = 0.28;
    runeEdge.visible = false;

    const hiltMarker = new THREE.Object3D();
    hiltMarker.position.set(0, 0.09, 0);
    const tipMarker = new THREE.Object3D();
    tipMarker.position.set(0, 0.61, 0);
    this.weaponTrailMarkers.dagger = { hilt: hiltMarker, tip: tipMarker };

    this.weaponMetalMeshes.push(blade, tip);
    this.weaponTrimMeshes.push(pommel, guard);
    this.weaponRuneMeshes.push(runeEdge);
    holder.add(pommel, grip, guard, blade, tip, runeEdge, hiltMarker, tipMarker);
    this.daggerGroup.add(holder);
  }

  private buildBowMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    // Held vertically in left hand along Y, curving backward (-Z) toward archer
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.62, -0.18),
      new THREE.Vector3(0, -0.34, 0.04),
      new THREE.Vector3(0, 0, 0.09),
      new THREE.Vector3(0, 0.34, 0.04),
      new THREE.Vector3(0, 0.62, -0.18),
    ]);
    const limbs = this.castMesh(new THREE.TubeGeometry(curve, 18, 0.024, 7, false), mats.roughTimber);
    const grip = this.castMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8), mats.darkBootsLeather);
    grip.position.set(0, 0, 0.09);

    const tipTop = this.castMesh(new THREE.ConeGeometry(0.022, 0.07, 6), mats.agedBronze);
    tipTop.position.set(0, 0.64, -0.2);
    tipTop.rotation.x = -0.5;
    const tipBot = this.castMesh(new THREE.ConeGeometry(0.022, 0.07, 6), mats.agedBronze);
    tipBot.position.set(0, -0.64, -0.2);
    tipBot.rotation.x = Math.PI + 0.5;
    const runeSight = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), mats.sacredRuneGlow);
    runeSight.position.set(0, 0.12, 0.115);
    runeSight.visible = false;

    const bowstring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 1.24, 5),
      mats.linenUnderwear
    );
    bowstring.position.set(0, 0, -0.18);

    // Nocked arrow shown during bow draw
    const arrowShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.72, 5),
      mats.roughTimber
    );
    arrowShaft.rotation.x = Math.PI * 0.5;
    arrowShaft.position.set(0.028, 0.02, 0.16);
    const arrowHead = new THREE.Mesh(
      new THREE.ConeGeometry(0.022, 0.08, 4),
      mats.hammeredIron
    );
    arrowHead.rotation.x = Math.PI * 0.5;
    arrowHead.position.set(0.028, 0.02, 0.54);
    this.bowArrowMesh.add(arrowShaft, arrowHead);
    this.bowStringGrip.position.set(0.025, 0.02, -0.18);

    this.weaponTrimMeshes.push(tipTop, tipBot);
    this.weaponRuneMeshes.push(runeSight);
    holder.add(limbs, grip, tipTop, tipBot, runeSight, bowstring, this.bowArrowMesh, this.bowStringGrip);
    this.bowGroup.add(holder);
  }

  private buildWandMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const rod = this.castMesh(new THREE.CylinderGeometry(0.012, 0.022, 0.56, 7), mats.agedBone);
    rod.position.y = 0.2;
    const grip = this.castMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 7), mats.darkBootsLeather);
    grip.position.y = -0.01;
    const ring = this.castMesh(new THREE.TorusGeometry(0.036, 0.009, 6, 12), mats.agedBronze);
    ring.position.y = 0.49;
    ring.rotation.x = Math.PI * 0.5;
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.044, 0), mats.arcaneCrystal);
    crystal.position.y = 0.55;
    crystal.scale.set(0.75, 1.35, 0.75);
    const runeHalo = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.006, 6, 12), mats.sacredRuneGlow);
    runeHalo.position.y = 0.55;
    runeHalo.rotation.x = Math.PI * 0.35;
    runeHalo.visible = false;

    const hiltMarker = new THREE.Object3D();
    hiltMarker.position.set(0, 0.34, 0);
    const tipMarker = new THREE.Object3D();
    tipMarker.position.set(0, 0.62, 0);
    this.weaponTrailMarkers.wand = { hilt: hiltMarker, tip: tipMarker };

    this.weaponTrimMeshes.push(ring);
    this.weaponRuneMeshes.push(runeHalo);
    holder.add(rod, grip, ring, crystal, runeHalo, hiltMarker, tipMarker);
    this.wandGroup.add(holder);
  }

  private buildMageStaffMesh(mats: PixelMaterialSet): void {
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI * 0.5;

    const shaft = this.castMesh(new THREE.CylinderGeometry(0.024, 0.03, 1.52, 8), mats.roughTimber);
    shaft.position.y = -0.02;
    const grip = this.castMesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 8), mats.t5AshCloth);
    grip.position.y = 0.0;
    const collar = this.castMesh(new THREE.CylinderGeometry(0.045, 0.032, 0.12, 8), mats.agedBronze);
    collar.position.y = 0.72;

    // Twin curved bronze prongs holding a floating rune crystal
    const prongCurveL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.025, 0.76, 0),
      new THREE.Vector3(-0.095, 0.88, 0),
      new THREE.Vector3(-0.045, 1.02, 0),
    ]);
    const prongCurveR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.025, 0.76, 0),
      new THREE.Vector3(0.095, 0.88, 0),
      new THREE.Vector3(0.045, 1.02, 0),
    ]);
    const prongL = this.castMesh(new THREE.TubeGeometry(prongCurveL, 10, 0.015, 6, false), mats.agedBronze);
    const prongR = this.castMesh(new THREE.TubeGeometry(prongCurveR, 10, 0.015, 6, false), mats.agedBronze);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), mats.arcaneCrystal);
    gem.scale.set(0.84, 1.3, 0.84);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.011, 6, 16), mats.agedBronze);
    haloRing.rotation.x = Math.PI * 0.35;
    const outerSacredHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.125, 0.008, 6, 18),
      mats.sacredRuneGlow
    );
    outerSacredHalo.rotation.y = Math.PI * 0.35;
    outerSacredHalo.visible = false;
    this.mageStaffCrystal.position.set(0, 0.91, 0);
    this.mageStaffCrystal.add(gem, haloRing, outerSacredHalo);
    this.mageStaffLeftGrip.position.set(0, -0.28, 0);

    const hiltMarker = new THREE.Object3D();
    hiltMarker.position.set(0, 0.42, 0);
    const tipMarker = new THREE.Object3D();
    tipMarker.position.set(0, 1.06, 0);
    this.weaponTrailMarkers.staff = { hilt: hiltMarker, tip: tipMarker };

    this.weaponTrimMeshes.push(collar, prongL, prongR, haloRing);
    this.weaponRuneMeshes.push(outerSacredHalo);
    holder.add(
      shaft,
      grip,
      collar,
      prongL,
      prongR,
      this.mageStaffCrystal,
      this.mageStaffLeftGrip,
      hiltMarker,
      tipMarker
    );
    this.mageStaffGroup.add(holder);
  }

  private buildFocusMesh(mats: PixelMaterialSet): void {
    const outerRing = this.castMesh(new THREE.TorusGeometry(0.145, 0.016, 8, 18), mats.agedBronze);
    const innerRing = this.castMesh(new THREE.TorusGeometry(0.105, 0.011, 6, 16), mats.hammeredIron);
    innerRing.rotation.y = Math.PI * 0.5;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), mats.arcaneCrystal);
    const sacredRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.175, 0.008, 6, 18),
      mats.sacredRuneGlow
    );
    sacredRing.rotation.x = Math.PI * 0.25;
    sacredRing.visible = false;
    this.offHandMetalMeshes.push(innerRing);
    this.offHandTrimMeshes.push(outerRing);
    this.offHandRuneMeshes.push(sacredRing);
    this.focusOrbSpin.add(outerRing, innerRing, core, sacredRing);
    this.focusGroup.add(this.focusOrbSpin);
  }

  private buildQuiverMesh(mats: PixelMaterialSet): void {
    const body = this.castMesh(new THREE.CylinderGeometry(0.078, 0.056, 0.44, 9), mats.quiverLeather);
    const rim = this.castMesh(new THREE.TorusGeometry(0.078, 0.013, 6, 12), mats.agedBronze);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.215;
    const runeCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.082, 0.008, 6, 12),
      mats.sacredRuneGlow
    );
    runeCollar.rotation.x = Math.PI * 0.5;
    runeCollar.position.y = 0.14;
    runeCollar.visible = false;
    this.offHandTrimMeshes.push(rim);
    this.offHandRuneMeshes.push(runeCollar);

    const fletchMat = new THREE.MeshStandardMaterial({ color: '#e5ddd0', roughness: 0.85 });
    const offsets: Array<[number, number]> = [
      [-0.028, -0.02],
      [0.028, -0.015],
      [0, 0.028],
      [-0.012, 0.005],
    ];
    for (const [ox, oz] of offsets) {
      const sh = this.castMesh(new THREE.CylinderGeometry(0.007, 0.007, 0.22, 5), mats.roughTimber);
      sh.position.set(ox, 0.28, oz);
      const fl = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.068, 0.008), fletchMat);
      fl.position.set(ox, 0.36, oz);
      fl.rotation.y = ox * 14;
      this.quiverGroup.add(sh, fl);
    }
    this.quiverGroup.add(body, rim, runeCollar);
  }

  private buildLeg(
    mats: PixelMaterialSet,
    hip: THREE.Group,
    knee: THREE.Group,
    ankle: THREE.Group,
    bareShinGroup: THREE.Group,
    bareFootGroup: THREE.Group,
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
      new THREE.CylinderGeometry(0.086, 0.074, 0.21, 10),
      mats.skinTone
    );
    lowerThigh.position.y = -0.275;
    hip.add(lowerThigh);

    knee.position.set(0, -0.38, 0);
    hip.add(knee);

    const bareCalf = this.castMesh(
      new THREE.CylinderGeometry(0.072, 0.056, 0.36, 10),
      mats.skinTone
    );
    bareCalf.position.y = -0.18;
    bareShinGroup.add(bareCalf);
    knee.add(bareShinGroup);

    ankle.position.set(0, -0.36, 0);
    knee.add(ankle);

    const bareFoot = this.castMesh(new THREE.BoxGeometry(0.105, 0.068, 0.215), mats.skinTone);
    bareFoot.position.set(0, -0.04, 0.045);
    bareFootGroup.add(bareFoot);
    ankle.add(bareFootGroup);

    const heelMarker = new THREE.Object3D();
    heelMarker.position.set(0, -0.084, -0.07);
    const toeMarker = new THREE.Object3D();
    toeMarker.position.set(0, -0.084, 0.165);
    ankle.add(heelMarker, toeMarker);
    this.soleMarkers.push(heelMarker, toeMarker);

    return { lowerThigh, boxerLeg };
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
    if (minFootY < 0.004) {
      const sy = Math.max(0.5, this.modelScaleGroup.scale.y);
      this.tumblePivot.position.y += (0.004 - minFootY) / sy;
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
   * Textbook studio T-Pose for the Bright LookDev Inspection Studio.
   */
  public setTPose(
    appearanceId: CharacterAppearanceId = 'wanderer',
    withGear = false,
    armorSet: ArmorVisualId = 't4_str'
  ): void {
    const activeArmor: ArmorVisualId = withGear ? armorSet : 'none';
    this.ragdoll.reset();
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.syncAnthropometryAndPaperdoll({
      appearanceId,
      position: { x: 0, z: 0 },
      groundY: 0,
      velocity: { x: 0, z: 0 },
      speedRatio: 0,
      facingAngle: 0,
      strideBlend: 0,
      gaitPhase: 0,
      stepCount: 0,
      isBarefoot: activeArmor === 'none',
      stamina: 100,
      maxStamina: 100,
      isSprinting: false,
      isKnockedDown: false,
      knockdownProgress: 0,
      knockdownDirAngle: 0,
      isDead: false,
      deathTimer: 0,
      deathImpactAngle: 0,
      qiCharges: 0,
      maxQiCharges: 3,
      activeFidget: 'none',
      fidgetProgress: 0,
      isDodging: false,
      dodgeProgress: 0,
      dodgeCharges: 2,
      dodgeMaxCharges: 2,
      dodgeRechargeProgress: 0,
      isAttacking: false,
      attackProgress: 0,
      comboIndex: 0,
      isUnarmedSwing: !withGear,
      activeSkillPattern: 'basic_combo',
      hasHelm: activeArmor !== 'none',
      hasChest: activeArmor !== 'none',
      hasGloves: activeArmor !== 'none',
      hasBoots: activeArmor !== 'none',
      helmVisual: activeArmor,
      chestVisual: activeArmor,
      glovesVisual: activeArmor,
      bootsVisual: activeArmor,
      hasCloak: false,
      hasBeltLantern: false,
      hasShield: withGear && activeArmor === 't4_str',
      offHandVisual: withGear && activeArmor === 't4_str' ? 'shield' : 'none',
      offHandTier: activeArmor === 't4_str' ? 4 : 5,
      mainHandVisual: withGear && activeArmor === 't4_str' ? 'sword' : 'none',
      mainHandTier: activeArmor === 't4_str' ? 4 : 5,
    });
    this.poseInitialized = false;

    this.tumblePivot.position.set(0, 0.905, 0);
    this.tumblePivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0, 0);
    this.pelvis.rotation.set(0, 0, 0);
    this.spine.scale.set(1, 1, 1);
    this.spine.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, 0, 0);
    this.stunHaloGroup.visible = false;
    this.weaponRibbon.clear();

    // leftShoulder is +X -> +PI/2 raises arm horizontally outward left
    // rightShoulder is -X -> -PI/2 raises arm horizontally outward right
    this.leftShoulder.rotation.set(0, 0, Math.PI * 0.48);
    this.leftElbow.rotation.set(0, 0, 0);
    this.rightShoulder.rotation.set(0, 0, -Math.PI * 0.48);
    this.rightElbow.rotation.set(0, 0, 0);
    this.rightHandSocket.rotation.set(0, 0, 0);

    this.leftHip.rotation.set(0, 0, 0);
    this.leftKnee.rotation.set(0, 0, 0);
    this.leftAnkle.rotation.set(0, 0, 0);
    this.rightHip.rotation.set(0, 0, 0);
    this.rightKnee.rotation.set(0, 0, 0);
    this.rightAnkle.rotation.set(0, 0, 0);
    this.capeRoot.rotation.set(0.08, 0, 0);
    this.capeMid.rotation.set(0.04, 0, 0);
    this.capeTip.rotation.set(0.02, 0, 0);
    this.clampFeetToGround();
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
        this.leftShoulder.position.set(0.242, 0.37, 0);
        this.rightShoulder.position.set(-0.242, 0.37, 0);
      } else {
        this.modelScaleGroup.scale.set(1, 1, 1);
        this.bareTorsoGroup.scale.set(1, 1, 1);
        this.headPivot.scale.set(1, 1, 1);
        this.leftShoulder.position.set(0.255, 0.375, 0);
        this.rightShoulder.position.set(-0.255, 0.375, 0);
      }
    }

    const helmVis = view.helmVisual ?? (view.hasHelm ? 't4_str' : 'none');
    const chestVis = view.chestVisual ?? (view.hasChest ? 't4_str' : 'none');
    const glovesVis = view.glovesVisual ?? (view.hasGloves ? 't4_str' : 'none');
    const bootsVis = view.bootsVisual ?? (view.hasBoots ? 't4_str' : 'none');
    const hasHelm = helmVis !== 'none';
    const hasChest = chestVis !== 'none';
    const hasBoots = bootsVis !== 'none';

    this.wandererFaceFeatures.visible = !isLeva;
    this.levaFaceGroup.visible = isLeva;
    this.wandererHairGroup.visible = !isLeva && !hasHelm;
    this.levaHairGroup.visible = isLeva && !hasHelm;

    // Leva Jr wears his iconic bright-lime pixel Shrek boxer-briefs with bare thighs below when unarmored;
    // When wearing chest armor, upper thighs stay visible with matching trouser material (zero hip-thigh gap!)
    const shortsMat = isLeva ? this.mats.monkDarkShorts : this.mats.linenUnderwear;
    const thighMat = this.armorRigSet.getThighMaterial(chestVis);
    this.boxersPelvisMesh.material = shortsMat;
    this.boxersPelvisMesh.visible = !hasChest;

    this.leftBoxerLegMesh.visible = true;
    this.rightBoxerLegMesh.visible = true;
    this.leftBoxerLegMesh.material = hasChest ? thighMat : shortsMat;
    this.rightBoxerLegMesh.material = hasChest ? thighMat : shortsMat;

    this.bareTorsoGroup.visible = !hasChest;
    this.chestBloodAnchor.visible = hasChest;

    // Sync all 4 modular armor slots (Belt is strictly invisible!)
    this.armorRigSet.sync({
      helm: helmVis,
      chest: chestVis,
      gloves: glovesVis,
      boots: bootsVis,
    });

    const upperMat = this.armorRigSet.getUpperArmMaterial(chestVis);
    this.leftUpperArmMesh.material = upperMat;
    this.rightUpperArmMesh.material = upperMat;

    const foreMat = this.armorRigSet.getForearmMaterial(glovesVis);
    this.leftForearmMesh.material = foreMat;
    this.rightForearmMesh.material = foreMat;

    const handMat = this.armorRigSet.getHandMaterial(glovesVis);
    this.leftHandMesh.material = handMat;
    this.rightHandMesh.material = handMat;

    this.leftLowerThighMesh.material = thighMat;
    this.rightLowerThighMesh.material = thighMat;

    this.leftBareShinGroup.visible = !hasBoots;
    this.rightBareShinGroup.visible = !hasBoots;
    this.leftBareFootGroup.visible = !hasBoots;
    this.rightBareFootGroup.visible = !hasBoots;

    this.capeRoot.visible = view.hasCloak;
    this.woodenSwordGroup.visible = view.mainHandVisual === 'sword';
    this.quarterstaffGroup.visible = view.mainHandVisual === 'quarterstaff';
    this.maceGroup.visible = view.mainHandVisual === 'mace';
    this.greathammerGroup.visible = view.mainHandVisual === 'greathammer';
    this.daggerGroup.visible = view.mainHandVisual === 'dagger';
    this.bowGroup.visible = view.mainHandVisual === 'bow';
    this.wandGroup.visible = view.mainHandVisual === 'wand';
    this.mageStaffGroup.visible = view.mainHandVisual === 'staff';

    this.oakBucklerGroup.visible = view.offHandVisual === 'shield' || (view.hasShield && !view.offHandVisual);
    this.focusGroup.visible = view.offHandVisual === 'focus';
    this.quiverGroup.visible = view.offHandVisual === 'quiver';

    const desiredMainTier: WeaponTier = view.mainHandTier ?? 5;
    if (this.lastMainHandTier !== desiredMainTier) {
      this.lastMainHandTier = desiredMainTier;
      this.applyWeaponTierVisuals(desiredMainTier);
    }
    const desiredOffTier: WeaponTier = view.offHandTier ?? 5;
    if (this.lastOffHandTier !== desiredOffTier) {
      this.lastOffHandTier = desiredOffTier;
      this.applyOffHandTierVisuals(desiredOffTier);
    }

    if (this.focusGroup.visible) {
      this.focusOrbSpin.rotation.y = this.idleClock * 2.2;
      this.focusOrbSpin.rotation.x = Math.sin(this.idleClock * 1.6) * 0.35;
    }
    if (this.mageStaffGroup.visible) {
      this.mageStaffCrystal.rotation.y = this.idleClock * 2.6;
      this.mageStaffCrystal.position.y = 0.91 + Math.sin(this.idleClock * 3.2) * 0.016;
    }
    if (this.bowGroup.visible) {
      this.bowArrowMesh.visible = !view.isAttacking || view.attackProgress < 0.42;
    }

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

  public triggerHeroHurtFlinch(impactAngle: number, heavy: boolean): void {
    this.hurtFlinchDur = heavy ? 0.34 : 0.22;
    this.hurtFlinchTimer = this.hurtFlinchDur;
    this.hurtFlinchWorldAngle = impactAngle;
    this.hurtFlinchHeavy = heavy;
  }

  /**
   * Injects a physical impact recoil velocity impulse into the active weapon arm & torso springs.
   * Heavier weapons and critical hits produce a deeper tactile jolt with damped spring recovery.
   */
  public triggerHitRecoil(isCrit: boolean): void {
    if (!this.poseInitialized) return;
    const profile = WEAPON_SPRING_PROFILES[this.lastMainHandVisual];
    const mult = isCrit ? 1.45 : 1.0;
    const imp = profile.recoilImpulse * mult;

    if (this.lastIsUnarmedSwing && this.lastComboIndex === 0) {
      this.sp.lShX.velocity += imp * 0.72;
      this.sp.lElX.velocity -= imp * 0.95;
      this.sp.spineY.velocity += imp * 0.32;
    } else {
      const dir = this.lastComboIndex === 1 ? -1 : 1;
      this.sp.rShX.velocity += imp * 0.65;
      this.sp.rElX.velocity -= imp * 0.85;
      this.sp.rHdX.velocity -= imp * 1.15;
      this.sp.spineY.velocity -= dir * imp * 0.34;
      this.sp.spineX.velocity -= imp * 0.28;
    }
  }

  public dispose(): void {
    this.weaponRibbon.dispose();
  }

  public update(
    view: InterpolatedPlayerView,
    dt: number,
    torchMultiplier: number,
    onBloodDrip?: (x: number, y: number, z: number) => void
  ): void {
    this.idleClock += dt;
    this.lastMainHandVisual = view.mainHandVisual;
    this.lastComboIndex = view.comboIndex;
    this.lastIsUnarmedSwing = view.isUnarmedSwing;

    if (this.wasDeadPrevFrame && !view.isDead) {
      this.clearBloodStains();
    }
    this.wasDeadPrevFrame = view.isDead;
    this.tickBloodDripping(dt, onBloodDrip);
    this.syncAnthropometryAndPaperdoll(view);

    // Derive world velocity & acceleration for acceleration lean, turn banking, and upper/lower split
    if (!this.prevPosInitialized || dt <= 1e-4) {
      this.prevWorldX = view.position.x;
      this.prevWorldZ = view.position.z;
      this.velX = 0;
      this.velZ = 0;
      this.prevVelX = 0;
      this.prevVelZ = 0;
      this.prevPosInitialized = true;
    } else {
      const dx = view.position.x - this.prevWorldX;
      const dz = view.position.z - this.prevWorldZ;
      this.prevWorldX = view.position.x;
      this.prevWorldZ = view.position.z;
      // Guard against teleports / respawns
      if (dx * dx + dz * dz > 6.25) {
        this.velX = 0;
        this.velZ = 0;
        this.prevVelX = 0;
        this.prevVelZ = 0;
        this.leftFootLock.initialized = false;
        this.rightFootLock.initialized = false;
      } else {
        const safeDt = Math.max(dt, 1 / 120);
        const rawVx = clamp(dx / safeDt, -14, 14);
        const rawVz = clamp(dz / safeDt, -14, 14);
        this.prevVelX = this.velX;
        this.prevVelZ = this.velZ;
        this.velX = damp(this.velX, rawVx, 16, dt);
        this.velZ = damp(this.velZ, rawVz, 16, dt);
      }
    }

    this.root.position.set(view.position.x, view.groundY, view.position.z);
    this.root.rotation.y = view.facingAngle;
    this.updateSpatialFootIndicators(view);

    const angularDelta = wrapAngle(view.facingAngle - this.prevYaw);
    this.prevYaw = view.facingAngle;
    const rawTurnRate = dt > 1e-4 ? clamp(angularDelta / dt, -8, 8) : 0;
    this.smoothedTurnRate = damp(this.smoothedTurnRate, rawTurnRate, 10, dt);

    const safeDt = Math.max(dt, 1 / 120);
    const accelX = clamp((this.velX - this.prevVelX) / safeDt, -24, 24);
    const accelZ = clamp((this.velZ - this.prevVelZ) / safeDt, -24, 24);
    const fwdX = Math.sin(view.facingAngle);
    const fwdZ = Math.cos(view.facingAngle);
    const rightX = Math.cos(view.facingAngle);
    const rightZ = -Math.sin(view.facingAngle);
    const fwdAccel = accelX * fwdX + accelZ * fwdZ;
    const latAccel = accelX * rightX + accelZ * rightZ;

    let flinchPitch = 0;
    let flinchRoll = 0;
    if (this.hurtFlinchTimer > 0) {
      this.hurtFlinchTimer = Math.max(0, this.hurtFlinchTimer - dt);
      const u = this.hurtFlinchDur > 0 ? this.hurtFlinchTimer / this.hurtFlinchDur : 0;
      const rel = wrapAngle(this.hurtFlinchWorldAngle - view.facingAngle);
      const amp = (this.hurtFlinchHeavy ? 0.38 : 0.22) * u * u;
      flinchPitch = Math.cos(rel) * amp;
      flinchRoll = -Math.sin(rel) * amp * 0.9;
    }
    const targetAccelPitch = clamp(fwdAccel * 0.011, -0.095, 0.135) + flinchPitch;
    const targetBankRoll = clamp(-this.smoothedTurnRate * 0.028 - latAccel * 0.008, -0.145, 0.145) + flinchRoll;
    const speed = Math.hypot(this.velX, this.velZ);
    let targetSplitYaw = 0;
    if (speed > 0.35 && !view.isDodging) {
      const moveAngle = Math.atan2(this.velX, this.velZ);
      const speedWeight = clamp((speed - 0.35) / 2.2, 0, 1);
      targetSplitYaw = clamp(wrapAngle(moveAngle - view.facingAngle), -0.68, 0.68) * speedWeight;
    }

    const accelPitch = stepSpring(this.accelPitchSpring, targetAccelPitch, 95, 13, dt);
    const bankRoll = stepSpring(this.bankRollSpring, targetBankRoll, 110, 14, dt);
    const splitYaw = stepAngleSpring(this.splitYawSpring, targetSplitYaw, 125, 15, dt);

    this.heroLight.intensity = 1.65 * torchMultiplier;
    this.heroLight.color.set('#d8d0c4');

    this.tumblePivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0, 0);
    this.pelvis.rotation.set(0, 0, 0);
    this.spine.scale.set(1, 1, 1);
    this.leftElbow.rotation.set(0, 0, 0);
    this.leftHandSocket.rotation.set(0, 0, 0);
    this.rightElbow.rotation.set(0, 0, 0);
    this.rightHandSocket.rotation.set(0, 0, 0);
    this.leftAnkle.rotation.set(0, 0, 0);
    this.rightAnkle.rotation.set(0, 0, 0);
    this.stunHaloGroup.visible = false;

    // === STATE 0: HERO DEATH ARTICULATED FREE-BODY RAGDOLL (ONLY ON DEATH, ZERO FLOOR CLIPPING!) ===
    if (view.isDead) {
      this.poseInitialized = false;
      this.leftFootLock.initialized = false;
      this.rightFootLock.initialized = false;
      this.weaponRibbon.breakStroke();
      this.weaponRibbon.update(dt);
      if (!this.ragdoll.active) {
        const relAngle = view.deathImpactAngle - view.facingAngle;
        const uniqueSeed =
          view.position.x * 19.3 +
          view.position.z * 7.1 +
          (typeof performance !== 'undefined' ? performance.now() * 0.013 : this.idleClock * 83);
        this.ragdoll.trigger(
          Math.sin(relAngle),
          Math.cos(relAngle),
          4.2,
          uniqueSeed,
          0.9,
          {
            spine: { rx: this.spine.rotation.x, rz: this.spine.rotation.z },
            head: { rx: this.headPivot.rotation.x, rz: this.headPivot.rotation.z },
            armL: { rx: this.leftShoulder.rotation.x, rz: this.leftShoulder.rotation.z },
            elbowL: { rx: this.leftElbow.rotation.x, rz: this.leftElbow.rotation.z },
            armR: { rx: this.rightShoulder.rotation.x, rz: this.rightShoulder.rotation.z },
            elbowR: { rx: this.rightElbow.rotation.x, rz: this.rightElbow.rotation.z },
            legL: { rx: this.leftHip.rotation.x, rz: this.leftHip.rotation.z },
            kneeL: { rx: this.leftKnee.rotation.x, rz: this.leftKnee.rotation.z },
            legR: { rx: this.rightHip.rotation.x, rz: this.rightHip.rotation.z },
            kneeR: { rx: this.rightKnee.rotation.x, rz: this.rightKnee.rotation.z },
          }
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

      // Guarantee NO hand, elbow, head, or foot clips below y = 0!
      enforceRagdollAboveGround(
        this.root,
        this.tumblePivot,
        this.modelScaleGroup.scale.y,
        this.ragdollMarkers,
        this.ragdollArms,
        0.04
      );
      this.contactShadow.scale.set(1.45, 1.45, 1);
      return;
    }

    if (this.ragdoll.active) {
      this.ragdoll.reset();
    }

    // === STATE 0B: SPRINT KNOCKDOWN (4.0s FIXED HAND-CRAFTED 3-PHASE ANIMATION: FALL -> DAZED -> GET UP) ===
    if (view.isKnockedDown) {
      this.poseInitialized = false;
      this.leftFootLock.initialized = false;
      this.rightFootLock.initialized = false;
      this.weaponRibbon.breakStroke();
      this.weaponRibbon.update(dt);
      const p = view.knockdownProgress;
      this.stunHaloGroup.visible = p < 0.88;
      this.stunHaloGroup.rotation.y = this.idleClock * 5.2;

      if (p < 0.14) {
        // Phase 1 (0..0.56s): Crisp backward whip-fall onto flagstones with ground bounce
        const t = p / 0.14;
        const ease = 1 - Math.pow(1 - t, 3);
        const bounce = t > 0.7 ? Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.12 : 0;
        this.tumblePivot.position.set(0, 0.905 - ease * 0.635 + bounce, -ease * 0.26);
        this.tumblePivot.rotation.set(-ease * Math.PI * 0.48, 0, ease * 0.1);
        this.spine.rotation.set(-0.22 * (1 - t) + 0.08 * ease, 0, 0);
        this.headPivot.rotation.set(0.42 * ease, 0, 0.12 * ease);
        this.leftShoulder.rotation.set(-0.35 * ease, 0, 1.05 * ease);
        this.rightShoulder.rotation.set(-0.28 * ease, 0, -1.12 * ease);
        this.leftElbow.rotation.x = -0.58 * ease;
        this.rightElbow.rotation.x = -0.64 * ease;
        this.leftHip.rotation.set(-0.6 * Math.sin(t * Math.PI), 0, 0.18 * ease);
        this.rightHip.rotation.set(-0.42 * Math.sin(t * Math.PI), 0, -0.2 * ease);
        this.leftKnee.rotation.x = 0.52 * ease;
        this.rightKnee.rotation.x = 0.36 * ease;
      } else if (p < 0.72) {
        // Phase 2 (0.56..2.88s): Lying dazed on back, heavy panting & groggy head sway
        const pant = Math.sin(this.idleClock * 5.8);
        const grog = Math.sin(this.idleClock * 2.3);
        this.tumblePivot.position.set(0, 0.27 + pant * 0.012, -0.26);
        this.tumblePivot.rotation.set(-Math.PI * 0.48, 0, 0.1);
        this.spine.rotation.set(0.08 + pant * 0.035, 0, 0);
        this.headPivot.rotation.set(0.36, grog * 0.38, 0.12);
        this.leftShoulder.rotation.set(-0.32 + pant * 0.04, 0, 1.08);
        this.rightShoulder.rotation.set(-0.26 - pant * 0.04, 0, -1.14);
        this.leftElbow.rotation.x = -0.58;
        this.rightElbow.rotation.x = -0.64;
        this.leftHip.rotation.set(-0.18, 0, 0.2);
        this.rightHip.rotation.set(-0.3, 0, -0.2);
        this.leftKnee.rotation.x = 0.62;
        this.rightKnee.rotation.x = 0.42;
      } else {
        // Phase 3 (2.88..4.00s): Plant right palm -> push up to one knee -> rise cleanly upright
        const t = (p - 0.72) / 0.28;
        const smooth = t * t * (3 - 2 * t);
        const kneelArc = Math.sin(t * Math.PI);
        this.tumblePivot.position.set(0, 0.27 + smooth * 0.635, -0.26 * (1 - smooth));
        this.tumblePivot.rotation.set(-Math.PI * 0.48 * (1 - smooth), 0, 0.1 * (1 - smooth));
        this.spine.rotation.set(0.08 * (1 - smooth) + 0.44 * kneelArc, 0, 0);
        this.headPivot.rotation.set(0.36 * (1 - smooth) - 0.2 * kneelArc, 0, 0);
        this.rightShoulder.rotation.set(-1.08 * kneelArc, 0, -1.14 * (1 - smooth) - 0.11 * smooth);
        this.rightElbow.rotation.x = -0.45 * kneelArc - 0.26 * smooth;
        this.leftShoulder.rotation.set(-0.52 * kneelArc, 0, 1.08 * (1 - smooth) + 0.11 * smooth);
        this.leftElbow.rotation.x = -0.35 * kneelArc - 0.22 * smooth;
        this.leftHip.rotation.set(-0.92 * kneelArc, 0, 0.1 * (1 - smooth));
        this.leftKnee.rotation.x = 1.24 * kneelArc;
        this.rightHip.rotation.set(-0.35 * kneelArc, 0, -0.1 * (1 - smooth));
        this.rightKnee.rotation.x = 0.64 * kneelArc;
        if (t > 0.35) {
          this.clampFeetToGround();
        }
      }

      this.capeRoot.rotation.set(0.25, 0, 0);
      this.contactShadow.scale.set(1.35, 1.35, 1);
      return;
    }

    // === STATE A: TACTICAL SHOULDER DODGE ROLL (3-phase: Crouch Dive -> Ground Shoulder Roll -> One-Knee Recovery) ===
    if (view.isDodging) {
      this.leftFootLock.initialized = false;
      this.rightFootLock.initialized = false;
      this.weaponRibbon.breakStroke();
      this.weaponRibbon.update(dt);
      const p = clamp(view.dodgeProgress, 0, 1);

      if (p < 0.2) {
        // Phase 1 (0..0.20): Explosive crouch-dive launching onto right shoulder
        const k = p / 0.2;
        const ease = k * k * (3 - 2 * k);
        this.tumblePivot.position.set(0, 0.905 - ease * 0.42, ease * 0.14);
        this.tumblePivot.rotation.set(ease * 0.85, -ease * 0.3, ease * 0.34);
        this.spine.rotation.set(0.55 * ease, -0.25 * ease, 0.18 * ease);
        this.headPivot.rotation.set(0.42 * ease, 0.25 * ease, -0.18 * ease);

        this.leftHip.rotation.set(-0.95 * ease, 0, 0.08 * ease);
        this.leftKnee.rotation.x = 1.25 * ease;
        this.leftAnkle.rotation.x = -0.25 * ease;
        this.rightHip.rotation.set(-0.45 * ease, 0, -0.08 * ease);
        this.rightKnee.rotation.x = 0.92 * ease;
        this.rightAnkle.rotation.x = 0.32 * ease;

        this.rightShoulder.rotation.set(-1.35 * ease, 0.28 * ease, -0.35 * ease);
        this.rightElbow.rotation.x = -1.25 * ease;
        this.leftShoulder.rotation.set(-0.78 * ease, -0.18 * ease, 0.32 * ease);
        this.leftElbow.rotation.x = -1.05 * ease;
        this.contactShadow.scale.setScalar(1.0 + 0.14 * ease);
      } else if (p < 0.74) {
        // Phase 2 (0.20..0.74): Compact grounded diagonal shoulder roll across flagstones
        const k = (p - 0.2) / 0.54;
        const rollEase = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) * 0.5;
        const tuck = Math.sin(k * Math.PI);
        const rollAngle = 0.85 + rollEase * (Math.PI * 2 - 1.12);

        this.tumblePivot.position.set(0, 0.485 - tuck * 0.045, 0.14 * (1 - k * 2));
        this.tumblePivot.rotation.set(
          rollAngle,
          -0.3 * Math.cos(k * Math.PI),
          0.34 * Math.sin(k * Math.PI)
        );
        this.spine.rotation.set(0.68 + 0.18 * tuck, 0, 0.14 * tuck);
        this.headPivot.rotation.set(0.58 * (0.7 + 0.3 * tuck), 0, -0.15 * tuck);

        this.leftHip.rotation.set(-1.42 - 0.2 * tuck, 0, 0.12);
        this.rightHip.rotation.set(-1.32 - 0.2 * tuck, 0, -0.12);
        this.leftKnee.rotation.x = 1.82 + 0.22 * tuck;
        this.rightKnee.rotation.x = 1.72 + 0.22 * tuck;
        this.leftAnkle.rotation.x = 0.28;
        this.rightAnkle.rotation.x = 0.28;

        this.rightShoulder.rotation.set(-1.48, 0.32, -0.32);
        this.rightElbow.rotation.x = -1.52;
        this.leftShoulder.rotation.set(-1.28, -0.26, 0.34);
        this.leftElbow.rotation.x = -1.48;
        this.contactShadow.scale.setScalar(1.18);
      } else {
        // Phase 3 (0.74..1.00): Springy one-knee landing -> crisp upright recovery into combat guard
        const k = (p - 0.74) / 0.26;
        const smooth = k * k * k * (k * (k * 6 - 15) + 10);
        const inv = 1 - smooth;

        this.tumblePivot.position.set(0, 0.485 + smooth * 0.42, -0.14 * inv);
        this.tumblePivot.rotation.set(-0.27 * inv, 0.18 * inv, 0.12 * inv);
        this.spine.rotation.set(0.52 * inv + 0.04 * smooth, -0.12 * inv, 0);
        this.headPivot.rotation.set(-0.18 * inv, 0, 0);

        this.leftHip.rotation.set(-1.12 * inv, 0, 0.06 * inv);
        this.leftKnee.rotation.x = 1.42 * inv + 0.08 * smooth;
        this.leftAnkle.rotation.x = -0.28 * inv;
        this.rightHip.rotation.set(0.32 * inv, 0, -0.06 * inv);
        this.rightKnee.rotation.x = 0.96 * inv + 0.08 * smooth;
        this.rightAnkle.rotation.x = 0.22 * inv;

        this.rightShoulder.rotation.set(-0.62 * inv, 0, -0.18 * inv - 0.08 * smooth);
        this.rightElbow.rotation.x = -0.78 * inv - 0.16 * smooth;
        this.leftShoulder.rotation.set(-0.48 * inv, 0, 0.18 * inv + 0.08 * smooth);
        this.leftElbow.rotation.x = -0.68 * inv - 0.14 * smooth;
        this.contactShadow.scale.setScalar(1.0 + 0.16 * inv);
        this.clampFeetToGround();
      }

      this.capeRoot.rotation.set(0.72, 0, 0);
      this.capeMid.rotation.set(0.4, 0, 0);
      this.capeTip.rotation.set(0.25, 0, 0);
      this.poseInitialized = false;
      return;
    }

    const run = clamp(view.strideBlend, 0, 1.15);
    const runClamped = clamp(run, 0, 1);
    this.smoothedStride = this.poseInitialized
      ? damp(this.smoothedStride, runClamped, 11, dt)
      : runClamped;
    const sRun = this.smoothedStride;
    const phase = view.gaitPhase;
    const isLevaMonkUnarmed =
      view.appearanceId === 'leva_junior' && view.mainHandVisual === 'none' && !view.hasShield;

    // === BASE IDLE BREATHING + WASD LOCOMOTION ===
    const breathWave = Math.sin(this.idleClock * 2.25);
    const idleSway = Math.sin(this.idleClock * 1.15) * (1 - sRun);
    const runBounce = (Math.abs(Math.sin(phase)) * 0.062 - 0.015) * sRun;

    this.tumblePivot.position.set(0, 0.905 + runBounce, 0);
    this.pelvis.position.x = Math.sin(phase) * 0.024 * sRun;
    this.pelvis.rotation.x = accelPitch * 0.35;
    this.pelvis.rotation.y = Math.sin(phase) * 0.13 * sRun + idleSway * 0.025 + splitYaw * 0.5;
    this.pelvis.rotation.z = bankRoll * 0.55 + Math.sin(phase) * 0.032 * sRun + idleSway * 0.012;

    const chestExpand = 1 + breathWave * 0.024 * (1 - sRun);
    const sprintLean = view.isSprinting ? 0.31 : 0.21;
    this.spine.scale.set(chestExpand, 1 + breathWave * 0.014 * (1 - sRun), chestExpand);
    this.spine.rotation.x =
      0.025 * (1 - sRun) + sprintLean * sRun - breathWave * 0.018 * (1 - sRun) + accelPitch * 0.85;
    this.spine.rotation.y = -Math.sin(phase) * 0.22 * sRun - idleSway * 0.02 - splitYaw * 0.42;
    this.spine.rotation.z = bankRoll * 0.95 - Math.sin(phase) * 0.025 * sRun;

    this.headPivot.rotation.x = -this.spine.rotation.x * 0.5 + breathWave * 0.02 * (1 - sRun);
    this.headPivot.rotation.y =
      Math.sin(this.idleClock * 0.85) * 0.05 * (1 - sRun) - this.spine.rotation.y * 0.65 - splitYaw * 0.12;
    this.headPivot.rotation.z = -bankRoll * 0.32;

    const strideAmp = (view.isSprinting ? 0.82 : 0.7) * sRun;
    const leftSwing = Math.sin(phase);
    const rightSwing = Math.sin(phase + Math.PI);
    this.leftHip.rotation.set(-leftSwing * strideAmp, 0, 0);
    this.rightHip.rotation.set(-rightSwing * strideAmp, 0, 0);

    const leftLift = Math.max(0, Math.cos(phase)) * sRun;
    const rightLift = Math.max(0, Math.cos(phase + Math.PI)) * sRun;
    this.leftKnee.rotation.x = leftLift * 0.94 + 0.08 * sRun;
    this.rightKnee.rotation.x = rightLift * 0.94 + 0.08 * sRun;

    // Natural relaxed idle arms (hanging cleanly down at sides) & smooth running arms
    const armAmp = (view.isSprinting ? 0.78 : 0.54) * sRun;
    const idleArmBreath = (breathWave * 0.018 + 0.015) * (1 - sRun);
    const baseRunElbow = view.isSprinting ? -0.58 : -0.38;
    const fwdElbowExtra = view.isSprinting ? 0.36 : 0.34;

    if (isLevaMonkUnarmed && sRun < 0.15) {
      const monkBlend = 1 - sRun / 0.15;
      this.leftShoulder.rotation.set(-0.34 * monkBlend, 0.18 * monkBlend, 0.14 + idleArmBreath);
      this.leftElbow.rotation.x = -0.92 * monkBlend - 0.14 * (1 - monkBlend);
      this.rightShoulder.rotation.set(-0.26 * monkBlend, -0.18 * monkBlend, -0.14 - idleArmBreath);
      this.rightElbow.rotation.x = -0.86 * monkBlend - 0.14 * (1 - monkBlend);
    } else {
      const leftFwd = Math.max(0, -rightSwing);
      const rightFwd = Math.max(0, -leftSwing);

      this.leftShoulder.rotation.set(
        rightSwing * armAmp - (view.isSprinting ? 0.1 : 0.05) * sRun,
        -0.06 * leftFwd * sRun,
        0.07 + idleArmBreath + 0.03 * sRun
      );
      this.leftElbow.rotation.x =
        -0.12 * (1 - sRun) + (baseRunElbow - leftFwd * fwdElbowExtra) * sRun;

      this.rightShoulder.rotation.set(
        leftSwing * armAmp - (view.isSprinting ? 0.1 : 0.05) * sRun,
        0.06 * rightFwd * sRun,
        -0.07 - idleArmBreath - 0.03 * sRun
      );
      this.rightElbow.rotation.x =
        -0.14 * (1 - sRun) + (baseRunElbow - rightFwd * fwdElbowExtra) * sRun;
    }

    // Reset bow arrow & string grip draw offsets each frame
    this.bowArrowMesh.position.set(0, 0, 0);
    this.bowStringGrip.position.set(0.025, 0.02, -0.18);

    const isTwoHandedGripWeapon =
      view.mainHandVisual === 'greathammer' ||
      view.mainHandVisual === 'quarterstaff' ||
      view.mainHandVisual === 'staff' ||
      view.mainHandVisual === 'bow';

    // === STATE B: RANDOM IDLE FIDGETS (unarmed & 1H stances) ===
    if (!view.isAttacking && !isTwoHandedGripWeapon && sRun < 0.08 && view.activeFidget !== 'none') {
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

    let deferredIkSide: 'left' | 'right' | null = null;
    let deferredIkTarget: THREE.Object3D | null = null;
    let deferredTwoHandReq: {
      comboIndex: number;
      coil: number;
      ext: number;
      leftGripObj: THREE.Object3D;
      leftGripOffset: number;
    } | null = null;
    let deferredTwoHandCarry: {
      leftGripObj: THREE.Object3D;
      leftGripOffset: number;
    } | null = null;

    if (!view.isAttacking) {
      const carryBob = Math.sin(phase) * 0.18 * sRun;
      const runTilt = sRun * (view.isSprinting ? 0.2 : 0.12);
      if (view.mainHandVisual === 'bow') {
        // Torso-clear Hunter Ready Stance: slight archer side-turn so bow sits forward-left (z ~ 0.40)
        // and right hand reaches to string cleanly IN FRONT of the chest without clipping!
        const bowIdleTurn = -0.26 * (1 - sRun * 0.55);
        this.spine.rotation.y += bowIdleTurn;
        this.headPivot.rotation.y -= bowIdleTurn * 0.85;
        this.leftShoulder.rotation.set(-0.88 - runTilt * 0.3 + carryBob * 0.75, 0.22, 0.14);
        this.leftElbow.rotation.x = -0.52 - runTilt * 0.35;
        this.leftHandSocket.rotation.set(0.95, 0.08, -0.22);
        // When sprinting with bow, let right arm pump freely like a runner instead of gluing across chest
        if (sRun < 0.55) {
          deferredIkSide = 'right';
          deferredIkTarget = this.bowStringGrip;
        }
      } else if (view.mainHandVisual === 'greathammer') {
        // Anatomical Weapon-Driven 2H Carry: right hand high-right (-X), left hand low-left (+X) — ZERO arm cross!
        deferredTwoHandCarry = { leftGripObj: this.greathammerLeftGrip, leftGripOffset: 0.3 };
      } else if (view.mainHandVisual === 'quarterstaff') {
        deferredTwoHandCarry = { leftGripObj: this.quarterstaffLeftGrip, leftGripOffset: 0.32 };
      } else if (view.mainHandVisual === 'staff') {
        deferredTwoHandCarry = { leftGripObj: this.mageStaffLeftGrip, leftGripOffset: 0.28 };
      } else if (view.mainHandVisual === 'wand') {
        const carryWeight = 1 - sRun * 0.65;
        this.rightElbow.rotation.x -= 0.18 * carryWeight;
        this.rightHandSocket.rotation.set(-0.34 * carryWeight, 0, 0.08 * carryWeight);
      }
    }

    // === STATE C: UNIVERSAL 3-HIT KINETIC LMB & ACTIVE SKILL ANIMATIONS ===
    if (view.isAttacking) {
      const ikReq = this.applyUniversalAttackPose(view, sRun);
      if (ikReq) {
        if (ikReq.mode === 'two_handed_weapon') {
          deferredTwoHandReq = ikReq;
          deferredTwoHandCarry = null;
          deferredIkSide = null;
          deferredIkTarget = null;
        } else {
          deferredTwoHandCarry = null;
          deferredIkSide = ikReq.side;
          deferredIkTarget = ikReq.target;
        }
      }
    }

    // 2nd-Order Damped Spring Solver with weapon weight profiles & hierarchical chain lag
    this.applySpringPose(dt, view, sRun);

    // Solve Weapon-Driven 2H IK (attack OR carry) OR single off-hand 2-bone IK
    if (deferredTwoHandReq) {
      const pose = evaluateTwoHandedWeaponPose(
        deferredTwoHandReq.comboIndex,
        deferredTwoHandReq.coil,
        deferredTwoHandReq.ext,
        deferredTwoHandReq.leftGripOffset,
        this.twoHandPose
      );
      this.applyTwoHandedWeaponPoseIK(pose, deferredTwoHandReq.leftGripObj);
    } else if (deferredTwoHandCarry) {
      const pose = evaluateTwoHandedCarryPose(
        phase,
        sRun,
        view.isSprinting,
        deferredTwoHandCarry.leftGripOffset,
        this.twoHandPose
      );
      this.applyTwoHandedWeaponPoseIK(pose, deferredTwoHandCarry.leftGripObj);
    } else if (deferredIkSide && deferredIkTarget) {
      this.solveTwoBoneArmIK(deferredIkSide, deferredIkTarget);
    }

    // Universal post-animation Torso Anti-Clipping pass during attacks, 2H stances, and running.
    // Skipped during calm idle & fidgets so hanging arms stay relaxed at sides with zero fidget jitter!
    if (view.isAttacking || isTwoHandedGripWeapon || sRun >= 0.08) {
      this.enforceArmTorsoClearance();
    }

    // Analytical 2-Bone Leg IK + World-Space Foot Locking + Heel-to-Toe Ankle Roll
    this.solveFootLockingAndLegIK(view, dt, sRun);

    // === SECONDARY SPRING PHYSICS: 3-CHAIN CLOAK ===
    const spineVelY = this.sp.spineY.velocity;
    const capeWave =
      Math.sin(phase * 2 - 0.6) * 0.085 * sRun + Math.sin(this.idleClock * 1.7) * 0.024;
    const targetCapeRootX = 0.09 + sRun * 0.56 + Math.max(0, accelPitch) * 0.85 + capeWave * 0.5;
    const targetCapeRootZ = clamp(
      -this.smoothedTurnRate * 0.068 - spineVelY * 0.045,
      -0.38,
      0.38
    );
    const targetCapeMidX =
      0.05 +
      Math.max(0, this.capeRootXSpring.value - 0.09) * 0.52 +
      Math.sin(phase * 2 - 1.3) * 0.13 * sRun;
    const targetCapeTipX =
      0.04 +
      Math.max(0, this.capeMidXSpring.value - 0.05) * 0.45 +
      Math.sin(phase * 2 - 2.0) * 0.16 * sRun;

    this.capeRoot.rotation.x = stepSpring(this.capeRootXSpring, targetCapeRootX, 78, 8.2, dt);
    this.capeRoot.rotation.z = stepSpring(this.capeRootZSpring, targetCapeRootZ, 68, 7.6, dt);
    this.capeMid.rotation.x = stepSpring(this.capeMidXSpring, targetCapeMidX, 56, 6.4, dt);
    this.capeTip.rotation.x = stepSpring(this.capeTipXSpring, targetCapeTipX, 42, 5.2, dt);

    // Update world-space dynamic weapon ribbon trail from actual weapon hilt/tip world positions
    this.updateWeaponRibbonTrail(view, dt);

    this.contactShadow.scale.setScalar((isLevaMonkUnarmed ? 0.9 : 1) - Math.abs(runBounce) * 1.4);
    this.clampFeetToGround();
  }

  /**
   * Full-body 4-stage martial kinetic attack curves:
   * - Smoothstep anticipation / Wind-up coil (0..0.30)
   * - Explosive quintic whip across Hit Frame 0.40 (0.30..0.46)
   * - Living inertial follow-through overswing & recoil (0.46..0.64)
   * - Quintic smootherstep weighted recovery to guard (0.64..1.00)
   */
  private applyUniversalAttackPose(
    view: InterpolatedPlayerView,
    runClamped: number
  ):
    | { mode: 'offhand_ik'; side: 'left' | 'right'; target: THREE.Object3D }
    | {
        mode: 'two_handed_weapon';
        comboIndex: number;
        coil: number;
        ext: number;
        leftGripObj: THREE.Object3D;
        leftGripOffset: number;
      }
    | null {
    const t = view.attackProgress;
    const pat = view.activeSkillPattern;

    // Non-linear 4-stage kinetic curves preserving exact Hit Frame (~0.40)
    const curves = evaluateCombatPhaseCurves(t, this.combatCurvesOut);
    const coil = curves.coil;
    const ext = curves.ext;
    const env = curves.env;

    this.activeTrailColorHex = '#ffdf9e';
    this.activeTrailLifetime = 0.15;

    // Special Active Skill Spin / Nova poses
    if (pat === 'frost_whirl' || pat === 'qi_nova' || pat === 'seven_strikes') {
      const spinAngle = t * Math.PI * 2;
      this.pelvis.rotation.y += spinAngle;
      this.spine.rotation.x += 0.22 * env;
      const twoHandGrip = this.getTwoHandedLeftGrip(view.mainHandVisual);
      this.activeTrailColorHex = pat === 'frost_whirl' ? '#63e6be' : '#7ee8ff';
      this.activeTrailLifetime = 0.22;
      if (twoHandGrip) {
        // Two-handed sweeping helicopter whirl held cleanly in front of chest
        this.rightShoulder.rotation.set(-1.18 * env - 0.38, 0.14, -0.14);
        this.rightElbow.rotation.x = -0.52;
        this.rightHandSocket.rotation.set(0.28, 0, 0.88);
        return { mode: 'offhand_ik', side: 'left', target: twoHandGrip };
      }
      this.leftShoulder.rotation.set(-1.35 * env, 0.3, 0.65 * env);
      this.rightShoulder.rotation.set(-1.35 * env, -0.3, -0.65 * env);
      this.leftElbow.rotation.x = -0.2;
      this.rightElbow.rotation.x = -0.2;
      return null;
    }

    // Grounded martial stance split & knee weight absorption on impact
    if (runClamped < 0.28) {
      const stance = (1 - runClamped / 0.28) * Math.max(coil * 0.5, Math.min(1.1, ext));
      const impactDip = t >= 0.38 && t <= 0.66 ? Math.sin(((t - 0.38) / 0.28) * Math.PI) * 0.12 : 0;
      this.leftHip.rotation.x = -0.34 * stance - impactDip * 0.4;
      this.leftKnee.rotation.x = 0.46 * stance + impactDip;
      this.rightHip.rotation.x = 0.28 * stance;
      this.rightKnee.rotation.x = 0.22 * stance + impactDip * 0.6;
    }

    if (view.isUnarmedSwing || pat === 'dash_palm') {
      // === UNIVERSAL 3-HIT MARTIAL / FIST COMBO (Snappy Jab -> Heavy Right Cross -> Haymaker Palm Hook) ===
      const hitIdx = pat === 'dash_palm' ? 2 : view.comboIndex;
      const active = Math.max(coil, Math.min(1, ext));

      if (hitIdx === 0) {
        this.pelvis.rotation.y = 0.22 * coil - 0.34 * ext;
        this.spine.rotation.y = 0.34 * coil - 0.58 * ext;
        this.spine.rotation.x += 0.22 * ext - 0.06 * coil;
        this.headPivot.rotation.y = 0.48 * ext - 0.2 * coil;

        this.leftShoulder.rotation.set(0.32 * coil - 1.68 * ext, -0.18 * ext, 0.14);
        this.leftElbow.rotation.x = -1.65 * coil - 0.05 * ext - 0.22 * (1 - active);

        this.rightShoulder.rotation.set(-0.75 * active, -0.28 * active, -0.22);
        this.rightElbow.rotation.x = -1.55 * active;
      } else if (hitIdx === 1) {
        this.pelvis.rotation.y = -0.28 * coil + 0.4 * ext;
        this.spine.rotation.y = -0.48 * coil + 0.72 * ext;
        this.spine.rotation.x += 0.28 * ext - 0.08 * coil;
        this.headPivot.rotation.y = -0.58 * ext + 0.26 * coil;

        this.rightShoulder.rotation.set(0.52 * coil - 1.72 * ext, 0.22 * ext, -0.14);
        this.rightElbow.rotation.x = -1.72 * coil - 0.04 * ext - 0.26 * (1 - active);

        this.leftShoulder.rotation.set(-0.78 * active, 0.28 * active, 0.24);
        this.leftElbow.rotation.x = -1.55 * active;
      } else {
        this.pelvis.rotation.y = -0.42 * coil + 0.48 * ext;
        this.spine.rotation.y = -0.78 * coil + 0.88 * ext;
        this.spine.rotation.x += 0.26 * ext - 0.08 * coil;
        this.headPivot.rotation.y = -0.65 * ext + 0.42 * coil;

        this.rightShoulder.rotation.set(
          -1.15 * coil - 1.48 * ext,
          0,
          -0.88 * coil + 0.62 * ext
        );
        this.rightElbow.rotation.x = -0.65 * coil - 0.38 * ext;
        this.leftShoulder.rotation.set(-0.72 * active, 0.25 * active, 0.36 * active);
        this.leftElbow.rotation.x = -1.25 * active;
      }

      this.activeTrailColorHex =
        pat === 'thunder_cone' ? '#f6e05e' : pat === 'dash_palm' ? '#68d391' : '#bee3f8';
      this.activeTrailLifetime = hitIdx === 2 ? 0.16 : 0.12;
      return null;
    }

    // === BOW DRAW & RELEASE ANIMATION (True 2-Handed Archer Form) ===
    if (view.mainHandVisual === 'bow' && pat === 'basic_combo') {
      const draw = t < 0.42 ? Math.sin((t / 0.42) * Math.PI * 0.5) : Math.max(0, 1 - (t - 0.42) / 0.25);
      const release = t >= 0.42 ? Math.sin(Math.min(1, (t - 0.42) / 0.58) * Math.PI) : 0;
      this.pelvis.rotation.y = -0.35 * draw;
      this.spine.rotation.y = -0.58 * draw - 0.18 * release;
      this.headPivot.rotation.y = 0.52 * draw + 0.14 * release;
      this.leftShoulder.rotation.set(-1.54, 0.24 * draw, 0.08);
      this.leftElbow.rotation.x = -0.14;
      this.leftHandSocket.rotation.set(1.42, 0, 0);
      this.bowArrowMesh.position.z = -0.24 * draw;
      this.bowStringGrip.position.set(0.025, 0.02, -0.18 - 0.24 * draw);
      if (t < 0.44) {
        return { mode: 'offhand_ik', side: 'right', target: this.bowStringGrip };
      }
      this.rightShoulder.rotation.set(-0.98 * release - 0.45 * (1 - release), -0.32 * release, -0.42 * release);
      this.rightElbow.rotation.x = -0.82 * release - 0.65 * (1 - release);
      return null;
    }

    // === 2H MAGE STAFF TWO-HANDED ARCANE CHANNEL & THRUST CAST ===
    if (view.mainHandVisual === 'staff' && pat === 'basic_combo') {
      this.pelvis.rotation.y = -0.24 * coil + 0.28 * ext;
      this.spine.rotation.y = -0.42 * coil + 0.48 * ext;
      this.spine.rotation.x += -0.1 * coil + 0.18 * ext;
      this.headPivot.rotation.y = 0.3 * coil - 0.34 * ext;
      // Forward orbital arc strictly clear of chest while channeling & thrusting with both hands
      this.rightShoulder.rotation.set(-0.92 * coil - 1.32 * ext - 0.34, 0.12, -0.12);
      this.rightElbow.rotation.x = -0.95 * coil - 0.26 * ext - 0.22;
      this.rightHandSocket.rotation.set(-0.56 * coil + 0.26 * ext, 0, 0.56 * coil + 0.34 * ext);
      this.activeTrailColorHex = '#7dd3fc';
      this.activeTrailLifetime = 0.17;
      return { mode: 'offhand_ik', side: 'left', target: this.mageStaffLeftGrip };
    }

    // === 1H WAND ARCANE BOLT CAST ANIMATION (Right Wand + Left Focus) ===
    if (view.mainHandVisual === 'wand' && pat === 'basic_combo') {
      this.pelvis.rotation.y = -0.22 * coil + 0.28 * ext;
      this.spine.rotation.y = -0.38 * coil + 0.5 * ext;
      this.spine.rotation.x += -0.08 * coil + 0.16 * ext;
      this.headPivot.rotation.y = 0.28 * coil - 0.36 * ext;
      this.rightShoulder.rotation.set(-1.95 * coil - 1.48 * ext, 0.12 * ext, -0.32 * coil + 0.12 * ext);
      this.rightElbow.rotation.x = -0.78 * coil - 0.08 * ext;
      this.rightHandSocket.rotation.set(-0.28 * coil + 0.52 * ext, 0, 0);
      this.leftShoulder.rotation.set(-0.85 * Math.max(coil, Math.min(1, ext)), 0.18, 0.28);
      this.leftElbow.rotation.x = -0.95 * Math.max(coil, Math.min(1, ext));
      this.activeTrailColorHex = '#7dd3fc';
      this.activeTrailLifetime = 0.14;
      return null;
    }

    // === WEAPON-DRIVEN TWO-HANDED 3-HIT MELEE COMBO (Forward-Driving Arc + Both-Hands 2-Bone IK!) ===
    const twoHandGrip = this.getTwoHandedLeftGrip(view.mainHandVisual);
    if (twoHandGrip) {
      const wHit = view.comboIndex;
      const isHammer = view.mainHandVisual === 'greathammer';
      const leftGripOffset =
        view.mainHandVisual === 'quarterstaff' ? 0.32 : view.mainHandVisual === 'staff' ? 0.28 : 0.3;

      if (wHit === 0) {
        // Hit 1: Heavy Diagonal Cleave (Windup right -> explosive twist left-forward!)
        this.pelvis.rotation.y = -0.34 * coil + 0.38 * ext;
        this.spine.rotation.y = -0.58 * coil + 0.66 * ext;
        this.spine.rotation.x += -0.14 * coil + 0.26 * ext;
        this.headPivot.rotation.y = 0.38 * coil - 0.48 * ext;
        this.activeTrailColorHex =
          pat === 'thunder_cone' ? '#f6e05e' : isHammer ? '#ffd080' : '#ffdf9e';
        this.activeTrailLifetime = isHammer ? 0.21 : 0.18;
      } else if (wHit === 1) {
        // Hit 2: Sweeping Reverse Backhand Cleave (Coil left -> whip wide forward-right!)
        this.pelvis.rotation.y = 0.34 * coil - 0.36 * ext;
        this.spine.rotation.y = 0.62 * coil - 0.64 * ext;
        this.spine.rotation.x += 0.12 * coil + 0.14 * ext;
        this.headPivot.rotation.y = -0.4 * coil + 0.44 * ext;
        this.activeTrailColorHex =
          pat === 'thunder_cone' ? '#f6e05e' : isHammer ? '#ffd080' : '#ffdf9e';
        this.activeTrailLifetime = isHammer ? 0.21 : 0.18;
      } else {
        // Hit 3: Earthshaker Overhead Executioner Slam (High overhead -> ground smash forward!)
        this.pelvis.rotation.x = 0.16 * ext;
        this.pelvis.rotation.y = -0.08 * coil + 0.1 * ext;
        this.spine.rotation.x += -0.26 * coil + 0.44 * ext;
        this.spine.rotation.y = -0.1 * coil + 0.12 * ext;
        this.headPivot.rotation.x += -0.18 * coil + 0.12 * ext;
        this.activeTrailColorHex = pat === 'thunder_cone' ? '#f6e05e' : '#ffcb6b';
        this.activeTrailLifetime = isHammer ? 0.23 : 0.19;
      }

      return {
        mode: 'two_handed_weapon',
        comboIndex: wHit,
        coil,
        ext,
        leftGripObj: twoHandGrip,
        leftGripOffset,
      };
    }

    // === WEIGHTY 3-HIT 1H MELEE WEAPON COMBO (Torso-Clear Forward Arc, zero inward shoulder plunge!) ===
    const wHit = view.comboIndex;
    const active = Math.max(coil, Math.min(1, ext));

    if (wHit === 0) {
      // Hit 1: Diagonal Right-to-Left Slash strictly OUTSIDE chest (rz stays negative/neutral!)
      this.pelvis.rotation.y = -0.34 * coil + 0.38 * ext;
      this.spine.rotation.y = -0.62 * coil + 0.72 * ext;
      this.spine.rotation.x += -0.1 * coil + 0.26 * ext;
      this.headPivot.rotation.y = 0.38 * coil - 0.5 * ext;

      this.rightShoulder.rotation.set(
        -2.25 * coil - 0.72 * ext,
        -0.18 * coil + 0.36 * ext,
        -0.58 * coil - 0.14 * ext
      );
      this.rightElbow.rotation.x = -0.78 * coil - 0.24 * ext;
      this.rightHandSocket.rotation.set(-0.32 * coil + 0.72 * ext, 0, -0.22 * coil + 0.34 * ext);

      this.leftShoulder.rotation.set(-0.48 * coil + 0.24 * ext, 0, 0.28 * active);
      this.leftElbow.rotation.x = -0.82 * active;

      this.activeTrailColorHex = pat === 'thunder_cone' ? '#f6e05e' : '#ffdf9e';
      this.activeTrailLifetime = 0.16;
    } else if (wHit === 1) {
      // Hit 2: Backhand Forward Sweep (arm raised forward-across clear of chest, NO inward +rz!)
      this.pelvis.rotation.y = 0.34 * coil - 0.36 * ext;
      this.spine.rotation.y = 0.68 * coil - 0.68 * ext;
      this.spine.rotation.x += 0.14 * coil + 0.14 * ext;
      this.headPivot.rotation.y = -0.42 * coil + 0.48 * ext;

      this.rightShoulder.rotation.set(
        -1.28 * coil - 1.38 * ext,
        0.52 * coil - 0.48 * ext,
        -0.12 * coil - 0.78 * ext
      );
      this.rightElbow.rotation.x = -0.52 * coil - 0.14 * ext;
      this.rightHandSocket.rotation.set(0.42 * coil + 0.78 * ext, 0, 0.72 * coil - 0.85 * ext);

      this.leftShoulder.rotation.set(0.2 * coil - 0.58 * ext, 0, 0.34 * active);
      this.leftElbow.rotation.x = -0.88 * active;

      this.activeTrailColorHex = pat === 'thunder_cone' ? '#f6e05e' : '#ffdf9e';
      this.activeTrailLifetime = 0.16;
    } else {
      // Hit 3: Vertical Overhead Cleave (high overhead -> straight forward-down!)
      this.pelvis.rotation.x = 0.16 * ext;
      this.pelvis.rotation.y = -0.14 * coil + 0.18 * ext;
      this.spine.rotation.x += -0.26 * coil + 0.42 * ext;
      this.spine.rotation.y = -0.2 * coil + 0.24 * ext;
      this.headPivot.rotation.x += -0.18 * coil + 0.12 * ext;

      this.rightShoulder.rotation.set(
        -2.88 * coil - 0.58 * ext,
        0.08 * ext,
        -0.22 * coil - 0.12 * ext
      );
      this.rightElbow.rotation.x = -0.58 * coil - 0.16 * ext;
      this.rightHandSocket.rotation.set(-0.46 * coil + 0.88 * ext, 0, 0);

      this.leftShoulder.rotation.set(-1.3 * coil + 0.32 * ext, 0, 0.28 * active);
      this.leftElbow.rotation.x = -0.72 * coil - 0.4 * ext;

      this.activeTrailColorHex = pat === 'thunder_cone' ? '#f6e05e' : '#ffd178';
      this.activeTrailLifetime = 0.18;
    }
    return null;
  }

  /**
   * 2nd-Order Damped Spring Solver with Weapon Weight Profiles & Hierarchical Chain Lag:
   *   Pelvis (leads) -> Spine (carries weight) -> Head -> Shoulders -> Elbows -> Wrists (whip & overshoot).
   */
  private applySpringPose(dt: number, view: InterpolatedPlayerView, sRun: number): void {
    const sp = this.sp;
    if (!this.poseInitialized || dt <= 0) {
      resetSpring(sp.tumbleY, this.tumblePivot.position.y);
      resetSpring(sp.pelvisPosX, this.pelvis.position.x);
      resetSpring(sp.pelvisX, this.pelvis.rotation.x);
      resetSpring(sp.pelvisY, this.pelvis.rotation.y);
      resetSpring(sp.pelvisZ, this.pelvis.rotation.z);
      resetSpring(sp.spineX, this.spine.rotation.x);
      resetSpring(sp.spineY, this.spine.rotation.y);
      resetSpring(sp.spineZ, this.spine.rotation.z);
      resetSpring(sp.headX, this.headPivot.rotation.x);
      resetSpring(sp.headY, this.headPivot.rotation.y);
      resetSpring(sp.headZ, this.headPivot.rotation.z);
      resetSpring(sp.lShX, this.leftShoulder.rotation.x);
      resetSpring(sp.lShY, this.leftShoulder.rotation.y);
      resetSpring(sp.lShZ, this.leftShoulder.rotation.z);
      resetSpring(sp.lElX, this.leftElbow.rotation.x);
      resetSpring(sp.lElY, this.leftElbow.rotation.y);
      resetSpring(sp.lElZ, this.leftElbow.rotation.z);
      resetSpring(sp.lHdX, this.leftHandSocket.rotation.x);
      resetSpring(sp.lHdY, this.leftHandSocket.rotation.y);
      resetSpring(sp.lHdZ, this.leftHandSocket.rotation.z);
      resetSpring(sp.rShX, this.rightShoulder.rotation.x);
      resetSpring(sp.rShY, this.rightShoulder.rotation.y);
      resetSpring(sp.rShZ, this.rightShoulder.rotation.z);
      resetSpring(sp.rElX, this.rightElbow.rotation.x);
      resetSpring(sp.rElY, this.rightElbow.rotation.y);
      resetSpring(sp.rElZ, this.rightElbow.rotation.z);
      resetSpring(sp.rHdX, this.rightHandSocket.rotation.x);
      resetSpring(sp.rHdY, this.rightHandSocket.rotation.y);
      resetSpring(sp.rHdZ, this.rightHandSocket.rotation.z);
      resetSpring(sp.lHipX, this.leftHip.rotation.x);
      resetSpring(sp.lHipZ, this.leftHip.rotation.z);
      resetSpring(sp.lKneeX, this.leftKnee.rotation.x);
      resetSpring(sp.lAnkleX, this.leftAnkle.rotation.x);
      resetSpring(sp.rHipX, this.rightHip.rotation.x);
      resetSpring(sp.rHipZ, this.rightHip.rotation.z);
      resetSpring(sp.rKneeX, this.rightKnee.rotation.x);
      resetSpring(sp.rAnkleX, this.rightAnkle.rotation.x);
      this.poseInitialized = true;
      return;
    }

    const profile = WEAPON_SPRING_PROFILES[view.mainHandVisual];
    const isStrikeWhip =
      view.isAttacking && view.attackProgress >= 0.26 && view.attackProgress <= 0.52;
    const runBoostK = !view.isAttacking && sRun > 0.1 ? 0.96 + sRun * 0.24 : 0.88;
    const runBoostD = !view.isAttacking && sRun > 0.1 ? 1.02 + sRun * 0.14 : 0.98;
    const attackBoostK = isStrikeWhip ? 1.55 : view.isAttacking ? 1.15 : runBoostK;
    const attackBoostD = isStrikeWhip ? 1.12 : view.isAttacking ? 1.0 : runBoostD;

    const bodyK = profile.bodyStiffness * attackBoostK;
    const bodyD = profile.bodyDamping * attackBoostD;
    const armK = profile.armStiffness * attackBoostK;
    const armD = profile.armDamping * attackBoostD;

    // 1. Pelvis / Root tier (leads motion)
    const pelvK = bodyK * 1.15;
    const pelvD = bodyD * 1.06;
    stepSpring(sp.tumbleY, this.tumblePivot.position.y, pelvK, pelvD, dt);
    stepSpring(sp.pelvisPosX, this.pelvis.position.x, pelvK, pelvD, dt);
    stepAngleSpring(sp.pelvisX, this.pelvis.rotation.x, pelvK, pelvD, dt);
    stepAngleSpring(sp.pelvisY, this.pelvis.rotation.y, pelvK, pelvD, dt);
    stepAngleSpring(sp.pelvisZ, this.pelvis.rotation.z, pelvK, pelvD, dt);

    // 2. Spine tier (slight inertial lag behind pelvis)
    const spineK = bodyK * 0.92;
    const spineD = bodyD * 0.88;
    stepAngleSpring(sp.spineX, this.spine.rotation.x, spineK, spineD, dt);
    stepAngleSpring(sp.spineY, this.spine.rotation.y, spineK, spineD, dt);
    stepAngleSpring(sp.spineZ, this.spine.rotation.z, spineK, spineD, dt);

    // 3. Head tier (stabilized & subtle follow-through)
    const headK = bodyK * 0.84;
    const headD = bodyD * 0.86;
    stepAngleSpring(sp.headX, this.headPivot.rotation.x, headK, headD, dt);
    stepAngleSpring(sp.headY, this.headPivot.rotation.y, headK, headD, dt);
    stepAngleSpring(sp.headZ, this.headPivot.rotation.z, headK, headD, dt);

    // 4. Shoulder tier (weapon-weight driven)
    const shK = armK * 1.02;
    const shD = armD * 0.94;
    stepAngleSpring(sp.lShX, this.leftShoulder.rotation.x, shK, shD, dt);
    stepAngleSpring(sp.lShY, this.leftShoulder.rotation.y, shK, shD, dt);
    stepAngleSpring(sp.lShZ, this.leftShoulder.rotation.z, shK, shD, dt);
    stepAngleSpring(sp.rShX, this.rightShoulder.rotation.x, shK, shD, dt);
    stepAngleSpring(sp.rShY, this.rightShoulder.rotation.y, shK, shD, dt);
    stepAngleSpring(sp.rShZ, this.rightShoulder.rotation.z, shK, shD, dt);

    // 5. Elbow tier (lags behind shoulder for organic whip follow-through)
    const elK = armK * 0.82;
    const elD = armD * 0.8;
    stepAngleSpring(sp.lElX, this.leftElbow.rotation.x, elK, elD, dt);
    stepAngleSpring(sp.lElY, this.leftElbow.rotation.y, elK, elD, dt);
    stepAngleSpring(sp.lElZ, this.leftElbow.rotation.z, elK, elD, dt);
    stepAngleSpring(sp.rElX, this.rightElbow.rotation.x, elK, elD, dt);
    stepAngleSpring(sp.rElY, this.rightElbow.rotation.y, elK, elD, dt);
    stepAngleSpring(sp.rElZ, this.rightElbow.rotation.z, elK, elD, dt);

    // 6. Wrist / HandSocket tier (lags last for snapping weapon tip & natural overshoot)
    const hdK = armK * 0.68;
    const hdD = armD * 0.7;
    stepAngleSpring(sp.lHdX, this.leftHandSocket.rotation.x, hdK, hdD, dt);
    stepAngleSpring(sp.lHdY, this.leftHandSocket.rotation.y, hdK, hdD, dt);
    stepAngleSpring(sp.lHdZ, this.leftHandSocket.rotation.z, hdK, hdD, dt);
    stepAngleSpring(sp.rHdX, this.rightHandSocket.rotation.x, hdK, hdD, dt);
    stepAngleSpring(sp.rHdY, this.rightHandSocket.rotation.y, hdK, hdD, dt);
    stepAngleSpring(sp.rHdZ, this.rightHandSocket.rotation.z, hdK, hdD, dt);

    // 7. Legs fallback springs (overridden by Analytical 2-Bone Leg IK below)
    stepAngleSpring(sp.lHipX, this.leftHip.rotation.x, pelvK, pelvD, dt);
    stepAngleSpring(sp.lHipZ, this.leftHip.rotation.z, pelvK, pelvD, dt);
    stepAngleSpring(sp.lKneeX, this.leftKnee.rotation.x, pelvK, pelvD, dt);
    stepAngleSpring(sp.lAnkleX, this.leftAnkle.rotation.x, pelvK, pelvD, dt);
    stepAngleSpring(sp.rHipX, this.rightHip.rotation.x, pelvK, pelvD, dt);
    stepAngleSpring(sp.rHipZ, this.rightHip.rotation.z, pelvK, pelvD, dt);
    stepAngleSpring(sp.rKneeX, this.rightKnee.rotation.x, pelvK, pelvD, dt);
    stepAngleSpring(sp.rAnkleX, this.rightAnkle.rotation.x, pelvK, pelvD, dt);

    this.tumblePivot.position.y = sp.tumbleY.value;
    this.pelvis.position.x = sp.pelvisPosX.value;
    this.pelvis.rotation.set(sp.pelvisX.value, sp.pelvisY.value, sp.pelvisZ.value);
    this.spine.rotation.set(sp.spineX.value, sp.spineY.value, sp.spineZ.value);
    this.headPivot.rotation.set(sp.headX.value, sp.headY.value, sp.headZ.value);
    this.leftShoulder.rotation.set(sp.lShX.value, sp.lShY.value, sp.lShZ.value);
    this.leftElbow.rotation.set(sp.lElX.value, sp.lElY.value, sp.lElZ.value);
    this.leftHandSocket.rotation.set(sp.lHdX.value, sp.lHdY.value, sp.lHdZ.value);
    this.rightShoulder.rotation.set(sp.rShX.value, sp.rShY.value, sp.rShZ.value);
    this.rightElbow.rotation.set(sp.rElX.value, sp.rElY.value, sp.rElZ.value);
    this.rightHandSocket.rotation.set(sp.rHdX.value, sp.rHdY.value, sp.rHdZ.value);
    this.leftHip.rotation.set(sp.lHipX.value, 0, sp.lHipZ.value);
    this.leftKnee.rotation.x = sp.lKneeX.value;
    this.leftAnkle.rotation.x = sp.lAnkleX.value;
    this.rightHip.rotation.set(sp.rHipX.value, 0, sp.rHipZ.value);
    this.rightKnee.rotation.x = sp.rKneeX.value;
    this.rightAnkle.rotation.x = sp.rAnkleX.value;
  }

  /**
   * World-Space Foot Locking + Parabolic Step Arc + Heel-to-Toe Ankle Roll + Analytical 2-Bone Leg IK.
   * Eliminates ice-skating on flagstones and bends knees organically during crouch, stride & heavy swings.
   */
  private solveFootLockingAndLegIK(
    view: InterpolatedPlayerView,
    dt: number,
    sRun: number
  ): void {
    const scaleX = this.modelScaleGroup.scale.x;
    const scaleY = this.modelScaleGroup.scale.y;
    const soleHeightWorld = 0.086 * scaleY;
    const speed = Math.hypot(this.velX, this.velZ);

    const cosF = Math.cos(view.facingAngle);
    const sinF = Math.sin(view.facingAngle);
    // In WandererRig local frame: +X = left, +Z = forward.
    // Rotating local (lx, lz) by facingAngle around Y:
    //   wx = x + lx * cosF + lz * sinF
    //   wz = z - lx * sinF + lz * cosF
    const combatStance = view.isAttacking && sRun < 0.25 ? 1 - sRun / 0.25 : 0;
    const leadX = clamp(this.velX * 0.115, -0.38 * scaleX, 0.38 * scaleX);
    const leadZ = clamp(this.velZ * 0.115, -0.38 * scaleX, 0.38 * scaleX);

    const leftLocalX = 0.128 * scaleX;
    const rightLocalX = -0.128 * scaleX;
    const leftCombatZ = 0.16 * combatStance * scaleX;
    const rightCombatZ = -0.14 * combatStance * scaleX;

    const idealLX = view.position.x + leftLocalX * cosF + leftCombatZ * sinF + leadX;
    const idealLZ = view.position.z - leftLocalX * sinF + leftCombatZ * cosF + leadZ;
    const idealRX = view.position.x + rightLocalX * cosF + rightCombatZ * sinF + leadX;
    const idealRZ = view.position.z - rightLocalX * sinF + rightCombatZ * cosF + leadZ;

    if (!this.leftFootLock.initialized || !this.rightFootLock.initialized) {
      this.leftFootLock.lockedX = idealLX;
      this.leftFootLock.lockedZ = idealLZ;
      this.leftFootLock.startX = idealLX;
      this.leftFootLock.startZ = idealLZ;
      this.leftFootLock.targetX = idealLX;
      this.leftFootLock.targetZ = idealLZ;
      this.leftFootLock.stepProgress = 0;
      this.leftFootLock.isStepping = false;
      this.leftFootLock.initialized = true;

      this.rightFootLock.lockedX = idealRX;
      this.rightFootLock.lockedZ = idealRZ;
      this.rightFootLock.startX = idealRX;
      this.rightFootLock.startZ = idealRZ;
      this.rightFootLock.targetX = idealRX;
      this.rightFootLock.targetZ = idealRZ;
      this.rightFootLock.stepProgress = 0;
      this.rightFootLock.isStepping = false;
      this.rightFootLock.initialized = true;
    }

    const stepDuration = clamp(0.25 - sRun * 0.08 - (view.isSprinting ? 0.025 : 0), 0.14, 0.26);
    const stepThreshold =
      speed > 0.35
        ? 0.23 * scaleX
        : Math.abs(this.smoothedTurnRate) > 0.4
          ? 0.15 * scaleX
          : 0.09 * scaleX;
    const otherOverlapLimit = view.isSprinting ? 0.58 : 0.82;

    const stepFoot = (
      foot: typeof this.leftFootLock,
      other: typeof this.rightFootLock,
      idealX: number,
      idealZ: number
    ): { wx: number; wy: number; wz: number; anklePitch: number } => {
      const distToIdeal = Math.hypot(idealX - foot.lockedX, idealZ - foot.lockedZ);

      // Snap if foot drifted impossibly far (e.g. knockback/teleport)
      if (distToIdeal > 1.35 * scaleX) {
        foot.lockedX = idealX;
        foot.lockedZ = idealZ;
        foot.isStepping = false;
        foot.stepProgress = 0;
      }

      if (!foot.isStepping) {
        const canStep = !other.isStepping || other.stepProgress >= otherOverlapLimit;
        if (canStep && distToIdeal > stepThreshold) {
          foot.isStepping = true;
          foot.stepProgress = 0;
          foot.startX = foot.lockedX;
          foot.startZ = foot.lockedZ;
          foot.targetX = idealX;
          foot.targetZ = idealZ;
        }
      }

      if (foot.isStepping) {
        foot.stepProgress = Math.min(1, foot.stepProgress + (dt > 0 ? dt / stepDuration : 0));
        // Continuously blend landing target slightly toward latest ideal so direction changes feel immediate
        foot.targetX = damp(foot.targetX, idealX, 12, dt);
        foot.targetZ = damp(foot.targetZ, idealZ, 12, dt);
        const p = foot.stepProgress;
        const smoothP = p * p * (3 - 2 * p);
        foot.lockedX = foot.startX + (foot.targetX - foot.startX) * smoothP;
        foot.lockedZ = foot.startZ + (foot.targetZ - foot.startZ) * smoothP;

        const liftHeight = (0.12 + 0.08 * sRun + (view.isSprinting ? 0.04 : 0)) * scaleY;
        const wy = soleHeightWorld + Math.sin(p * Math.PI) * liftHeight;

        // Heel-to-toe ankle roll during airborne stride:
        //   0..0.30: push off toes (plantarflex +)
        //   0.30..0.75: mid-swing neutral/slight lift
        //   0.75..1.00: heel strike (dorsiflex -)
        let anklePitch = -0.06;
        if (p < 0.3) {
          anklePitch = 0.26 * Math.sin((p / 0.3) * Math.PI);
        } else if (p > 0.72) {
          anklePitch = -0.22 * Math.sin(((p - 0.72) / 0.28) * Math.PI);
        }

        if (p >= 1) {
          foot.isStepping = false;
          foot.stepProgress = 0;
          foot.lockedX = foot.targetX;
          foot.lockedZ = foot.targetZ;
        }
        return { wx: foot.lockedX, wy, wz: foot.lockedZ, anklePitch };
      }

      return { wx: foot.lockedX, wy: soleHeightWorld, wz: foot.lockedZ, anklePitch: 0 };
    };

    const leftRes = stepFoot(this.leftFootLock, this.rightFootLock, idealLX, idealLZ);
    const rightRes = stepFoot(this.rightFootLock, this.leftFootLock, idealRX, idealRZ);

    // Hybrid Leg System:
    // - Standing / turning / combat stance (sRun -> 0): pure World-Space Foot Lock (zero floor slip)
    // - Running / sprinting (sRun -> 1): wide athletic Elliptical Stride (~0.80m run / ~1.08m sprint)
    //   driven by view.gaitPhase so legs take full powerful strides instead of tiny penguin shuffles!
    const rawRunBlend = clamp((sRun - 0.08) / 0.42, 0, 1);
    const runBlend = rawRunBlend * rawRunBlend * (3 - 2 * rawRunBlend);

    const blendWithEllipticalRun = (
      res: { wx: number; wy: number; wz: number; anklePitch: number },
      sideSign: 1 | -1,
      lockState: typeof this.leftFootLock
    ): { wx: number; wy: number; wz: number; anklePitch: number; isAirborne: boolean } => {
      if (runBlend <= 0.001) {
        return { ...res, isAirborne: lockState.isStepping };
      }

      // Align running ellipse with actual travel heading (fall back to facingAngle if nearly stopped)
      const moveHeading = speed > 0.25 ? Math.atan2(this.velX, this.velZ) : view.facingAngle;
      const cosM = Math.cos(moveHeading);
      const sinM = Math.sin(moveHeading);

      evaluateRunningFootTarget(
        view.gaitPhase,
        sideSign,
        view.isSprinting,
        soleHeightWorld,
        scaleX,
        scaleY,
        this.runFootOut
      );

      const runWx = view.position.x + this.runFootOut.lx * cosM + this.runFootOut.lz * sinM;
      const runWz = view.position.z - this.runFootOut.lx * sinM + this.runFootOut.lz * cosM;

      // Keep lockState synchronized while running so decelerating back to idle has ZERO foot snap!
      if (runBlend > 0.65) {
        lockState.lockedX = runWx;
        lockState.lockedZ = runWz;
        lockState.isStepping = false;
        lockState.stepProgress = 0;
      }

      return {
        wx: res.wx + (runWx - res.wx) * runBlend,
        wy: res.wy + (this.runFootOut.wy - res.wy) * runBlend,
        wz: res.wz + (runWz - res.wz) * runBlend,
        anklePitch: res.anklePitch + (this.runFootOut.anklePitch - res.anklePitch) * runBlend,
        isAirborne: runBlend > 0.5 ? this.runFootOut.isAirborne : lockState.isStepping,
      };
    };

    const finalLeft = blendWithEllipticalRun(leftRes, 1, this.leftFootLock);
    const finalRight = blendWithEllipticalRun(rightRes, -1, this.rightFootLock);

    // Update pelvis world matrix once so both legs solve into exact pelvis-local space
    this.root.updateMatrixWorld(true);
    this.legInvPelvis.copy(this.pelvis.matrixWorld).invert();

    const applyLegIK = (
      hip: THREE.Group,
      knee: THREE.Group,
      ankle: THREE.Group,
      res: { wx: number; wy: number; wz: number; anklePitch: number; isAirborne: boolean }
    ): void => {
      this.legTargetWorld.set(res.wx, res.wy, res.wz);
      this.legTargetLocal.copy(this.legTargetWorld).applyMatrix4(this.legInvPelvis);

      const dx = this.legTargetLocal.x - hip.position.x;
      const dy = this.legTargetLocal.y - hip.position.y;
      const dz = this.legTargetLocal.z - hip.position.z;

      solveTwoBoneLegIK(dx, dy, dz, 0.38, 0.36, this.legIkOut);
      hip.rotation.set(this.legIkOut.hipPitch, 0, this.legIkOut.hipRoll);
      knee.rotation.set(this.legIkOut.kneePitch, 0, 0);

      if (res.isAirborne) {
        ankle.rotation.set(res.anklePitch, 0, -this.legIkOut.hipRoll * 0.5);
      } else {
        // Counter-rotate ankle so planted sole stays 100% flat on the flagstones!
        const flatAnkleX = clamp(
          -(this.legIkOut.hipPitch + this.legIkOut.kneePitch + this.pelvis.rotation.x),
          -0.44,
          0.44
        );
        ankle.rotation.set(flatAnkleX, 0, -this.legIkOut.hipRoll * 0.75);
      }
    };

    applyLegIK(this.leftHip, this.leftKnee, this.leftAnkle, finalLeft);
    applyLegIK(this.rightHip, this.rightKnee, this.rightAnkle, finalRight);

    // Keep leg spring states synced so transitions into/out of dodge stay smooth
    this.sp.lHipX.value = this.leftHip.rotation.x;
    this.sp.lHipZ.value = this.leftHip.rotation.z;
    this.sp.lKneeX.value = this.leftKnee.rotation.x;
    this.sp.lAnkleX.value = this.leftAnkle.rotation.x;
    this.sp.rHipX.value = this.rightHip.rotation.x;
    this.sp.rHipZ.value = this.rightHip.rotation.z;
    this.sp.rKneeX.value = this.rightKnee.rotation.x;
    this.sp.rAnkleX.value = this.rightAnkle.rotation.x;
  }

  /**
   * Tracks actual world-space weapon hilt & tip positions during active attack frames
   * to generate a curved, glowing 3D WeaponRibbonTrail.
   */
  private updateWeaponRibbonTrail(view: InterpolatedPlayerView, dt: number): void {
    const pat = view.activeSkillPattern;
    const isSpinSkill = pat === 'frost_whirl' || pat === 'qi_nova' || pat === 'seven_strikes';
    const isBowBasic = view.mainHandVisual === 'bow' && pat === 'basic_combo';
    const t = view.attackProgress;
    const inActiveWindow =
      view.isAttacking && !isBowBasic && (isSpinSkill ? t >= 0.08 && t <= 0.92 : t >= 0.22 && t <= 0.68);

    if (inActiveWindow) {
      let hiltObj: THREE.Object3D | null = null;
      let tipObj: THREE.Object3D | null = null;

      if (view.isUnarmedSwing || view.mainHandVisual === 'none') {
        const useLeft = view.comboIndex === 0 && pat !== 'dash_palm';
        hiltObj = useLeft ? this.leftFistHiltMarker : this.rightFistHiltMarker;
        tipObj = useLeft ? this.leftFistTipMarker : this.rightFistTipMarker;
      } else {
        const pair = this.weaponTrailMarkers[view.mainHandVisual];
        if (pair) {
          hiltObj = pair.hilt;
          tipObj = pair.tip;
        }
      }

      if (hiltObj && tipObj) {
        this.root.updateMatrixWorld(true);
        hiltObj.getWorldPosition(this.trailHiltWorld);
        tipObj.getWorldPosition(this.trailTipWorld);
        this.weaponRibbon.emitSample(
          this.trailHiltWorld,
          this.trailTipWorld,
          this.activeTrailColorHex,
          this.activeTrailLifetime
        );
      } else {
        this.weaponRibbon.breakStroke();
      }
    } else {
      this.weaponRibbon.breakStroke();
    }

    this.weaponRibbon.update(dt);
  }

  private applyWeaponTierVisuals(tier: WeaponTier): void {
    const metalMat =
      tier === 5
        ? this.mats.t5RustyIron
        : tier === 4
          ? this.mats.hammeredIron
          : tier === 3
            ? this.mats.burnishedSteel
            : tier === 2
              ? this.mats.obsidianSteel
              : this.mats.burnishedSteel;
    const trimMat =
      tier === 5
        ? this.mats.t5DarkLeather
        : tier >= 3
          ? this.mats.agedBronze
          : this.mats.gildedGold;
    const runeMat = tier === 1 ? this.mats.sacredRuneGlow : this.mats.arcaneCrystal;
    const showRunes = tier <= 2;
    const scale = tier === 5 ? 0.96 : tier === 4 ? 1.0 : tier === 3 ? 1.04 : tier === 2 ? 1.08 : 1.12;

    for (const m of this.weaponMetalMeshes) m.material = metalMat;
    for (const m of this.weaponTrimMeshes) m.material = trimMat;
    for (const m of this.weaponRuneMeshes) {
      m.visible = showRunes;
      m.material = runeMat;
    }

    this.woodenSwordGroup.scale.setScalar(scale);
    this.quarterstaffGroup.scale.setScalar(scale);
    this.maceGroup.scale.setScalar(scale);
    this.greathammerGroup.scale.setScalar(scale);
    this.daggerGroup.scale.setScalar(scale);
    this.bowGroup.scale.setScalar(scale);
    this.wandGroup.scale.setScalar(scale);
    this.mageStaffGroup.scale.setScalar(scale);
  }

  private applyOffHandTierVisuals(tier: WeaponTier): void {
    const metalMat =
      tier === 5
        ? this.mats.t5RustyIron
        : tier === 4
          ? this.mats.hammeredIron
          : tier === 3
            ? this.mats.burnishedSteel
            : tier === 2
              ? this.mats.obsidianSteel
              : this.mats.gildedGold;
    const trimMat =
      tier === 5
        ? this.mats.t5RustyIron
        : tier === 4
          ? this.mats.agedBronze
          : tier === 3
            ? this.mats.burnishedSteel
            : this.mats.gildedGold;
    const runeMat = tier === 1 ? this.mats.sacredRuneGlow : this.mats.arcaneCrystal;
    const showRunes = tier <= 2;
    const scale = tier === 5 ? 0.96 : tier === 4 ? 1.0 : tier === 3 ? 1.04 : tier === 2 ? 1.07 : 1.1;

    for (const m of this.offHandMetalMeshes) m.material = metalMat;
    for (const m of this.offHandTrimMeshes) m.material = trimMat;
    for (const m of this.offHandRuneMeshes) {
      m.visible = showRunes;
      m.material = runeMat;
    }

    this.oakBucklerGroup.scale.setScalar(scale);
    this.focusGroup.scale.setScalar(scale);
    this.quiverGroup.scale.setScalar(scale);
  }

  private getTwoHandedLeftGrip(
    visual: InterpolatedPlayerView['mainHandVisual']
  ): THREE.Object3D | null {
    if (visual === 'greathammer') return this.greathammerLeftGrip;
    if (visual === 'quarterstaff') return this.quarterstaffLeftGrip;
    if (visual === 'staff') return this.mageStaffLeftGrip;
    return null;
  }

  /**
   * Weapon-Driven Two-Handed IK (Greathammer / Quarterstaff / Mage Staff — both Carry & Attacks):
   * 1. Solves right arm 2-Bone IK to `pose.rightGrip`.
   * 2. Orients `rightHandSocket` analytically so weapon +Z (hammer head / tip) aligns EXACTLY with `pose.weaponDir`.
   * 3. Solves left arm 2-Bone IK to the lower shaft grip (strictly outside torso capsule, ZERO arm crossing!).
   */
  private applyTwoHandedWeaponPoseIK(
    pose: TwoHandedWeaponPose,
    leftGripObj: THREE.Object3D
  ): void {
    // 1. Right arm to upper grip in spine-local space
    this.solveTwoBoneArmIKAtSpinePoint('right', pose.rightGrip);

    // 2. Analytically orient rightHandSocket so its local +Z points along `pose.weaponDir`!
    this.root.updateMatrixWorld(true);
    this.spineNormalMat.setFromMatrix4(this.spine.matrixWorld);
    this.weaponDirWorld.copy(pose.weaponDir).applyMatrix3(this.spineNormalMat).normalize();
    this.weaponUpWorld.copy(pose.weaponUp).applyMatrix3(this.spineNormalMat).normalize();

    this.handInvElbow.copy(this.rightElbow.matrixWorld).invert();
    this.elbowNormalMat.setFromMatrix4(this.handInvElbow);
    this.weaponDirLocal.copy(this.weaponDirWorld).applyMatrix3(this.elbowNormalMat).normalize();
    this.weaponUpLocal.copy(this.weaponUpWorld).applyMatrix3(this.elbowNormalMat).normalize();

    // Orthonormal basis: Z = weaponDirLocal, X = cross(up, Z), Y = cross(Z, X)
    this.weaponRightLocal.crossVectors(this.weaponUpLocal, this.weaponDirLocal);
    if (this.weaponRightLocal.lengthSq() < 1e-5) {
      this.weaponUpLocal.set(0, 0, 1);
      this.weaponRightLocal.crossVectors(this.weaponUpLocal, this.weaponDirLocal);
    }
    this.weaponRightLocal.normalize();
    this.weaponUpLocal.crossVectors(this.weaponDirLocal, this.weaponRightLocal).normalize();

    this.handBasisMat.makeBasis(this.weaponRightLocal, this.weaponUpLocal, this.weaponDirLocal);
    this.handBasisQuat.setFromRotationMatrix(this.handBasisMat);
    this.rightHandSocket.rotation.setFromQuaternion(this.handBasisQuat);

    this.sp.rHdX.value = this.rightHandSocket.rotation.x;
    this.sp.rHdY.value = this.rightHandSocket.rotation.y;
    this.sp.rHdZ.value = this.rightHandSocket.rotation.z;
    this.sp.rHdX.velocity *= 0.25;
    this.sp.rHdY.velocity *= 0.25;
    this.sp.rHdZ.velocity *= 0.25;

    // 3. Solve left arm to actual lower shaft grip (clamped outside torso capsule)
    this.solveTwoBoneArmIK('left', leftGripObj);
  }

  /**
   * Universal Post-Animation Torso Anti-Clipping Solver for BOTH arms:
   * Inspects upper-arm midpoint, elbow, mid-forearm, and hand positions in spine-local space
   * against the chest/belly capsule, and prevents cross-chest clothesline stretching.
   */
  private enforceArmTorsoClearance(): void {
    this.root.updateMatrixWorld(true);
    this.ikInvSpine.copy(this.spine.matrixWorld).invert();

    const checkSide = (side: 'left' | 'right'): void => {
      const sideSign: 1 | -1 = side === 'left' ? 1 : -1;
      const shoulder = side === 'left' ? this.leftShoulder : this.rightShoulder;
      const elbow = side === 'left' ? this.leftElbow : this.rightElbow;
      const hand = side === 'left' ? this.leftHandSocket : this.rightHandSocket;

      elbow.getWorldPosition(this.tmpWorldPos);
      this.armCheckElbow.copy(this.tmpWorldPos).applyMatrix4(this.ikInvSpine);

      hand.getWorldPosition(this.tmpWorldPos);
      this.armCheckHand.copy(this.tmpWorldPos).applyMatrix4(this.ikInvSpine);

      this.armCheckMid.addVectors(this.armCheckElbow, this.armCheckHand).multiplyScalar(0.5);
      this.armCheckUpper.addVectors(shoulder.position, this.armCheckElbow).multiplyScalar(0.5);

      let crossClamped = false;
      // Prevent arm from stretching deep across opposite side of chest at low Z (clothesline clipping!)
      if (this.armCheckHand.z < 0.3 && this.armCheckHand.y > -0.05 && this.armCheckHand.y < 0.45) {
        if (side === 'left' && this.armCheckHand.x < -0.04) {
          this.armCheckHand.x = -0.04;
          this.armCheckHand.z = Math.max(this.armCheckHand.z, 0.28);
          crossClamped = true;
        } else if (side === 'right' && this.armCheckHand.x > 0.04) {
          this.armCheckHand.x = 0.04;
          this.armCheckHand.z = Math.max(this.armCheckHand.z, 0.28);
          crossClamped = true;
        }
      }

      const handPushed = pushOutOfTorsoCapsule(this.armCheckHand, sideSign, 0.225, 0.19, -0.1, 0.46, 0.02);
      const midPushed = pushOutOfTorsoCapsule(this.armCheckMid, sideSign, 0.22, 0.185, -0.1, 0.45, 0.02);
      const elbowPushed = pushOutOfTorsoCapsule(this.armCheckElbow, sideSign, 0.215, 0.18, -0.08, 0.45, 0.02);
      const upperPushed = pushOutOfTorsoCapsule(this.armCheckUpper, sideSign, 0.205, 0.17, -0.04, 0.45, 0.02);

      if (crossClamped || handPushed || midPushed || elbowPushed || upperPushed) {
        if ((midPushed || upperPushed) && !handPushed) {
          this.armCheckHand.x = this.armCheckHand.x * 0.5 + this.armCheckMid.x * 0.5 + sideSign * 0.04;
          this.armCheckHand.z = Math.max(this.armCheckHand.z, this.armCheckMid.z + 0.05);
          pushOutOfTorsoCapsule(this.armCheckHand, sideSign, 0.23, 0.195, -0.1, 0.46, 0.02);
        }
        this.solveTwoBoneArmIKAtSpinePoint(side, this.armCheckHand, true);
      }
    };

    checkSide('right');
    checkSide('left');
  }

  /**
   * Exact analytical 2-bone arm IK in spine-local space with torso-clearance capsule clamp
   * and dynamic outward-forward elbow pole so neither arm ever clips into the chest during 2H swings.
   */
  private solveTwoBoneArmIK(side: 'left' | 'right', targetObj: THREE.Object3D): void {
    this.root.updateMatrixWorld(true);
    targetObj.getWorldPosition(this.tmpWorldPos);
    this.ikInvSpine.copy(this.spine.matrixWorld).invert();
    this.ikTargetSpine.copy(this.tmpWorldPos).applyMatrix4(this.ikInvSpine);
    this.solveTwoBoneArmIKAtSpinePoint(side, this.ikTargetSpine, false);
  }

  private solveTwoBoneArmIKAtSpinePoint(
    side: 'left' | 'right',
    targetSpine: THREE.Vector3,
    forceOutwardPole = false
  ): void {
    const shoulder = side === 'left' ? this.leftShoulder : this.rightShoulder;
    const elbow = side === 'left' ? this.leftElbow : this.rightElbow;
    const sideSign: 1 | -1 = side === 'left' ? 1 : -1;

    this.ikTargetSpine.copy(targetSpine);

    // Torso-clearance capsule clamp: keep grip target strictly outside chest cylinder & forward arc
    pushOutOfTorsoCapsule(this.ikTargetSpine, sideSign, 0.26, 0.215, -0.1, 0.48, 0.02);

    const L1 = 0.255;
    const L2 = 0.258;
    this.ikVec.subVectors(this.ikTargetSpine, shoulder.position);
    const rawDist = this.ikVec.length();
    if (rawDist < 1e-4) return;

    const d = clamp(rawDist, 0.08, L1 + L2 - 0.01);
    const cosBend = clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -0.95, 0.995);
    const bend = Math.acos(cosBend);
    elbow.rotation.set(-bend, 0, 0);

    const hy = -L1 - L2 * Math.cos(bend);
    const hz = L2 * Math.sin(bend);
    const hLen = Math.hypot(hy, hz);
    const cosAlpha = -hy / hLen;
    const sinAlpha = hz / hLen;

    this.ikDir.copy(this.ikVec).divideScalar(rawDist);
    // Dynamic anatomical elbow pole: flare elbow outward-forward when arm crosses chest midline
    const crossFactor =
      side === 'left'
        ? clamp((0.12 - this.ikTargetSpine.x) / 0.34, 0, 1)
        : clamp((this.ikTargetSpine.x + 0.12) / 0.34, 0, 1);
    const poleForward = forceOutwardPole ? 0.35 + crossFactor * 0.55 : -0.28 + crossFactor * 0.85;
    this.ikPole.set(sideSign * 0.92, -0.32, poleForward).normalize();
    const dot = this.ikPole.dot(this.ikDir);
    this.ikEPerp.copy(this.ikPole).addScaledVector(this.ikDir, -dot);
    if (this.ikEPerp.lengthSq() < 1e-5) {
      this.ikEPerp.set(0, -1, 0).addScaledVector(this.ikDir, this.ikDir.y);
    }
    this.ikEPerp.normalize();

    this.ikColY
      .copy(this.ikDir)
      .multiplyScalar(-cosAlpha)
      .addScaledVector(this.ikEPerp, -sinAlpha)
      .normalize();
    this.ikColZ
      .copy(this.ikDir)
      .multiplyScalar(sinAlpha)
      .addScaledVector(this.ikEPerp, -cosAlpha)
      .normalize();
    this.ikColX.crossVectors(this.ikColY, this.ikColZ).normalize();

    this.ikMat4.makeBasis(this.ikColX, this.ikColY, this.ikColZ);
    this.ikQuat.setFromRotationMatrix(this.ikMat4);
    shoulder.rotation.setFromQuaternion(this.ikQuat);

    // Keep damped-spring pose synced with solved IK arm for pop-free transitions on IK release
    if (side === 'left') {
      this.sp.lShX.value = shoulder.rotation.x;
      this.sp.lShY.value = shoulder.rotation.y;
      this.sp.lShZ.value = shoulder.rotation.z;
      this.sp.lElX.value = elbow.rotation.x;
      this.sp.lElY.value = elbow.rotation.y;
      this.sp.lElZ.value = elbow.rotation.z;
      this.sp.lShX.velocity *= 0.25;
      this.sp.lShY.velocity *= 0.25;
      this.sp.lShZ.velocity *= 0.25;
      this.sp.lElX.velocity *= 0.25;
    } else {
      this.sp.rShX.value = shoulder.rotation.x;
      this.sp.rShY.value = shoulder.rotation.y;
      this.sp.rShZ.value = shoulder.rotation.z;
      this.sp.rElX.value = elbow.rotation.x;
      this.sp.rElY.value = elbow.rotation.y;
      this.sp.rElZ.value = elbow.rotation.z;
      this.sp.rShX.velocity *= 0.25;
      this.sp.rShY.velocity *= 0.25;
      this.sp.rShZ.velocity *= 0.25;
      this.sp.rElX.velocity *= 0.25;
    }
  }
}
