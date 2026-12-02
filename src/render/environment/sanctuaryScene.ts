import * as THREE from 'three';
import { SeededRandom } from '../../core/math/random';
import { Vec2 } from '../../core/math/vec2';
import { PolygonWorld, WorldProp } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { FogLightDescriptor, InteractiveFogField } from './interactiveFogField';

interface BrazierFlameInstance {
  light: THREE.PointLight;
  outerFlame: THREE.Mesh;
  innerFlame: THREE.Mesh;
  baseX: number;
  baseZ: number;
  phaseOffset: number;
}

interface TransientParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotVx?: number;
  rotVy?: number;
  rotVz?: number;
  bounce?: number;
  sharedMat?: boolean;
  gravity: number;
  age: number;
  maxAge: number;
}

interface BloodPoolNode {
  group: THREE.Group;
  mainMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  age: number;
  delaySec: number;
  targetScaleX: number;
  targetScaleZ: number;
  lifeSec: number;
}

interface DummyVisualNode {
  id: string;
  springPivot: THREE.Group;
}

/**
 * 3D Sanctuary Environment with:
 * - Empty Storage Chest (8x6)
 * - Crafting & Progression Workbench (with floating crystal shards & anvil)
 * - Test Item Generator & Disintegrator Obelisk (beside the Crafting Table)
 * - Mirror of Incarnations (toggle between Default Wanderer and "Лёва младший" Monk)
 * - Interactive GLSL Fog Field & Training Dummies
 */
export class SanctuaryEnvironment {
  public readonly group = new THREE.Group();
  private readonly staticSanctuaryGroup = new THREE.Group();
  private staticSanctuaryVisible = true;
  private readonly flames: BrazierFlameInstance[] = [];
  private readonly emberPoints: THREE.Points;
  private readonly emberPositions: Float32Array;
  private readonly emberSpeeds: Float32Array;
  private readonly dustMotes: THREE.Points;
  public readonly interactiveFog: InteractiveFogField;
  private readonly particles: TransientParticle[] = [];
  private readonly bloodPools: BloodPoolNode[] = [];
  private bloodPoolLayerSeq = 0;

  private readonly chestLidPivot = new THREE.Group();
  private readonly chestGlowLight: THREE.PointLight;
  private readonly craftCrystalsOrbit = new THREE.Group();
  private readonly generatorGearRing = new THREE.Group();
  private readonly summonTotemOrbit = new THREE.Group();
  private readonly mirrorSurfaceMesh!: THREE.Mesh;
  private readonly dummyNodes = new Map<string, DummyVisualNode>();

  private readonly puffGeo = new THREE.DodecahedronGeometry(0.082, 0);
  private readonly splinterGeo = new THREE.BoxGeometry(0.035, 0.14, 0.035);
  private readonly bloodDropGeo = new THREE.DodecahedronGeometry(0.048, 0);
  private readonly boneShardGeo = new THREE.BoxGeometry(0.042, 0.145, 0.032);
  private readonly boneChunkGeo = new THREE.DodecahedronGeometry(0.052, 0);
  private readonly bloodMatBright = new THREE.MeshBasicMaterial({ color: '#a8121d' });
  private readonly bloodMatDark = new THREE.MeshBasicMaterial({ color: '#61070e' });
  private readonly boneDustMat = new THREE.MeshBasicMaterial({
    color: '#d8d2c5',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  private readonly bloodPuddleGeoms: THREE.ShapeGeometry[];
  private readonly bloodCoreGeo: THREE.CircleGeometry;
  private readonly bloodSatGeo = new THREE.CircleGeometry(0.075, 8);
  private clock = 0;

  // Pre-allocated PoE-Style Golden Level-Up Pillar + 44 Rising Air Particles (ZERO hot-loop allocations!)
  private static readonly LEVELUP_PARTICLE_COUNT = 44;
  private static readonly LEVELUP_DURATION_SEC = 2.45;
  private readonly levelUpGroup = new THREE.Group();
  private readonly levelUpInnerBeam: THREE.Mesh;
  private readonly levelUpOuterBeam: THREE.Mesh;
  private readonly levelUpInnerBeamMat: THREE.MeshBasicMaterial;
  private readonly levelUpOuterBeamMat: THREE.MeshBasicMaterial;
  private readonly levelUpRingFast: THREE.Mesh;
  private readonly levelUpRingSlow: THREE.Mesh;
  private readonly levelUpRingFastMat: THREE.MeshBasicMaterial;
  private readonly levelUpRingSlowMat: THREE.MeshBasicMaterial;
  private readonly levelUpLight: THREE.PointLight;
  private readonly levelUpSparkMeshes: THREE.Mesh[] = [];
  private readonly levelUpSparkAngle = new Float32Array(SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT);
  private readonly levelUpSparkRadius = new Float32Array(SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT);
  private readonly levelUpSparkVy = new Float32Array(SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT);
  private readonly levelUpSparkVAng = new Float32Array(SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT);
  private readonly levelUpSparkDelay = new Float32Array(SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT);
  private readonly levelUpSparkScale = new Float32Array(SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT);
  private readonly levelUpSparkMatGold: THREE.MeshBasicMaterial;
  private readonly levelUpSparkMatIvory: THREE.MeshBasicMaterial;
  private levelUpActiveAge = -1;

  constructor(private readonly world: PolygonWorld, private readonly mats: PixelMaterialSet) {
    // Pre-build 3 organic irregular multi-lobe blood puddle geometries (shared across all pools!)
    this.bloodPuddleGeoms = [0, 1, 2].map((variant) => {
      const shape = new THREE.Shape();
      const segs = 28;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const r =
          0.62 +
          Math.sin(a * 3 + variant * 2.1) * 0.13 +
          Math.cos(a * 5 - variant * 1.4) * 0.08 +
          Math.sin(a * 7 + variant * 0.9) * 0.045;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      }
      return new THREE.ShapeGeometry(shape);
    });
    this.bloodCoreGeo = new THREE.CircleGeometry(0.36, 16);

    // Pre-build PoE-Style Golden Level-Up Light Pillar + 44 Spiraling Rising Air Particles
    const innerBeamGeo = new THREE.CylinderGeometry(0.28, 0.56, 6.8, 16, 1, true);
    innerBeamGeo.translate(0, 3.4, 0);
    this.levelUpInnerBeamMat = new THREE.MeshBasicMaterial({
      color: '#fff4c2',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.levelUpInnerBeam = new THREE.Mesh(innerBeamGeo, this.levelUpInnerBeamMat);

    const outerBeamGeo = new THREE.CylinderGeometry(0.62, 1.1, 5.8, 16, 1, true);
    outerBeamGeo.translate(0, 2.9, 0);
    this.levelUpOuterBeamMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.levelUpOuterBeam = new THREE.Mesh(outerBeamGeo, this.levelUpOuterBeamMat);

    const ringFastGeo = new THREE.RingGeometry(0.45, 0.72, 32);
    ringFastGeo.rotateX(-Math.PI * 0.5);
    this.levelUpRingFastMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.levelUpRingFast = new THREE.Mesh(ringFastGeo, this.levelUpRingFastMat);
    this.levelUpRingFast.position.y = 0.06;

    const ringSlowGeo = new THREE.RingGeometry(0.65, 0.94, 32);
    ringSlowGeo.rotateX(-Math.PI * 0.5);
    this.levelUpRingSlowMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.levelUpRingSlow = new THREE.Mesh(ringSlowGeo, this.levelUpRingSlowMat);
    this.levelUpRingSlow.position.y = 0.04;

    this.levelUpLight = new THREE.PointLight('#ffcf6b', 0, 12);
    this.levelUpLight.position.set(0, 1.85, 0);

    const sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
    this.levelUpSparkMatGold = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.levelUpSparkMatIvory = new THREE.MeshBasicMaterial({
      color: '#fffbeb',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.levelUpGroup.add(
      this.levelUpInnerBeam,
      this.levelUpOuterBeam,
      this.levelUpRingFast,
      this.levelUpRingSlow,
      this.levelUpLight
    );

    for (let i = 0; i < SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT; i++) {
      const m = new THREE.Mesh(
        sparkGeo,
        i % 3 === 0 ? this.levelUpSparkMatIvory : this.levelUpSparkMatGold
      );
      m.visible = false;
      this.levelUpSparkMeshes.push(m);
      this.levelUpGroup.add(m);
    }
    this.levelUpGroup.visible = false;
    this.group.add(this.levelUpGroup);
    this.group.add(this.staticSanctuaryGroup);

    // 1. Courtyard Flagstone Floor
    const floorGeom = new THREE.CircleGeometry(world.arenaRadius + 1.2, 48);
    const floorMesh = new THREE.Mesh(floorGeom, mats.stoneFloor);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    this.staticSanctuaryGroup.add(floorMesh);

    const outerAbyss = new THREE.Mesh(
      new THREE.RingGeometry(world.arenaRadius + 0.8, 56, 48),
      new THREE.MeshStandardMaterial({ color: '#11161d', roughness: 0.98, metalness: 0.0 })
    );
    outerAbyss.rotation.x = -Math.PI / 2;
    outerAbyss.position.y = -0.04;
    outerAbyss.receiveShadow = true;
    this.staticSanctuaryGroup.add(outerAbyss);

    const innerRing = new THREE.Mesh(new THREE.RingGeometry(5.1, 5.65, 24), mats.carvedStone);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.015;
    innerRing.receiveShadow = true;
    this.staticSanctuaryGroup.add(innerRing);

    const runeRing = new THREE.Mesh(
      new THREE.RingGeometry(2.15, 2.32, 24),
      new THREE.MeshBasicMaterial({
        color: '#ff9638',
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
      })
    );
    runeRing.rotation.x = -Math.PI / 2;
    runeRing.position.y = 0.02;
    this.staticSanctuaryGroup.add(runeRing);

    // 2. Interactive Storage Chest (empty on start)
    this.chestGlowLight = new THREE.PointLight('#ffaa44', 0.4, 5.5, 1.8);
    this.buildSupplyChest();

    // 2B. Interactive Crafting & Progression Workbench
    this.buildCraftingTable();

    // 2C. Interactive Test Item Generator & Disintegrator (right beside Crafting Table)
    this.buildItemGenerator();

    // 2D. Interactive Mirror of Incarnations (Wanderer <-> Leva Jr)
    this.mirrorSurfaceMesh = this.buildAppearanceMirror();

    // 2E. Interactive Summoning Altar («Алтарь Призыва»)
    this.buildSummoningAltar();

    // 3. Three Straw Training Dummies
    for (const d of world.dummies) {
      this.buildTrainingDummy(d.id, d.x, d.z, d.rotationY);
    }

    // 4. Deterministic Static Props
    for (const prop of world.props) {
      this.spawnProp(prop);
    }

    // 5. Rising Brazier Embers
    const emberCount = 96;
    this.emberPositions = new Float32Array(emberCount * 3);
    this.emberSpeeds = new Float32Array(emberCount);
    const rng = new SeededRandom(world.seed ^ 0x7711);
    for (let i = 0; i < emberCount; i++) {
      this.resetEmber(i, rng, true);
    }
    const emberGeom = new THREE.BufferGeometry();
    emberGeom.setAttribute('position', new THREE.BufferAttribute(this.emberPositions, 3));
    this.emberPoints = new THREE.Points(
      emberGeom,
      new THREE.PointsMaterial({
        color: '#ff9a3c',
        size: 0.12,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.staticSanctuaryGroup.add(this.emberPoints);

    // 6. Floating Dust Motes
    const moteCount = 150;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = rng.range(-18, 18);
      motePos[i * 3 + 1] = rng.range(0.4, 5.2);
      motePos[i * 3 + 2] = rng.range(-18, 18);
    }
    const moteGeom = new THREE.BufferGeometry();
    moteGeom.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.dustMotes = new THREE.Points(
      moteGeom,
      new THREE.PointsMaterial({
        color: '#cbd8e8',
        size: 0.075,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      })
    );
    this.staticSanctuaryGroup.add(this.dustMotes);

    // 7. Interactive Light-Scattering & Lantern-Dispersing GLSL Fog Field
    const fogLights: FogLightDescriptor[] = this.flames.map((f) => ({
      x: f.baseX,
      y: 1.5,
      z: f.baseZ,
      colorHex: '#ff8c32',
    }));
    fogLights.push(
      { x: world.craftingTable.x, y: 1.4, z: world.craftingTable.z, colorHex: '#63b3ed' },
      { x: world.appearanceMirror.x, y: 1.5, z: world.appearanceMirror.z, colorHex: '#8ad4ff' }
    );
    this.interactiveFog = new InteractiveFogField(fogLights);
    this.staticSanctuaryGroup.add(this.interactiveFog.group);
  }

  public setStaticSanctuaryVisible(visible: boolean): void {
    this.staticSanctuaryVisible = visible;
    this.staticSanctuaryGroup.visible = visible;
  }

  private buildSupplyChest(): void {
    const c = this.world.chest;
    const chestHolder = new THREE.Group();
    chestHolder.position.set(c.x, 0, c.z);
    chestHolder.rotation.y = c.rotationY;

    const baseBox = this.shadowMesh(
      new THREE.BoxGeometry(1.06, 0.52, 0.68),
      this.mats.roughTimber
    );
    baseBox.position.y = 0.26;

    const ironBandL = this.shadowMesh(
      new THREE.BoxGeometry(0.1, 0.54, 0.72),
      this.mats.hammeredIron
    );
    ironBandL.position.set(-0.36, 0.27, 0);
    const ironBandR = ironBandL.clone();
    ironBandR.position.x = 0.36;

    const lockPlate = this.shadowMesh(
      new THREE.BoxGeometry(0.16, 0.2, 0.05),
      this.mats.agedBronze
    );
    lockPlate.position.set(0, 0.46, 0.35);

    this.chestLidPivot.position.set(0, 0.52, -0.34);
    const lidBody = this.shadowMesh(
      new THREE.BoxGeometry(1.08, 0.22, 0.7),
      this.mats.roughTimber
    );
    lidBody.position.set(0, 0.11, 0.34);

    const lidArch = this.shadowMesh(
      new THREE.CylinderGeometry(0.34, 0.34, 1.06, 6, 1, false, 0, Math.PI),
      this.mats.roughTimber
    );
    lidArch.rotation.z = Math.PI / 2;
    lidArch.rotation.x = -Math.PI / 2;
    lidArch.position.set(0, 0.14, 0.34);

    const lidStrapL = this.shadowMesh(
      new THREE.BoxGeometry(0.11, 0.26, 0.73),
      this.mats.hammeredIron
    );
    lidStrapL.position.set(-0.36, 0.12, 0.34);
    const lidStrapR = lidStrapL.clone();
    lidStrapR.position.x = 0.36;

    this.chestLidPivot.add(lidBody, lidArch, lidStrapL, lidStrapR);
    this.chestGlowLight.position.set(0, 0.72, 0.05);
    chestHolder.add(baseBox, ironBandL, ironBandR, lockPlate, this.chestLidPivot, this.chestGlowLight);
    this.staticSanctuaryGroup.add(chestHolder);
  }

  /**
   * 3D Crafting & Progression Workbench ("Стол Прокачки и Крафта")
   */
  private buildCraftingTable(): void {
    const st = this.world.craftingTable;
    const holder = new THREE.Group();
    holder.position.set(st.x, 0, st.z);
    holder.rotation.y = st.rotationY;

    // 4 heavy timber legs + crossbeams + thick slab tabletop
    for (const lx of [-0.62, 0.62]) {
      for (const lz of [-0.36, 0.36]) {
        const leg = this.shadowMesh(new THREE.BoxGeometry(0.14, 0.84, 0.14), this.mats.roughTimber);
        leg.position.set(lx, 0.42, lz);
        holder.add(leg);
      }
    }
    const tabletop = this.shadowMesh(new THREE.BoxGeometry(1.56, 0.14, 0.96), this.mats.roughTimber);
    tabletop.position.y = 0.88;
    const bronzeTrim = this.shadowMesh(
      new THREE.BoxGeometry(1.6, 0.06, 1.0),
      this.mats.agedBronze
    );
    bronzeTrim.position.y = 0.89;

    // Central Runic Anvil Pad
    const anvilPad = this.shadowMesh(
      new THREE.CylinderGeometry(0.28, 0.32, 0.09, 8),
      this.mats.hammeredIron
    );
    anvilPad.position.set(-0.18, 0.99, 0);

    // Blacksmith Hammer resting on table
    const hammerHandle = this.shadowMesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.38, 6),
      this.mats.roughTimber
    );
    hammerHandle.position.set(0.38, 0.97, 0.14);
    hammerHandle.rotation.z = Math.PI * 0.5;
    hammerHandle.rotation.y = 0.45;
    const hammerHead = this.shadowMesh(
      new THREE.BoxGeometry(0.14, 0.09, 0.09),
      this.mats.hammeredIron
    );
    hammerHead.position.set(0.52, 0.99, 0.06);
    hammerHead.rotation.y = 0.45;

    // Orbiting cluster of the 6 glowing Crafting Stones!
    this.craftCrystalsOrbit.position.set(-0.18, 1.32, 0);
    const stoneHexes = ['#4299E1', '#ECC94B', '#F6AD55', '#9F7AEA', '#FC8181', '#68D391'];
    stoneHexes.forEach((hex, idx) => {
      const a = (idx / stoneHexes.length) * Math.PI * 2;
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.065, 0),
        new THREE.MeshBasicMaterial({ color: hex })
      );
      gem.position.set(Math.cos(a) * 0.24, (idx % 2) * 0.06, Math.sin(a) * 0.24);
      this.craftCrystalsOrbit.add(gem);
    });

    const benchLight = new THREE.PointLight('#63b3ed', 2.2, 6.8, 1.7);
    benchLight.position.set(0, 1.55, 0);

    holder.add(
      tabletop,
      bronzeTrim,
      anvilPad,
      hammerHandle,
      hammerHead,
      this.craftCrystalsOrbit,
      benchLight
    );
    this.staticSanctuaryGroup.add(holder);
  }

  /**
   * 3D Test Item Generator & Disintegrator Obelisk right beside the Crafting Table!
   */
  private buildItemGenerator(): void {
    const gen = this.world.itemGenerator;
    const holder = new THREE.Group();
    holder.position.set(gen.x, 0, gen.z);
    holder.rotation.y = gen.rotationY;

    const plinth = this.shadowMesh(
      new THREE.CylinderGeometry(0.46, 0.56, 0.28, 8),
      this.mats.carvedStone
    );
    plinth.position.y = 0.14;

    const column = this.shadowMesh(
      new THREE.CylinderGeometry(0.28, 0.36, 0.86, 8),
      this.mats.hammeredIron
    );
    column.position.y = 0.71;

    // Disintegrator furnace bowl at side
    const furnace = this.shadowMesh(
      new THREE.CylinderGeometry(0.22, 0.16, 0.34, 6),
      this.mats.hammeredIron
    );
    furnace.position.set(0.36, 0.42, 0.12);
    const furnaceEmber = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.14, 0),
      this.mats.emberGlow
    );
    furnaceEmber.position.set(0.36, 0.6, 0.12);

    this.generatorGearRing.position.set(0, 1.38, 0);
    const ringA = this.shadowMesh(
      new THREE.TorusGeometry(0.25, 0.032, 6, 12),
      this.mats.agedBronze
    );
    const coreGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      this.mats.arcaneCrystal
    );
    this.generatorGearRing.add(ringA, coreGem);

    const genLight = new THREE.PointLight('#ecc94b', 1.8, 5.5, 1.8);
    genLight.position.set(0, 1.5, 0);

    holder.add(plinth, column, furnace, furnaceEmber, this.generatorGearRing, genLight);
    this.staticSanctuaryGroup.add(holder);
  }

  /**
   * 3D Ornate Standing Mirror of Incarnations ("Зеркало Облика: Попаданец <-> Лёва младший")
   */
  private buildAppearanceMirror(): THREE.Mesh {
    const mir = this.world.appearanceMirror;
    const holder = new THREE.Group();
    holder.position.set(mir.x, 0, mir.z);
    holder.rotation.y = mir.rotationY;

    const step1 = this.shadowMesh(new THREE.BoxGeometry(1.24, 0.16, 0.68), this.mats.carvedStone);
    step1.position.y = 0.08;
    const step2 = this.shadowMesh(new THREE.BoxGeometry(1.02, 0.14, 0.5), this.mats.carvedStone);
    step2.position.y = 0.22;

    const pillarL = this.shadowMesh(
      new THREE.CylinderGeometry(0.068, 0.082, 1.92, 6),
      this.mats.agedBronze
    );
    pillarL.position.set(-0.44, 1.18, 0);
    const pillarR = pillarL.clone();
    pillarR.position.x = 0.44;

    const crestArch = this.shadowMesh(
      new THREE.ConeGeometry(0.58, 0.44, 4),
      this.mats.agedBronze
    );
    crestArch.position.set(0, 2.28, 0);
    crestArch.rotation.y = Math.PI * 0.25;
    crestArch.scale.set(1.12, 1, 0.34);

    const backing = this.shadowMesh(
      new THREE.BoxGeometry(0.82, 1.76, 0.06),
      this.mats.hammeredIron
    );
    backing.position.set(0, 1.16, -0.02);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.68), this.mats.mirrorGlass);
    glass.position.set(0, 1.16, 0.022);

    const mirrorLight = new THREE.PointLight('#8ad4ff', 2.1, 6.2, 1.7);
    mirrorLight.position.set(0, 1.45, 0.45);

    holder.add(step1, step2, pillarL, pillarR, crestArch, backing, glass, mirrorLight);
    this.staticSanctuaryGroup.add(holder);
    return glass;
  }

  /**
   * 3D Dark-Fantasy Summoning Altar («Алтарь Призыва») for spawning test mobs in the Sanctuary.
   */
  private buildSummoningAltar(): void {
    const altar = this.world.summoningAltar;
    const holder = new THREE.Group();
    holder.position.set(altar.x, 0, altar.z);
    holder.rotation.y = altar.rotationY;

    // Crimson-violet glowing summoning rune circle on flagstones
    const runeMat = new THREE.MeshBasicMaterial({
      color: '#d9384a',
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.9, 24), runeMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.022;
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.54, 16), runeMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.024;

    // Stepped obsidian-stone ritual pedestal
    const baseStep = this.shadowMesh(
      new THREE.CylinderGeometry(0.62, 0.72, 0.22, 8),
      this.mats.carvedStone
    );
    baseStep.position.y = 0.11;
    const altarPillar = this.shadowMesh(
      new THREE.CylinderGeometry(0.32, 0.44, 0.88, 7),
      this.mats.carvedStone
    );
    altarPillar.position.y = 0.66;
    const ironCrown = this.shadowMesh(
      new THREE.CylinderGeometry(0.46, 0.34, 0.16, 8),
      this.mats.hammeredIron
    );
    ironCrown.position.y = 1.14;

    // 4 Iron Corner Spikes around the crown
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const spike = this.shadowMesh(new THREE.ConeGeometry(0.06, 0.34, 4), this.mats.hammeredIron);
      spike.position.set(Math.cos(a) * 0.38, 1.34, Math.sin(a) * 0.38);
      spike.rotation.z = -Math.cos(a) * 0.22;
      spike.rotation.x = Math.sin(a) * 0.22;
      holder.add(spike);
    }

    // Floating rotating bone-skull & crimson soul-crystal totem above altar
    this.summonTotemOrbit.position.set(0, 1.62, 0);
    const skullCore = this.shadowMesh(new THREE.DodecahedronGeometry(0.18, 0), this.mats.agedBone);
    skullCore.scale.set(0.95, 1.08, 1.02);
    const skullRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.024, 6, 16),
      new THREE.MeshBasicMaterial({ color: '#f56565' })
    );
    skullRing.rotation.x = Math.PI * 0.35;
    const eyeGlowMat = new THREE.MeshBasicMaterial({ color: '#ff4d6d' });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.03), eyeGlowMat);
    eyeL.position.set(-0.06, 0.03, 0.16);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.03), eyeGlowMat);
    eyeR.position.set(0.06, 0.03, 0.16);
    this.summonTotemOrbit.add(skullCore, skullRing, eyeL, eyeR);

    const altarLight = new THREE.PointLight('#e53e3e', 2.2, 6.8, 1.7);
    altarLight.position.set(0, 1.75, 0);

    holder.add(
      outerRing,
      innerRing,
      baseStep,
      altarPillar,
      ironCrown,
      this.summonTotemOrbit,
      altarLight
    );
    this.staticSanctuaryGroup.add(holder);
  }

  private buildTrainingDummy(id: string, x: number, z: number, rotY: number): void {
    const baseHolder = new THREE.Group();
    baseHolder.position.set(x, 0, z);
    baseHolder.rotation.y = rotY;

    const standPlate = this.shadowMesh(
      new THREE.CylinderGeometry(0.42, 0.48, 0.12, 8),
      this.mats.roughTimber
    );
    standPlate.position.y = 0.06;
    baseHolder.add(standPlate);

    const springPivot = new THREE.Group();
    springPivot.position.y = 0.1;
    baseHolder.add(springPivot);

    const post = this.shadowMesh(
      new THREE.CylinderGeometry(0.08, 0.095, 1.65, 6),
      this.mats.roughTimber
    );
    post.position.y = 0.82;

    const crossArms = this.shadowMesh(
      new THREE.BoxGeometry(1.08, 0.11, 0.11),
      this.mats.roughTimber
    );
    crossArms.position.y = 1.24;

    const strawBody = this.shadowMesh(
      new THREE.CylinderGeometry(0.25, 0.22, 0.68, 7),
      this.mats.strawBurlap
    );
    strawBody.position.y = 1.05;

    const ropeBelt = this.shadowMesh(
      new THREE.CylinderGeometry(0.235, 0.235, 0.07, 7),
      this.mats.darkBootsLeather
    );
    ropeBelt.position.y = 0.86;

    const strawHead = this.shadowMesh(
      new THREE.DodecahedronGeometry(0.2, 0),
      this.mats.strawBurlap
    );
    strawHead.position.y = 1.58;

    const targetMark = new THREE.Mesh(
      new THREE.RingGeometry(0.07, 0.13, 12),
      new THREE.MeshBasicMaterial({ color: '#a82820', side: THREE.DoubleSide })
    );
    targetMark.position.set(0, 1.12, 0.252);

    springPivot.add(post, crossArms, strawBody, ropeBelt, strawHead, targetMark);
    this.staticSanctuaryGroup.add(baseHolder);
    this.dummyNodes.set(id, { id, springPivot });
  }

  private pushParticle(p: TransientParticle): void {
    if (this.particles.length >= 140) {
      const oldest = this.particles.shift()!;
      this.group.remove(oldest.mesh);
      if (!oldest.sharedMat) {
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    this.particles.push(p);
  }

  public spawnDummyHitSplinters(worldX: number, worldZ: number, isCrit: boolean): void {
    const count = isCrit ? 12 : 7;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#d8b26e' : '#9c6c3e',
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.splinterGeo, mat);
      mesh.position.set(
        worldX + (Math.random() - 0.5) * 0.28,
        1.05 + (Math.random() - 0.5) * 0.35,
        worldZ + (Math.random() - 0.5) * 0.28
      );
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.group.add(mesh);
      this.pushParticle({
        mesh,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 1.8 + Math.random() * 2.4,
        vz: (Math.random() - 0.5) * 3.4,
        rotVx: (Math.random() - 0.5) * 10,
        rotVy: (Math.random() - 0.5) * 10,
        gravity: 9.2,
        age: 0,
        maxAge: 0.52,
      });
    }
  }

  /**
   * Arterial crimson blood droplet spray when striking or killing fleshy enemies (Goblins).
   */
  public spawnBloodImpact(
    worldX: number,
    worldZ: number,
    impactAngle: number,
    isCrit: boolean,
    isKill: boolean
  ): void {
    const count = isKill ? 18 : isCrit ? 13 : 8;
    const dirX = Math.sin(impactAngle);
    const dirZ = Math.cos(impactAngle);
    for (let i = 0; i < count; i++) {
      const mat = i % 3 === 0 ? this.bloodMatDark : this.bloodMatBright;
      const mesh = new THREE.Mesh(this.bloodDropGeo, mat);
      const s = 0.55 + Math.random() * (isKill ? 1.15 : 0.78);
      mesh.scale.set(s, s * 0.85, s * 1.15);
      mesh.position.set(
        worldX + (Math.random() - 0.5) * 0.26,
        0.78 + (Math.random() - 0.5) * 0.32,
        worldZ + (Math.random() - 0.5) * 0.26
      );
      this.group.add(mesh);

      const spread = (Math.random() - 0.5) * 1.6;
      const spd = (isKill ? 2.2 : 1.4) + Math.random() * (isKill ? 3.2 : 2.3);
      const ang = impactAngle + spread;
      this.pushParticle({
        mesh,
        vx: Math.sin(ang) * spd + dirX * 0.6,
        vy: 1.4 + Math.random() * (isKill ? 3.1 : 2.2),
        vz: Math.cos(ang) * spd + dirZ * 0.6,
        bounce: 0.08,
        sharedMat: true,
        gravity: 13.5,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.28,
      });
    }
  }

  /**
   * Immersive simulative expanding glossy wet blood pool on Goblin death!
   * Creeps organically outward across the flagstones via a viscous fluid curve (1 - exp(-t)),
   * glistens under torchlight, and gradually dries & fades out (capped at 24 active pools).
   */
  public spawnBloodPool(worldX: number, worldZ: number, impactAngle: number): void {
    if (this.bloodPools.length >= 24) {
      const oldest = this.bloodPools.shift()!;
      this.group.remove(oldest.group);
      oldest.mainMat.dispose();
      oldest.coreMat.dispose();
    }

    const variant = this.bloodPoolLayerSeq % this.bloodPuddleGeoms.length;
    const yOffset = 0.014 + (this.bloodPoolLayerSeq % 16) * 0.0005;
    this.bloodPoolLayerSeq++;

    const mainMat = new THREE.MeshStandardMaterial({
      color: '#6e0710',
      emissive: '#260306',
      emissiveIntensity: 0.5,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#340307',
      emissive: '#140103',
      emissiveIntensity: 0.35,
      roughness: 0.1,
      metalness: 0.22,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });

    const poolGroup = new THREE.Group();
    // Spawn directly underneath the landed corpse's actual world torso coordinates!
    poolGroup.position.set(worldX, yOffset, worldZ);
    poolGroup.rotation.y = impactAngle + (Math.random() - 0.5) * 0.9;
    poolGroup.scale.set(0.08, 1, 0.08);

    const puddleMesh = new THREE.Mesh(this.bloodPuddleGeoms[variant]!, mainMat);
    puddleMesh.rotation.x = -Math.PI / 2;
    const coreMesh = new THREE.Mesh(this.bloodCoreGeo, coreMat);
    coreMesh.rotation.x = -Math.PI / 2;
    coreMesh.position.y = 0.002;
    poolGroup.add(puddleMesh, coreMesh);

    // 4 organic satellite micro-splatter droplets around the main pool
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2 + Math.random() * 0.9;
      const dist = 0.66 + Math.random() * 0.34;
      const drop = new THREE.Mesh(this.bloodSatGeo, mainMat);
      drop.rotation.x = -Math.PI / 2;
      drop.position.set(Math.cos(a) * dist, 0.001, Math.sin(a) * dist);
      drop.scale.setScalar(0.55 + Math.random() * 0.85);
      poolGroup.add(drop);
    }

    this.group.add(poolGroup);
    this.bloodPools.push({
      group: poolGroup,
      mainMat,
      coreMat,
      age: 0,
      delaySec: 0.05,
      targetScaleX: 0.92 + Math.random() * 0.36,
      targetScaleZ: 0.95 + Math.random() * 0.42,
      lifeSec: 20.0,
    });
  }

  /**
   * Single glistening blood droplet dripping off the Hero's bloody weapon or armor onto the flagstones!
   */
  public spawnBloodDrip(worldX: number, worldY: number, worldZ: number): void {
    const mesh = new THREE.Mesh(this.bloodDropGeo, this.bloodMatBright);
    mesh.scale.set(0.42, 0.72, 0.42);
    mesh.position.set(
      worldX + (Math.random() - 0.5) * 0.14,
      Math.max(0.25, worldY),
      worldZ + (Math.random() - 0.5) * 0.14
    );
    this.group.add(mesh);
    this.pushParticle({
      mesh,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -0.2,
      vz: (Math.random() - 0.5) * 0.25,
      bounce: 0.05,
      sharedMat: true,
      gravity: 11.5,
      age: 0,
      maxAge: 0.75,
    });
  }

  /**
   * Tumbling ivory bone shards & rib chunks bouncing across flagstones for Skeleton Archers (ZERO blood!).
   */
  public spawnBoneShatter(
    worldX: number,
    worldZ: number,
    impactAngle: number,
    isCrit: boolean,
    isKill: boolean
  ): void {
    const count = isKill ? 18 : isCrit ? 12 : 7;
    for (let i = 0; i < count; i++) {
      const geo = i % 3 === 0 ? this.boneChunkGeo : this.boneShardGeo;
      const mesh = new THREE.Mesh(geo, this.mats.agedBone);
      const s = 0.72 + Math.random() * (isKill ? 0.75 : 0.45);
      mesh.scale.setScalar(s);
      mesh.position.set(
        worldX + (Math.random() - 0.5) * 0.3,
        0.95 + (Math.random() - 0.5) * 0.4,
        worldZ + (Math.random() - 0.5) * 0.3
      );
      mesh.rotation.set(Math.random() * 4, Math.random() * 4, Math.random() * 4);
      this.group.add(mesh);

      const ang = impactAngle + (Math.random() - 0.5) * 2.1;
      const spd = (isKill ? 2.1 : 1.4) + Math.random() * (isKill ? 3.1 : 2.2);
      this.pushParticle({
        mesh,
        vx: Math.sin(ang) * spd,
        vy: 1.8 + Math.random() * (isKill ? 3.4 : 2.3),
        vz: Math.cos(ang) * spd,
        rotVx: (Math.random() - 0.5) * 16,
        rotVy: (Math.random() - 0.5) * 16,
        rotVz: (Math.random() - 0.5) * 14,
        bounce: 0.42,
        sharedMat: true,
        gravity: 12.8,
        age: 0,
        maxAge: isKill ? 1.15 + Math.random() * 0.45 : 0.65 + Math.random() * 0.25,
      });
    }

    // Subtle pale bone-dust puff on hit/kill
    const puffCount = isKill ? 4 : 2;
    for (let i = 0; i < puffCount; i++) {
      const mesh = new THREE.Mesh(this.puffGeo, this.boneDustMat);
      mesh.position.set(
        worldX + (Math.random() - 0.5) * 0.35,
        0.85 + Math.random() * 0.35,
        worldZ + (Math.random() - 0.5) * 0.35
      );
      this.group.add(mesh);
      this.pushParticle({
        mesh,
        vx: (Math.random() - 0.5) * 1.1,
        vy: 0.45 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 1.1,
        sharedMat: true,
        gravity: 0,
        age: 0,
        maxAge: 0.55,
      });
    }
  }

  /**
   * Spawns a dramatic 3D expanding Qi / Elemental shockwave ring + rising sparks for Active Skills!
   */
  public spawnSkillBurstEffect(
    worldX: number,
    worldZ: number,
    radius: number,
    colorHex: string
  ): void {
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.55, radius * 0.72, 28),
      ringMat
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(worldX, 0.08, worldZ);
    this.group.add(ringMesh);
    this.particles.push({
      mesh: ringMesh,
      vx: 0,
      vy: 0.12,
      vz: 0,
      gravity: 0,
      age: 0,
      maxAge: 0.42,
    });

    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const sparkMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      });
      const spark = new THREE.Mesh(this.puffGeo, sparkMat);
      spark.position.set(
        worldX + Math.cos(a) * radius * 0.45,
        0.35,
        worldZ + Math.sin(a) * radius * 0.45
      );
      spark.scale.setScalar(0.75);
      this.group.add(spark);
      this.particles.push({
        mesh: spark,
        vx: Math.cos(a) * radius * 1.4,
        vy: 1.6 + Math.random() * 1.4,
        vz: Math.sin(a) * radius * 1.4,
        gravity: 3.5,
        age: 0,
        maxAge: 0.45,
      });
    }
  }

  public spawnLevelUpEffect(worldX: number, worldZ: number): void {
    this.levelUpActiveAge = 0;
    this.levelUpGroup.position.set(worldX, 0, worldZ);
    this.levelUpGroup.visible = true;

    for (let i = 0; i < SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT; i++) {
      const t = i / SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT;
      this.levelUpSparkAngle[i] = t * Math.PI * 6 + (i % 5) * 0.45;
      this.levelUpSparkRadius[i] = 0.25 + (i % 7) * 0.16;
      this.levelUpSparkVy[i] = 1.65 + (i % 6) * 0.48;
      this.levelUpSparkVAng[i] = (i % 2 === 0 ? 1 : -1) * (1.8 + (i % 4) * 0.65);
      this.levelUpSparkDelay[i] = (i % 11) * 0.055;
      this.levelUpSparkScale[i] = 0.65 + (i % 4) * 0.32;
      const m = this.levelUpSparkMeshes[i]!;
      m.visible = false;
    }
  }

  public spawnFootstepDust(pos: Vec2, facingAngle: number, stepIndex: number, heavy = false): void {
    const side = stepIndex % 2 === 0 ? 1 : -1;
    const rightX = Math.cos(facingAngle) * 0.14 * side;
    const rightZ = -Math.sin(facingAngle) * 0.14 * side;
    const count = heavy ? 5 : 2;

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#9e978e',
        transparent: true,
        opacity: heavy ? 0.58 : 0.42,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(
        pos.x + rightX + (Math.random() - 0.5) * 0.22,
        0.07,
        pos.z + rightZ + (Math.random() - 0.5) * 0.22
      );
      mesh.scale.setScalar(heavy ? 0.9 : 0.62);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * (heavy ? 0.9 : 0.35),
        vy: 0.34 + Math.random() * 0.32,
        vz: (Math.random() - 0.5) * (heavy ? 0.9 : 0.35),
        gravity: 0,
        age: 0,
        maxAge: 0.44,
      });
    }
  }

  private resetEmber(index: number, rng: SeededRandom, randomHeight: boolean): void {
    if (this.flames.length === 0) return;
    const source = this.flames[index % this.flames.length]!;
    this.emberPositions[index * 3] = source.baseX + rng.range(-0.26, 0.26);
    this.emberPositions[index * 3 + 1] = randomHeight ? rng.range(1.15, 3.4) : 1.15;
    this.emberPositions[index * 3 + 2] = source.baseZ + rng.range(-0.26, 0.26);
    this.emberSpeeds[index] = rng.range(0.55, 1.35);
  }

  private spawnProp(prop: WorldProp): void {
    const holder = new THREE.Group();
    holder.position.set(prop.x, 0, prop.z);
    holder.rotation.y = prop.rotationY;
    holder.scale.setScalar(prop.scale);

    switch (prop.kind) {
      case 'runestone':
        this.buildRunestone(holder);
        break;
      case 'brazier':
        this.buildBrazier(holder, prop.x, prop.z);
        break;
      case 'pillar_intact':
        this.buildPillar(holder, false);
        break;
      case 'pillar_broken':
        this.buildPillar(holder, true);
        break;
      case 'ruined_arch':
        this.buildRuinedArch(holder);
        break;
      case 'weapon_rack':
        this.buildWeaponRack(holder);
        break;
      case 'crate_cluster':
        this.buildCrateCluster(holder);
        break;
      case 'pine_tree':
        this.buildValheimPine(holder);
        break;
      case 'boulder':
        this.buildBoulder(holder);
        break;
    }
    this.staticSanctuaryGroup.add(holder);
  }

  private buildRunestone(holder: THREE.Group): void {
    const dais1 = this.shadowMesh(new THREE.CylinderGeometry(1.15, 1.32, 0.24, 8), this.mats.carvedStone);
    dais1.position.y = 0.12;
    const dais2 = this.shadowMesh(new THREE.CylinderGeometry(0.82, 0.96, 0.22, 8), this.mats.carvedStone);
    dais2.position.y = 0.34;
    const monolith = this.shadowMesh(new THREE.BoxGeometry(0.82, 2.35, 0.44), this.mats.runeStoneGlow);
    monolith.position.y = 1.55;
    monolith.rotation.z = 0.03;
    const cap = this.shadowMesh(new THREE.ConeGeometry(0.56, 0.55, 4), this.mats.carvedStone);
    cap.position.y = 2.98;
    cap.rotation.y = Math.PI / 4;
    holder.add(dais1, dais2, monolith, cap);
  }

  private buildBrazier(holder: THREE.Group, worldX: number, worldZ: number): void {
    const pedestal = this.shadowMesh(new THREE.CylinderGeometry(0.36, 0.52, 0.62, 6), this.mats.carvedStone);
    pedestal.position.y = 0.31;
    const bowl = this.shadowMesh(new THREE.CylinderGeometry(0.54, 0.26, 0.42, 7), this.mats.hammeredIron);
    bowl.position.y = 0.82;
    const coals = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 0), this.mats.emberGlow);
    coals.position.y = 0.98;
    coals.scale.set(1.1, 0.48, 1.1);

    const outerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.31, 0.82, 5),
      new THREE.MeshBasicMaterial({ color: '#ff6e1a', transparent: true, opacity: 0.88 })
    );
    outerFlame.position.y = 1.36;

    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.17, 0.54, 5),
      new THREE.MeshBasicMaterial({ color: '#ffd66b', transparent: true, opacity: 0.95 })
    );
    innerFlame.position.y = 1.28;

    const light = new THREE.PointLight('#ff8c32', 4.2, 14.5, 1.65);
    light.position.set(0, 1.75, 0);
    // PointLight cubemap shadows cost 6 full-scene render passes per brazier (24 passes total!).
    // Keep warm flickering PointLight illumination while directionalMoon handles crisp shadows.
    light.castShadow = false;

    this.flames.push({
      light,
      outerFlame,
      innerFlame,
      baseX: worldX,
      baseZ: worldZ,
      phaseOffset: Math.abs(worldX * 1.7 + worldZ * 2.3),
    });
    holder.add(pedestal, bowl, coals, outerFlame, innerFlame, light);
  }

  private buildPillar(holder: THREE.Group, broken: boolean): void {
    const plinth = this.shadowMesh(new THREE.BoxGeometry(1.18, 0.42, 1.18), this.mats.carvedStone);
    plinth.position.y = 0.21;
    holder.add(plinth);

    const shaftHeight = broken ? 1.85 : 3.65;
    const shaft = this.shadowMesh(
      new THREE.CylinderGeometry(0.44, 0.5, shaftHeight, 8),
      this.mats.carvedStone
    );
    shaft.position.y = 0.42 + shaftHeight / 2;
    holder.add(shaft);

    if (!broken) {
      const capital = this.shadowMesh(new THREE.BoxGeometry(1.16, 0.36, 1.16), this.mats.carvedStone);
      capital.position.y = 0.42 + shaftHeight + 0.18;
      holder.add(capital);
    } else {
      const rubble = this.shadowMesh(new THREE.DodecahedronGeometry(0.38, 0), this.mats.carvedStone);
      rubble.position.set(0.55, 0.24, 0.35);
      holder.add(rubble);
    }
  }

  private buildRuinedArch(holder: THREE.Group): void {
    const leftPier = this.shadowMesh(new THREE.BoxGeometry(1.1, 4.1, 1.1), this.mats.carvedStone);
    leftPier.position.set(-1.9, 2.05, 0);
    const rightPier = this.shadowMesh(new THREE.BoxGeometry(1.1, 4.1, 1.1), this.mats.carvedStone);
    rightPier.position.set(1.9, 2.05, 0);
    const lintel = this.shadowMesh(new THREE.BoxGeometry(5.2, 0.68, 1.24), this.mats.carvedStone);
    lintel.position.set(0, 4.35, 0);
    const gableL = this.shadowMesh(new THREE.BoxGeometry(2.5, 0.46, 0.95), this.mats.carvedStone);
    gableL.position.set(-1.05, 4.95, 0);
    gableL.rotation.z = 0.32;
    const gableR = this.shadowMesh(new THREE.BoxGeometry(2.5, 0.46, 0.95), this.mats.carvedStone);
    gableR.position.set(1.05, 4.95, 0);
    gableR.rotation.z = -0.32;
    holder.add(leftPier, rightPier, lintel, gableL, gableR);
  }

  private buildWeaponRack(holder: THREE.Group): void {
    const postL = this.shadowMesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), this.mats.roughTimber);
    postL.position.set(0, 0.77, -0.85);
    const postR = postL.clone();
    postR.position.z = 0.85;
    const barTop = this.shadowMesh(new THREE.BoxGeometry(0.16, 0.12, 1.95), this.mats.roughTimber);
    barTop.position.set(0, 1.32, 0);
    const barLow = barTop.clone();
    barLow.position.y = 0.48;
    holder.add(postL, postR, barTop, barLow);

    for (let i = -1; i <= 1; i++) {
      const blade = this.shadowMesh(new THREE.BoxGeometry(0.05, 1.28, 0.11), this.mats.hammeredIron);
      blade.position.set(0.09, 0.92, i * 0.48);
      blade.rotation.z = 0.14;
      const guard = this.shadowMesh(new THREE.BoxGeometry(0.07, 0.05, 0.3), this.mats.agedBronze);
      guard.position.set(0.02, 1.42, i * 0.48);
      holder.add(blade, guard);
    }
  }

  private buildCrateCluster(holder: THREE.Group): void {
    const crate1 = this.shadowMesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), this.mats.roughTimber);
    crate1.position.set(-0.32, 0.46, -0.2);
    const band1 = this.shadowMesh(new THREE.BoxGeometry(0.95, 0.1, 0.95), this.mats.hammeredIron);
    band1.position.set(-0.32, 0.78, -0.2);
    const barrel = this.shadowMesh(new THREE.CylinderGeometry(0.38, 0.42, 0.98, 8), this.mats.roughTimber);
    barrel.position.set(0.52, 0.49, 0.25);
    const hoop = this.shadowMesh(new THREE.CylinderGeometry(0.43, 0.43, 0.08, 8), this.mats.hammeredIron);
    hoop.position.set(0.52, 0.72, 0.25);
    const smallCrate = this.shadowMesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), this.mats.roughTimber);
    smallCrate.position.set(-0.24, 1.23, -0.18);
    smallCrate.rotation.y = 0.42;
    holder.add(crate1, band1, barrel, hoop, smallCrate);
  }

  private buildValheimPine(holder: THREE.Group): void {
    const trunk = this.shadowMesh(new THREE.CylinderGeometry(0.16, 0.3, 4.6, 6), this.mats.pineBark);
    trunk.position.y = 2.3;
    holder.add(trunk);

    const tiers = [
      { y: 2.8, r: 1.45, h: 1.85 },
      { y: 3.95, r: 1.15, h: 1.65 },
      { y: 4.95, r: 0.82, h: 1.45 },
      { y: 5.75, r: 0.48, h: 1.1 },
    ];
    for (const t of tiers) {
      const cone = this.shadowMesh(new THREE.ConeGeometry(t.r, t.h, 6), this.mats.pineFoliage);
      cone.position.y = t.y;
      holder.add(cone);
    }
  }

  private buildBoulder(holder: THREE.Group): void {
    const rock = this.shadowMesh(new THREE.DodecahedronGeometry(0.95, 0), this.mats.mossyBoulder);
    rock.position.y = 0.42;
    rock.scale.set(1.18, 0.78, 0.96);
    holder.add(rock);
  }

  private shadowMesh(geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(geom, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  public update(
    dt: number,
    torchMultiplier: number,
    heroPos: Vec2,
    hasLantern: boolean,
    fogDensitySetting: number
  ): void {
    this.clock += dt;

    if (this.staticSanctuaryVisible) {
      // 1. Supply Chest Lid & Interior Glow
      this.chestLidPivot.rotation.x = -this.world.chest.openAnim * 1.95;
      const hasItemsInside = this.world.chest.grid.getPlacements().length > 0;
      this.chestGlowLight.intensity =
        (hasItemsInside ? 1.35 + Math.sin(this.clock * 3.2) * 0.3 : 0.18) * torchMultiplier;

      // 1B. Crafting Stones Orbit, Generator Gear Ring & Mirror Shimmer
      this.craftCrystalsOrbit.rotation.y += dt * 0.85;
      this.craftCrystalsOrbit.position.y = 1.32 + Math.sin(this.clock * 2.4) * 0.04;

      this.generatorGearRing.rotation.y -= dt * 1.1;
      this.generatorGearRing.rotation.x = Math.sin(this.clock * 1.6) * 0.32;

      this.summonTotemOrbit.rotation.y += dt * 1.15;
      this.summonTotemOrbit.position.y = 1.62 + Math.sin(this.clock * 2.6) * 0.07;

      this.mats.mirrorGlass.emissiveIntensity = 0.55 + Math.sin(this.clock * 2.8) * 0.18;
      void this.mirrorSurfaceMesh;

      // 2. Training Dummy Spring Wobble
      for (const d of this.world.dummies) {
        const node = this.dummyNodes.get(d.id);
        if (!node) continue;
        const tilt = Math.cos(d.wobblePhase) * 0.34 * d.hitWobble;
        const localAngle = d.hitAngle - d.rotationY;
        node.springPivot.rotation.x = Math.cos(localAngle) * tilt;
        node.springPivot.rotation.z = -Math.sin(localAngle) * tilt;
      }

      // 3. Flickering Braziers
      for (const f of this.flames) {
        const t = this.clock * 7.5 + f.phaseOffset;
        const flicker =
          1 + Math.sin(t) * 0.11 + Math.sin(t * 2.3) * 0.06 + Math.cos(t * 3.7) * 0.04;
        f.light.intensity = 4.15 * flicker * torchMultiplier;
        f.outerFlame.scale.set(
          0.94 + Math.sin(t * 1.4) * 0.08,
          0.92 + flicker * 0.16,
          0.94 + Math.cos(t * 1.6) * 0.08
        );
        f.outerFlame.rotation.y += dt * 1.8;
        f.innerFlame.scale.setScalar(0.9 + Math.sin(t * 2.1) * 0.12);
      }

      this.mats.runeStoneGlow.emissiveIntensity = 0.58 + Math.sin(this.clock * 2.2) * 0.2;

      const posAttr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.emberSpeeds.length; i++) {
        const yIdx = i * 3 + 1;
        this.emberPositions[yIdx]! += this.emberSpeeds[i]! * dt;
        this.emberPositions[i * 3]! += Math.sin(this.clock * 3 + i) * 0.18 * dt;
        if (this.emberPositions[yIdx]! > 3.65) {
          const src = this.flames[i % Math.max(1, this.flames.length)];
          if (src) {
            this.emberPositions[i * 3] = src.baseX + (Math.random() - 0.5) * 0.42;
            this.emberPositions[yIdx] = 1.12;
            this.emberPositions[i * 3 + 2] = src.baseZ + (Math.random() - 0.5) * 0.42;
          }
        }
      }
      posAttr.needsUpdate = true;

      this.dustMotes.rotation.y += dt * 0.025;
      this.interactiveFog.update(dt, heroPos, hasLantern, fogDensitySetting, torchMultiplier);
    }

    // 3B. PoE-Style Golden Level-Up Light Pillar & Rising Air Particles (Zero Allocations)
    if (this.levelUpActiveAge >= 0) {
      this.levelUpActiveAge += dt;
      const dur = SanctuaryEnvironment.LEVELUP_DURATION_SEC;
      if (this.levelUpActiveAge >= dur) {
        this.levelUpActiveAge = -1;
        this.levelUpGroup.visible = false;
        this.levelUpLight.intensity = 0;
      } else {
        const u = this.levelUpActiveAge / dur;
        this.levelUpGroup.position.set(heroPos.x, 0, heroPos.z);

        const riseEnv = u < 0.14 ? u / 0.14 : Math.max(0, 1 - (u - 0.14) / 0.86);
        const beamFade = riseEnv * riseEnv;
        this.levelUpInnerBeamMat.opacity = beamFade * 0.68;
        this.levelUpOuterBeamMat.opacity = beamFade * 0.44;
        const beamRadiusScale = 0.72 + u * 0.65;
        this.levelUpInnerBeam.scale.set(beamRadiusScale, 0.85 + riseEnv * 0.35, beamRadiusScale);
        this.levelUpOuterBeam.scale.set(beamRadiusScale * 1.1, 0.8 + riseEnv * 0.4, beamRadiusScale * 1.1);
        this.levelUpInnerBeam.rotation.y += dt * 1.6;
        this.levelUpOuterBeam.rotation.y -= dt * 1.1;

        const fastT = Math.min(1, u * 2.2);
        this.levelUpRingFast.scale.setScalar(0.5 + fastT * 3.8);
        this.levelUpRingFastMat.opacity = Math.max(0, 1 - fastT) * 0.78;
        this.levelUpRingFast.rotation.z += dt * 1.8;

        const slowT = Math.min(1, u * 1.35);
        this.levelUpRingSlow.scale.setScalar(0.6 + slowT * 3.1);
        this.levelUpRingSlowMat.opacity = Math.max(0, 1 - slowT) * 0.56;
        this.levelUpRingSlow.rotation.z -= dt * 1.2;

        this.levelUpLight.intensity = beamFade * 6.8 * torchMultiplier;
        this.levelUpSparkMatGold.opacity = Math.min(0.95, Math.max(0, (1 - u * 0.92) * 1.2));
        this.levelUpSparkMatIvory.opacity = Math.min(0.95, Math.max(0, (1 - u * 0.88) * 1.25));

        for (let i = 0; i < SanctuaryEnvironment.LEVELUP_PARTICLE_COUNT; i++) {
          const m = this.levelUpSparkMeshes[i]!;
          const localT = this.levelUpActiveAge - this.levelUpSparkDelay[i]!;
          if (localT <= 0) {
            m.visible = false;
            continue;
          }
          const lifeU = localT / Math.max(0.5, dur - this.levelUpSparkDelay[i]!);
          if (lifeU >= 1) {
            m.visible = false;
            continue;
          }
          m.visible = true;
          const ang = this.levelUpSparkAngle[i]! + this.levelUpSparkVAng[i]! * localT;
          const rad = this.levelUpSparkRadius[i]! + lifeU * 0.85;
          const py = 0.15 + this.levelUpSparkVy[i]! * localT;
          m.position.set(Math.cos(ang) * rad, py, Math.sin(ang) * rad);
          m.rotation.set(localT * 4.2, ang, localT * 2.8);
          const sc = this.levelUpSparkScale[i]! * Math.sin(lifeU * Math.PI);
          m.scale.setScalar(Math.max(0.01, sc));
        }
      }
    }

    // 4. Transient Dust, Blood, Bone & Splinter Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.group.remove(p.mesh);
        if (!p.sharedMat) {
          (p.mesh.material as THREE.Material).dispose();
        }
        this.particles.splice(i, 1);
        continue;
      }
      const k = p.age / p.maxAge;
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      this.meshClampAndMove(p, dt, k);
    }

    // 5. Simulative Expanding Glossy Blood Pools (Goblin Deaths)
    for (let i = this.bloodPools.length - 1; i >= 0; i--) {
      const bp = this.bloodPools[i]!;
      bp.age += dt;
      if (bp.age >= bp.lifeSec) {
        this.group.remove(bp.group);
        bp.mainMat.dispose();
        bp.coreMat.dispose();
        this.bloodPools.splice(i, 1);
        continue;
      }
      const t = Math.max(0, bp.age - bp.delaySec);
      const spread = 1 - Math.exp(-t * 1.25);
      const sx = 0.08 + spread * (bp.targetScaleX - 0.08);
      const sz = 0.08 + spread * (bp.targetScaleZ - 0.08);
      bp.group.scale.set(sx, 1, sz);

      // Dry & fade gracefully during final 4 seconds
      const fadeStart = bp.lifeSec - 4.0;
      if (bp.age > fadeStart) {
        const fade = Math.max(0, 1 - (bp.age - fadeStart) / 4.0);
        bp.mainMat.opacity = 0.92 * fade;
        bp.coreMat.opacity = 0.94 * fade;
        bp.mainMat.roughness = 0.14 + (1 - fade) * 0.72;
      }
    }
  }

  private meshClampAndMove(p: TransientParticle, dt: number, k: number): void {
    const nextY = p.mesh.position.y + p.vy * dt;
    if (nextY <= 0.032 && p.gravity > 0) {
      p.mesh.position.y = 0.032;
      if (p.bounce && Math.abs(p.vy) > 0.65) {
        p.vy = -p.vy * p.bounce;
        p.vx *= 0.64;
        p.vz *= 0.64;
        if (p.rotVx) p.rotVx *= 0.55;
        if (p.rotVy) p.rotVy *= 0.55;
      } else {
        p.vy = 0;
        p.vx *= 0.75;
        p.vz *= 0.75;
        p.rotVx = 0;
        p.rotVy = 0;
        p.rotVz = 0;
      }
    } else {
      p.mesh.position.y = Math.max(0.03, nextY);
    }
    p.mesh.position.z += p.vz * dt;
    if (p.rotVx) p.mesh.rotation.x += p.rotVx * dt;
    if (p.rotVy) p.mesh.rotation.y += p.rotVy * dt;
    if (p.rotVz) p.mesh.rotation.z += p.rotVz * dt;
    if (p.gravity === 0) {
      p.mesh.scale.setScalar(0.65 + k * 1.1);
    }
    if (!p.sharedMat) {
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.65;
    } else if (k > 0.72) {
      const shrink = Math.max(0.01, (1 - k) / 0.28);
      p.mesh.scale.multiplyScalar(0.92 + 0.08 * shrink);
    }
  }
}
