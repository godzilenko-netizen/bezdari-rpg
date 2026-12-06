import * as THREE from 'three';
import { applyLivingFoliageShader, createFoliageShaderUniforms, type FoliageShaderUniforms } from './foliageShader';
import { SeededRandom } from '../../core/math/random';
import { Vec2, clamp } from '../../core/math/vec2';
import { ALL_HUB_NPCS } from '../../core/world/hubNpcSystem';
import { PolygonWorld } from '../../core/world/polygonWorld';
import {
  VILLAGE_HUB_BONFIRE_POS,
  VILLAGE_HUB_BOUNDS,
  VILLAGE_HUB_EXIT_POS,
  VILLAGE_HUB_STASH_POS,
  VILLAGE_HUB_WAYPOINT_POS,
  VillageHubStaticLayout,
  buildVillageHubLayout,
} from '../../core/world/villageHubData';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';
import { FogLightDescriptor, InteractiveFogField } from './interactiveFogField';

/**
 * Separate Independent 3D Village Hub Environment («Лагерь у частокола»):
 * - Compact, cozy 40x34m palisaded forest refuge completely decoupled from the Act 1 combat map
 * - Cobblestone & packed-dirt village plaza, 4 corner watchtowers, open South Gate back to Ash Forest
 * - Rich environmental storytelling: Central Bonfire + Cauldron + Benches, Waypoint Obelisk, Player Stash Chest,
 *   Stone Well, Woodpile, Supply Barrels, Blacksmith Forge Canopy, Herbalist Alchemy Tent, Gambler Covered Wagon!
 * - Dense outer pine forest framing the camp so camera edges never look empty!
 */
export class VillageHubEnvironment {
  private readonly foliageUniforms: FoliageShaderUniforms = createFoliageShaderUniforms();
  private hubFoliageElapsed = 0;
  private forgeRoofMat!: THREE.MeshStandardMaterial;
  private towerRoofMat!: THREE.MeshStandardMaterial;
  private warmFlameMatRef!: THREE.MeshBasicMaterial;
  private readonly emberCount = 42;
  private emberPositions: Float32Array = new Float32Array(42 * 3);
  private emberState: Float32Array = new Float32Array(42 * 5);
  private emberPosAttr: THREE.BufferAttribute | null = null;
  private emberAnchored = false;
  private readonly tmpFlamePos = new THREE.Vector3();
  public readonly group = new THREE.Group();
  public readonly interactiveFog: InteractiveFogField;

  private readonly layout: VillageHubStaticLayout;
  private readonly groundTexture: THREE.DataTexture;
  private readonly groundMat: THREE.MeshStandardMaterial;

  // Animated Hub Elements
  private readonly waypointCrystal: THREE.Mesh;
  private readonly waypointCrystalMat: THREE.MeshStandardMaterial;
  private readonly waypointRingMat: THREE.MeshBasicMaterial;
  private readonly stashLidPivot = new THREE.Group();
  private readonly bonfireFlameMesh: THREE.Mesh;
  private readonly forgeGlowMesh: THREE.Mesh;
  private readonly cauldronBubbleMesh: THREE.Mesh;
  private readonly southExitPortalMat: THREE.MeshBasicMaterial;

  // Reusable Warm Village PointLights (zero per-frame allocations)
  private readonly villageLights: Array<{
    light: THREE.PointLight;
    baseIntensity: number;
    phase: number;
  }> = [];
  private readonly fogLights: FogLightDescriptor[] = [];

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private clock = 0;

  constructor(private readonly world: PolygonWorld, private readonly mats: PixelMaterialSet) {
    this.layout = world.villageHubLayout ?? buildVillageHubLayout(world.seed);

    // 1. Baked 512x512 Cobble & Forest Soil Ground Plane covering ±44m
    this.groundTexture = this.buildHubGroundTexture(world.seed);
    this.groundMat = new THREE.MeshStandardMaterial({
      map: this.groundTexture,
      roughness: 0.92,
      metalness: 0.05,
    });
    this.ownedMaterials.push(this.groundMat);

    const groundGeo = new THREE.PlaneGeometry(88, 84, 1, 1);
    groundGeo.rotateX(-Math.PI * 0.5);
    this.ownedGeometries.push(groundGeo);
    const groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    groundMesh.receiveShadow = true;
    this.group.add(groundMesh);

    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    const octa = new THREE.OctahedronGeometry(0.5, 0);
    this.ownedGeometries.push(box, cyl, octa);

    const warmFlameMat = new THREE.MeshBasicMaterial({ color: '#FB923C' });
    this.warmFlameMatRef = warmFlameMat;
    const greenBrewMat = new THREE.MeshBasicMaterial({ color: '#48BB78' });
    const violetLampMat = new THREE.MeshBasicMaterial({ color: '#B794F4' });
    const clothRoofMat = new THREE.MeshStandardMaterial({ color: '#3E5B48', roughness: 0.92 });
    const wagonCanvasMat = new THREE.MeshStandardMaterial({ color: '#8A7B69', roughness: 0.94 });
    this.forgeRoofMat = this.mats.roughTimber.clone();
    this.towerRoofMat = this.mats.pineBark.clone();
    applyLivingFoliageShader(clothRoofMat, this.foliageUniforms, {
      windStrength: 0.025,
      swayHeightStart: 1.6,
      brushStrength: 0,
      enableCutout: true,
      cutoutRadius: 2.4,
      cutoutMinWorldY: 1.35,
    });
    applyLivingFoliageShader(wagonCanvasMat, this.foliageUniforms, {
      windStrength: 0.015,
      swayHeightStart: 1.5,
      brushStrength: 0,
      enableCutout: true,
      cutoutRadius: 2.25,
      cutoutMinWorldY: 1.35,
    });
    applyLivingFoliageShader(this.forgeRoofMat, this.foliageUniforms, {
      windStrength: 0,
      swayHeightStart: 99,
      brushStrength: 0,
      enableCutout: true,
      cutoutRadius: 2.65,
      cutoutMinWorldY: 1.9,
    });
    applyLivingFoliageShader(this.towerRoofMat, this.foliageUniforms, {
      windStrength: 0,
      swayHeightStart: 99,
      brushStrength: 0,
      enableCutout: true,
      cutoutRadius: 2.65,
      cutoutMinWorldY: 2.1,
    });
    this.initHubEmberPool();
    this.ownedMaterials.push(
      warmFlameMat,
      greenBrewMat,
      violetLampMat,
      clothRoofMat,
      wagonCanvasMat,
      this.forgeRoofMat,
      this.towerRoofMat
    );

    // 2. Timber Palisade Perimeter + 4 Corner Watchtowers + Open South Gate Arch
    this.buildPalisadeAndWatchtowers(box, cyl, octa, warmFlameMat);

    // 3. Outer Dense Pine Forest & Rocks framing the palisade
    this.buildOuterForest();

    // 4. Central Waypoint Obelisk at (0, 0)
    const wp = this.buildWaypointObelisk(box, cyl, octa);
    this.waypointCrystal = wp.crystal;
    this.waypointCrystalMat = wp.crystalMat;
    this.waypointRingMat = wp.ringMat;

    // 5. Central Bonfire + Hanging Cauldron + Log Benches at (0, 4.8)
    this.bonfireFlameMesh = this.buildBonfireArea(box, cyl, octa, warmFlameMat);

    // 6. Player Stash Chest at (-4.8, 2.8)
    this.buildStashChest(box);

    // 7. Three Richly Detailed Vendor Stalls & NPCs
    this.forgeGlowMesh = this.buildBlacksmithForge(box, cyl, octa, warmFlameMat);
    this.cauldronBubbleMesh = this.buildHerbalistTent(box, cyl, octa, clothRoofMat, greenBrewMat);
    this.buildGamblerWagon(box, octa, wagonCanvasMat, violetLampMat);
    this.buildHubNpcModels(box, octa);

    // 8. Cozy Village Props (Stone Well, Woodpile, Supply Barrels, Lanterns)
    this.buildCozyProps(box, cyl);

    // 9. Subtle Portal Glow at South Gate back to Ash Forest
    const exitPlaneGeo = new THREE.PlaneGeometry(5.2, 3.3);
    this.ownedGeometries.push(exitPlaneGeo);
    this.southExitPortalMat = new THREE.MeshBasicMaterial({
      color: '#63B3ED',
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(this.southExitPortalMat);
    const exitVeil = new THREE.Mesh(exitPlaneGeo, this.southExitPortalMat);
    exitVeil.position.set(VILLAGE_HUB_EXIT_POS.x, 1.75, VILLAGE_HUB_EXIT_POS.z + 0.55);
    this.group.add(exitVeil);

    // 10. Warm Cozy Village PointLights (8 static positions with gentle fire flicker)
    const lightDefs: Array<{ x: number; y: number; z: number; color: string; intensity: number; dist: number }> = [
      { x: VILLAGE_HUB_BONFIRE_POS.x, y: 1.8, z: VILLAGE_HUB_BONFIRE_POS.z, color: '#FF9D42', intensity: 4.8, dist: 19 },
      { x: VILLAGE_HUB_WAYPOINT_POS.x, y: 3.1, z: VILLAGE_HUB_WAYPOINT_POS.z, color: '#38BDF8', intensity: 3.2, dist: 15 },
      { x: -11.4, y: 2.3, z: -3.2, color: '#F6AD55', intensity: 3.8, dist: 16 },
      { x: 11.4, y: 2.2, z: -3.0, color: '#68D391', intensity: 3.1, dist: 15 },
      { x: 0.0, y: 2.5, z: -10.8, color: '#B794F4', intensity: 3.0, dist: 15 },
      { x: -3.6, y: 3.0, z: 15.6, color: '#F6AD55', intensity: 3.2, dist: 15 },
      { x: 3.6, y: 3.0, z: 15.6, color: '#F6AD55', intensity: 3.2, dist: 15 },
      { x: 6.4, y: 2.4, z: 6.8, color: '#FBD38D', intensity: 2.2, dist: 13 },
    ];
    for (let i = 0; i < lightDefs.length; i++) {
      const ld = lightDefs[i]!;
      const pl = new THREE.PointLight(ld.color, ld.intensity, ld.dist, 1.65);
      pl.position.set(ld.x, ld.y, ld.z);
      pl.castShadow = false;
      this.group.add(pl);
      this.villageLights.push({ light: pl, baseIntensity: ld.intensity, phase: i * 1.4 });
      if (i < 4) {
        this.fogLights.push({ x: ld.x, y: ld.y, z: ld.z, colorHex: ld.color });
      }
    }

    // 11. Atmospheric Ground Mist (soft cozy night mist)
    this.interactiveFog = new InteractiveFogField();
    this.interactiveFog.setBaseFogColor('#12151E');
    this.interactiveFog.setDynamicLights(this.fogLights);
    this.group.add(this.interactiveFog.group);
  }

  private buildHubGroundTexture(seed: number): THREE.DataTexture {
    const size = 512;
    const data = new Uint8Array(size * size * 4);
    const rng = new SeededRandom((seed ^ 0x4b1234) >>> 0);
    const noiseW = 32;
    const nArr = new Float32Array(noiseW * noiseW);
    for (let i = 0; i < nArr.length; i++) nArr[i] = rng.next();

    const minX = -44;
    const maxX = 44;
    const minZ = -42;
    const maxZ = 42;

    for (let py = 0; py < size; py++) {
      const v = py / (size - 1);
      const wz = maxZ - v * (maxZ - minZ);
      for (let px = 0; px < size; px++) {
        const u = px / (size - 1);
        const wx = minX + u * (maxX - minX);
        const hash = (((px * 73856093) ^ (py * 19349663)) >>> 0) % 1000 / 1000;
        const nx = Math.floor(u * noiseW) % noiseW;
        const ny = Math.floor(v * noiseW) % noiseW;
        const coarse = nArr[ny * noiseW + nx]!;

        // Outer dark forest soil
        let r = 38 + coarse * 16 + hash * 8;
        let g = 50 + coarse * 18 + hash * 10;
        let b = 42 + coarse * 14 + hash * 8;

        const insideCamp =
          wx >= VILLAGE_HUB_BOUNDS.minX + 0.4 &&
          wx <= VILLAGE_HUB_BOUNDS.maxX - 0.4 &&
          wz >= VILLAGE_HUB_BOUNDS.minZ + 0.4 &&
          wz <= VILLAGE_HUB_BOUNDS.maxZ - 0.4;

        if (insideCamp) {
          // Warm packed village earth inside palisade
          r = 84 + coarse * 14 + hash * 12;
          g = 72 + coarse * 12 + hash * 10;
          b = 58 + coarse * 10 + hash * 8;

          // Circular Stone Cobble Central Plaza around Waypoint & Bonfire
          const dCenter = Math.hypot(wx, wz - 1.5);
          if (dCenter < 9.5) {
            const k = clamp(1 - Math.max(0, dCenter - 6.8) / 2.7, 0, 1);
            const cx = Math.floor(px * 0.65);
            const cy = Math.floor(py * 0.65);
            const seam = cx % 4 === 0 || cy % 4 === 0 ? 0.74 : 1.0;
            const cr = (86 + hash * 18) * seam;
            const cg = (90 + hash * 18) * seam;
            const cb = (100 + hash * 20) * seam;
            r = r * (1 - k) + cr * k;
            g = g * (1 - k) + cg * k;
            b = b * (1 - k) + cb * k;
          }

          // Stone paths connecting South Gate, Blacksmith, Herbalist & Gambler
          const onNorthSouthPath = Math.abs(wx) < 2.4 && wz > -11 && wz < 17;
          const onWestEastPath = Math.abs(wz + 2.0) < 2.1 && Math.abs(wx) < 11.5;
          if (onNorthSouthPath || onWestEastPath) {
            const seam = px % 6 === 0 || py % 6 === 0 ? 0.8 : 1.0;
            r = (92 + hash * 14) * seam;
            g = (88 + hash * 14) * seam;
            b = (82 + hash * 14) * seam;
          }
        } else if (Math.abs(wx) < 3.0 && wz > 16.0) {
          // Dirt forest road exiting south gate
          r = 84 + hash * 16;
          g = 72 + hash * 14;
          b = 54 + hash * 10;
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

  private finalizeInstanced(inst: THREE.InstancedMesh): void {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.frustumCulled = false;
    this.group.add(inst);
  }

  private buildPalisadeAndWatchtowers(
    box: THREE.BufferGeometry,
    cyl: THREE.BufferGeometry,
    octa: THREE.BufferGeometry,
    flameMat: THREE.Material
  ): void {
    const stakeGeo = new THREE.CylinderGeometry(0.16, 0.26, 3.7, 6);
    stakeGeo.translate(0, 1.85, 0);
    this.ownedGeometries.push(stakeGeo);

    const stakes: Array<{ x: number; z: number }> = [];
    for (let x = -19.5; x <= 19.5; x += 0.72) {
      stakes.push({ x, z: -16.4 });
      if (Math.abs(x) >= 3.2) stakes.push({ x, z: 16.4 });
    }
    for (let z = -15.8; z <= 15.8; z += 0.72) {
      stakes.push({ x: -19.5, z }, { x: 19.5, z });
    }

    const palInst = new THREE.InstancedMesh(stakeGeo, this.mats.roughTimber, stakes.length);
    palInst.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < stakes.length; i++) {
      const s = stakes[i]!;
      dummy.position.set(s.x, 0, s.z);
      dummy.rotation.set(0, (i * 1.9) % (Math.PI * 2), ((i % 3) - 1) * 0.02);
      dummy.scale.set(1, 0.92 + (i % 4) * 0.05, 1);
      dummy.updateMatrix();
      palInst.setMatrixAt(i, dummy.matrix);
    }
    this.finalizeInstanced(palInst);

    // 4 Corner Wooden Watchtowers
    const corners: Array<[number, number]> = [
      [-17.5, -14.5],
      [17.5, -14.5],
      [-17.5, 14.5],
      [17.5, 14.5],
    ];
    for (const [cx, cz] of corners) {
      const tw = new THREE.Group();
      tw.position.set(cx, 0, cz);
      for (const [px, pz] of [
        [-1.05, -1.05],
        [1.05, -1.05],
        [-1.05, 1.05],
        [1.05, 1.05],
      ]) {
        const leg = new THREE.Mesh(cyl, this.mats.pineBark);
        leg.scale.set(0.28, 5.2, 0.28);
        leg.position.set(px, 2.6, pz);
        leg.castShadow = true;
        tw.add(leg);
      }
      const deck = new THREE.Mesh(box, this.mats.roughTimber);
      deck.scale.set(2.8, 0.26, 2.8);
      deck.position.y = 4.2;
      const railN = new THREE.Mesh(box, this.mats.roughTimber);
      railN.scale.set(2.8, 0.85, 0.16);
      railN.position.set(0, 4.7, -1.32);
      const railS = new THREE.Mesh(box, this.mats.roughTimber);
      railS.scale.set(2.8, 0.85, 0.16);
      railS.position.set(0, 4.7, 1.32);
      const roof = new THREE.Mesh(box, this.towerRoofMat);
      roof.scale.set(3.2, 0.22, 3.2);
      roof.position.y = 6.1;
      tw.add(deck, railN, railS, roof);
      this.group.add(tw);
    }

    // Open South Exit Gate Frame + 2 Gate Torches
    const leftPost = new THREE.Mesh(box, this.mats.carvedStone);
    leftPost.scale.set(1.05, 4.2, 1.15);
    leftPost.position.set(-3.4, 2.1, 16.4);
    const rightPost = new THREE.Mesh(box, this.mats.carvedStone);
    rightPost.scale.set(1.05, 4.2, 1.15);
    rightPost.position.set(3.4, 2.1, 16.4);
    const lintel = new THREE.Mesh(box, this.mats.roughTimber);
    lintel.scale.set(8.2, 0.55, 0.9);
    lintel.position.set(0, 4.15, 16.4);
    this.group.add(leftPost, rightPost, lintel);

    for (const tx of [-3.8, 3.8]) {
      const pole = new THREE.Mesh(cyl, this.mats.roughTimber);
      pole.scale.set(0.22, 2.7, 0.22);
      pole.position.set(tx, 1.35, 15.4);
      const bowl = new THREE.Mesh(cyl, this.mats.t5RustyIron);
      bowl.scale.set(0.45, 0.24, 0.45);
      bowl.position.set(tx, 2.72, 15.4);
      const flame = new THREE.Mesh(octa, flameMat);
      flame.scale.set(0.42, 0.62, 0.42);
      flame.position.set(tx, 3.04, 15.4);
      this.group.add(pole, bowl, flame);
    }
  }

  private buildOuterForest(): void {
    const dummy = new THREE.Object3D();
    const pines = this.layout.outerFlora.filter((f) => f.kind === 'pine');
    const bushes = this.layout.outerFlora.filter((f) => f.kind === 'bush');
    const rocks = this.layout.outerRocks;

    const pineMat = new THREE.MeshStandardMaterial({ color: '#274032', roughness: 0.92, flatShading: true });
    applyLivingFoliageShader(pineMat, this.foliageUniforms, {
      windStrength: 0.075,
      swayHeightStart: 1.6,
      brushStrength: 0,
      enableCutout: true,
      cutoutRadius: 2.4,
      cutoutMinWorldY: 1.45,
    });
    this.ownedMaterials.push(pineMat);

    if (pines.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.2, 0.36, 3.8, 6);
      trunkGeo.translate(0, 1.9, 0);
      const c1 = new THREE.ConeGeometry(1.65, 3.4, 7);
      c1.translate(0, 3.5, 0);
      const c2 = new THREE.ConeGeometry(1.15, 2.9, 7);
      c2.translate(0, 5.2, 0);
      this.ownedGeometries.push(trunkGeo, c1, c2);

      const tInst = new THREE.InstancedMesh(trunkGeo, this.mats.pineBark, pines.length);
      const lInst = new THREE.InstancedMesh(c1, pineMat, pines.length);
      const uInst = new THREE.InstancedMesh(c2, pineMat, pines.length);
      for (let i = 0; i < pines.length; i++) {
        const p = pines[i]!;
        dummy.position.set(p.x, 0, p.z);
        dummy.rotation.set(0, p.rotY, p.tiltZ);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        tInst.setMatrixAt(i, dummy.matrix);
        lInst.setMatrixAt(i, dummy.matrix);
        uInst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(tInst);
      this.finalizeInstanced(lInst);
      this.finalizeInstanced(uInst);
    }

    if (bushes.length > 0) {
      const bGeo = new THREE.DodecahedronGeometry(0.72, 0);
      bGeo.translate(0, 0.44, 0);
      this.ownedGeometries.push(bGeo);
      const bInst = new THREE.InstancedMesh(bGeo, pineMat, bushes.length);
      for (let i = 0; i < bushes.length; i++) {
        const b = bushes[i]!;
        dummy.position.set(b.x, 0, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.scale * 1.15, b.scale * 0.78, b.scale * 1.15);
        dummy.updateMatrix();
        bInst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(bInst);
    }

    if (rocks.length > 0) {
      const rGeo = new THREE.DodecahedronGeometry(0.85, 0);
      rGeo.translate(0, 0.45, 0);
      this.ownedGeometries.push(rGeo);
      const rInst = new THREE.InstancedMesh(rGeo, this.mats.mossyBoulder, rocks.length);
      for (let i = 0; i < rocks.length; i++) {
        const r = rocks[i]!;
        dummy.position.set(r.x, 0, r.z);
        dummy.rotation.set(0, r.rotY, 0);
        dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
        dummy.updateMatrix();
        rInst.setMatrixAt(i, dummy.matrix);
      }
      this.finalizeInstanced(rInst);
    }
  }

  private buildWaypointObelisk(
    box: THREE.BufferGeometry,
    cyl: THREE.BufferGeometry,
    octa: THREE.BufferGeometry
  ): {
    crystal: THREE.Mesh;
    crystalMat: THREE.MeshStandardMaterial;
    ringMat: THREE.MeshBasicMaterial;
  } {
    const wpGroup = new THREE.Group();
    wpGroup.position.set(VILLAGE_HUB_WAYPOINT_POS.x, 0, VILLAGE_HUB_WAYPOINT_POS.z);

    const ped = new THREE.Mesh(cyl, this.mats.carvedStone);
    ped.scale.set(2.5, 0.34, 2.5);
    ped.position.y = 0.17;
    const pillar = new THREE.Mesh(box, this.mats.obsidianSteel);
    pillar.scale.set(0.75, 2.35, 0.75);
    pillar.position.y = 1.32;
    pillar.rotation.y = Math.PI * 0.25;

    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0EA5E9',
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.5,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedMaterials.push(crystalMat, ringMat);

    const crystal = new THREE.Mesh(octa, crystalMat);
    crystal.scale.set(0.88, 1.48, 0.88);
    crystal.position.y = 3.1;

    const ringGeo = new THREE.RingGeometry(1.2, 1.5, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.ownedGeometries.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.36;

    wpGroup.add(ped, pillar, crystal, ring);
    this.group.add(wpGroup);
    return { crystal, crystalMat, ringMat };
  }

  private buildBonfireArea(
    box: THREE.BufferGeometry,
    cyl: THREE.BufferGeometry,
    octa: THREE.BufferGeometry,
    flameMat: THREE.Material
  ): THREE.Mesh {
    const g = new THREE.Group();
    g.position.set(VILLAGE_HUB_BONFIRE_POS.x, 0, VILLAGE_HUB_BONFIRE_POS.z);

    // Stone fire-ring
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const st = new THREE.Mesh(box, this.mats.carvedStone);
      st.scale.set(0.45, 0.28, 0.34);
      st.position.set(Math.cos(a) * 0.92, 0.14, Math.sin(a) * 0.92);
      st.rotation.y = -a;
      g.add(st);
    }

    // Crossed logs + glowing embers + animated flame
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(cyl, this.mats.pineBark);
      log.scale.set(0.18, 1.15, 0.18);
      log.rotation.z = Math.PI * 0.44;
      log.rotation.y = (i * Math.PI) / 2 + 0.35;
      log.position.y = 0.18;
      g.add(log);
    }
    const flame = new THREE.Mesh(octa, flameMat);
    flame.scale.set(0.68, 1.15, 0.68);
    flame.position.y = 0.68;
    g.add(flame);

    // Tripod + Hanging Iron Cooking Pot
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.2;
      const pole = new THREE.Mesh(cyl, this.mats.roughTimber);
      pole.scale.set(0.08, 2.25, 0.08);
      pole.position.set(Math.cos(a) * 0.68, 1.0, Math.sin(a) * 0.68);
      pole.rotation.z = Math.cos(a) * 0.28;
      pole.rotation.x = -Math.sin(a) * 0.28;
      g.add(pole);
    }
    const pot = new THREE.Mesh(cyl, this.mats.t5RustyIron);
    pot.scale.set(0.62, 0.45, 0.62);
    pot.position.y = 1.05;
    g.add(pot);

    // Cozy Log Benches on two sides of the bonfire
    for (const [bx, bz, rot] of [
      [-2.35, 0.6, 0.25],
      [2.35, 0.4, -0.25],
    ] as const) {
      const bench = new THREE.Mesh(cyl, this.mats.pineBark);
      bench.scale.set(0.42, 2.2, 0.42);
      bench.rotation.x = Math.PI * 0.5;
      bench.rotation.z = rot;
      bench.position.set(bx, 0.26, bz);
      bench.castShadow = true;
      g.add(bench);
    }

    this.group.add(g);
    return flame;
  }

  private buildStashChest(box: THREE.BufferGeometry): void {
    const g = new THREE.Group();
    g.position.set(VILLAGE_HUB_STASH_POS.x, 0, VILLAGE_HUB_STASH_POS.z);
    g.rotation.y = 0.55;

    const base = new THREE.Mesh(box, this.mats.roughTimber);
    base.scale.set(1.26, 0.68, 0.84);
    base.position.y = 0.34;
    base.castShadow = true;
    const band = new THREE.Mesh(box, this.mats.agedBronze);
    band.scale.set(1.3, 0.14, 0.88);
    band.position.y = 0.42;
    const lock = new THREE.Mesh(box, this.mats.agedBronze);
    lock.scale.set(0.22, 0.24, 0.12);
    lock.position.set(0, 0.58, 0.44);

    this.stashLidPivot.position.set(0, 0.68, -0.42);
    const lid = new THREE.Mesh(box, this.mats.roughTimber);
    lid.scale.set(1.28, 0.26, 0.86);
    lid.position.set(0, 0.13, 0.42);
    const lidTrim = new THREE.Mesh(box, this.mats.agedBronze);
    lidTrim.scale.set(1.32, 0.08, 0.9);
    lidTrim.position.set(0, 0.06, 0.42);
    this.stashLidPivot.add(lid, lidTrim);

    g.add(base, band, lock, this.stashLidPivot);
    this.group.add(g);
  }

  private buildBlacksmithForge(
    box: THREE.BufferGeometry,
    cyl: THREE.BufferGeometry,
    octa: THREE.BufferGeometry,
    flameMat: THREE.Material
  ): THREE.Mesh {
    const g = new THREE.Group();
    g.position.set(-13.6, 0, -4.2);

    // Timber Forge Shelter Posts & Slanted Roof
    for (const [px, pz] of [
      [-2.4, -1.7],
      [2.4, -1.7],
      [-2.4, 1.7],
      [2.4, 1.7],
    ]) {
      const post = new THREE.Mesh(cyl, this.mats.pineBark);
      post.scale.set(0.24, 3.2, 0.24);
      post.position.set(px, 1.6, pz);
      post.castShadow = true;
      g.add(post);
    }
    const roof = new THREE.Mesh(box, this.forgeRoofMat);
    roof.scale.set(5.8, 0.24, 4.3);
    roof.position.set(0, 3.32, 0);
    roof.rotation.z = -0.14;
    roof.castShadow = true;
    g.add(roof);

    // Stone Forge Furnace + Glowing Coals + Chimney
    const hearth = new THREE.Mesh(box, this.mats.carvedStone);
    hearth.scale.set(1.9, 1.35, 1.5);
    hearth.position.set(-1.1, 0.68, -0.4);
    const chimney = new THREE.Mesh(box, this.mats.carvedStone);
    chimney.scale.set(0.95, 3.2, 0.95);
    chimney.position.set(-1.35, 2.7, -0.6);
    const coals = new THREE.Mesh(octa, flameMat);
    coals.scale.set(0.68, 0.46, 0.68);
    coals.position.set(-0.55, 1.25, -0.35);

    // Heavy Iron Anvil & Quench Water Barrel
    const anvilBase = new THREE.Mesh(cyl, this.mats.pineBark);
    anvilBase.scale.set(0.62, 0.55, 0.62);
    anvilBase.position.set(1.4, 0.28, 0.55);
    const anvil = new THREE.Mesh(box, this.mats.hammeredIron);
    anvil.scale.set(0.98, 0.45, 0.46);
    anvil.position.set(1.4, 0.72, 0.55);
    const barrel = new THREE.Mesh(cyl, this.mats.roughTimber);
    barrel.scale.set(0.74, 0.92, 0.74);
    barrel.position.set(1.8, 0.46, -0.85);

    // Weapon Rack
    const rack = new THREE.Mesh(box, this.mats.roughTimber);
    rack.scale.set(0.18, 1.65, 1.9);
    rack.position.set(0.3, 0.82, -1.4);

    g.add(hearth, chimney, coals, anvilBase, anvil, barrel, rack);
    this.group.add(g);
    return coals;
  }

  private buildHerbalistTent(
    box: THREE.BufferGeometry,
    cyl: THREE.BufferGeometry,
    octa: THREE.BufferGeometry,
    clothRoofMat: THREE.Material,
    greenBrewMat: THREE.Material
  ): THREE.Mesh {
    const g = new THREE.Group();
    g.position.set(13.4, 0, -4.0);

    // Cloth Herbalist Tent Poles & Peaked Canopy
    for (const [px, pz] of [
      [-2.2, -1.7],
      [2.2, -1.7],
      [-2.2, 1.7],
      [2.2, 1.7],
    ]) {
      const p = new THREE.Mesh(cyl, this.mats.roughTimber);
      p.scale.set(0.16, 2.9, 0.16);
      p.position.set(px, 1.45, pz);
      g.add(p);
    }
    const canopyGeo = new THREE.ConeGeometry(3.4, 1.65, 4);
    canopyGeo.rotateY(Math.PI * 0.25);
    this.ownedGeometries.push(canopyGeo);
    const canopy = new THREE.Mesh(canopyGeo, clothRoofMat);
    canopy.position.set(0, 3.45, 0);
    canopy.castShadow = true;
    g.add(canopy);

    // Alchemy Table + Glowing Vials + Bubbling Green Cauldron
    const table = new THREE.Mesh(box, this.mats.roughTimber);
    table.scale.set(1.6, 0.82, 2.2);
    table.position.set(-0.9, 0.41, 0.2);
    const vial1 = new THREE.Mesh(octa, greenBrewMat);
    vial1.scale.set(0.24, 0.36, 0.24);
    vial1.position.set(-1.1, 0.96, -0.35);
    const vial2 = new THREE.Mesh(octa, this.mats.arcaneCrystal);
    vial2.scale.set(0.24, 0.36, 0.24);
    vial2.position.set(-0.7, 0.96, 0.45);

    const cauldron = new THREE.Mesh(cyl, this.mats.t5RustyIron);
    cauldron.scale.set(1.05, 0.78, 1.05);
    cauldron.position.set(1.1, 0.39, 0.65);
    const brew = new THREE.Mesh(octa, greenBrewMat);
    brew.scale.set(0.58, 0.32, 0.58);
    brew.position.set(1.1, 0.82, 0.65);

    g.add(table, vial1, vial2, cauldron, brew);
    this.group.add(g);
    return brew;
  }

  private buildGamblerWagon(
    box: THREE.BufferGeometry,
    octa: THREE.BufferGeometry,
    canvasMat: THREE.Material,
    violetMat: THREE.Material
  ): void {
    const g = new THREE.Group();
    g.position.set(0, 0, -13.2);

    const bed = new THREE.Mesh(box, this.mats.roughTimber);
    bed.scale.set(5.4, 0.75, 2.35);
    bed.position.y = 0.92;
    bed.castShadow = true;

    // Arched Canvas Wagon Top
    const archGeo = new THREE.CylinderGeometry(1.22, 1.22, 5.2, 10, 1, false, 0, Math.PI);
    archGeo.rotateZ(Math.PI * 0.5);
    this.ownedGeometries.push(archGeo);
    const cover = new THREE.Mesh(archGeo, canvasMat);
    cover.position.set(0, 1.3, 0);
    cover.castShadow = true;

    // 4 Wooden Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.16, 10);
    wheelGeo.rotateX(Math.PI * 0.5);
    this.ownedGeometries.push(wheelGeo);
    for (const [wx, wz] of [
      [-1.85, -1.22],
      [1.85, -1.22],
      [-1.85, 1.22],
      [1.85, 1.22],
    ]) {
      const w = new THREE.Mesh(wheelGeo, this.mats.pineBark);
      w.position.set(wx, 0.62, wz);
      g.add(w);
    }

    // Mystery Chests & Hanging Violet Casino Lantern
    const chest1 = new THREE.Mesh(box, this.mats.agedBronze);
    chest1.scale.set(0.95, 0.62, 0.62);
    chest1.position.set(-1.9, 0.31, 1.85);
    const chest2 = new THREE.Mesh(box, this.mats.agedBronze);
    chest2.scale.set(0.85, 0.54, 0.58);
    chest2.position.set(2.0, 0.27, 1.75);
    const lamp = new THREE.Mesh(octa, violetMat);
    lamp.scale.set(0.38, 0.52, 0.38);
    lamp.position.set(0, 2.35, 1.38);

    g.add(bed, cover, chest1, chest2, lamp);
    this.group.add(g);
  }

  private buildHubNpcModels(box: THREE.BufferGeometry, octa: THREE.BufferGeometry): void {
    for (const npc of ALL_HUB_NPCS) {
      const npcRoot = new THREE.Group();
      npcRoot.position.set(npc.x, 0, npc.z);
      npcRoot.rotation.y = npc.facingAngle;

      const bodyMat =
        npc.id === 'blacksmith'
          ? this.mats.quiltedLeather
          : npc.id === 'herbalist'
            ? this.mats.pineFoliage
            : this.mats.skeletonCloak;

      const legs = new THREE.Mesh(box, this.mats.darkBootsLeather);
      legs.scale.set(0.4, 0.74, 0.28);
      legs.position.y = 0.37;
      const torso = new THREE.Mesh(box, bodyMat);
      torso.scale.set(0.52, 0.72, 0.32);
      torso.position.y = 1.08;
      torso.castShadow = true;
      const head = new THREE.Mesh(box, this.mats.skinTone);
      head.scale.set(0.32, 0.34, 0.32);
      head.position.y = 1.6;
      const hat = new THREE.Mesh(
        box,
        npc.id === 'blacksmith' ? this.mats.t5RustyIron : this.mats.t5ChapelWool
      );
      hat.scale.set(0.36, 0.16, 0.36);
      hat.position.y = 1.78;
      const badge = new THREE.Mesh(octa, npc.id === 'gambler' ? this.mats.arcaneCrystal : this.mats.agedBronze);
      badge.scale.set(0.18, 0.18, 0.18);
      badge.position.set(0, 2.28, 0);

      npcRoot.add(legs, torso, head, hat, badge);
      this.group.add(npcRoot);
    }
  }

  private buildCozyProps(box: THREE.BufferGeometry, cyl: THREE.BufferGeometry): void {
    // 1. Stone Village Well at (6.4, 6.8)
    const well = new THREE.Group();
    well.position.set(6.4, 0, 6.8);
    const rim = new THREE.Mesh(cyl, this.mats.carvedStone);
    rim.scale.set(1.8, 0.85, 1.8);
    rim.position.y = 0.42;
    const p1 = new THREE.Mesh(cyl, this.mats.roughTimber);
    p1.scale.set(0.16, 2.3, 0.16);
    p1.position.set(-0.85, 1.15, 0);
    const p2 = new THREE.Mesh(cyl, this.mats.roughTimber);
    p2.scale.set(0.16, 2.3, 0.16);
    p2.position.set(0.85, 1.15, 0);
    const roof = new THREE.Mesh(box, this.mats.pineBark);
    roof.scale.set(2.2, 0.22, 1.45);
    roof.position.y = 2.35;
    well.add(rim, p1, p2, roof);
    this.group.add(well);

    // 2. Stacked Woodpile at (-12.8, 8.8)
    const wp = new THREE.Group();
    wp.position.set(-12.8, 0, 8.8);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 5 - row; k++) {
        const log = new THREE.Mesh(cyl, this.mats.pineBark);
        log.scale.set(0.32, 1.65, 0.32);
        log.rotation.x = Math.PI * 0.5;
        log.position.set(-1.0 + k * 0.45 + row * 0.22, 0.18 + row * 0.3, 0);
        wp.add(log);
      }
    }
    this.group.add(wp);

    // 3. Supply Barrels & Crates at (13.5, 8.4)
    const sb = new THREE.Group();
    sb.position.set(13.5, 0, 8.4);
    for (const [bx, bz] of [
      [-0.6, -0.3],
      [0.45, -0.5],
      [0.15, 0.5],
    ]) {
      const b = new THREE.Mesh(cyl, this.mats.roughTimber);
      b.scale.set(0.75, 0.98, 0.75);
      b.position.set(bx, 0.49, bz);
      b.castShadow = true;
      sb.add(b);
    }
    const cr = new THREE.Mesh(box, this.mats.pineBark);
    cr.scale.set(0.95, 0.85, 0.95);
    cr.position.set(-0.7, 0.42, 0.65);
    cr.rotation.y = 0.25;
    sb.add(cr);
    this.group.add(sb);
  }

  public update(
    dt: number,
    torchMult: number,
    playerPos: Vec2,
    hasBeltLantern: boolean,
    fogDensity: number,
    camPos?: THREE.Vector3
  ): void {
    this.hubFoliageElapsed += dt;
    this.foliageUniforms.uTime.value = this.hubFoliageElapsed;
    this.foliageUniforms.uHeroPos.value.set(playerPos.x, 0, playerPos.z);
    if (camPos) {
      this.foliageUniforms.uCamPos.value.copy(camPos);
    }
    this.stepHubEmbers(dt);
    this.clock += dt;

    // 1. Waypoint Crystal float & spin
    this.waypointCrystal.position.y = 3.1 + Math.sin(this.clock * 2.4) * 0.16;
    this.waypointCrystal.rotation.y = this.clock * 1.1;
    this.waypointCrystalMat.emissiveIntensity = 1.35 + Math.sin(this.clock * 3.0) * 0.3;
    this.waypointRingMat.opacity = 0.6 + Math.sin(this.clock * 2.8) * 0.15;

    // 2. Stash Chest Lid smooth open/close
    this.stashLidPivot.rotation.x = -this.world.chest.openAnim * 1.15;

    // 3. Bonfire, Forge & Cauldron lively pulse
    const fScale = 0.92 + Math.sin(this.clock * 11.5) * 0.14;
    this.bonfireFlameMesh.scale.set(0.68 * fScale, 1.15 * (0.9 + Math.cos(this.clock * 9.3) * 0.16), 0.68 * fScale);
    this.bonfireFlameMesh.rotation.y = this.clock * 2.8;
    this.forgeGlowMesh.scale.setScalar(0.92 + Math.sin(this.clock * 6.5) * 0.12);
    this.cauldronBubbleMesh.position.y = 0.82 + Math.sin(this.clock * 4.2) * 0.04;

    // 4. South Gate Portal shimmer
    this.southExitPortalMat.opacity = 0.16 + Math.sin(this.clock * 2.8) * 0.06;

    // 5. Flicker Village Lights
    for (let i = 0; i < this.villageLights.length; i++) {
      const vl = this.villageLights[i]!;
      vl.light.intensity = vl.baseIntensity * torchMult * (0.9 + Math.sin(this.clock * 7.2 + vl.phase) * 0.1);
    }

    // 6. Ground Mist tracking hero
    this.interactiveFog.group.position.set(playerPos.x, 0, playerPos.z);
    this.interactiveFog.update(dt, playerPos, hasBeltLantern, fogDensity * 0.65, torchMult);
  }

  private initHubEmberPool(): void {
    const emberGeo = new THREE.BufferGeometry();
    this.emberPosAttr = new THREE.BufferAttribute(this.emberPositions, 3);
    this.emberPosAttr.setUsage(THREE.DynamicDrawUsage);
    emberGeo.setAttribute('position', this.emberPosAttr);
    const emberMat = new THREE.PointsMaterial({
      color: '#ff9d47',
      size: 0.13,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(emberGeo, emberMat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    this.group.add(points);
    this.ownedGeometries.push(emberGeo);
    this.ownedMaterials.push(emberMat);
  }

  private anchorHubEmbersIfNeeded(): void {
    this.emberAnchored = true;
    this.group.updateMatrixWorld(true);
    const anchorsX: number[] = [];
    const anchorsY: number[] = [];
    const anchorsZ: number[] = [];
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === this.warmFlameMatRef) {
        this.tmpFlamePos.setFromMatrixPosition(obj.matrixWorld);
        anchorsX.push(this.tmpFlamePos.x);
        anchorsY.push(this.tmpFlamePos.y);
        anchorsZ.push(this.tmpFlamePos.z);
      }
    });
    if (anchorsX.length === 0) {
      anchorsX.push(0);
      anchorsY.push(0.4);
      anchorsZ.push(0);
    }
    for (let i = 0; i < this.emberCount; i++) {
      const aIdx = i % anchorsX.length;
      const s0 = Math.abs(Math.sin((i + 3) * 19.31) * 31415.9) % 1;
      const s1 = Math.abs(Math.sin((i + 5) * 41.77) * 27182.8) % 1;
      const maxAge = 1.4 + s0 * 1.1;
      const off = i * 5;
      this.emberState[off] = anchorsX[aIdx]! + (s0 - 0.5) * 0.36;
      this.emberState[off + 1] = anchorsZ[aIdx]! + (s1 - 0.5) * 0.36;
      this.emberState[off + 2] = s1 * maxAge;
      this.emberState[off + 3] = maxAge;
      this.emberState[off + 4] = anchorsY[aIdx]!;
    }
  }

  private stepHubEmbers(dt: number): void {
    if (!this.emberAnchored) {
      this.anchorHubEmbersIfNeeded();
    }
    if (!this.emberPosAttr) return;
    const t = this.hubFoliageElapsed;
    for (let i = 0; i < this.emberCount; i++) {
      const off = i * 5;
      const maxAge = this.emberState[off + 3]!;
      let age = this.emberState[off + 2]! + dt;
      if (age >= maxAge) {
        age %= maxAge;
      }
      this.emberState[off + 2] = age;
      const life = age / maxAge;
      const pOff = i * 3;
      this.emberPositions[pOff] =
        this.emberState[off]! + Math.sin(t * 2.2 + i * 1.3 + life * 4.2) * (0.12 + life * 0.32);
      this.emberPositions[pOff + 1] = this.emberState[off + 4]! + life * 2.15;
      this.emberPositions[pOff + 2] =
        this.emberState[off + 1]! + Math.cos(t * 1.8 + i * 1.7 + life * 3.6) * (0.12 + life * 0.28);
    }
    this.emberPosAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.groundTexture.dispose();
    this.interactiveFog.dispose();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
  }
}
