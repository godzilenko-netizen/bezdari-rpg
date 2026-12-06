import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { InterpolatedPlayerView } from '../../core/world/polygonWorld';
import { WandererRig } from '../actors/wandererRig';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';

/**
 * 3D Class Selection Stage (Spec Section 2):
 * - Set against a dark night forest clearing & glowing Rift Altar backdrop.
 * - Lineup of 6 character pedestals (Slots 0..5):
 *   - Slot 0 (Active): Leva Jr — Monk (uses the real WandererRig prefab; plays martial demo combo on hover!).
 *   - Slots 1..5 (Locked): 5 featureless grey silhouettes with darkened matte shader («В разработке»).
 */
export class ClassSelectDiorama {
  public readonly group = new THREE.Group();
  public readonly slotPositionsX: readonly number[] = [-4.25, -2.55, -0.85, 0.85, 2.55, 4.25];
  public static readonly STAGE_ORIGIN = { x: 0, y: 0, z: 260 };

  private readonly levaRig: WandererRig;
  private readonly pedestalRings: THREE.Mesh[] = [];
  private readonly ringIdleMat: THREE.MeshBasicMaterial;
  private readonly ringHoverActiveMat: THREE.MeshBasicMaterial;
  private readonly ringHoverLockedMat: THREE.MeshBasicMaterial;
  private readonly stageLight: THREE.PointLight;
  private readonly riftLight: THREE.PointLight;
  private readonly riftCrystal: THREE.Mesh;
  private readonly ownedGeoms: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  private hoveredSlot = -1;
  private demoAnimTime = 0;
  private clock = 0;

  // Reusable synthetic PlayerView for driving Leva's WandererRig with zero allocations!
  private readonly mockView: InterpolatedPlayerView = {
    appearanceId: 'leva_junior',
    position: { x: -4.25, z: 260 },
    groundY: 0,
    velocity: { x: 0, z: 0 },
    speedRatio: 0,
    facingAngle: 0,
    strideBlend: 0,
    gaitPhase: 0,
    stepCount: 0,
    isBarefoot: true,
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
    isUnarmedSwing: true,
    activeSkillPattern: 'basic_combo',
    hasHelm: false,
    hasChest: false,
    hasGloves: false,
    hasBoots: false,
    helmVisual: 'none',
    chestVisual: 'none',
    glovesVisual: 'none',
    bootsVisual: 'none',
    hasCloak: false,
    hasBeltLantern: false,
    hasShield: false,
    offHandVisual: 'none',
    offHandTier: 5,
    mainHandVisual: 'none',
    mainHandTier: 5,
  };

  constructor(private readonly mats: PixelMaterialSet) {
    this.group.position.set(0, 0, 0);
    const oz = ClassSelectDiorama.STAGE_ORIGIN.z;

    // 1. Night Forest Clearing Ground + Rift Altar Backdrop
    const groundGeo = new THREE.CylinderGeometry(13.5, 14.5, 0.25, 28);
    const pedGeo = new THREE.CylinderGeometry(0.62, 0.74, 0.24, 14);
    const ringGeo = new THREE.RingGeometry(0.64, 0.78, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    const pineConeGeo = new THREE.ConeGeometry(1.45, 4.2, 7);
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    const octaGeo = new THREE.OctahedronGeometry(0.75, 0);
    this.ownedGeoms.push(groundGeo, pedGeo, ringGeo, pineConeGeo, boxGeo, cylGeo, octaGeo);

    const floorMat = new THREE.MeshStandardMaterial({ color: '#1F2937', roughness: 0.92 });
    const darkTreeMat = new THREE.MeshStandardMaterial({
      color: '#1F3A2C',
      roughness: 0.92,
      flatShading: true,
    });
    const silhouetteMat = new THREE.MeshStandardMaterial({
      color: '#3E4656',
      emissive: '#181D29',
      emissiveIntensity: 0.35,
      roughness: 0.82,
      metalness: 0.1,
      flatShading: true,
    });
    const riftCrystalMat = new THREE.MeshStandardMaterial({
      color: '#7F5AF0',
      emissive: '#6D28D9',
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    this.ringIdleMat = new THREE.MeshBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });
    this.ringHoverActiveMat = new THREE.MeshBasicMaterial({
      color: '#F6AD55',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.ringHoverLockedMat = new THREE.MeshBasicMaterial({
      color: '#94A3B8',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    this.ownedMats.push(
      floorMat,
      darkTreeMat,
      silhouetteMat,
      riftCrystalMat,
      this.ringIdleMat,
      this.ringHoverActiveMat,
      this.ringHoverLockedMat
    );

    const floor = new THREE.Mesh(groundGeo, floorMat);
    floor.position.set(0, -0.12, oz);
    floor.receiveShadow = true;
    this.group.add(floor);

    // Rift Altar Arch & Floating Crystal behind the lineup
    const archLeft = new THREE.Mesh(boxGeo, this.mats.carvedStone);
    archLeft.scale.set(0.85, 4.2, 0.85);
    archLeft.position.set(-2.6, 2.1, oz - 3.6);
    archLeft.rotation.z = -0.08;
    const archRight = new THREE.Mesh(boxGeo, this.mats.carvedStone);
    archRight.scale.set(0.85, 4.2, 0.85);
    archRight.position.set(2.6, 2.1, oz - 3.6);
    archRight.rotation.z = 0.08;
    this.riftCrystal = new THREE.Mesh(octaGeo, riftCrystalMat);
    this.riftCrystal.scale.set(0.8, 1.75, 0.8);
    this.riftCrystal.position.set(0, 2.65, oz - 3.8);
    this.group.add(archLeft, archRight, this.riftCrystal);

    // Framing dark night pines behind the altar
    const treeCoords = [
      [-7.2, oz - 3.2, 1.15],
      [-5.4, oz - 5.0, 1.35],
      [-2.2, oz - 6.2, 1.25],
      [2.3, oz - 6.1, 1.3],
      [5.5, oz - 4.9, 1.35],
      [7.3, oz - 3.1, 1.15],
    ] as const;
    for (const [tx, tz, sc] of treeCoords) {
      const t = new THREE.Mesh(pineConeGeo, darkTreeMat);
      t.position.set(tx, 2.1 * sc, tz);
      t.scale.setScalar(sc);
      this.group.add(t);
    }

    // 2. Six Character Pedestals in a Line (Slot 0 = Leva Jr, Slots 1..5 = Grey Silhouettes)
    for (let i = 0; i < 6; i++) {
      const sx = this.slotPositionsX[i]!;
      const ped = new THREE.Mesh(pedGeo, this.mats.carvedStone);
      ped.position.set(sx, 0.12, oz);
      ped.receiveShadow = true;
      this.group.add(ped);

      const ring = new THREE.Mesh(ringGeo, this.ringIdleMat);
      ring.position.set(sx, 0.25, oz);
      this.group.add(ring);
      this.pedestalRings.push(ring);

      if (i > 0) {
        // Featureless Grey Silhouette («В разработке»)
        const sil = new THREE.Group();
        sil.position.set(sx, 0.24, oz);
        const legL = new THREE.Mesh(cylGeo, silhouetteMat);
        legL.scale.set(0.28, 0.78, 0.28);
        legL.position.set(-0.12, 0.39, 0);
        const legR = new THREE.Mesh(cylGeo, silhouetteMat);
        legR.scale.set(0.28, 0.78, 0.28);
        legR.position.set(0.12, 0.39, 0);
        const torso = new THREE.Mesh(boxGeo, silhouetteMat);
        torso.scale.set(0.46, 0.68, 0.26);
        torso.position.set(0, 1.1, 0);
        const head = new THREE.Mesh(boxGeo, silhouetteMat);
        head.scale.set(0.28, 0.3, 0.28);
        head.position.set(0, 1.64, 0);
        const armL = new THREE.Mesh(cylGeo, silhouetteMat);
        armL.scale.set(0.22, 0.68, 0.22);
        armL.position.set(-0.32, 1.05, 0);
        armL.rotation.z = 0.12;
        const armR = new THREE.Mesh(cylGeo, silhouetteMat);
        armR.scale.set(0.22, 0.68, 0.22);
        armR.position.set(0.32, 1.05, 0);
        armR.rotation.z = -0.12;
        sil.add(legL, legR, torso, head, armL, armR);
        this.group.add(sil);
      }
    }

    // Slot 0 Active Prefab: Real WandererRig in Leva Jr Monk appearance!
    this.levaRig = new WandererRig(this.mats);
    this.levaRig.setFootArcsVisible(false);
    this.group.add(this.levaRig.root);

    // Stage Key Light + Rift Rim Light
    this.stageLight = new THREE.PointLight('#D6E8FF', 5.4, 24, 1.35);
    this.stageLight.position.set(-1.5, 4.8, oz + 5.6);
    this.riftLight = new THREE.PointLight('#8B5CF6', 3.4, 18, 1.4);
    this.riftLight.position.set(0, 3.0, oz - 3.2);
    this.group.add(this.stageLight, this.riftLight);

    this.group.visible = false;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public setHoveredSlot(slotIndex: number): void {
    if (this.hoveredSlot === slotIndex) return;
    if (slotIndex === 0 && this.hoveredSlot !== 0) {
      this.demoAnimTime = 0;
    }
    this.hoveredSlot = slotIndex;
  }

  public getHoveredSlot(): number {
    return this.hoveredSlot;
  }

  public pickSlotAtWorldX(worldX: number, worldZ: number): number {
    const oz = ClassSelectDiorama.STAGE_ORIGIN.z;
    if (Math.abs(worldZ - oz) > 2.6) return -1;
    let best = -1;
    let bestD = 0.85;
    for (let i = 0; i < 6; i++) {
      const d = Math.abs(worldX - this.slotPositionsX[i]!);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  public update(dt: number): void {
    if (!this.group.visible) return;
    this.clock += dt;

    this.riftCrystal.rotation.y = this.clock * 0.9;
    this.riftCrystal.position.y = 2.65 + Math.sin(this.clock * 2.2) * 0.12;

    for (let i = 0; i < 6; i++) {
      const ring = this.pedestalRings[i]!;
      if (i === this.hoveredSlot) {
        ring.material = i === 0 ? this.ringHoverActiveMat : this.ringHoverLockedMat;
        const p = 1.05 + Math.sin(this.clock * 5.0) * 0.06;
        ring.scale.set(p, 1, p);
      } else {
        ring.material = this.ringIdleMat;
        ring.scale.set(1, 1, 1);
      }
    }

    // Drive Leva Jr's real WandererRig on Pedestal 0:
    // On hover -> play martial 3-hit monk combo demonstration! Otherwise calm breathing stance.
    const sx = this.slotPositionsX[0]!;
    const oz = ClassSelectDiorama.STAGE_ORIGIN.z;
    this.mockView.position.x = sx;
    this.mockView.position.z = oz;
    this.mockView.facingAngle = this.hoveredSlot === 0 ? 0.16 : 0.06;

    if (this.hoveredSlot === 0) {
      this.demoAnimTime += dt;
      const cycle = this.demoAnimTime % 2.1;
      this.mockView.qiCharges = 3;
      if (cycle < 1.5) {
        const hitIdx = Math.min(2, Math.floor(cycle / 0.5)) as 0 | 1 | 2;
        this.mockView.isAttacking = true;
        this.mockView.comboIndex = hitIdx;
        this.mockView.attackProgress = clamp((cycle - hitIdx * 0.5) / 0.5, 0, 1);
      } else {
        this.mockView.isAttacking = false;
        this.mockView.attackProgress = 0;
      }
    } else {
      this.mockView.isAttacking = false;
      this.mockView.attackProgress = 0;
      this.mockView.qiCharges = 0;
    }

    this.levaRig.update(this.mockView, dt, 1.0);
    this.levaRig.root.position.y = 0.24;
  }

  public dispose(): void {
    this.levaRig.dispose();
    for (const g of this.ownedGeoms) g.dispose();
    for (const m of this.ownedMats) m.dispose();
  }
}
