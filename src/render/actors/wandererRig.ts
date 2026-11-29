import * as THREE from 'three';
import { ArmorVisualId } from '../../core/items/itemDefinitions';
import { clamp, damp, wrapAngle } from '../../core/math/vec2';
import { CharacterAppearanceId, InterpolatedPlayerView } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { HeroArmorRigSet } from './heroArmorMeshes';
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
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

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
  private readonly slashTrailMesh: THREE.Mesh;
  private readonly slashTrailMat: THREE.MeshBasicMaterial;
  private readonly contactShadow: THREE.Mesh;

  // Scratch vectors/matrices for zero-GC analytical 2-bone arm IK (true two-handed weapon grips!)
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
      1
    );
    this.leftLowerThighMesh = leftLegParts.lowerThigh;
    this.leftBoxerLegMesh = leftLegParts.boxerLeg;

    const rightLegParts = this.buildLeg(
      mats,
      this.rightHip,
      this.rightKnee,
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

    // Lower off-hand grip anchor for true 2-handed martial stance & combo IK
    this.quarterstaffLeftGrip.position.set(0, -0.32, 0);

    holder.add(shaft, gripWrap, capTop, gemTop, capBot, this.quarterstaffLeftGrip);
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
      holder.add(f);
    }
    const spike = this.castMesh(new THREE.ConeGeometry(0.035, 0.11, 6), mats.hammeredIron);
    spike.position.y = 0.8;

    holder.add(pommel, haft, grip, collar, core, spike);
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

    // Lower grip anchor for left-hand 2-bone IK
    this.greathammerLeftGrip.position.set(0, -0.3, 0);

    holder.add(
      pommel,
      haft,
      grip,
      collar,
      headBody,
      faceFront,
      backSpike,
      crownSpike,
      this.greathammerLeftGrip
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

    holder.add(pommel, grip, guard, blade, tip);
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

    holder.add(limbs, grip, tipTop, tipBot, bowstring, this.bowArrowMesh, this.bowStringGrip);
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

    holder.add(rod, grip, ring, crystal);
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
    this.mageStaffCrystal.position.set(0, 0.91, 0);
    this.mageStaffCrystal.add(gem, haloRing);
    this.mageStaffLeftGrip.position.set(0, -0.28, 0);

    holder.add(shaft, grip, collar, prongL, prongR, this.mageStaffCrystal, this.mageStaffLeftGrip);
    this.mageStaffGroup.add(holder);
  }

  private buildFocusMesh(mats: PixelMaterialSet): void {
    const outerRing = this.castMesh(new THREE.TorusGeometry(0.145, 0.016, 8, 18), mats.agedBronze);
    const innerRing = this.castMesh(new THREE.TorusGeometry(0.105, 0.011, 6, 16), mats.hammeredIron);
    innerRing.rotation.y = Math.PI * 0.5;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), mats.arcaneCrystal);
    this.focusOrbSpin.add(outerRing, innerRing, core);
    this.focusGroup.add(this.focusOrbSpin);
  }

  private buildQuiverMesh(mats: PixelMaterialSet): void {
    const body = this.castMesh(new THREE.CylinderGeometry(0.078, 0.056, 0.44, 9), mats.quiverLeather);
    const rim = this.castMesh(new THREE.TorusGeometry(0.078, 0.013, 6, 12), mats.agedBronze);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.215;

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
    this.quiverGroup.add(body, rim);
  }

  private buildLeg(
    mats: PixelMaterialSet,
    hip: THREE.Group,
    knee: THREE.Group,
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
    const bareFoot = this.castMesh(new THREE.BoxGeometry(0.105, 0.068, 0.215), mats.skinTone);
    bareFoot.position.set(0, -0.4, 0.045);
    bareFootGroup.add(bareCalf, bareFoot);
    knee.add(bareFootGroup);

    const heelMarker = new THREE.Object3D();
    heelMarker.position.set(0, -0.444, -0.07);
    const toeMarker = new THREE.Object3D();
    toeMarker.position.set(0, -0.444, 0.165);
    knee.add(heelMarker, toeMarker);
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
      mainHandVisual: withGear && activeArmor === 't4_str' ? 'sword' : 'none',
    });

    this.tumblePivot.position.set(0, 0.905, 0);
    this.tumblePivot.rotation.set(0, 0, 0);
    this.pelvis.position.set(0, 0, 0);
    this.pelvis.rotation.set(0, 0, 0);
    this.spine.scale.set(1, 1, 1);
    this.spine.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, 0, 0);
    this.stunHaloGroup.visible = false;
    this.slashTrailMat.opacity = 0;

    // leftShoulder is +X -> +PI/2 raises arm horizontally outward left
    // rightShoulder is -X -> -PI/2 raises arm horizontally outward right
    this.leftShoulder.rotation.set(0, 0, Math.PI * 0.48);
    this.leftElbow.rotation.set(0, 0, 0);
    this.rightShoulder.rotation.set(0, 0, -Math.PI * 0.48);
    this.rightElbow.rotation.set(0, 0, 0);
    this.rightHandSocket.rotation.set(0, 0, 0);

    this.leftHip.rotation.set(0, 0, 0);
    this.leftKnee.rotation.set(0, 0, 0);
    this.rightHip.rotation.set(0, 0, 0);
    this.rightKnee.rotation.set(0, 0, 0);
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

  public update(
    view: InterpolatedPlayerView,
    dt: number,
    torchMultiplier: number,
    onBloodDrip?: (x: number, y: number, z: number) => void
  ): void {
    this.idleClock += dt;
    if (this.wasDeadPrevFrame && !view.isDead) {
      this.clearBloodStains();
    }
    this.wasDeadPrevFrame = view.isDead;
    this.tickBloodDripping(dt, onBloodDrip);
    this.syncAnthropometryAndPaperdoll(view);

    this.root.position.set(view.position.x, 0, view.position.z);
    this.root.rotation.y = view.facingAngle;
    this.updateSpatialFootIndicators(view);

    const angularDelta = wrapAngle(view.facingAngle - this.prevYaw);
    this.prevYaw = view.facingAngle;
    const rawTurnRate = dt > 1e-4 ? clamp(angularDelta / dt, -8, 8) : 0;
    this.smoothedTurnRate = damp(this.smoothedTurnRate, rawTurnRate, 10, dt);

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
    this.slashTrailMat.opacity = 0;
    this.stunHaloGroup.visible = false;

    // === STATE 0: HERO DEATH ARTICULATED FREE-BODY RAGDOLL (ONLY ON DEATH, ZERO FLOOR CLIPPING!) ===
    if (view.isDead) {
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

    // === STATE A: DODGE ROLL ===
    if (view.isDodging) {
      const p = view.dodgeProgress;
      const tuck = Math.sin(p * Math.PI);
      this.tumblePivot.position.set(0, 0.62 + tuck * 0.16, 0);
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
    const runBounce = (Math.abs(Math.sin(phase)) * 0.044 - 0.01) * runClamped;

    this.tumblePivot.position.set(0, 0.905 + runBounce, 0);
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

    // Reset bow arrow & string grip draw offsets each frame
    this.bowArrowMesh.position.set(0, 0, 0);
    this.bowStringGrip.position.set(0.025, 0.02, -0.18);

    const isTwoHandedGripWeapon =
      view.mainHandVisual === 'greathammer' ||
      view.mainHandVisual === 'quarterstaff' ||
      view.mainHandVisual === 'staff' ||
      view.mainHandVisual === 'bow';

    // === STATE B: RANDOM IDLE FIDGETS (unarmed & 1H stances) ===
    if (!view.isAttacking && !isTwoHandedGripWeapon && runClamped < 0.08 && view.activeFidget !== 'none') {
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

    if (!view.isAttacking) {
      const carryBob = Math.sin(phase) * 0.065 * runClamped;
      const runTilt = runClamped * 0.14;
      if (view.mainHandVisual === 'bow') {
        // Two-handed Hunter Ready Stance: left hand holds bow diagonally, right hand rests on string/nock via IK
        this.leftShoulder.rotation.set(-0.54 + carryBob, 0.18, 0.04);
        this.leftElbow.rotation.x = -0.78 - runTilt * 0.4;
        this.leftHandSocket.rotation.set(0.86, 0.14, -0.34);
        this.solveTwoBoneArmIK('right', this.bowStringGrip);
      } else if (view.mainHandVisual === 'greathammer') {
        // Two-handed Heavy Warhammer Battle Carry: diagonal across torso, left hand locked onto lower grip via IK
        this.rightShoulder.rotation.set(-0.62 - runTilt + carryBob, 0.16, 0.28);
        this.rightElbow.rotation.x = -0.96;
        this.rightHandSocket.rotation.set(-0.58 + runTilt * 0.4, 0, 0.96);
        this.solveTwoBoneArmIK('left', this.greathammerLeftGrip);
      } else if (view.mainHandVisual === 'quarterstaff') {
        // Two-handed Martial Monk Bo-Staff Guard: wide diagonal grip across chest, both hands locked on shaft
        this.rightShoulder.rotation.set(-0.64 - runTilt + carryBob, 0.18, 0.3);
        this.rightElbow.rotation.x = -0.96;
        this.rightHandSocket.rotation.set(-0.5 + runTilt * 0.35, 0, 1.04);
        this.solveTwoBoneArmIK('left', this.quarterstaffLeftGrip);
      } else if (view.mainHandVisual === 'staff') {
        // Two-handed Battle-Mage Staff Stance: crystal framed beside shoulder, left hand locked onto lower shaft via IK
        this.rightShoulder.rotation.set(-0.6 - runTilt + carryBob, 0.16, 0.28);
        this.rightElbow.rotation.x = -0.94;
        this.rightHandSocket.rotation.set(-0.62 + runTilt * 0.35, 0, 0.9);
        this.solveTwoBoneArmIK('left', this.mageStaffLeftGrip);
      } else if (view.mainHandVisual === 'wand') {
        const carryWeight = 1 - runClamped * 0.42;
        this.rightElbow.rotation.x -= 0.18 * carryWeight;
        this.rightHandSocket.rotation.set(-0.34 * carryWeight, 0, 0.08 * carryWeight);
      }
    }

    // === STATE C: UNIVERSAL 3-HIT KINETIC LMB & ACTIVE SKILL ANIMATIONS ===
    if (view.isAttacking) {
      this.applyUniversalAttackPose(view, runClamped);
    }

    // === CLOAK ===
    this.smoothedCapeLift = damp(this.smoothedCapeLift, runClamped * 0.58, 7.5, dt);
    const capeWave =
      Math.sin(phase * 2 - 0.6) * 0.09 * runClamped + Math.sin(this.idleClock * 1.7) * 0.025;
    this.capeRoot.rotation.x = 0.09 + this.smoothedCapeLift + capeWave * 0.5;
    this.capeRoot.rotation.z = clamp(-this.smoothedTurnRate * 0.065, -0.32, 0.32);
    this.capeMid.rotation.x =
      0.05 + this.smoothedCapeLift * 0.38 + Math.sin(phase * 2 - 1.3) * 0.12 * runClamped;
    this.capeTip.rotation.x = 0.04 + Math.sin(phase * 2 - 2.0) * 0.15 * runClamped;

    this.contactShadow.scale.setScalar((isLevaMonkUnarmed ? 0.9 : 1) - Math.abs(runBounce) * 1.4);
    this.clampFeetToGround();
  }

  /**
   * Full-body 4-stage martial kinetic attack curves:
   * - Chamber / Wind-up coil (0..0.30)
   * - Explosive strike snap across Hit Frame 0.40 (0.30..0.48)
   * - Brief heavy impact follow-through hold (0.48..0.62)
   * - Weighted recovery to guard (0.62..1.00)
   */
  private applyUniversalAttackPose(view: InterpolatedPlayerView, runClamped: number): void {
    const t = view.attackProgress;
    const pat = view.activeSkillPattern;

    // Normalized strike curve: -1 (coiled chamber) -> +1 (committed strike extension) -> 0 (guard)
    let coil = 0;
    let ext = 0;
    if (t < 0.3) {
      const k = t / 0.3;
      coil = Math.sin(k * Math.PI * 0.5);
    } else if (t < 0.48) {
      const k = (t - 0.3) / 0.18;
      const ease = 1 - Math.pow(1 - k, 2.6);
      coil = 1 - ease;
      ext = ease;
    } else if (t < 0.62) {
      ext = 1;
    } else {
      const k = (t - 0.62) / 0.38;
      ext = 1 - k * k * (3 - 2 * k);
    }
    const env = Math.sin(t * Math.PI);

    // Reset slash trail orientation before applying hit-specific cut plane
    this.slashTrailMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.slashTrailMesh.position.set(0, 1.04, 0.16);

    // Special Active Skill Spin / Nova poses
    if (pat === 'frost_whirl' || pat === 'qi_nova' || pat === 'seven_strikes') {
      const spinAngle = t * Math.PI * 2;
      this.pelvis.rotation.y += spinAngle;
      this.spine.rotation.x += 0.22 * env;
      const twoHandGrip = this.getTwoHandedLeftGrip(view.mainHandVisual);
      if (twoHandGrip) {
        // Two-handed sweeping helicopter whirl with both hands locked on the haft
        this.rightShoulder.rotation.set(-1.38 * env - 0.35, 0, 0.18);
        this.rightElbow.rotation.x = -0.45;
        this.rightHandSocket.rotation.set(0.32, 0, 0.92);
        this.solveTwoBoneArmIK('left', twoHandGrip);
      } else {
        this.leftShoulder.rotation.set(-1.35 * env, 0.3, 0.65 * env);
        this.rightShoulder.rotation.set(-1.35 * env, -0.3, -0.65 * env);
        this.leftElbow.rotation.x = -0.2;
        this.rightElbow.rotation.x = -0.2;
      }
      this.slashTrailMat.color.set(pat === 'frost_whirl' ? '#63e6be' : '#7ee8ff');
      this.slashTrailMat.opacity = env * 0.58;
      this.slashTrailMesh.rotation.z = spinAngle;
      return;
    }

    // Grounded martial stance split on legs when standing
    if (runClamped < 0.28) {
      const stance = (1 - runClamped / 0.28) * Math.max(coil * 0.5, ext);
      this.leftHip.rotation.x = -0.34 * stance;
      this.leftKnee.rotation.x = 0.46 * stance;
      this.rightHip.rotation.x = 0.28 * stance;
      this.rightKnee.rotation.x = 0.22 * stance;
    }

    if (view.isUnarmedSwing || pat === 'dash_palm') {
      // === UNIVERSAL 3-HIT MARTIAL / FIST COMBO (Snappy Jab -> Heavy Right Cross -> Haymaker Palm Hook) ===
      const hitIdx = pat === 'dash_palm' ? 2 : view.comboIndex;
      const active = Math.max(coil, ext);

      if (hitIdx === 0) {
        // Hit 1: Stepping Left Lead Jab (leftShoulder is +X)
        this.pelvis.rotation.y = 0.22 * coil - 0.34 * ext;
        this.spine.rotation.y = 0.34 * coil - 0.58 * ext;
        this.spine.rotation.x += 0.22 * ext - 0.06 * coil;
        this.headPivot.rotation.y = 0.48 * ext - 0.2 * coil;

        this.leftShoulder.rotation.set(0.32 * coil - 1.68 * ext, -0.18 * ext, 0.14);
        this.leftElbow.rotation.x = -1.65 * coil - 0.05 * ext - 0.22 * (1 - active);

        // Right fist held tight by chin as boxing guard
        this.rightShoulder.rotation.set(-0.75 * active, -0.28 * active, -0.22);
        this.rightElbow.rotation.x = -1.55 * active;
      } else if (hitIdx === 1) {
        // Hit 2: Heavy Right Cross with full hip-to-shoulder drive (rightShoulder is -X)
        this.pelvis.rotation.y = -0.28 * coil + 0.4 * ext;
        this.spine.rotation.y = -0.48 * coil + 0.72 * ext;
        this.spine.rotation.x += 0.28 * ext - 0.08 * coil;
        this.headPivot.rotation.y = -0.58 * ext + 0.26 * coil;

        this.rightShoulder.rotation.set(0.52 * coil - 1.72 * ext, 0.22 * ext, -0.14);
        this.rightElbow.rotation.x = -1.72 * coil - 0.04 * ext - 0.26 * (1 - active);

        // Left guard tucked high by jaw
        this.leftShoulder.rotation.set(-0.78 * active, 0.28 * active, 0.24);
        this.leftElbow.rotation.x = -1.55 * active;
      } else {
        // Hit 3 (or Wind Palm Dash): Wide Haymaker Hook / Qi Palm Strike!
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

      if (t >= 0.28 && t <= 0.6) {
        const a = Math.sin(((t - 0.28) / 0.32) * Math.PI);
        this.slashTrailMat.color.set(
          pat === 'thunder_cone' ? '#f6e05e' : pat === 'dash_palm' ? '#68d391' : '#bee3f8'
        );
        this.slashTrailMat.opacity = a * (hitIdx === 2 ? 0.52 : 0.28);
        this.slashTrailMesh.scale.set(hitIdx === 0 ? -0.78 : 0.82, 0.78, 0.78);
        this.slashTrailMesh.rotation.z = (ext - 0.25) * (hitIdx === 0 ? -0.48 : 0.48);
      }
      return;
    }

    // === BOW DRAW & RELEASE ANIMATION (True 2-Handed Archer Form) ===
    if (view.mainHandVisual === 'bow' && pat === 'basic_combo') {
      const draw = t < 0.42 ? Math.sin((t / 0.42) * Math.PI * 0.5) : Math.max(0, 1 - (t - 0.42) / 0.25);
      const release = t >= 0.42 ? Math.sin(Math.min(1, (t - 0.42) / 0.58) * Math.PI) : 0;
      this.pelvis.rotation.y = -0.35 * draw;
      this.spine.rotation.y = -0.58 * draw - 0.18 * release;
      this.headPivot.rotation.y = 0.52 * draw + 0.14 * release;
      // Left arm aims bow straight forward toward target
      this.leftShoulder.rotation.set(-1.54, 0.24 * draw, 0.08);
      this.leftElbow.rotation.x = -0.14;
      this.leftHandSocket.rotation.set(1.42, 0, 0);
      // Slide nocked arrow & string grip smoothly back during draw
      this.bowArrowMesh.position.z = -0.24 * draw;
      this.bowStringGrip.position.set(0.025, 0.02, -0.18 - 0.24 * draw);
      if (t < 0.44) {
        // Right hand locked to bowstring nock while drawing!
        this.solveTwoBoneArmIK('right', this.bowStringGrip);
      } else {
        // Crisp archer follow-through snap back after string release
        this.rightShoulder.rotation.set(-0.98 * release - 0.45 * (1 - release), -0.32 * release, -0.42 * release);
        this.rightElbow.rotation.x = -0.82 * release - 0.65 * (1 - release);
      }
      return;
    }

    // === 2H MAGE STAFF TWO-HANDED ARCANE CHANNEL & THRUST CAST ===
    if (view.mainHandVisual === 'staff' && pat === 'basic_combo') {
      this.pelvis.rotation.y = -0.26 * coil + 0.3 * ext;
      this.spine.rotation.y = -0.46 * coil + 0.54 * ext;
      this.spine.rotation.x += -0.12 * coil + 0.2 * ext;
      this.headPivot.rotation.y = 0.34 * coil - 0.4 * ext;
      // Right hand draws staff crystal back-right while charging, then thrusts forward with both hands
      this.rightShoulder.rotation.set(-1.18 * coil - 1.38 * ext - 0.32, 0, 0.08 * coil + 0.22 * ext);
      this.rightElbow.rotation.x = -1.15 * coil - 0.28 * ext - 0.22;
      this.rightHandSocket.rotation.set(-0.68 * coil + 0.28 * ext, 0, 0.48 * coil + 0.24 * ext);
      this.solveTwoBoneArmIK('left', this.mageStaffLeftGrip);
      if (t >= 0.3 && t <= 0.58) {
        const a = Math.sin(((t - 0.3) / 0.28) * Math.PI);
        this.slashTrailMat.color.set('#7dd3fc');
        this.slashTrailMat.opacity = a * 0.48;
        this.slashTrailMesh.scale.set(0.86, 0.86, 0.86);
      }
      return;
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
      // Off-hand Focus rises during arcane cast
      this.leftShoulder.rotation.set(-0.85 * Math.max(coil, ext), 0.18, 0.28);
      this.leftElbow.rotation.x = -0.95 * Math.max(coil, ext);
      if (t >= 0.3 && t <= 0.58) {
        const a = Math.sin(((t - 0.3) / 0.28) * Math.PI);
        this.slashTrailMat.color.set('#7dd3fc');
        this.slashTrailMat.opacity = a * 0.42;
        this.slashTrailMesh.scale.set(0.72, 0.72, 0.72);
      }
      return;
    }

    // === DEDICATED TWO-HANDED 3-HIT MELEE COMBO (2H Greathammer / 2H Monk Quarterstaff) ===
    const twoHandGrip = this.getTwoHandedLeftGrip(view.mainHandVisual);
    if (twoHandGrip) {
      const wHit = view.comboIndex;
      const isHammer = view.mainHandVisual === 'greathammer';
      if (wHit === 0) {
        // Hit 1: Heavy Two-Handed Diagonal Cleave (Both Hands High Right -> Sweeping Low Left!)
        this.pelvis.rotation.y = -0.4 * coil + 0.44 * ext;
        this.spine.rotation.y = -0.78 * coil + 0.84 * ext;
        this.spine.rotation.x += -0.14 * coil + 0.34 * ext;
        this.headPivot.rotation.y = 0.48 * coil - 0.58 * ext;

        this.rightShoulder.rotation.set(-1.92 * coil - 0.72 * ext - 0.24, 0, -0.22 * coil + 0.56 * ext);
        this.rightElbow.rotation.x = -0.92 * coil - 0.32 * ext - 0.12;
        this.rightHandSocket.rotation.set(-0.55 * coil + 0.58 * ext, 0, 0.48 * coil + 0.54 * ext);
        this.solveTwoBoneArmIK('left', twoHandGrip);

        if (t >= 0.28 && t <= 0.64) {
          const arcAlpha = Math.sin(((t - 0.28) / 0.36) * Math.PI);
          this.slashTrailMat.color.set(pat === 'thunder_cone' ? '#f6e05e' : isHammer ? '#ffd080' : '#ffdf9e');
          this.slashTrailMat.opacity = arcAlpha * 0.62;
          this.slashTrailMesh.scale.set(isHammer ? 1.24 : 1.16, isHammer ? 1.24 : 1.16, 1);
          this.slashTrailMesh.rotation.set(-Math.PI / 2 + 0.34, -0.28, (ext - 0.3) * 0.48);
        }
      } else if (wHit === 1) {
        // Hit 2: Sweeping Two-Handed Reverse Backhand Riposte (Low Left Hip -> Wide High Right!)
        this.pelvis.rotation.y = 0.42 * coil - 0.42 * ext;
        this.spine.rotation.y = 0.82 * coil - 0.78 * ext;
        this.spine.rotation.x += 0.18 * coil + 0.16 * ext;
        this.headPivot.rotation.y = -0.5 * coil + 0.54 * ext;

        this.rightShoulder.rotation.set(-0.68 * coil - 1.42 * ext - 0.2, 0, 0.62 * coil - 0.34 * ext);
        this.rightElbow.rotation.x = -0.78 * coil - 0.24 * ext - 0.14;
        this.rightHandSocket.rotation.set(0.32 * coil + 0.42 * ext, 0, 0.84 * coil - 0.42 * ext);
        this.solveTwoBoneArmIK('left', twoHandGrip);

        if (t >= 0.28 && t <= 0.64) {
          const arcAlpha = Math.sin(((t - 0.28) / 0.36) * Math.PI);
          this.slashTrailMat.color.set(pat === 'thunder_cone' ? '#f6e05e' : isHammer ? '#ffd080' : '#ffdf9e');
          this.slashTrailMat.opacity = arcAlpha * 0.62;
          this.slashTrailMesh.scale.set(isHammer ? -1.24 : -1.16, isHammer ? 1.24 : 1.16, 1);
          this.slashTrailMesh.rotation.set(-Math.PI / 2 - 0.14, 0.24, -(ext - 0.3) * 0.48);
        }
      } else {
        // Hit 3: Earthshaker Two-Handed Overhead Executioner Slam (High Overhead -> Ground Smash!)
        this.pelvis.rotation.x = 0.2 * ext;
        this.pelvis.rotation.y = -0.1 * coil + 0.14 * ext;
        this.spine.rotation.x += -0.32 * coil + 0.52 * ext;
        this.spine.rotation.y = -0.14 * coil + 0.18 * ext;
        this.headPivot.rotation.x += -0.2 * coil + 0.14 * ext;

        this.rightShoulder.rotation.set(-2.68 * coil - 0.56 * ext - 0.16, 0, 0.14 * coil + 0.22 * ext);
        this.rightElbow.rotation.x = -0.72 * coil - 0.18 * ext - 0.14;
        this.rightHandSocket.rotation.set(-0.56 * coil + 0.72 * ext, 0, 0.24 * coil + 0.18 * ext);
        this.solveTwoBoneArmIK('left', twoHandGrip);

        if (t >= 0.28 && t <= 0.64) {
          const arcAlpha = Math.sin(((t - 0.28) / 0.36) * Math.PI);
          this.slashTrailMat.color.set(pat === 'thunder_cone' ? '#f6e05e' : '#ffcb6b');
          this.slashTrailMat.opacity = arcAlpha * 0.68;
          this.slashTrailMesh.scale.set(isHammer ? 1.28 : 1.18, isHammer ? 1.28 : 1.18, 1);
          this.slashTrailMesh.rotation.set(-Math.PI / 2 + 0.68, -0.1, (ext - 0.25) * 0.38);
        }
      }
      return;
    }

    // === WEIGHTY 3-HIT 1H MELEE WEAPON COMBO (1H Sword / Mace / Dagger) ===
    // NOTE: rightShoulder is at -X, so -Z = outward right, +Z = inward left across chest;
    // spine.y -Y = wind up right shoulder back, +Y = drive right shoulder forward across left.
    const wHit = view.comboIndex;
    const isStaff =
      view.mainHandVisual === 'quarterstaff' || view.mainHandVisual === 'greathammer';
    const active = Math.max(coil, ext);

    if (wHit === 0) {
      // Hit 1: Heavy Diagonal Forehand Cleave (High Right Shoulder -> Low Left Hip!)
      this.pelvis.rotation.y = -0.34 * coil + 0.38 * ext;
      this.spine.rotation.y = -0.68 * coil + 0.78 * ext;
      this.spine.rotation.x += -0.1 * coil + 0.3 * ext;
      this.headPivot.rotation.y = 0.42 * coil - 0.55 * ext;

      this.rightShoulder.rotation.set(
        -2.35 * coil - 0.48 * ext,
        0,
        -0.68 * coil + 0.62 * ext
      );
      this.rightElbow.rotation.x = -0.82 * coil - 0.1 * ext;
      // Pitch wrist forward (+X) at impact so the sword blade leads diagonally through the target!
      this.rightHandSocket.rotation.set(
        -0.35 * coil + (isStaff ? 0.65 : 0.85) * ext,
        0,
        -0.25 * coil + 0.42 * ext
      );

      // Left arm/shield pulls back smoothly to counterbalance the heavy cleave
      this.leftShoulder.rotation.set(-0.52 * coil + 0.28 * ext, 0, 0.28 * active);
      this.leftElbow.rotation.x = -0.85 * active;

      if (t >= 0.28 && t <= 0.62) {
        const arcAlpha = Math.sin(((t - 0.28) / 0.34) * Math.PI);
        this.slashTrailMat.color.set(pat === 'thunder_cone' ? '#f6e05e' : '#ffdf9e');
        this.slashTrailMat.opacity = arcAlpha * 0.56;
        this.slashTrailMesh.scale.set(isStaff ? 1.12 : 1.0, isStaff ? 1.12 : 1.0, 1);
        this.slashTrailMesh.rotation.set(-Math.PI / 2 + 0.36, -0.28, (ext - 0.3) * 0.45);
      }
    } else if (wHit === 1) {
      // Hit 2: Fierce Reverse Backhand Horizontal Riposte (Low Left Hip -> Wide High Right!)
      this.pelvis.rotation.y = 0.36 * coil - 0.36 * ext;
      this.spine.rotation.y = 0.74 * coil - 0.74 * ext;
      this.spine.rotation.x += 0.16 * coil + 0.14 * ext;
      this.headPivot.rotation.y = -0.45 * coil + 0.52 * ext;

      this.rightShoulder.rotation.set(
        -0.72 * coil - 1.32 * ext,
        0,
        0.78 * coil - 0.92 * ext
      );
      this.rightElbow.rotation.x = -0.65 * coil - 0.08 * ext;
      this.rightHandSocket.rotation.set(
        0.55 * coil + (isStaff ? 0.65 : 0.88) * ext,
        0,
        1.05 * coil - 0.95 * ext
      );

      this.leftShoulder.rotation.set(0.22 * coil - 0.62 * ext, 0, 0.34 * active);
      this.leftElbow.rotation.x = -0.9 * active;

      if (t >= 0.28 && t <= 0.62) {
        const arcAlpha = Math.sin(((t - 0.28) / 0.34) * Math.PI);
        this.slashTrailMat.color.set(pat === 'thunder_cone' ? '#f6e05e' : '#ffdf9e');
        this.slashTrailMat.opacity = arcAlpha * 0.56;
        this.slashTrailMesh.scale.set(isStaff ? -1.12 : -1.0, isStaff ? 1.12 : 1.0, 1);
        this.slashTrailMesh.rotation.set(-Math.PI / 2 - 0.14, 0.24, -(ext - 0.3) * 0.45);
      }
    } else {
      // Hit 3: Crushing Overhead Executioner Slam (High Overhead -> Ground Cleave!)
      this.pelvis.rotation.x = 0.16 * ext;
      this.pelvis.rotation.y = -0.14 * coil + 0.18 * ext;
      this.spine.rotation.x += -0.28 * coil + 0.46 * ext;
      this.spine.rotation.y = -0.22 * coil + 0.26 * ext;
      this.headPivot.rotation.x += -0.18 * coil + 0.12 * ext;

      this.rightShoulder.rotation.set(
        -2.95 * coil - 0.32 * ext,
        0,
        -0.16 * coil + 0.14 * ext
      );
      this.rightElbow.rotation.x = -0.58 * coil - 0.08 * ext;
      this.rightHandSocket.rotation.set(
        -0.48 * coil + (isStaff ? 0.78 : 0.98) * ext,
        0,
        0
      );

      this.leftShoulder.rotation.set(-1.35 * coil + 0.35 * ext, 0, 0.26 * active);
      this.leftElbow.rotation.x = -0.75 * coil - 0.4 * ext;

      if (t >= 0.28 && t <= 0.62) {
        const arcAlpha = Math.sin(((t - 0.28) / 0.34) * Math.PI);
        this.slashTrailMat.color.set(pat === 'thunder_cone' ? '#f6e05e' : '#ffd178');
        this.slashTrailMat.opacity = arcAlpha * 0.62;
        this.slashTrailMesh.scale.set(isStaff ? 1.15 : 1.04, isStaff ? 1.15 : 1.04, 1);
        this.slashTrailMesh.rotation.set(-Math.PI / 2 + 0.65, -0.12, (ext - 0.25) * 0.35);
      }
    }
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
   * Exact analytical 2-bone arm IK in spine-local space: locks the off-hand palm directly
   * onto the weapon's secondary grip anchor (or bowstring nock) across idle, run, and all swings.
   */
  private solveTwoBoneArmIK(side: 'left' | 'right', targetObj: THREE.Object3D): void {
    const shoulder = side === 'left' ? this.leftShoulder : this.rightShoulder;
    const elbow = side === 'left' ? this.leftElbow : this.rightElbow;

    this.root.updateMatrixWorld(true);
    targetObj.getWorldPosition(this.tmpWorldPos);
    this.ikInvSpine.copy(this.spine.matrixWorld).invert();
    this.ikTargetSpine.copy(this.tmpWorldPos).applyMatrix4(this.ikInvSpine);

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
    // Natural anatomical elbow pole: outward, slightly down & back
    this.ikPole.set(side === 'left' ? 0.84 : -0.84, -0.34, -0.44).normalize();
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
  }
}
