import * as THREE from 'three';
import { SeededRandom } from '../../core/math/random';
import { clamp } from '../../core/math/vec2';

export interface PixelMaterialSet {
  stoneFloor: THREE.MeshStandardMaterial;
  carvedStone: THREE.MeshStandardMaterial;
  mossyBoulder: THREE.MeshStandardMaterial;
  hammeredIron: THREE.MeshStandardMaterial;
  agedBronze: THREE.MeshStandardMaterial;
  roughTimber: THREE.MeshStandardMaterial;
  pineBark: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  quiltedLeather: THREE.MeshStandardMaterial;
  darkBootsLeather: THREE.MeshStandardMaterial;
  cloakFabric: THREE.MeshStandardMaterial;
  skinTone: THREE.MeshStandardMaterial;
  darkHair: THREE.MeshStandardMaterial;
  runeStoneGlow: THREE.MeshStandardMaterial;
  emberGlow: THREE.MeshStandardMaterial;
  dispose: () => void;
}

interface GeneratedMaps {
  albedo: THREE.DataTexture;
  bump: THREE.DataTexture;
}

function makePixelTexture(
  width: number,
  height: number,
  data: Uint8Array<ArrayBuffer>,
  isSRGB: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function writePixel(
  buf: Uint8Array,
  idx: number,
  r: number,
  g: number,
  b: number,
  a = 255
): void {
  const o = idx * 4;
  buf[o] = clamp(Math.round(r), 0, 255);
  buf[o + 1] = clamp(Math.round(g), 0, 255);
  buf[o + 2] = clamp(Math.round(b), 0, 255);
  buf[o + 3] = clamp(Math.round(a), 0, 255);
}

/**
 * Generates crisp, unfiltered (NearestFilter) procedural pixel textures & bump maps
 * inspired by Valheim's tactile pixel-PBR aesthetic.
 */
export function createValheimMaterialLibrary(seed = 1337): PixelMaterialSet {
  const texturesToDispose: THREE.Texture[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const registerMaps = (
    size: number,
    repeatX: number,
    repeatY: number,
    painter: (x: number, y: number, rng: SeededRandom) => { r: number; g: number; b: number; h: number },
    subSeed: number
  ): GeneratedMaps => {
    const rng = new SeededRandom(seed ^ subSeed);
    const albedoBuf = new Uint8Array(size * size * 4);
    const bumpBuf = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const p = painter(x, y, rng);
        writePixel(albedoBuf, idx, p.r, p.g, p.b, 255);
        writePixel(bumpBuf, idx, p.h, p.h, p.h, 255);
      }
    }

    const albedo = makePixelTexture(size, size, albedoBuf, true, repeatX, repeatY);
    const bump = makePixelTexture(size, size, bumpBuf, false, repeatX, repeatY);
    texturesToDispose.push(albedo, bump);
    return { albedo, bump };
  };

  // 1. Mossy Flagstone Courtyard Floor (64x64 tiled)
  const floorMaps = registerMaps(
    64,
    18,
    18,
    (x, y, rng) => {
      const row = Math.floor(y / 16);
      const offsetX = (x + (row % 2) * 16) % 64;
      const localX = offsetX % 32;
      const localY = y % 16;

      const isMortar = localX === 0 || localY === 0 || localX === 31 || localY === 15;
      const isBevel = localX === 1 || localY === 1 || localX === 30 || localY === 14;
      const slabHash = ((row * 73 + Math.floor(offsetX / 32) * 37) % 17) - 8;
      const grain = rng.range(-9, 9);

      if (isMortar) {
        const mossChance = ((x * 13 + y * 29) % 19) < 7;
        if (mossChance) {
          return { r: 34 + grain * 0.5, g: 52 + grain, b: 32 + grain * 0.4, h: 38 };
        }
        return { r: 24 + grain * 0.4, g: 26 + grain * 0.4, b: 30 + grain * 0.4, h: 20 };
      }

      if (isBevel) {
        return { r: 52 + slabHash, g: 56 + slabHash, b: 63 + slabHash, h: 115 };
      }

      // Subtle Valheim moss tufts near stone edges
      const nearJoint = localX < 4 || localY < 3;
      if (nearJoint && rng.chance(0.16)) {
        return { r: 44 + grain, g: 66 + grain, b: 39 + grain * 0.5, h: 145 };
      }

      const base = 66 + slabHash + grain;
      return {
        r: base * 0.94,
        g: base * 0.98,
        b: base * 1.07,
        h: 175 + grain * 3,
      };
    },
    0x101
  );

  // 2. Carved Ruin Stone (Pillars, Arches)
  const carvedMaps = registerMaps(
    32,
    2,
    4,
    (x, y, rng) => {
      const course = y % 8 === 0;
      const vJoint = (x + Math.floor(y / 8) * 8) % 16 === 0;
      const n = rng.range(-11, 11);
      if (course || vJoint) {
        return { r: 34 + n * 0.4, g: 37 + n * 0.4, b: 42 + n * 0.4, h: 45 };
      }
      const base = 84 + n + (y % 8 === 1 ? 10 : 0);
      return { r: base * 0.96, g: base * 0.98, b: base * 1.05, h: 180 + n * 2.5 };
    },
    0x202
  );

  // 3. Mossy Nordic Boulder
  const boulderMaps = registerMaps(
    32,
    2,
    2,
    (_x, y, rng) => {
      const n = rng.range(-14, 14);
      if (y < 11 && rng.chance(0.55)) {
        return { r: 46 + n * 0.6, g: 72 + n, b: 40 + n * 0.5, h: 165 + n * 2 };
      }
      const v = 72 + n;
      return { r: v * 0.95, g: v * 0.97, b: v * 1.04, h: 150 + n * 3 };
    },
    0x303
  );

  // 4. Hammered Forged Iron (Armor Pauldrons, Helm, Braziers)
  const ironMaps = registerMaps(
    32,
    2,
    2,
    (x, y, rng) => {
      const cell = ((Math.floor(x / 4) * 19 + Math.floor(y / 4) * 31) % 13) - 6;
      const dent = rng.range(-10, 10);
      const rivet = (x % 16 === 2 && y % 16 === 2);
      if (rivet) {
        return { r: 155, g: 158, b: 168, h: 245 };
      }
      const v = 96 + cell * 2.2 + dent;
      return { r: v * 0.96, g: v * 0.99, b: v * 1.06, h: 165 + cell * 6 + dent * 2 };
    },
    0x404
  );

  // 5. Rough Nordic Timber Planks
  const woodMaps = registerMaps(
    32,
    2,
    2,
    (x, y, rng) => {
      const plankSeam = x % 8 === 0;
      const grainWave = Math.sin(y * 0.55 + x * 0.3) * 8 + rng.range(-7, 7);
      if (plankSeam) {
        return { r: 36, g: 24, b: 16, h: 40 };
      }
      return {
        r: 98 + grainWave,
        g: 68 + grainWave * 0.72,
        b: 43 + grainWave * 0.48,
        h: 155 + grainWave * 3,
      };
    },
    0x505
  );

  // 6. Pine Bark & Dark Valheim Pine Foliage
  const barkMaps = registerMaps(
    32,
    1,
    3,
    (x, y, rng) => {
      const ridge = (x + Math.floor(y / 3)) % 4 === 0 ? -14 : 6;
      const n = rng.range(-8, 8);
      return {
        r: 64 + ridge + n,
        g: 45 + ridge * 0.8 + n * 0.7,
        b: 32 + ridge * 0.5 + n * 0.5,
        h: 140 + ridge * 4,
      };
    },
    0x606
  );

  const foliageMaps = registerMaps(
    32,
    2,
    2,
    (_x, _y, rng) => {
      const n = rng.range(-12, 12);
      return {
        r: 26 + n * 0.5,
        g: 54 + n,
        b: 42 + n * 0.7,
        h: 130 + n * 4,
      };
    },
    0x707
  );

  // 7. Quilted Brigandine Tunic & Weathered Crimson-Charcoal Cloak
  const leatherMaps = registerMaps(
    32,
    2,
    2,
    (x, y, rng) => {
      const diagA = (x + y) % 8 === 0;
      const diagB = (x - y + 32) % 8 === 0;
      const n = rng.range(-6, 6);
      if (diagA || diagB) {
        return { r: 38 + n, g: 27 + n, b: 21 + n, h: 75 };
      }
      return { r: 74 + n, g: 52 + n * 0.8, b: 39 + n * 0.7, h: 185 + n * 3 };
    },
    0x808
  );

  const cloakMaps = registerMaps(
    32,
    2,
    3,
    (x, y, rng) => {
      const weave = (x + y) % 2 === 0 ? 4 : -4;
      const fray = y > 27 ? -16 : 0;
      const n = rng.range(-6, 6);
      return {
        r: 92 + weave + fray + n,
        g: 28 + weave * 0.4 + fray * 0.4 + n * 0.4,
        b: 32 + weave * 0.5 + fray * 0.4 + n * 0.5,
        h: 150 + weave * 5,
      };
    },
    0x909
  );

  const runeMaps = registerMaps(
    32,
    1,
    2,
    (x, y, rng) => {
      const cx = Math.abs(x - 16);
      const isGlyph =
        (cx === 3 && y > 5 && y < 27) ||
        (cx < 7 && (y === 9 || y === 16 || y === 23) && cx > 1);
      const n = rng.range(-8, 8);
      if (isGlyph) {
        return { r: 255, g: 168, b: 72, h: 60 };
      }
      const v = 62 + n;
      return { r: v * 0.92, g: v * 0.96, b: v * 1.08, h: 175 + n * 2 };
    },
    0xa0a
  );

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsToDispose.push(m);
    return m;
  };

  const stoneFloor = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorMaps.albedo,
      bumpMap: floorMaps.bump,
      bumpScale: 0.14,
      roughness: 0.84,
      metalness: 0.06,
    })
  );

  const carvedStone = trackMat(
    new THREE.MeshStandardMaterial({
      map: carvedMaps.albedo,
      bumpMap: carvedMaps.bump,
      bumpScale: 0.16,
      roughness: 0.86,
      metalness: 0.05,
      flatShading: true,
    })
  );

  const mossyBoulder = trackMat(
    new THREE.MeshStandardMaterial({
      map: boulderMaps.albedo,
      bumpMap: boulderMaps.bump,
      bumpScale: 0.18,
      roughness: 0.9,
      metalness: 0.03,
      flatShading: true,
    })
  );

  const hammeredIron = trackMat(
    new THREE.MeshStandardMaterial({
      map: ironMaps.albedo,
      bumpMap: ironMaps.bump,
      bumpScale: 0.09,
      roughness: 0.38,
      metalness: 0.78,
      flatShading: true,
    })
  );

  const agedBronze = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b98948'),
      bumpMap: ironMaps.bump,
      bumpScale: 0.06,
      roughness: 0.42,
      metalness: 0.75,
      flatShading: true,
    })
  );

  const roughTimber = trackMat(
    new THREE.MeshStandardMaterial({
      map: woodMaps.albedo,
      bumpMap: woodMaps.bump,
      bumpScale: 0.14,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    })
  );

  const pineBark = trackMat(
    new THREE.MeshStandardMaterial({
      map: barkMaps.albedo,
      bumpMap: barkMaps.bump,
      bumpScale: 0.16,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    })
  );

  const pineFoliage = trackMat(
    new THREE.MeshStandardMaterial({
      map: foliageMaps.albedo,
      bumpMap: foliageMaps.bump,
      bumpScale: 0.12,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    })
  );

  const quiltedLeather = trackMat(
    new THREE.MeshStandardMaterial({
      map: leatherMaps.albedo,
      bumpMap: leatherMaps.bump,
      bumpScale: 0.11,
      roughness: 0.74,
      metalness: 0.1,
      flatShading: true,
    })
  );

  const darkBootsLeather = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2c2019'),
      bumpMap: leatherMaps.bump,
      bumpScale: 0.08,
      roughness: 0.7,
      metalness: 0.12,
      flatShading: true,
    })
  );

  const cloakFabric = trackMat(
    new THREE.MeshStandardMaterial({
      map: cloakMaps.albedo,
      bumpMap: cloakMaps.bump,
      bumpScale: 0.1,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
      flatShading: true,
    })
  );

  const skinTone = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d2a384'),
      roughness: 0.78,
      metalness: 0.02,
      flatShading: true,
    })
  );

  const darkHair = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#281f1b'),
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    })
  );

  const runeStoneGlow = trackMat(
    new THREE.MeshStandardMaterial({
      map: runeMaps.albedo,
      bumpMap: runeMaps.bump,
      bumpScale: 0.15,
      emissive: new THREE.Color('#ff8c2a'),
      emissiveMap: runeMaps.albedo,
      emissiveIntensity: 0.65,
      roughness: 0.82,
      metalness: 0.08,
      flatShading: true,
    })
  );

  const emberGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ff6a18'),
      emissive: new THREE.Color('#ff5500'),
      emissiveIntensity: 2.3,
      roughness: 0.5,
      flatShading: true,
    })
  );

  return {
    stoneFloor,
    carvedStone,
    mossyBoulder,
    hammeredIron,
    agedBronze,
    roughTimber,
    pineBark,
    pineFoliage,
    quiltedLeather,
    darkBootsLeather,
    cloakFabric,
    skinTone,
    darkHair,
    runeStoneGlow,
    emberGlow,
    dispose: () => {
      texturesToDispose.forEach((t) => t.dispose());
      materialsToDispose.forEach((m) => m.dispose());
    },
  };
}
