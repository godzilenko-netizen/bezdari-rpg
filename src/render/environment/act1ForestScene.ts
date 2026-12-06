import * as THREE from 'three';
import { applyLivingFoliageShader, createFoliageShaderUniforms, type FoliageShaderUniforms } from './foliageShader';
import { SeededRandom } from '../../core/math/random';
import { Vec2, clamp } from '../../core/math/vec2';
import {
  ACT1_BOSS_ARENA_CENTER,
  ACT1_BOSS_ARENA_RADIUS,
  ACT1_BOUNDS,
  ACT1_BRIDGE_CENTER,
  ACT1_EAST_GRAVE_ROAD,
  ACT1_FORD_CENTER,
  ACT1_HUB_PORTAL_POS,
  ACT1_MAIN_ROAD_POINTS,
  ACT1_RIFT_POS,
  ACT1_RIVER_HALF_WIDTH,
  ACT1_RIVER_POINTS,
  ACT1_SWORD_POS,
  ACT1_VILLAGE_GATE_POS,
  ACT1_WEST_RUINS_ROAD,
  Act1CorpseProp,
  Act1LandmarkProp,
  Act1LightBeacon,
  Act1StaticLayout,
  buildAct1StaticLayout,
} from '../../core/world/act1Data';
import { PolygonWorld } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { FogLightDescriptor, InteractiveFogField } from './interactiveFogField';

interface TransientDebris {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVz: number;
  age: number;
  maxAge: number;
  baseScale: number;
  bounces: number;
}

interface ShockwaveRingSlot {
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  crater: THREE.Mesh;
  craterMat: THREE.MeshBasicMaterial;
  age: number;
  ringMaxAge: number;
  craterMaxAge: number;
  targetRadius: number;
}

interface DustPuffSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
}

function distToPath(px: number, pz: number, pts: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-5 ? clamp(((px - a.x) * vx + (pz - a.z) * vz) / lenSq, 0, 1) : 0;
    const d = Math.hypot(px - (a.x + vx * t), pz - (a.z + vz * t));
    if (d < best) best = d;
  }
  return best;
}

/**
 * 3D Night Forest Environment for Prologue & Act 1 («Пепельный тракт»):
 * - Winding S-curve dirt trails, Black Stream forest river + 3D wooden bridge & rocky ford
 * - 750-900+ instanced trees/bushes/reeds/rocks extending 24m beyond bounds so edges never look empty
 * - Landmarks (broken carts, signposts, fences), corpses, flickering campfires & lanterns
 * - Enclosed Circular Forest Boss Arena («Волчья просека») + Northern Transition Gate to separate Village Hub
 * - Zero-GC Earth-Shatter VFX pool (flying dirt/rock chunks, expanding shockwaves, cracked craters, charge dust)!
 */
export class Act1ForestEnvironment {
  private readonly foliageUniforms: FoliageShaderUniforms = createFoliageShaderUniforms();
  private foliageElapsed = 0;
  private emberPositions: Float32Array | null = null;
  private emberState: Float32Array | null = null;
  private emberPosAttr: THREE.BufferAttribute | null = null;
  private emberPoints: THREE.Points | null = null;
  private motePositions: Float32Array | null = null;
  private moteState: Float32Array | null = null;
  private motePosAttr: THREE.BufferAttribute | null = null;
  private motePoints: THREE.Points | null = null;
  private readonly destructibleMeshes = new Map<string, THREE.Group>();
  public readonly group = new THREE.Group();
  public readonly interactiveFog: InteractiveFogField;

  private readonly layout: Act1StaticLayout;
  private readonly groundTexture: THREE.DataTexture;
  private readonly groundMat: THREE.MeshStandardMaterial;

  // Water shimmer ribbons
  private readonly waterShimmerMat: THREE.MeshBasicMaterial;
  private readonly waterFoamRibbons: THREE.Mesh[] = [];

  // Rift Crater & Intro Spatial Crack VFX
  private readonly riftCrackGroup = new THREE.Group();
  private readonly riftSeamMesh: THREE.Mesh;
  private readonly riftSeamMat: THREE.MeshBasicMaterial;
  private readonly riftPortalMat: THREE.MeshBasicMaterial;
  private readonly swordBeaconBeam: THREE.Mesh;
  private readonly swordBeaconMat: THREE.MeshBasicMaterial;

  // Northern Boss Arena Palisade Gate + Warm Hub Portal Archway
  private readonly gateLeftPivot = new THREE.Group();
  private readonly gateRightPivot = new THREE.Group();
  private readonly hubPortalGlowMesh: THREE.Mesh;
  private readonly hubPortalGlowMat: THREE.MeshBasicMaterial;

  // Dynamic Light Pool (8 lights, zero per-frame allocations)
  private static readonly LIGHT_POOL_SIZE = 8;
  private readonly lightPool: THREE.PointLight[] = [];
  private readonly fogLightsPool: FogLightDescriptor[] = [
    { x: 0, y: 1.5, z: 0, colorHex: '#F6AD55' },
    { x: 0, y: 1.5, z: 0, colorHex: '#F6AD55' },
    { x: 0, y: 1.5, z: 0, colorHex: '#F6AD55' },
    { x: 0, y: 1.5, z: 0, colorHex: '#F6AD55' },
  ];
  private readonly fogLightsActive: FogLightDescriptor[] = [];
  private readonly beaconRankIndices: number[] = [];

  // Zero-GC Earth-Shatter & Wood-Splinter Debris Pool
  private static readonly DEBRIS_POOL_SIZE = 44;
  private readonly debrisPool: TransientDebris[] = [];
  private readonly earthClodGeo = new THREE.DodecahedronGeometry(0.15, 0);
  private readonly earthClodMat: THREE.MeshStandardMaterial;
  private readonly stoneClodMat: THREE.MeshStandardMaterial;

  // Zero-GC Shockwave Ring + Ground Crater Pool
  private static readonly SHOCKWAVE_POOL_SIZE = 4;
  private readonly shockwavePool: ShockwaveRingSlot[] = [];

  // Zero-GC Charge Dust Puff Pool
  private static readonly DUST_POOL_SIZE = 28;
  private readonly dustPool: DustPuffSlot[] = [];

  // Disposables
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private clock = 0;

  constructor(private readonly world: PolygonWorld, private readonly mats: PixelMaterialSet) {
    this.layout = world.act1Layout ?? buildAct1StaticLayout(world.seed);

    // 1. Baked 1024x1024 Ground Map covering ACT1_BOUNDS ± 24m (seamless forest floor beyond edges!)
    this.groundTexture = this.buildCompositeGroundTexture(world.seed);
    this.groundMat = new THREE.MeshStandardMaterial({
      map: this.groundTexture,
      roughness: 0.94,
      metalness: 0.04,
    });
    this.ownedMaterials.push(this.groundMat);

    const w = ACT1_BOUNDS.maxX - ACT1_BOUNDS.minX + 48;
    const h = ACT1_BOUNDS.maxZ - ACT1_BOUNDS.minZ + 48;
    const groundGeo = new THREE.PlaneGeometry(w, h, 1, 1);
    groundGeo.rotateX(-Math.PI * 0.5);
    this.ownedGeometries.push(groundGeo);
    const groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    groundMesh.position.set(
      (ACT1_BOUNDS.minX + ACT1_BOUNDS.maxX) * 0.5,
      0,
      (ACT1_BOUNDS.minZ + ACT1_BOUNDS.maxZ) * 0.5
    );
    groundMesh.receiveShadow = true;
    this.group.add(groundMesh);

    // 2. Winding Black Stream 3D Water Surface + Wooden Bridge + Rocky Ford Stones
    this.waterShimmerMat = new THREE.MeshBasicMaterial({
      color: '#7EA8C9',
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(this.waterShimmerMat);
    this.buildBlackStreamAndBridge();

    // 3. Jagged Spatial Rift Ground Fissure + Intro Air Crack
    this.riftSeamMat = new THREE.MeshBasicMaterial({
      color: '#7F5AF0',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.riftPortalMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(this.riftSeamMat, this.riftPortalMat);

    const fissureShape = new THREE.Shape();
    const fissurePts: Array<[number, number]> = [
      [-2.35, 0.02],
      [-1.45, 0.24],
      [-0.55, -0.1],
      [0.35, 0.22],
      [1.35, -0.14],
      [2.35, 0.04],
      [1.35, -0.3],
      [0.35, 0.02],
      [-0.55, -0.28],
      [-1.45, 0.05],
    ];
    fissureShape.moveTo(fissurePts[0]![0], fissurePts[0]![1]);
    for (let i = 1; i < fissurePts.length; i++) {
      fissureShape.lineTo(fissurePts[i]![0], fissurePts[i]![1]);
    }
    fissureShape.closePath();

    const seamGeo = new THREE.ShapeGeometry(fissureShape);
    seamGeo.rotateX(-Math.PI * 0.5);
    this.ownedGeometries.push(seamGeo);
    this.riftSeamMesh = new THREE.Mesh(seamGeo, this.riftSeamMat);
    this.riftSeamMesh.position.set(ACT1_RIFT_POS.x, 0.035, ACT1_RIFT_POS.z);
    this.riftSeamMesh.rotation.y = 0.28;
    this.group.add(this.riftSeamMesh);

    const seamCore = new THREE.Mesh(seamGeo, this.riftPortalMat);
    seamCore.scale.set(0.86, 1, 0.42);
    seamCore.position.y = 0.005;
    this.riftSeamMesh.add(seamCore);

    const crackGeo = new THREE.OctahedronGeometry(0.85, 0);
    this.ownedGeometries.push(crackGeo);
    const crackOuter = new THREE.Mesh(crackGeo, this.riftSeamMat);
    crackOuter.scale.set(0.35, 2.4, 0.22);
    const crackInner = new THREE.Mesh(crackGeo, this.riftPortalMat);
    crackInner.scale.set(0.18, 1.9, 0.14);
    this.riftCrackGroup.add(crackOuter, crackInner);
    this.riftCrackGroup.position.set(ACT1_RIFT_POS.x, 2.6, ACT1_RIFT_POS.z);
    this.group.add(this.riftCrackGroup);

    // Moonbeam Spotlight Cone over the Fallen Soldier's Sword
    this.swordBeaconMat = new THREE.MeshBasicMaterial({
      color: '#E2E8F0',
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(this.swordBeaconMat);
    const moonConeGeo = new THREE.CylinderGeometry(0.25, 1.35, 6.5, 12, 1, true);
    moonConeGeo.translate(0, 3.25, 0);
    this.ownedGeometries.push(moonConeGeo);
    this.swordBeaconBeam = new THREE.Mesh(moonConeGeo, this.swordBeaconMat);
    this.swordBeaconBeam.position.set(ACT1_SWORD_POS.x, 0, ACT1_SWORD_POS.z);
    this.group.add(this.swordBeaconBeam);

    // 4. Dense Instanced Forest Flora (pines, oaks, bushes, stumps, logs, branches, reeds) & Rocks/Ruins/Graves
    this.buildInstancedFloraAndRocks();

    // 5. Landmarks (Broken Carts, Signposts, Fences) & Corpses
    this.buildLandmarks(this.layout.landmarks);
    this.buildCorpseProps(this.layout.corpses);

    // 6. Campfires, Lantern Posts, Northern Boss-Arena Gate & Village Portal Glow
    const gateRefs = this.buildLightsAndNorthernGate(this.layout.beacons);
    this.hubPortalGlowMesh = gateRefs.hubPortalGlowMesh;
    this.hubPortalGlowMat = gateRefs.hubPortalGlowMat;

    // 7. Dynamic PointLight Pool (8 lights)
    for (let i = 0; i < Act1ForestEnvironment.LIGHT_POOL_SIZE; i++) {
      const pl = new THREE.PointLight('#F6AD55', 0, 16, 1.7);
      pl.castShadow = false;
      this.group.add(pl);
      this.lightPool.push(pl);
    }
    for (let i = 0; i < this.layout.beacons.length; i++) {
      this.beaconRankIndices.push(i);
    }
    this.buildAtmosphericParticles();
    this.buildDestructibleProps();

    // 8. Zero-GC Earth-Shatter Clods, Shockwave Rings, Ground Cracks & Charge Dust Puffs
    this.ownedGeometries.push(this.earthClodGeo);
    this.earthClodMat = new THREE.MeshStandardMaterial({
      color: '#5C442E',
      roughness: 0.96,
      flatShading: true,
    });
    this.stoneClodMat = new THREE.MeshStandardMaterial({
      color: '#545F6C',
      roughness: 0.9,
      flatShading: true,
    });
    this.ownedMaterials.push(this.earthClodMat, this.stoneClodMat);

    for (let i = 0; i < Act1ForestEnvironment.DEBRIS_POOL_SIZE; i++) {
      const m = new THREE.Mesh(this.earthClodGeo, i % 3 === 0 ? this.stoneClodMat : this.earthClodMat);
      m.visible = false;
      m.castShadow = true;
      this.group.add(m);
      this.debrisPool.push({
        mesh: m,
        vx: 0,
        vy: 0,
        vz: 0,
        rotVx: 0,
        rotVz: 0,
        age: 0,
        maxAge: 0.85,
        baseScale: 1,
        bounces: 0,
      });
    }

    const ringGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    ringGeo.rotateX(-Math.PI * 0.5);
    const craterGeo = new THREE.CircleGeometry(1.0, 18);
    craterGeo.rotateX(-Math.PI * 0.5);
    this.ownedGeometries.push(ringGeo, craterGeo);

    for (let i = 0; i < Act1ForestEnvironment.SHOCKWAVE_POOL_SIZE; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#D6B38C',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const craterMat = new THREE.MeshBasicMaterial({
        color: '#191410',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.ownedMaterials.push(ringMat, craterMat);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.visible = false;
      const crater = new THREE.Mesh(craterGeo, craterMat);
      crater.visible = false;
      this.group.add(ring, crater);

      this.shockwavePool.push({
        ring,
        ringMat,
        crater,
        craterMat,
        age: 0,
        ringMaxAge: 0.45,
        craterMaxAge: 5.0,
        targetRadius: 2.8,
      });
    }

    const dustGeo = new THREE.DodecahedronGeometry(0.32, 0);
    this.ownedGeometries.push(dustGeo);
    for (let i = 0; i < Act1ForestEnvironment.DUST_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#8D7A64',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.ownedMaterials.push(mat);
      const mesh = new THREE.Mesh(dustGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.dustPool.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.55,
        baseScale: 0.8,
      });
    }

    // 9. Interactive Atmospheric Ground Mist
    this.interactiveFog = new InteractiveFogField();
    this.interactiveFog.setBaseFogColor('#0B101B');
    this.group.add(this.interactiveFog.group);
  }

  private buildCompositeGroundTexture(seed: number): THREE.DataTexture {
    const size = 1024;
    const data = new Uint8Array(size * size * 4);
    const rng = new SeededRandom((seed ^ 0x7712ab) >>> 0);
    const noiseW = 64;
    const leafNoise = new Float32Array(noiseW * noiseW);
    for (let i = 0; i < leafNoise.length; i++) leafNoise[i] = rng.next();

    const sampleSmoothNoise = (u: number, v: number, freq: number): number => {
      const x = ((u * freq) % noiseW + noiseW) % noiseW;
      const y = ((v * freq) % noiseW + noiseW) % noiseW;
      const x0 = Math.floor(x) % noiseW;
      const y0 = Math.floor(y) % noiseW;
      const x1 = (x0 + 1) % noiseW;
      const y1 = (y0 + 1) % noiseW;
      const fx = x - Math.floor(x);
      const fy = y - Math.floor(y);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = leafNoise[y0 * noiseW + x0]!;
      const b = leafNoise[y0 * noiseW + x1]!;
      const c = leafNoise[y1 * noiseW + x0]!;
      const d = leafNoise[y1 * noiseW + x1]!;
      return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    };

    const minX = ACT1_BOUNDS.minX - 24;
    const maxX = ACT1_BOUNDS.maxX + 24;
    const minZ = ACT1_BOUNDS.minZ - 24;
    const maxZ = ACT1_BOUNDS.maxZ + 24;

    for (let py = 0; py < size; py++) {
      const v = py / (size - 1);
      // PlaneGeometry.rotateX(-PI/2) maps uv.y = 1 -> -Z (North), uv.y = 0 -> +Z (South)
      const wz = maxZ - v * (maxZ - minZ);
      for (let px = 0; px < size; px++) {
        const u = px / (size - 1);
        const wx = minX + u * (maxX - minX);

        const hash = (((px * 73856093) ^ (py * 19349663)) >>> 0) % 1000 / 1000;
        const coarse =
          sampleSmoothNoise(u, v, 26) * 0.65 + sampleSmoothNoise(u + 0.37, v + 0.19, 52) * 0.35;

        // Default moonlit mossy night forest soil (#313E36) + fallen leaf litter patches (#5B4631)
        let r = 42 + coarse * 18 + hash * 10;
        let g = 56 + coarse * 20 + hash * 12;
        let b = 47 + coarse * 16 + hash * 9;

        if (coarse > 0.54) {
          const leafMix = clamp((coarse - 0.54) * 2.5, 0, 0.82);
          r = r * (1 - leafMix) + (86 + hash * 20) * leafMix;
          g = g * (1 - leafMix) + (63 + hash * 15) * leafMix;
          b = b * (1 - leafMix) + (39 + hash * 12) * leafMix;
        }

        // Packed Winding Dirt Trails (Main S-curve + West Ruins + East Graveyard)
        const dMain = distToPath(wx, wz, ACT1_MAIN_ROAD_POINTS);
        const dWest = distToPath(wx, wz, ACT1_WEST_RUINS_ROAD);
        const dEast = distToPath(wx, wz, ACT1_EAST_GRAVE_ROAD);
        const roadDist = Math.min(dMain, dWest * 1.12, dEast * 1.12);
        if (roadDist < 3.8) {
          const k = clamp(1 - Math.max(0, roadDist - 2.0) / 1.8, 0, 1);
          const rr = 92 + hash * 20;
          const rg = 78 + hash * 16;
          const rb = 58 + hash * 12;
          r = r * (1 - k) + rr * k;
          g = g * (1 - k) + rg * k;
          b = b * (1 - k) + rb * k;
        }

        // Compacted Trampled Boss Arena Forest Floor («Волчья просека»)
        const dArena = Math.hypot(wx - ACT1_BOSS_ARENA_CENTER.x, wz - ACT1_BOSS_ARENA_CENTER.z);
        if (dArena < ACT1_BOSS_ARENA_RADIUS + 1.0) {
          const k = clamp(1 - Math.max(0, dArena - (ACT1_BOSS_ARENA_RADIUS - 3.5)) / 4.5, 0, 0.72);
          const ar = 74 + hash * 18;
          const ag = 66 + hash * 14;
          const ab = 54 + hash * 12;
          r = r * (1 - k) + ar * k;
          g = g * (1 - k) + ag * k;
          b = b * (1 - k) + ab * k;
        }

        // Black Stream Riverbed & Muddy Wet Banks
        const dRiver = distToPath(wx, wz, ACT1_RIVER_POINTS);
        if (dRiver < ACT1_RIVER_HALF_WIDTH + 2.4) {
          const isFord = Math.hypot(wx - ACT1_FORD_CENTER.x, wz - ACT1_FORD_CENTER.z) < 4.5;
          if (dRiver < ACT1_RIVER_HALF_WIDTH) {
            // Deep riverbed (or rocky pebble shallow at the Ford!)
            const depthK = clamp(1 - dRiver / ACT1_RIVER_HALF_WIDTH, 0, 1);
            if (isFord) {
              r = 44 + hash * 26;
              g = 58 + hash * 24;
              b = 64 + hash * 22;
            } else {
              r = 18 + (1 - depthK) * 16 + hash * 6;
              g = 34 + (1 - depthK) * 20 + hash * 8;
              b = 46 + (1 - depthK) * 22 + hash * 10;
            }
          } else {
            // Wet muddy pebble bank
            const bankK = clamp(1 - (dRiver - ACT1_RIVER_HALF_WIDTH) / 2.4, 0, 1);
            const mr = 50 + hash * 14;
            const mg = 48 + hash * 12;
            const mb = 44 + hash * 10;
            r = r * (1 - bankK) + mr * bankK;
            g = g * (1 - bankK) + mg * bankK;
            b = b * (1 - bankK) + mb * bankK;
          }
        }

        // Scorched Charred Earth around the Prologue Rift Crater (-24, +62)
        const dRift = Math.hypot(wx - ACT1_RIFT_POS.x, wz - ACT1_RIFT_POS.z);
        if (dRift < 11.2) {
          const k = clamp(1 - dRift / 11.2, 0, 1);
          let cr = 26 + hash * 12;
          let cg = 22 + hash * 10;
          let cb = 34 + hash * 14;
          if (dRift < 4.8 && hash > 0.86) {
            cr = 135;
            cg = 92;
            cb = 235;
          } else if (dRift < 6.5 && hash < 0.06) {
            cr = 210;
            cg = 102;
            cb = 42;
          }
          r = r * (1 - k) + cr * k;
          g = g * (1 - k) + cg * k;
          b = b * (1 - k) + cb * k;
        }

        const idx = (py * size + px) * 4;
        data[idx] = clamp(Math.round(r), 0, 255);
        data[idx + 1] = clamp(Math.round(g), 0, 255);
        data[idx + 2] = clamp(Math.round(b), 0, 255);
        data[idx + 3] = 255;
      }
    }

    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }

  private buildBlackStreamAndBridge(): void {
    // 1. Continuous 3D Water Ribbon along ACT1_RIVER_POINTS
    const pts = ACT1_RIVER_POINTS;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const halfW = ACT1_RIVER_HALF_WIDTH - 0.15;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      positions.push(p.x - nx * halfW, 0.045, p.z - nz * halfW);
      positions.push(p.x + nx * halfW, 0.045, p.z + nz * halfW);
      uvs.push(i / (pts.length - 1), 0);
      uvs.push(i / (pts.length - 1), 1);

      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    riverGeo.setIndex(indices);
    riverGeo.computeVertexNormals();
    this.ownedGeometries.push(riverGeo);

    const waterMat = new THREE.MeshStandardMaterial({
      color: '#173A4F',
      emissive: '#0C2233',
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.35,
      transparent: true,
      opacity: 0.84,
    });
    this.ownedMaterials.push(waterMat);
    const riverMesh = new THREE.Mesh(riverGeo, waterMat);
    riverMesh.receiveShadow = true;
    this.group.add(riverMesh);

    // Delicate moonlight water glints along the stream current
    const streakGeo = new THREE.PlaneGeometry(1.5, 0.1);
    streakGeo.rotateX(-Math.PI * 0.5);
    this.ownedGeometries.push(streakGeo);
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const ang = Math.atan2(b.z - a.z, b.x - a.x);
      const streak = new THREE.Mesh(streakGeo, this.waterShimmerMat);
      streak.position.set(mx, 0.064, mz);
      streak.rotation.y = -ang;
      this.group.add(streak);
      this.waterFoamRibbons.push(streak);
    }

    // 2. Sturdy 3D Wooden Bridge at ACT1_BRIDGE_CENTER (32, 10.6) — flush low deck so hero feet walk ON the planks!
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(ACT1_BRIDGE_CENTER.x, 0, ACT1_BRIDGE_CENTER.z);

    const plankGeo = new THREE.BoxGeometry(5.6, 0.08, 0.62);
    const beamGeo = new THREE.BoxGeometry(0.28, 0.12, 10.6);
    const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 1.32, 6);
    const railGeo = new THREE.BoxGeometry(0.14, 0.14, 10.4);
    this.ownedGeometries.push(plankGeo, beamGeo, postGeo, railGeo);

    // Longitudinal support beams tucked beneath deck
    for (const bx of [-2.35, 0, 2.35]) {
      const beam = new THREE.Mesh(beamGeo, this.mats.pineBark);
      beam.position.set(bx, 0.04, 0);
      bridgeGroup.add(beam);
    }

    // Cross deck planks (14 planks flush at y = 0.075 so boots/feet rest cleanly on top!)
    for (let i = 0; i < 14; i++) {
      const z = -4.8 + i * 0.74;
      const plank = new THREE.Mesh(plankGeo, this.mats.roughTimber);
      plank.position.set(0, 0.075, z);
      plank.receiveShadow = true;
      plank.castShadow = true;
      bridgeGroup.add(plank);
    }

    // Side posts & wooden railings
    for (const side of [-2.75, 2.75]) {
      const rail = new THREE.Mesh(railGeo, this.mats.roughTimber);
      rail.position.set(side, 1.05, 0);
      bridgeGroup.add(rail);
      for (const pz of [-4.9, -2.45, 0, 2.45, 4.9]) {
        const post = new THREE.Mesh(postGeo, this.mats.pineBark);
        post.position.set(side, 0.62, pz);
        post.castShadow = true;
        bridgeGroup.add(post);
      }
    }
    this.group.add(bridgeGroup);

    // 3. Flat Stepping Stones at the Rocky Shallow Ford (-18, 10.2)
    const stepStoneGeo = new THREE.CylinderGeometry(0.65, 0.78, 0.14, 7);
    this.ownedGeometries.push(stepStoneGeo);
    const fordStones: Array<[number, number]> = [
      [-19.2, 7.6],
      [-17.4, 8.8],
      [-18.8, 10.2],
      [-16.9, 11.4],
      [-18.4, 12.8],
      [-16.2, 9.6],
    ];
    for (const [fx, fz] of fordStones) {
      const st = new THREE.Mesh(stepStoneGeo, this.mats.carvedStone);
      st.position.set(fx, 0.04, fz);
      st.receiveShadow = true;
      this.group.add(st);
    }
  }

  private finalizeInstanced(inst: THREE.InstancedMesh): void {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.frustumCulled = false;
    this.group.add(inst);
  }

  private buildInstancedFloraAndRocks(): void {
    const dummy = new THREE.Object3D();

    const pines = this.layout.flora.filter((f) => f.kind === 'pine');
    const oaks = this.layout.flora.filter((f) => f.kind === 'dead_oak');
    const bushes = this.layout.flora.filter((f) => f.kind === 'bush');
    const stumps = this.layout.flora.filter((f) => f.kind === 'stump');
    const logs = this.layout.flora.filter((f) => f.kind === 'fallen_log');
    const branches = this.layout.flora.filter((f) => f.kind === 'dry_branch');
    const reeds = this.layout.flora.filter((f) => f.kind === 'reed');

    const nightNeedleMat = new THREE.MeshStandardMaterial({
      color: '#2B4637',
      roughness: 0.9,
      flatShading: true,
    });
    const darkBushMat = new THREE.MeshStandardMaterial({
      color: '#34513D',
      roughness: 0.92,
      flatShading: true,
    });
    const reedMat = new THREE.MeshStandardMaterial({
      color: '#466144',
      roughness: 0.88,
    });
    applyLivingFoliageShader(nightNeedleMat, this.foliageUniforms, {
      windStrength: 0.08,
      swayHeightStart: 1.75,
      brushStrength: 0,
      enableCutout: true,
      cutoutRadius: 2.4,
      cutoutMinWorldY: 1.45,
    });
    applyLivingFoliageShader(darkBushMat, this.foliageUniforms, {
      windStrength: 0.065,
      swayHeightStart: 0.18,
      brushStrength: 0.3,
      enableCutout: true,
      cutoutRadius: 2.15,
      cutoutMinWorldY: 0.55,
    });
    applyLivingFoliageShader(reedMat, this.foliageUniforms, {
      windStrength: 0.145,
      swayHeightStart: 0.12,
      brushStrength: 0.42,
      enableCutout: false,
    });
    this.ownedMaterials.push(nightNeedleMat, darkBushMat, reedMat);

    // 1. Conifer Pines (Trunk + 2 layered Cones)
    if (pines.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 3.8, 6);
      trunkGeo.translate(0, 1.9, 0);
      const coneLowGeo = new THREE.ConeGeometry(1.65, 3.4, 7);
      coneLowGeo.translate(0, 3.4, 0);
      const coneTopGeo = new THREE.ConeGeometry(1.18, 2.9, 7);
      coneTopGeo.translate(0, 5.2, 0);
      this.ownedGeometries.push(trunkGeo, coneLowGeo, coneTopGeo);

      const trunkInst = new THREE.InstancedMesh(trunkGeo, this.mats.pineBark, pines.length);
      const lowInst = new THREE.InstancedMesh(coneLowGeo, nightNeedleMat, pines.length);
      const topInst = new THREE.InstancedMesh(coneTopGeo, nightNeedleMat, pines.length);
      trunkInst.castShadow = true;
      lowInst.castShadow = true;

      for (let i = 0; i < pines.length; i++) {
        const p = pines[i]!;
        dummy.position.set(p.x, 0, p.z);
        dummy.rotation.set(0, p.rotY, p.tiltZ);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);
        lowInst.setMatrixAt(i, dummy.matrix);
        topInst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(trunkInst);
      this.finalizeInstanced(lowInst);
      this.finalizeInstanced(topInst);
    }

    // 2. Gnarled Oaks
    if (oaks.length > 0) {
      const oakTrunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 3.4, 6);
      oakTrunkGeo.translate(0, 1.7, 0);
      const oakCrownGeo = new THREE.DodecahedronGeometry(1.55, 0);
      oakCrownGeo.translate(0, 3.9, 0);
      this.ownedGeometries.push(oakTrunkGeo, oakCrownGeo);

      const oakTrunkInst = new THREE.InstancedMesh(oakTrunkGeo, this.mats.pineBark, oaks.length);
      const oakCrownInst = new THREE.InstancedMesh(oakCrownGeo, darkBushMat, oaks.length);
      oakTrunkInst.castShadow = true;

      for (let i = 0; i < oaks.length; i++) {
        const o = oaks[i]!;
        dummy.position.set(o.x, 0, o.z);
        dummy.rotation.set(0, o.rotY, o.tiltZ);
        dummy.scale.setScalar(o.scale);
        dummy.updateMatrix();
        oakTrunkInst.setMatrixAt(i, dummy.matrix);
        oakCrownInst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(oakTrunkInst);
      this.finalizeInstanced(oakCrownInst);
    }

    // 3. Bushes, Stumps, Fallen Logs, Dry Branches & River Reeds
    if (bushes.length > 0) {
      const bushGeo = new THREE.DodecahedronGeometry(0.72, 0);
      bushGeo.translate(0, 0.44, 0);
      this.ownedGeometries.push(bushGeo);
      const inst = new THREE.InstancedMesh(bushGeo, darkBushMat, bushes.length);
      for (let i = 0; i < bushes.length; i++) {
        const b = bushes[i]!;
        dummy.position.set(b.x, 0, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.scale * 1.15, b.scale * 0.78, b.scale * 1.15);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    if (reeds.length > 0) {
      const reedGeo = new THREE.CylinderGeometry(0.03, 0.06, 1.45, 5);
      reedGeo.translate(0, 0.72, 0);
      this.ownedGeometries.push(reedGeo);
      const inst = new THREE.InstancedMesh(reedGeo, reedMat, reeds.length);
      for (let i = 0; i < reeds.length; i++) {
        const rd = reeds[i]!;
        dummy.position.set(rd.x, 0, rd.z);
        dummy.rotation.set(0, rd.rotY, rd.tiltZ);
        dummy.scale.setScalar(rd.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    if (stumps.length > 0) {
      const stumpGeo = new THREE.CylinderGeometry(0.32, 0.44, 0.65, 7);
      stumpGeo.translate(0, 0.32, 0);
      this.ownedGeometries.push(stumpGeo);
      const inst = new THREE.InstancedMesh(stumpGeo, this.mats.pineBark, stumps.length);
      for (let i = 0; i < stumps.length; i++) {
        const s = stumps[i]!;
        dummy.position.set(s.x, 0, s.z);
        dummy.rotation.set(0, s.rotY, s.tiltZ);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    if (logs.length > 0) {
      const logGeo = new THREE.CylinderGeometry(0.24, 0.28, 2.8, 7);
      logGeo.rotateZ(Math.PI * 0.5);
      logGeo.translate(0, 0.22, 0);
      this.ownedGeometries.push(logGeo);
      const inst = new THREE.InstancedMesh(logGeo, this.mats.pineBark, logs.length);
      for (let i = 0; i < logs.length; i++) {
        const l = logs[i]!;
        dummy.position.set(l.x, 0, l.z);
        dummy.rotation.set(0, l.rotY, 0);
        dummy.scale.setScalar(l.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    if (branches.length > 0) {
      const brGeo = new THREE.CylinderGeometry(0.035, 0.06, 1.35, 5);
      brGeo.rotateZ(Math.PI * 0.47);
      brGeo.translate(0, 0.08, 0);
      this.ownedGeometries.push(brGeo);
      const inst = new THREE.InstancedMesh(brGeo, this.mats.roughTimber, branches.length);
      for (let i = 0; i < branches.length; i++) {
        const br = branches[i]!;
        dummy.position.set(br.x, 0, br.z);
        dummy.rotation.set(0, br.rotY, 0);
        dummy.scale.setScalar(br.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    // 4. Boulders, Outcrops, Ruin Walls, Ruin Pillars & Gravestones
    const boulders = this.layout.rocks.filter(
      (r) => r.kind === 'boulder' || r.kind === 'moss_rock' || r.kind === 'cliff_outcrop'
    );
    const ruinWalls = this.layout.rocks.filter((r) => r.kind === 'ruin_wall');
    const ruinPillars = this.layout.rocks.filter((r) => r.kind === 'ruin_pillar');
    const graves = this.layout.rocks.filter((r) => r.kind === 'gravestone');

    if (boulders.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
      rockGeo.translate(0, 0.45, 0);
      this.ownedGeometries.push(rockGeo);
      const inst = new THREE.InstancedMesh(rockGeo, this.mats.mossyBoulder, boulders.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < boulders.length; i++) {
        const r = boulders[i]!;
        dummy.position.set(r.x, 0, r.z);
        dummy.rotation.set(0, r.rotY, 0);
        dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    if (ruinWalls.length > 0) {
      const wallGeo = new THREE.BoxGeometry(1, 1, 1);
      wallGeo.translate(0, 0.5, 0);
      this.ownedGeometries.push(wallGeo);
      const inst = new THREE.InstancedMesh(wallGeo, this.mats.carvedStone, ruinWalls.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < ruinWalls.length; i++) {
        const rw = ruinWalls[i]!;
        dummy.position.set(rw.x, 0, rw.z);
        dummy.rotation.set(0, rw.rotY, 0);
        dummy.scale.set(rw.scaleX, rw.scaleY, rw.scaleZ);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    if (ruinPillars.length > 0) {
      const pilGeo = new THREE.CylinderGeometry(0.55, 0.65, 2.6, 8);
      pilGeo.translate(0, 1.3, 0);
      this.ownedGeometries.push(pilGeo);
      const inst = new THREE.InstancedMesh(pilGeo, this.mats.carvedStone, ruinPillars.length);
      inst.castShadow = true;
      for (let i = 0; i < ruinPillars.length; i++) {
        const rp = ruinPillars[i]!;
        dummy.position.set(rp.x, 0, rp.z);
        dummy.rotation.set(0, rp.rotY, 0);
        dummy.scale.set(rp.scaleX, rp.scaleY, rp.scaleZ);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }

    if (graves.length > 0) {
      const grvGeo = new THREE.BoxGeometry(0.62, 1.15, 0.18);
      grvGeo.translate(0, 0.56, 0);
      this.ownedGeometries.push(grvGeo);
      const inst = new THREE.InstancedMesh(grvGeo, this.mats.carvedStone, graves.length);
      inst.castShadow = true;
      for (let i = 0; i < graves.length; i++) {
        const g = graves[i]!;
        dummy.position.set(g.x, 0, g.z);
        dummy.rotation.set(0.06, g.rotY, (i % 2 === 0 ? 1 : -1) * 0.08);
        dummy.scale.set(g.scaleX, g.scaleY, g.scaleZ);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(inst);
    }
  }

  private buildLandmarks(landmarks: readonly Act1LandmarkProp[]): void {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.14, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    this.ownedGeometries.push(box, wheelGeo);

    for (const lm of landmarks) {
      const g = new THREE.Group();
      g.position.set(lm.x, 0, lm.z);
      g.rotation.y = lm.rotY;

      if (lm.kind === 'broken_cart') {
        const bed = new THREE.Mesh(box, this.mats.roughTimber);
        bed.scale.set(1.65, 0.24, 2.4);
        bed.position.set(0, 0.65, 0);
        bed.rotation.z = 0.22;
        bed.castShadow = true;
        const sideL = new THREE.Mesh(box, this.mats.roughTimber);
        sideL.scale.set(0.12, 0.65, 2.35);
        sideL.position.set(-0.78, 0.96, 0);
        sideL.rotation.z = 0.22;
        const wheelL = new THREE.Mesh(wheelGeo, this.mats.pineBark);
        wheelL.position.set(-0.92, 0.52, 0.2);
        const wheelR = new THREE.Mesh(wheelGeo, this.mats.pineBark);
        wheelR.position.set(0.95, 0.14, -0.35);
        wheelR.rotation.z = Math.PI * 0.5; // fallen broken wheel
        const crate = new THREE.Mesh(box, this.mats.pineBark);
        crate.scale.set(0.68, 0.62, 0.68);
        crate.position.set(0.32, 0.31, 1.38);
        crate.rotation.y = 0.4;
        g.add(bed, sideL, wheelL, wheelR, crate);
      } else if (lm.kind === 'signpost') {
        const post = new THREE.Mesh(box, this.mats.pineBark);
        post.scale.set(0.18, 2.4, 0.18);
        post.position.y = 1.2;
        post.rotation.z = 0.08;
        const board1 = new THREE.Mesh(box, this.mats.roughTimber);
        board1.scale.set(1.15, 0.26, 0.09);
        board1.position.set(0.32, 2.05, 0);
        board1.rotation.y = 0.28;
        const board2 = new THREE.Mesh(box, this.mats.roughTimber);
        board2.scale.set(0.95, 0.24, 0.09);
        board2.position.set(-0.28, 1.72, 0);
        board2.rotation.y = -0.45;
        g.add(post, board1, board2);
      } else {
        // Broken wooden road fence segment
        for (const px of [-1.2, 0, 1.2]) {
          const st = new THREE.Mesh(box, this.mats.pineBark);
          st.scale.set(0.14, 1.15, 0.14);
          st.position.set(px, 0.56, 0);
          st.rotation.z = px * 0.05;
          g.add(st);
        }
        const rail1 = new THREE.Mesh(box, this.mats.roughTimber);
        rail1.scale.set(2.8, 0.12, 0.08);
        rail1.position.set(0, 0.86, 0);
        const rail2 = new THREE.Mesh(box, this.mats.roughTimber);
        rail2.scale.set(2.6, 0.12, 0.08);
        rail2.position.set(0.05, 0.48, 0);
        rail2.rotation.z = 0.05;
        g.add(rail1, rail2);
      }
      this.group.add(g);
    }
  }

  private buildCorpseProps(corpses: readonly Act1CorpseProp[]): void {
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.ownedGeometries.push(box);

    const peasantRagMat = new THREE.MeshStandardMaterial({ color: '#3B332B', roughness: 0.95 });
    const peasantSkinMat = new THREE.MeshStandardMaterial({ color: '#8C7A6B', roughness: 0.9 });
    const zombieSkinMat = new THREE.MeshStandardMaterial({ color: '#5A6658', roughness: 0.88 });
    const riftVeinMat = new THREE.MeshBasicMaterial({ color: '#7F5AF0' });
    this.ownedMaterials.push(peasantRagMat, peasantSkinMat, zombieSkinMat, riftVeinMat);

    for (const c of corpses) {
      const root = new THREE.Group();
      root.position.set(c.x, 0.09, c.z);
      root.rotation.y = c.rotY;

      const isZombie = c.kind === 'zombie_rift';
      const isSoldier = c.kind === 'fallen_soldier';
      const torsoMat = isSoldier
        ? this.mats.t5RustyIron
        : isZombie
          ? this.mats.t5AshCloth
          : peasantRagMat;
      const skinMat = isZombie ? zombieSkinMat : peasantSkinMat;

      const torso = new THREE.Mesh(box, torsoMat);
      torso.scale.set(0.42, 0.22, 0.62);
      root.add(torso);

      const head = new THREE.Mesh(box, isSoldier ? this.mats.t5RustyIron : skinMat);
      head.scale.set(0.26, 0.24, 0.26);
      head.position.set(c.poseVariant === 1 ? 0.06 : -0.04, 0.02, -0.46);
      head.rotation.y = c.poseVariant === 2 ? -0.4 : 0.32;
      root.add(head);

      const armSpread = c.poseVariant === 0 ? 0.55 : c.poseVariant === 1 ? 0.95 : 0.25;
      const armL = new THREE.Mesh(box, skinMat);
      armL.scale.set(0.14, 0.14, 0.52);
      armL.position.set(-0.34, -0.02, -0.1);
      armL.rotation.y = armSpread;
      const armR = new THREE.Mesh(box, skinMat);
      armR.scale.set(0.14, 0.14, 0.52);
      armR.position.set(0.34, -0.02, -0.14);
      armR.rotation.y = -armSpread * 0.8;
      root.add(armL, armR);

      const legL = new THREE.Mesh(box, peasantRagMat);
      legL.scale.set(0.17, 0.16, 0.58);
      legL.position.set(-0.14, -0.02, 0.56);
      legL.rotation.y = c.poseVariant === 2 ? 0.35 : 0.1;
      const legR = new THREE.Mesh(box, peasantRagMat);
      legR.scale.set(0.17, 0.16, 0.58);
      legR.position.set(0.15, -0.02, 0.55);
      legR.rotation.y = c.poseVariant === 1 ? -0.38 : -0.12;
      root.add(legL, legR);

      if (isZombie) {
        const vein = new THREE.Mesh(box, riftVeinMat);
        vein.scale.set(0.28, 0.04, 0.12);
        vein.position.set(0, 0.12, -0.15);
        vein.rotation.y = 0.45;
        root.add(vein);
      }
      this.group.add(root);
    }
  }

  private buildLightsAndNorthernGate(beacons: readonly Act1LightBeacon[]): {
    hubPortalGlowMesh: THREE.Mesh;
    hubPortalGlowMat: THREE.MeshBasicMaterial;
  } {
    const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 7);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const octa = new THREE.OctahedronGeometry(0.5, 0);
    this.ownedGeometries.push(cyl, box, octa);

    const flameMat = new THREE.MeshBasicMaterial({ color: '#FB923C' });
    this.ownedMaterials.push(flameMat);

    for (const b of beacons) {
      if (b.kind === 'campfire') {
        const cf = new THREE.Group();
        cf.position.set(b.x, 0, b.z);
        for (let k = 0; k < 4; k++) {
          const log = new THREE.Mesh(cyl, this.mats.pineBark);
          log.scale.set(0.16, 0.85, 0.16);
          log.rotation.z = Math.PI * 0.42;
          log.rotation.y = (k * Math.PI) / 2 + 0.3;
          log.position.y = 0.12;
          cf.add(log);
        }
        const ember = new THREE.Mesh(octa, this.mats.emberGlow);
        ember.scale.set(0.55, 0.42, 0.55);
        ember.position.y = 0.22;
        cf.add(ember);
        this.group.add(cf);
      } else if (b.kind === 'lantern_post') {
        const lp = new THREE.Group();
        lp.position.set(b.x, 0, b.z);
        lp.rotation.z = 0.09;
        const post = new THREE.Mesh(cyl, this.mats.roughTimber);
        post.scale.set(0.18, 2.9, 0.18);
        post.position.y = 1.45;
        const arm = new THREE.Mesh(box, this.mats.roughTimber);
        arm.scale.set(0.75, 0.12, 0.12);
        arm.position.set(0.28, 2.78, 0);
        const lantern = new THREE.Mesh(octa, flameMat);
        lantern.scale.set(0.32, 0.44, 0.32);
        lantern.position.set(0.58, 2.48, 0);
        lp.add(post, arm, lantern);
        this.group.add(lp);
      } else if (b.kind === 'gate_torch' || b.kind === 'hub_torch') {
        const tr = new THREE.Group();
        tr.position.set(b.x, 0, b.z);
        const pole = new THREE.Mesh(cyl, this.mats.roughTimber);
        pole.scale.set(0.2, 2.8, 0.2);
        pole.position.y = 1.4;
        const bowl = new THREE.Mesh(cyl, this.mats.t5RustyIron);
        bowl.scale.set(0.45, 0.25, 0.45);
        bowl.position.y = 2.82;
        const fire = new THREE.Mesh(octa, flameMat);
        fire.scale.set(0.42, 0.65, 0.42);
        fire.position.y = 3.12;
        tr.add(pole, bowl, fire);
        this.group.add(tr);
      }
    }

    // Northern Boss-Arena Village Gate Palisade Wing at Z = ACT1_VILLAGE_GATE_POS.z (-76.2)
    const stakeGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.8, 6);
    stakeGeo.translate(0, 1.9, 0);
    this.ownedGeometries.push(stakeGeo);

    const stakePositions: Array<{ x: number; z: number }> = [];
    for (let x = -14; x <= 14; x += 0.72) {
      if (Math.abs(x) < 3.45) continue;
      stakePositions.push({ x, z: ACT1_VILLAGE_GATE_POS.z });
    }
    const palisadeInst = new THREE.InstancedMesh(stakeGeo, this.mats.roughTimber, stakePositions.length);
    palisadeInst.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < stakePositions.length; i++) {
      const sp = stakePositions[i]!;
      dummy.position.set(sp.x, 0, sp.z);
      dummy.rotation.set(0, (i * 1.7) % (Math.PI * 2), ((i % 3) - 1) * 0.025);
      dummy.scale.set(1, 0.92 + (i % 4) * 0.06, 1);
      dummy.updateMatrix();
      palisadeInst.setMatrixAt(i, dummy.matrix);
    }
    this.finalizeInstanced(palisadeInst);

    // Stone Gate Pillars + Double Wooden Doors
    const leftPost = new THREE.Mesh(box, this.mats.carvedStone);
    leftPost.scale.set(1.15, 4.4, 1.25);
    leftPost.position.set(-3.7, 2.2, ACT1_VILLAGE_GATE_POS.z);
    const rightPost = new THREE.Mesh(box, this.mats.carvedStone);
    rightPost.scale.set(1.15, 4.4, 1.25);
    rightPost.position.set(3.7, 2.2, ACT1_VILLAGE_GATE_POS.z);
    const lintel = new THREE.Mesh(box, this.mats.roughTimber);
    lintel.scale.set(9.0, 0.58, 0.95);
    lintel.position.set(0, 4.3, ACT1_VILLAGE_GATE_POS.z);
    this.group.add(leftPost, rightPost, lintel);

    this.gateLeftPivot.position.set(-3.2, 0, ACT1_VILLAGE_GATE_POS.z);
    const leftLeaf = new THREE.Mesh(box, this.mats.roughTimber);
    leftLeaf.scale.set(3.18, 3.85, 0.34);
    leftLeaf.position.set(1.59, 1.92, 0);
    const leftBand = new THREE.Mesh(box, this.mats.t5RustyIron);
    leftBand.scale.set(3.1, 0.24, 0.4);
    leftBand.position.set(1.59, 2.1, 0);
    this.gateLeftPivot.add(leftLeaf, leftBand);

    this.gateRightPivot.position.set(3.2, 0, ACT1_VILLAGE_GATE_POS.z);
    const rightLeaf = new THREE.Mesh(box, this.mats.roughTimber);
    rightLeaf.scale.set(3.18, 3.85, 0.34);
    rightLeaf.position.set(-1.59, 1.92, 0);
    const rightBand = new THREE.Mesh(box, this.mats.t5RustyIron);
    rightBand.scale.set(3.1, 0.24, 0.4);
    rightBand.position.set(-1.59, 2.1, 0);
    this.gateRightPivot.add(rightLeaf, rightBand);

    this.group.add(this.gateLeftPivot, this.gateRightPivot);

    // Warm Golden Transition Veil right behind the opened Northern Gate -> separate Village Hub!
    const portalGeo = new THREE.PlaneGeometry(5.6, 3.6);
    this.ownedGeometries.push(portalGeo);
    const hubPortalGlowMat = new THREE.MeshBasicMaterial({
      color: '#F6AD55',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(hubPortalGlowMat);
    const hubPortalGlowMesh = new THREE.Mesh(portalGeo, hubPortalGlowMat);
    hubPortalGlowMesh.position.set(ACT1_HUB_PORTAL_POS.x, 1.9, ACT1_HUB_PORTAL_POS.z);
    hubPortalGlowMesh.visible = false;
    this.group.add(hubPortalGlowMesh);

    return { hubPortalGlowMesh, hubPortalGlowMat };
  }

  public spawnSplinterBurst(worldX: number, worldZ: number, count = 10): void {
    this.spawnEarthShatter(worldX, worldZ, 1.5, false, count);
  }

  /**
   * Juicy Earth-Shatter Impact VFX for Brute Smash, Charge Finish & Club Sweeps:
   * - Launches tumbling dirt & stone clods high into the air with gravity & ground bounce
   * - Expands an earthy dust shockwave ring + leaves a fading cracked crater on the forest floor!
   */
  public spawnEarthShatter(
    worldX: number,
    worldZ: number,
    radius = 2.8,
    heavy = true,
    overrideCount?: number
  ): void {
    const count = overrideCount ?? (heavy ? 24 : 12);
    let spawned = 0;
    for (let i = 0; i < this.debrisPool.length && spawned < count; i++) {
      const p = this.debrisPool[i]!;
      if (p.mesh.visible) continue;
      const frac = spawned / Math.max(1, count);
      const ang = frac * Math.PI * 2 + (i % 5) * 0.23;
      const spd = (heavy ? 3.2 : 2.1) + (i % 4) * (heavy ? 1.15 : 0.65);
      p.mesh.visible = true;
      p.mesh.position.set(
        worldX + Math.cos(ang) * (0.25 + (i % 3) * 0.28),
        0.18 + (i % 3) * 0.14,
        worldZ + Math.sin(ang) * (0.25 + (i % 3) * 0.28)
      );
      p.vx = Math.cos(ang) * spd;
      p.vy = (heavy ? 5.2 : 3.4) + (i % 5) * (heavy ? 0.85 : 0.45);
      p.vz = Math.sin(ang) * spd;
      p.rotVx = ((i % 2 === 0 ? 1 : -1) * (5 + (i % 4) * 2.2));
      p.rotVz = ((i % 3 === 0 ? 1 : -1) * (4 + (i % 3) * 2.5));
      p.baseScale = heavy ? 0.72 + (i % 4) * 0.28 : 0.52 + (i % 3) * 0.18;
      p.mesh.scale.setScalar(p.baseScale);
      p.age = 0;
      p.maxAge = heavy ? 1.15 : 0.75;
      p.bounces = 0;
      spawned++;
    }

    // Activate expanding shockwave ring + ground impact crater
    let slot = this.shockwavePool[0]!;
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const s = this.shockwavePool[i]!;
      if (!s.crater.visible) {
        slot = s;
        break;
      }
      if (s.age > slot.age) slot = s;
    }
    slot.age = 0;
    slot.targetRadius = Math.max(1.4, radius * (heavy ? 1.15 : 0.88));
    slot.ringMaxAge = heavy ? 0.48 : 0.34;
    slot.craterMaxAge = heavy ? 5.2 : 2.2;
    slot.ring.visible = true;
    slot.ring.position.set(worldX, 0.08, worldZ);
    slot.ring.scale.setScalar(0.35);
    slot.ringMat.opacity = heavy ? 0.82 : 0.52;
    slot.crater.visible = heavy;
    slot.crater.position.set(worldX, 0.04, worldZ);
    slot.crater.scale.setScalar(radius * 0.72);
    slot.craterMat.opacity = heavy ? 0.52 : 0;

    // Also kick up 6 swirling dust clouds around the impact rim!
    this.spawnChargeDust(worldX, worldZ, heavy ? 7 : 3, radius * 0.45);
  }

  /**
   * Kicks up zero-GC dust puffs behind Brute's feet during Charge-Rush or slam edges.
   */
  public spawnChargeDust(worldX: number, worldZ: number, count = 3, spread = 0.65): void {
    let spawned = 0;
    for (let i = 0; i < this.dustPool.length && spawned < count; i++) {
      const d = this.dustPool[i]!;
      if (d.mesh.visible) continue;
      const ang = (i * 2.17 + spawned * 1.9) % (Math.PI * 2);
      d.mesh.visible = true;
      d.mesh.position.set(
        worldX + Math.cos(ang) * spread * 0.5,
        0.24,
        worldZ + Math.sin(ang) * spread * 0.5
      );
      d.vx = Math.cos(ang) * (1.2 + (i % 3) * 0.5);
      d.vy = 1.4 + (i % 3) * 0.45;
      d.vz = Math.sin(ang) * (1.2 + (i % 3) * 0.5);
      d.baseScale = 0.55 + (i % 3) * 0.25;
      d.mesh.scale.setScalar(d.baseScale);
      d.age = 0;
      d.maxAge = 0.58;
      d.mat.opacity = 0.48;
      spawned++;
    }
  }

  public update(
    dt: number,
    torchMult: number,
    playerPos: Vec2,
    hasBeltLantern: boolean,
    fogDensity: number,
    camPos?: THREE.Vector3
  ): void {
    this.foliageElapsed += dt;
    this.foliageUniforms.uTime.value = this.foliageElapsed;
    this.foliageUniforms.uHeroPos.value.set(playerPos.x, 0, playerPos.z);
    if (camPos) {
      this.foliageUniforms.uCamPos.value.copy(camPos);
    }
    this.stepAtmosphericParticles(dt);
    for (let i = 0; i < this.world.destructibles.length; i++) {
      const d = this.world.destructibles[i]!;
      const mesh = this.destructibleMeshes.get(d.id);
      if (mesh) {
        mesh.visible = !d.broken;
      }
    }
    const playerX = playerPos.x;
    const playerZ = playerPos.z;
    this.clock += dt;

    // 1. Animate Black Stream moonlight shimmer
    this.waterShimmerMat.opacity = 0.08 + Math.sin(this.clock * 2.4) * 0.04;
    for (let i = 0; i < this.waterFoamRibbons.length; i++) {
      const m = this.waterFoamRibbons[i]!;
      m.scale.x = 0.85 + Math.sin(this.clock * 3.1 + i * 1.4) * 0.22;
    }

    // 2. Rift Intro Crack fading smoothly over 0 -> 2.8s
    if (this.world.introCameraActive && this.world.introCameraElapsed < 2.8) {
      const k = clamp(1 - this.world.introCameraElapsed / 2.8, 0, 1);
      this.riftCrackGroup.visible = true;
      this.riftCrackGroup.scale.set(k * 1.25, 0.4 + k * 0.8, k);
      this.riftCrackGroup.rotation.y = this.clock * 1.9;
    } else {
      this.riftCrackGroup.visible = false;
    }
    this.riftSeamMat.opacity = 0.56 + Math.sin(this.clock * 3.2) * 0.18;
    this.riftPortalMat.opacity = 0.72 + Math.cos(this.clock * 4.4) * 0.18;

    // 3. Fallen Soldier Sword Moonbeam Beacon
    if (this.world.prologueSwordPickedUp) {
      this.swordBeaconBeam.visible = false;
    } else {
      this.swordBeaconBeam.visible = true;
      const highlightBoost = this.world.prologueSwordHighlightTimer > 0 ? 0.36 : 0.0;
      this.swordBeaconMat.opacity =
        0.22 + Math.sin(this.clock * 3.4) * 0.07 + highlightBoost;
    }

    // 4. Northern Boss Arena Double Gate Animation + Warm Hub Transition Veil
    const shudder =
      this.world.gateShudderTimer > 0
        ? Math.sin(this.clock * 52) * 0.09 * (this.world.gateShudderTimer / 0.35)
        : 0;
    const openAng = this.world.villageGateOpenAnim * 1.38;
    this.gateLeftPivot.rotation.y = openAng + shudder;
    this.gateRightPivot.rotation.y = -openAng - shudder;

    if (this.world.villageGateOpen && this.world.villageGateOpenAnim > 0.35) {
      this.hubPortalGlowMesh.visible = true;
      this.hubPortalGlowMat.opacity =
        (0.28 + Math.sin(this.clock * 3.0) * 0.08) * this.world.villageGateOpenAnim;
    } else {
      this.hubPortalGlowMesh.visible = false;
    }

    // 5. Assign 8 nearest light beacons to the reusable PointLight pool (zero allocations)
    const beacons = this.layout.beacons;
    const n = beacons.length;
    for (let i = 0; i < n; i++) this.beaconRankIndices[i] = i;
    for (let i = 0; i < Math.min(Act1ForestEnvironment.LIGHT_POOL_SIZE, n); i++) {
      let bestIdx = i;
      let bestDistSq = Infinity;
      for (let j = i; j < n; j++) {
        const b = beacons[this.beaconRankIndices[j]!]!;
        const dx = b.x - playerX;
        const dz = b.z - playerZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = j;
        }
      }
      const tmp = this.beaconRankIndices[i]!;
      this.beaconRankIndices[i] = this.beaconRankIndices[bestIdx]!;
      this.beaconRankIndices[bestIdx] = tmp;
    }

    this.fogLightsActive.length = 0;
    for (let i = 0; i < Act1ForestEnvironment.LIGHT_POOL_SIZE; i++) {
      const pl = this.lightPool[i]!;
      if (i < n) {
        const b = beacons[this.beaconRankIndices[i]!]!;
        const by = b.kind === 'campfire' ? 1.15 : 2.95;
        const flicker = 0.88 + Math.sin(this.clock * 7.5 + i * 2.1) * 0.12;
        pl.position.set(b.x, by, b.z);
        pl.color.set(b.colorHex);
        pl.intensity = b.intensity * flicker * torchMult;
        pl.distance = b.distance;
        if (i < this.fogLightsPool.length) {
          const fl = this.fogLightsPool[i]!;
          fl.x = b.x;
          fl.y = by;
          fl.z = b.z;
          fl.colorHex = b.colorHex;
          this.fogLightsActive.push(fl);
        }
      } else {
        pl.intensity = 0;
      }
    }

    // 6. Step Earth-Shatter Clods (gravity + ground bounce + spin!)
    for (let i = 0; i < this.debrisPool.length; i++) {
      const p = this.debrisPool[i]!;
      if (!p.mesh.visible) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 17.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        if (p.bounces < 2 && Math.abs(p.vy) > 1.3) {
          p.vy = -p.vy * 0.36;
          p.vx *= 0.58;
          p.vz *= 0.58;
          p.bounces++;
        } else {
          p.vy = 0;
          p.vx *= 0.84;
          p.vz *= 0.84;
        }
      }
      p.mesh.rotation.x += p.rotVx * dt;
      p.mesh.rotation.z += p.rotVz * dt;
      const fade = clamp(1 - Math.max(0, p.age - p.maxAge * 0.65) / (p.maxAge * 0.35), 0, 1);
      p.mesh.scale.setScalar(p.baseScale * fade);
    }

    // 7. Step Shockwave Rings & Fading Impact Craters
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const s = this.shockwavePool[i]!;
      if (!s.ring.visible && !s.crater.visible) continue;
      s.age += dt;
      if (s.ring.visible) {
        const t = clamp(s.age / s.ringMaxAge, 0, 1);
        const ease = 1 - (1 - t) * (1 - t);
        s.ring.scale.setScalar(0.35 + ease * s.targetRadius);
        s.ringMat.opacity = (1 - t) * 0.78;
        if (t >= 1) s.ring.visible = false;
      }
      if (s.crater.visible) {
        const ct = clamp(s.age / s.craterMaxAge, 0, 1);
        s.craterMat.opacity = (1 - ct * ct) * 0.5;
        if (ct >= 1) s.crater.visible = false;
      }
    }

    // 8. Step Charge Dust Puffs
    for (let i = 0; i < this.dustPool.length; i++) {
      const d = this.dustPool[i]!;
      if (!d.mesh.visible) continue;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.mesh.visible = false;
        continue;
      }
      const t = d.age / d.maxAge;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.vy *= 0.94;
      d.mesh.scale.setScalar(d.baseScale * (1 + t * 1.45));
      d.mat.opacity = (1 - t) * 0.44;
    }

    // 9. Update Interactive Fog centered around player
    this.interactiveFog.group.position.set(playerX, 0, playerZ);
    this.interactiveFog.setDynamicLights(this.fogLightsActive);
    this.interactiveFog.update(dt, playerPos, hasBeltLantern, fogDensity, torchMult);
  }

  public dispose(): void {
    this.groundTexture.dispose();
    this.interactiveFog.dispose();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
  }

  private buildAtmosphericParticles(): void {
    // Rising embers anchored at warm beacons (campfires / braziers / pyres)
    const fireAnchors: Array<{ x: number; z: number; y: number }> = [];
    for (const b of this.layout.beacons) {
      fireAnchors.push({ x: b.x, z: b.z, y: 0.42 });
    }
    if (fireAnchors.length > 0) {
      const emberCount = Math.min(72, fireAnchors.length * 10);
      this.emberPositions = new Float32Array(emberCount * 3);
      // Stride 5: baseX, baseZ, age, maxAge, seed
      this.emberState = new Float32Array(emberCount * 5);
      for (let i = 0; i < emberCount; i++) {
        const a = fireAnchors[i % fireAnchors.length]!;
        const s0 = Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1;
        const s1 = Math.abs(Math.sin((i + 1) * 78.233) * 19341.123) % 1;
        const maxAge = 1.45 + s0 * 1.15;
        const off = i * 5;
        this.emberState[off] = a.x + (s0 - 0.5) * 0.42;
        this.emberState[off + 1] = a.z + (s1 - 0.5) * 0.42;
        this.emberState[off + 2] = s1 * maxAge;
        this.emberState[off + 3] = maxAge;
        this.emberState[off + 4] = (i * 1.37) % 6.283;
        this.emberPositions[i * 3] = this.emberState[off]!;
        this.emberPositions[i * 3 + 1] = a.y + s1 * 1.8;
        this.emberPositions[i * 3 + 2] = this.emberState[off + 1]!;
      }
      const emberGeo = new THREE.BufferGeometry();
      this.emberPosAttr = new THREE.BufferAttribute(this.emberPositions, 3);
      this.emberPosAttr.setUsage(THREE.DynamicDrawUsage);
      emberGeo.setAttribute('position', this.emberPosAttr);
      const emberMat = new THREE.PointsMaterial({
        color: '#ff9d47',
        size: 0.13,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      this.emberPoints = new THREE.Points(emberGeo, emberMat);
      this.emberPoints.frustumCulled = false;
      this.emberPoints.renderOrder = 4;
      this.group.add(this.emberPoints);
      this.ownedGeometries.push(emberGeo);
      this.ownedMaterials.push(emberMat);
    }

    // Nocturnal dust motes & pale fireflies drifting above reeds, ford & winding forest path
    const moteCount = 68;
    this.motePositions = new Float32Array(moteCount * 3);
    // Stride 4: baseX, baseY, baseZ, phase
    this.moteState = new Float32Array(moteCount * 4);
    const moteAnchors: Array<{ x: number; z: number }> = [
      this.layout.fordCenter,
      this.layout.bridgeCenter,
      this.layout.bossArenaCenter,
      ...this.layout.beacons,
    ];
    for (const c of this.layout.mapContours) {
      for (const pt of c.points) {
        moteAnchors.push(pt);
      }
    }
    const anchorLen = moteAnchors.length;
    for (let i = 0; i < moteCount; i++) {
      const s0 = Math.abs(Math.sin((i + 7) * 23.14) * 29431.7) % 1;
      const s1 = Math.abs(Math.sin((i + 13) * 51.73) * 18427.3) % 1;
      let bx = 0;
      let bz = 0;
      if (anchorLen > 0) {
        const pt = moteAnchors[i % anchorLen]!;
        bx = pt.x + (s0 - 0.5) * 12.0;
        bz = pt.z + (s1 - 0.5) * 12.0;
      }
      const by = 0.45 + s0 * 1.75;
      const off = i * 4;
      this.moteState[off] = bx;
      this.moteState[off + 1] = by;
      this.moteState[off + 2] = bz;
      this.moteState[off + 3] = i * 0.91 + s1 * 3.14;
      this.motePositions[i * 3] = bx;
      this.motePositions[i * 3 + 1] = by;
      this.motePositions[i * 3 + 2] = bz;
    }
    const moteGeo = new THREE.BufferGeometry();
    this.motePosAttr = new THREE.BufferAttribute(this.motePositions, 3);
    this.motePosAttr.setUsage(THREE.DynamicDrawUsage);
    moteGeo.setAttribute('position', this.motePosAttr);
    const moteMat = new THREE.PointsMaterial({
      color: '#c4e7b5',
      size: 0.1,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.motePoints = new THREE.Points(moteGeo, moteMat);
    this.motePoints.frustumCulled = false;
    this.motePoints.renderOrder = 4;
    this.group.add(this.motePoints);
    this.ownedGeometries.push(moteGeo);
    this.ownedMaterials.push(moteMat);
  }

  private buildDestructibleProps(): void {
    const items = this.layout.destructibles;
    if (!items || items.length === 0) return;

    const crateGeo = new THREE.BoxGeometry(0.78, 0.72, 0.78);
    const crateTrimGeo = new THREE.BoxGeometry(0.82, 0.1, 0.82);
    const barrelGeo = new THREE.CylinderGeometry(0.32, 0.35, 0.86, 10);
    const barrelHoopGeo = new THREE.CylinderGeometry(0.355, 0.355, 0.065, 10);
    const urnBodyGeo = new THREE.CylinderGeometry(0.2, 0.27, 0.56, 9);
    const urnNeckGeo = new THREE.CylinderGeometry(0.14, 0.21, 0.22, 9);
    const urnRimGeo = new THREE.TorusGeometry(0.145, 0.03, 6, 10);
    urnRimGeo.rotateX(Math.PI * 0.5);

    const ironBandMat = new THREE.MeshStandardMaterial({
      color: '#2d3138',
      roughness: 0.55,
      metalness: 0.65,
      flatShading: true,
    });
    const clayUrnMat = new THREE.MeshStandardMaterial({
      color: '#735644',
      roughness: 0.86,
      flatShading: true,
    });
    this.ownedGeometries.push(
      crateGeo,
      crateTrimGeo,
      barrelGeo,
      barrelHoopGeo,
      urnBodyGeo,
      urnNeckGeo,
      urnRimGeo
    );
    this.ownedMaterials.push(ironBandMat, clayUrnMat);

    for (const item of items) {
      const g = new THREE.Group();
      g.position.set(item.x, 0, item.z);
      g.rotation.y = item.rotY;

      if (item.kind === 'crate') {
        const body = new THREE.Mesh(crateGeo, this.mats.roughTimber);
        body.position.y = 0.36;
        body.castShadow = true;
        body.receiveShadow = true;
        const topTrim = new THREE.Mesh(crateTrimGeo, this.mats.pineBark);
        topTrim.position.y = 0.64;
        const botTrim = new THREE.Mesh(crateTrimGeo, this.mats.pineBark);
        botTrim.position.y = 0.1;
        g.add(body, topTrim, botTrim);
      } else if (item.kind === 'barrel') {
        const body = new THREE.Mesh(barrelGeo, this.mats.roughTimber);
        body.position.y = 0.43;
        body.castShadow = true;
        body.receiveShadow = true;
        const h1 = new THREE.Mesh(barrelHoopGeo, ironBandMat);
        h1.position.y = 0.22;
        const h2 = new THREE.Mesh(barrelHoopGeo, ironBandMat);
        h2.position.y = 0.66;
        g.add(body, h1, h2);
      } else {
        const body = new THREE.Mesh(urnBodyGeo, clayUrnMat);
        body.position.y = 0.28;
        body.castShadow = true;
        body.receiveShadow = true;
        const neck = new THREE.Mesh(urnNeckGeo, clayUrnMat);
        neck.position.y = 0.64;
        const rim = new THREE.Mesh(urnRimGeo, clayUrnMat);
        rim.position.y = 0.75;
        g.add(body, neck, rim);
      }

      this.group.add(g);
      this.destructibleMeshes.set(item.id, g);
    }
  }

  private stepAtmosphericParticles(dt: number): void {
    if (this.emberPositions && this.emberState && this.emberPosAttr) {
      const count = this.emberPositions.length / 3;
      const t = this.foliageElapsed;
      for (let i = 0; i < count; i++) {
        const off = i * 5;
        const maxAge = this.emberState[off + 3]!;
        let age = this.emberState[off + 2]! + dt;
        if (age >= maxAge) {
          age %= maxAge;
        }
        this.emberState[off + 2] = age;
        const life = age / maxAge;
        const seed = this.emberState[off + 4]!;
        const pOff = i * 3;
        this.emberPositions[pOff] =
          this.emberState[off]! + Math.sin(t * 2.4 + seed + life * 4.5) * (0.14 + life * 0.35);
        this.emberPositions[pOff + 1] = 0.38 + life * 2.35;
        this.emberPositions[pOff + 2] =
          this.emberState[off + 1]! + Math.cos(t * 1.9 + seed * 1.3 + life * 3.8) * (0.12 + life * 0.32);
      }
      this.emberPosAttr.needsUpdate = true;
    }

    if (this.motePositions && this.moteState && this.motePosAttr) {
      const count = this.motePositions.length / 3;
      const t = this.foliageElapsed;
      for (let i = 0; i < count; i++) {
        const off = i * 4;
        const phase = this.moteState[off + 3]!;
        const pOff = i * 3;
        this.motePositions[pOff] = this.moteState[off]! + Math.sin(t * 0.55 + phase) * 0.85;
        this.motePositions[pOff + 1] = this.moteState[off + 1]! + Math.sin(t * 1.15 + phase * 1.4) * 0.28;
        this.motePositions[pOff + 2] = this.moteState[off + 2]! + Math.cos(t * 0.48 + phase * 0.9) * 0.85;
      }
      this.motePosAttr.needsUpdate = true;
    }
  }
}
