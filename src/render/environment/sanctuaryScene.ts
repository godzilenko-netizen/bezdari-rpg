import * as THREE from 'three';
import { SeededRandom } from '../../core/math/random';
import { Vec2 } from '../../core/math/vec2';
import { GroundLootDrop, PolygonWorld, WorldProp } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';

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
  gravity: number;
  age: number;
  maxAge: number;
}

interface DummyVisualNode {
  id: string;
  springPivot: THREE.Group;
}

interface LootDropVisualNode {
  dropId: string;
  group: THREE.Group;
}

/**
 * 3D Sanctuary Environment with Interactive Supply Chest, Glowing Ground Loot Drops,
 * Spring-Physics Straw Training Dummies, Blazing Braziers, and Valheim Mist.
 */
export class SanctuaryEnvironment {
  public readonly group = new THREE.Group();
  private readonly flames: BrazierFlameInstance[] = [];
  private readonly emberPoints: THREE.Points;
  private readonly emberPositions: Float32Array;
  private readonly emberSpeeds: Float32Array;
  private readonly dustMotes: THREE.Points;
  private readonly mistLayers: THREE.Mesh[] = [];
  private readonly particles: TransientParticle[] = [];

  private readonly chestLidPivot = new THREE.Group();
  private readonly chestGlowLight: THREE.PointLight;
  private readonly dummyNodes = new Map<string, DummyVisualNode>();
  private readonly dropNodes = new Map<string, LootDropVisualNode>();

  private readonly puffGeo = new THREE.DodecahedronGeometry(0.082, 0);
  private readonly splinterGeo = new THREE.BoxGeometry(0.035, 0.14, 0.035);
  private clock = 0;

  constructor(private readonly world: PolygonWorld, private readonly mats: PixelMaterialSet) {
    // 1. Courtyard Flagstone Floor
    const floorGeom = new THREE.CircleGeometry(world.arenaRadius + 1.2, 48);
    const floorMesh = new THREE.Mesh(floorGeom, mats.stoneFloor);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    const outerAbyss = new THREE.Mesh(
      new THREE.RingGeometry(world.arenaRadius + 0.8, 56, 48),
      new THREE.MeshStandardMaterial({ color: '#11161d', roughness: 0.98, metalness: 0.0 })
    );
    outerAbyss.rotation.x = -Math.PI / 2;
    outerAbyss.position.y = -0.04;
    outerAbyss.receiveShadow = true;
    this.group.add(outerAbyss);

    const innerRing = new THREE.Mesh(new THREE.RingGeometry(4.9, 5.45, 24), mats.carvedStone);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.015;
    innerRing.receiveShadow = true;
    this.group.add(innerRing);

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
    this.group.add(runeRing);

    // 2. Interactive Supply Chest
    this.chestGlowLight = new THREE.PointLight('#ffaa44', 1.2, 5.5, 1.8);
    this.buildSupplyChest();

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
    this.group.add(this.emberPoints);

    // 6. Floating Dust Motes & Ground Mist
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
    this.group.add(this.dustMotes);

    this.buildGroundMist(rng);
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

    // Hinged Lid at back edge (z = -0.34, y = 0.52)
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
    this.group.add(chestHolder);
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

    // Painted Crimson Target Bullseye on chest
    const targetMark = new THREE.Mesh(
      new THREE.RingGeometry(0.07, 0.13, 12),
      new THREE.MeshBasicMaterial({ color: '#a82820', side: THREE.DoubleSide })
    );
    targetMark.position.set(0, 1.12, 0.252);

    springPivot.add(post, crossArms, strawBody, ropeBelt, strawHead, targetMark);
    this.group.add(baseHolder);
    this.dummyNodes.set(id, { id, springPivot });
  }

  private syncGroundDrops(drops: readonly GroundLootDrop[]): void {
    const activeIds = new Set(drops.map((d) => d.dropId));

    for (const [id, node] of this.dropNodes.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(node.group);
        this.dropNodes.delete(id);
      }
    }

    for (const d of drops) {
      let node = this.dropNodes.get(d.dropId);
      if (!node) {
        const g = new THREE.Group();
        const beamColor =
          d.rarity === 'rare' ? '#f0c351' : d.rarity === 'magic' ? '#6699ff' : '#dfd8c8';

        // Miniature 3D Loot Parcel / Weapon glint
        const parcel = this.shadowMesh(
          d.defId === 'wooden_sword'
            ? new THREE.BoxGeometry(0.12, 0.08, 0.65)
            : new THREE.DodecahedronGeometry(0.18, 0),
          d.defId === 'iron_nasal_helm'
            ? this.mats.hammeredIron
            : d.defId === 'crimson_cloak'
              ? this.mats.cloakFabric
              : this.mats.roughTimber
        );
        parcel.position.y = 0.14;

        // Vertical PoE / Diablo Loot Light Beam
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.14, 1.45, 6, 1, true),
          new THREE.MeshBasicMaterial({
            color: beamColor,
            transparent: true,
            opacity: 0.34,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        beam.position.y = 0.72;

        const baseRing = new THREE.Mesh(
          new THREE.RingGeometry(0.16, 0.25, 12),
          new THREE.MeshBasicMaterial({
            color: beamColor,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        baseRing.rotation.x = -Math.PI / 2;
        baseRing.position.y = 0.025;

        g.add(parcel, beam, baseRing);
        this.group.add(g);
        node = { dropId: d.dropId, group: g };
        this.dropNodes.set(d.dropId, node);
      }

      const k = d.spawnAnim;
      const curX = d.startX + (d.x - d.startX) * k;
      const curZ = d.startZ + (d.z - d.startZ) * k;
      const hopY = Math.sin(k * Math.PI) * 0.95;
      node.group.position.set(curX, hopY, curZ);
      node.group.children[0]!.rotation.y = this.clock * 1.4;
    }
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
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 1.8 + Math.random() * 2.4,
        vz: (Math.random() - 0.5) * 3.4,
        gravity: 9.2,
        age: 0,
        maxAge: 0.52,
      });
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

  private buildGroundMist(rng: SeededRandom): void {
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = 64;
    mistCanvas.height = 64;
    const ctx = mistCanvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(162, 186, 212, 0.22)');
      g.addColorStop(0.6, 'rgba(120, 145, 174, 0.09)');
      g.addColorStop(1, 'rgba(90, 112, 138, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    const mistTex = new THREE.CanvasTexture(mistCanvas);
    mistTex.magFilter = THREE.NearestFilter;

    for (let i = 0; i < 14; i++) {
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(rng.range(8, 14), rng.range(8, 14)),
        new THREE.MeshBasicMaterial({
          map: mistTex,
          transparent: true,
          opacity: rng.range(0.32, 0.62),
          depthWrite: false,
        })
      );
      plane.rotation.x = -Math.PI / 2;
      const angle = (i / 14) * Math.PI * 2;
      const rad = rng.range(7.5, 17.5);
      plane.position.set(Math.cos(angle) * rad, 0.14 + (i % 3) * 0.08, Math.sin(angle) * rad);
      plane.rotation.z = rng.range(0, Math.PI * 2);
      this.mistLayers.push(plane);
      this.group.add(plane);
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
    this.group.add(holder);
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
    const isInnerBrazier = Math.hypot(worldX, worldZ) < 7.5;
    light.castShadow = isInnerBrazier;
    if (isInnerBrazier) {
      light.shadow.mapSize.set(512, 512);
      light.shadow.bias = -0.002;
    }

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

  public update(dt: number, torchMultiplier: number): void {
    this.clock += dt;

    // 1. Supply Chest Lid & Glow
    this.chestLidPivot.rotation.x = -this.world.chest.openAnim * 1.95;
    this.chestGlowLight.intensity =
      (this.world.chest.isOpen ? 0.55 : 1.35 + Math.sin(this.clock * 3.2) * 0.35) *
      torchMultiplier;

    // 2. Sync Ground Loot Drops & Training Dummy Spring Wobble
    this.syncGroundDrops(this.world.groundDrops);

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
    for (let i = 0; i < this.mistLayers.length; i++) {
      this.mistLayers[i]!.rotation.z += dt * (i % 2 === 0 ? 0.035 : -0.028);
    }

    // 4. Transient Dust & Splinter Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const k = p.age / p.maxAge;
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      if (p.gravity === 0) {
        p.mesh.scale.setScalar(0.65 + k * 1.1);
      }
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.65;
    }
  }
}
