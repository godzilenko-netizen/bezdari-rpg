import * as THREE from 'three';
import { SeededRandom } from '../../core/math/random';
import { clamp } from '../../core/math/vec2';
import { LEVA_FACE_PIXEL_SIZE, decodeLevaFacePixels } from './levaFacePixelData';
import {
  LEVA_SHREK_SHORTS_H,
  LEVA_SHREK_SHORTS_W,
  decodeLevaShrekShortsPixels,
} from './levaShrekShortsPixelData';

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
  linenUnderwear: THREE.MeshStandardMaterial;
  monkDarkShorts: THREE.MeshStandardMaterial;
  strawBurlap: THREE.MeshStandardMaterial;
  skinTone: THREE.MeshStandardMaterial;
  darkHair: THREE.MeshStandardMaterial;
  levaBlondeHair: THREE.MeshStandardMaterial;
  levaFace: THREE.MeshStandardMaterial;
  mirrorGlass: THREE.MeshStandardMaterial;
  arcaneCrystal: THREE.MeshStandardMaterial;
  runeStoneGlow: THREE.MeshStandardMaterial;
  emberGlow: THREE.MeshStandardMaterial;
  goblinSkin: THREE.MeshStandardMaterial;
  goblinRags: THREE.MeshStandardMaterial;
  agedBone: THREE.MeshStandardMaterial;
  skeletonCloak: THREE.MeshStandardMaterial;
  quiverLeather: THREE.MeshStandardMaterial;
  // Tier 5 Muted Act 1 (Forest / Undead Village / Border Fort) Materials
  t5RustyIron: THREE.MeshStandardMaterial;
  t5WornBurlap: THREE.MeshStandardMaterial;
  t5PatchedHide: THREE.MeshStandardMaterial;
  t5AshCloth: THREE.MeshStandardMaterial;
  t5DullScale: THREE.MeshStandardMaterial;
  t5ChapelWool: THREE.MeshStandardMaterial;
  t5HempRope: THREE.MeshStandardMaterial;
  getInspectableTextures: () => Array<{
    key: string;
    label: string;
    map: THREE.DataTexture | null;
    colorHex: string;
  }>;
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
  buf: Uint8Array<ArrayBuffer>,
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
        writePixel(bumpBuf, idx, p.h, p.h, p.h, p.h === undefined ? 255 : 255);
      }
    }

    const albedo = makePixelTexture(size, size, albedoBuf, true, repeatX, repeatY);
    const bump = makePixelTexture(size, size, bumpBuf, false, repeatX, repeatY);
    texturesToDispose.push(albedo, bump);
    return { albedo, bump };
  };

  // 1. Mossy Flagstone Courtyard Floor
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
        const mossChance = (x * 13 + y * 29) % 19 < 7;
        if (mossChance) {
          return { r: 34 + grain * 0.5, g: 52 + grain, b: 32 + grain * 0.4, h: 38 };
        }
        return { r: 24 + grain * 0.4, g: 26 + grain * 0.4, b: 30 + grain * 0.4, h: 20 };
      }
      if (isBevel) {
        return { r: 52 + slabHash, g: 56 + slabHash, b: 63 + slabHash, h: 115 };
      }
      const nearJoint = localX < 4 || localY < 3;
      if (nearJoint && rng.chance(0.16)) {
        return { r: 44 + grain, g: 66 + grain, b: 39 + grain * 0.5, h: 145 };
      }
      const base = 66 + slabHash + grain;
      return { r: base * 0.94, g: base * 0.98, b: base * 1.07, h: 175 + grain * 3 };
    },
    0x101
  );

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

  const ironMaps = registerMaps(
    32,
    2,
    2,
    (x, y, rng) => {
      const cell = ((Math.floor(x / 4) * 19 + Math.floor(y / 4) * 31) % 13) - 6;
      const dent = rng.range(-10, 10);
      const rivet = x % 16 === 2 && y % 16 === 2;
      if (rivet) return { r: 155, g: 158, b: 168, h: 245 };
      const v = 96 + cell * 2.2 + dent;
      return { r: v * 0.96, g: v * 0.99, b: v * 1.06, h: 165 + cell * 6 + dent * 2 };
    },
    0x404
  );

  const woodMaps = registerMaps(
    32,
    2,
    2,
    (x, y, rng) => {
      const plankSeam = x % 8 === 0;
      const grainWave = Math.sin(y * 0.55 + x * 0.3) * 8 + rng.range(-7, 7);
      if (plankSeam) return { r: 36, g: 24, b: 16, h: 40 };
      return {
        r: 108 + grainWave,
        g: 75 + grainWave * 0.72,
        b: 46 + grainWave * 0.48,
        h: 155 + grainWave * 3,
      };
    },
    0x505
  );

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
      return { r: 26 + n * 0.5, g: 54 + n, b: 42 + n * 0.7, h: 130 + n * 4 };
    },
    0x707
  );

  const leatherMaps = registerMaps(
    32,
    2,
    2,
    (x, y, rng) => {
      const diagA = (x + y) % 8 === 0;
      const diagB = (x - y + 32) % 8 === 0;
      const n = rng.range(-6, 6);
      if (diagA || diagB) return { r: 38 + n, g: 27 + n, b: 21 + n, h: 75 };
      return { r: 78 + n, g: 55 + n * 0.8, b: 41 + n * 0.7, h: 185 + n * 3 };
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
        r: 96 + weave + fray + n,
        g: 28 + weave * 0.4 + fray * 0.4 + n * 0.4,
        b: 32 + weave * 0.5 + fray * 0.4 + n * 0.5,
        h: 150 + weave * 5,
      };
    },
    0x909
  );

  // Coarse unbleached pixel linen boxers for naked starter hero
  const linenMaps = registerMaps(
    16,
    2,
    1,
    (x, y, rng) => {
      const waistband = y <= 2;
      const weave = (x + y) % 2 === 0 ? 6 : -5;
      const n = rng.range(-5, 5);
      if (waistband) return { r: 92 + n, g: 76 + n, b: 58 + n, h: 195 };
      return { r: 168 + weave + n, g: 156 + weave + n, b: 134 + weave + n, h: 145 + weave * 4 };
    },
    0xb0b
  );

  // Pixel skin texture with subtle warm Valheim pixel grain
  const skinMaps = registerMaps(
    16,
    1,
    1,
    (_x, _y, rng) => {
      const n = rng.range(-6, 6);
      return { r: 212 + n, g: 162 + n * 0.85, b: 130 + n * 0.75, h: 150 + n * 2 };
    },
    0xc0c
  );

  // Iconic 96x48 NearestFilter Shrek boxer-shorts wrap texture for Leva Jr!
  const shrekShortsPixels = decodeLevaShrekShortsPixels();
  const shrekShortsTex = new THREE.DataTexture(
    shrekShortsPixels,
    LEVA_SHREK_SHORTS_W,
    LEVA_SHREK_SHORTS_H,
    THREE.RGBAFormat
  );
  shrekShortsTex.magFilter = THREE.NearestFilter;
  shrekShortsTex.minFilter = THREE.NearestFilter;
  shrekShortsTex.generateMipmaps = false;
  shrekShortsTex.wrapS = THREE.RepeatWrapping;
  shrekShortsTex.wrapT = THREE.ClampToEdgeWrapping;
  shrekShortsTex.colorSpace = THREE.SRGBColorSpace;
  shrekShortsTex.needsUpdate = true;
  texturesToDispose.push(shrekShortsTex);

  // Bleached sandy-blonde vertical hair strands with subtle dark root gradient for Leva Jr
  const blondeHairMaps = registerMaps(
    32,
    1,
    1,
    (x, y, rng) => {
      // Vertical strand waves (x-driven) instead of blocky spots!
      const strandId = (x * 5 + Math.floor(Math.sin(y * 0.22) * 2) + 32) % 8;
      const n = rng.range(-6, 6);
      // Dark root blend only at the very top edge (y < 4)
      if (y < 3 || (y === 3 && strandId % 2 === 0)) {
        return { r: 58 + n * 0.5, g: 44 + n * 0.5, b: 31 + n * 0.4, h: 110 };
      }
      if (strandId === 0) {
        // Lowlight caramel-brown strand between blonde locks
        return { r: 128 + n, g: 102 + n * 0.8, b: 66 + n * 0.6, h: 125 };
      }
      if (strandId >= 5) {
        // Bright bleached-blonde highlight lock
        return { r: 224 + n, g: 199 + n * 0.9, b: 144 + n * 0.75, h: 195 };
      }
      // Warm sandy-blonde main lock
      return { r: 198 + n, g: 171 + n * 0.85, b: 118 + n * 0.7, h: 160 };
    },
    0xf0f
  );

  // Authentic 48x48 NearestFilter portrait texture for Leva Jr
  const levaFacePixels = decodeLevaFacePixels();
  const levaFaceTex = new THREE.DataTexture(
    levaFacePixels,
    LEVA_FACE_PIXEL_SIZE,
    LEVA_FACE_PIXEL_SIZE,
    THREE.RGBAFormat
  );
  levaFaceTex.magFilter = THREE.NearestFilter;
  levaFaceTex.minFilter = THREE.NearestFilter;
  levaFaceTex.generateMipmaps = false;
  levaFaceTex.wrapS = THREE.ClampToEdgeWrapping;
  levaFaceTex.wrapT = THREE.ClampToEdgeWrapping;
  levaFaceTex.colorSpace = THREE.SRGBColorSpace;
  levaFaceTex.needsUpdate = true;
  texturesToDispose.push(levaFaceTex);

  // Coarse golden straw/burlap for training dummies
  const strawMaps = registerMaps(
    32,
    2,
    2,
    (x, y, rng) => {
      const cross = (x % 4 === 0 || y % 4 === 0) ? -10 : 5;
      const n = rng.range(-12, 12);
      return {
        r: 178 + cross + n,
        g: 142 + cross * 0.8 + n * 0.8,
        b: 78 + cross * 0.5 + n * 0.5,
        h: 155 + cross * 5,
      };
    },
    0xd0d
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
      if (isGlyph) return { r: 255, g: 168, b: 72, h: 60 };
      const v = 62 + n;
      return { r: v * 0.92, g: v * 0.96, b: v * 1.08, h: 175 + n * 2 };
    },
    0xa0a
  );

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsToDispose.push(m);
    return m;
  };

  return {
    stoneFloor: trackMat(
      new THREE.MeshStandardMaterial({
        map: floorMaps.albedo,
        bumpMap: floorMaps.bump,
        bumpScale: 0.14,
        roughness: 0.84,
        metalness: 0.06,
      })
    ),
    carvedStone: trackMat(
      new THREE.MeshStandardMaterial({
        map: carvedMaps.albedo,
        bumpMap: carvedMaps.bump,
        bumpScale: 0.16,
        roughness: 0.86,
        metalness: 0.05,
        flatShading: true,
      })
    ),
    mossyBoulder: trackMat(
      new THREE.MeshStandardMaterial({
        map: boulderMaps.albedo,
        bumpMap: boulderMaps.bump,
        bumpScale: 0.18,
        roughness: 0.9,
        metalness: 0.03,
        flatShading: true,
      })
    ),
    hammeredIron: trackMat(
      new THREE.MeshStandardMaterial({
        map: ironMaps.albedo,
        bumpMap: ironMaps.bump,
        bumpScale: 0.09,
        roughness: 0.38,
        metalness: 0.78,
        flatShading: true,
      })
    ),
    agedBronze: trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#b98948'),
        bumpMap: ironMaps.bump,
        bumpScale: 0.06,
        roughness: 0.42,
        metalness: 0.75,
        flatShading: true,
      })
    ),
    roughTimber: trackMat(
      new THREE.MeshStandardMaterial({
        map: woodMaps.albedo,
        bumpMap: woodMaps.bump,
        bumpScale: 0.14,
        roughness: 0.88,
        metalness: 0.04,
        flatShading: true,
      })
    ),
    pineBark: trackMat(
      new THREE.MeshStandardMaterial({
        map: barkMaps.albedo,
        bumpMap: barkMaps.bump,
        bumpScale: 0.16,
        roughness: 0.92,
        metalness: 0.02,
        flatShading: true,
      })
    ),
    pineFoliage: trackMat(
      new THREE.MeshStandardMaterial({
        map: foliageMaps.albedo,
        bumpMap: foliageMaps.bump,
        bumpScale: 0.12,
        roughness: 0.88,
        metalness: 0.02,
        flatShading: true,
      })
    ),
    quiltedLeather: trackMat(
      new THREE.MeshStandardMaterial({
        map: leatherMaps.albedo,
        bumpMap: leatherMaps.bump,
        bumpScale: 0.11,
        roughness: 0.74,
        metalness: 0.1,
        flatShading: true,
      })
    ),
    darkBootsLeather: trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#2c2019'),
        bumpMap: leatherMaps.bump,
        bumpScale: 0.08,
        roughness: 0.7,
        metalness: 0.12,
        flatShading: true,
      })
    ),
    cloakFabric: trackMat(
      new THREE.MeshStandardMaterial({
        map: cloakMaps.albedo,
        bumpMap: cloakMaps.bump,
        bumpScale: 0.1,
        roughness: 0.92,
        metalness: 0.02,
        side: THREE.DoubleSide,
        flatShading: true,
      })
    ),
    linenUnderwear: trackMat(
      new THREE.MeshStandardMaterial({
        map: linenMaps.albedo,
        bumpMap: linenMaps.bump,
        bumpScale: 0.08,
        roughness: 0.92,
        metalness: 0.01,
        flatShading: true,
      })
    ),
    monkDarkShorts: trackMat(
      new THREE.MeshStandardMaterial({
        map: shrekShortsTex,
        roughness: 0.85,
        metalness: 0.01,
        flatShading: false,
      })
    ),
    strawBurlap: trackMat(
      new THREE.MeshStandardMaterial({
        map: strawMaps.albedo,
        bumpMap: strawMaps.bump,
        bumpScale: 0.16,
        roughness: 0.94,
        metalness: 0.01,
        flatShading: true,
      })
    ),
    skinTone: trackMat(
      new THREE.MeshStandardMaterial({
        map: skinMaps.albedo,
        bumpMap: skinMaps.bump,
        bumpScale: 0.04,
        roughness: 0.76,
        metalness: 0.02,
        flatShading: true,
      })
    ),
    darkHair: trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#281f1b'),
        roughness: 0.88,
        metalness: 0.04,
        flatShading: true,
      })
    ),
    levaBlondeHair: trackMat(
      new THREE.MeshStandardMaterial({
        map: blondeHairMaps.albedo,
        bumpMap: blondeHairMaps.bump,
        bumpScale: 0.1,
        roughness: 0.82,
        metalness: 0.05,
        flatShading: true,
      })
    ),
    levaFace: trackMat(
      new THREE.MeshStandardMaterial({
        map: levaFaceTex,
        roughness: 0.78,
        metalness: 0.02,
        flatShading: false,
      })
    ),
    mirrorGlass: trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#9ad8f5'),
        emissive: new THREE.Color('#3b82a6'),
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.88,
      })
    ),
    arcaneCrystal: trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#8ad4ff'),
        emissive: new THREE.Color('#3182ce'),
        emissiveIntensity: 1.45,
        roughness: 0.22,
        metalness: 0.35,
        flatShading: true,
      })
    ),
    runeStoneGlow: trackMat(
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
    ),
    emberGlow: trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ff6a18'),
        emissive: new THREE.Color('#ff5500'),
        emissiveIntensity: 2.3,
        roughness: 0.5,
        flatShading: true,
      })
    ),
    goblinSkin: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          1,
          1,
          (x, y, rng) => {
            const n = rng.range(-12, 12);
            const wart = ((x * 11 + y * 19) % 23) === 0 ? -18 : 0;
            return {
              r: 88 + n + wart,
              g: 136 + n * 1.15 + wart,
              b: 66 + n * 0.7 + wart,
              h: 150 + n * 2.5,
            };
          },
          0x919
        ).albedo,
        roughness: 0.86,
        metalness: 0.04,
        flatShading: true,
      })
    ),
    goblinRags: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          1,
          1,
          (_x, y, rng) => {
            const n = rng.range(-10, 10);
            const stitch = y % 7 === 0 ? -12 : 0;
            return {
              r: 72 + n + stitch,
              g: 56 + n + stitch,
              b: 42 + n + stitch,
              h: 130 + n * 2,
            };
          },
          0x929
        ).albedo,
        roughness: 0.94,
        metalness: 0.02,
        flatShading: true,
      })
    ),
    agedBone: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          1,
          1,
          (x, y, rng) => {
            const n = rng.range(-11, 10);
            const crack = ((x * 7 + y * 13) % 29) === 0 ? -36 : 0;
            const marrow = y % 11 === 0 && x % 5 === 0 ? -16 : 0;
            return {
              r: 206 + n + crack + marrow,
              g: 196 + n + crack + marrow,
              b: 174 + n * 0.9 + crack + marrow,
              h: 165 + n * 2 + crack,
            };
          },
          0x939
        ).albedo,
        roughness: 0.78,
        metalness: 0.04,
        flatShading: true,
      })
    ),
    skeletonCloak: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          1,
          1,
          (x, y, rng) => {
            const n = rng.range(-9, 9);
            const weave = (x + y) % 4 === 0 ? -10 : 4;
            return {
              r: 42 + n + weave,
              g: 46 + n + weave,
              b: 60 + n + weave,
              h: 115 + n * 2,
            };
          },
          0x949
        ).albedo,
        roughness: 0.93,
        metalness: 0.04,
        flatShading: true,
      })
    ),
    quiverLeather: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          1,
          1,
          (x, y, rng) => {
            const n = rng.range(-10, 10);
            const seam = x % 8 === 0 || y % 12 === 0 ? -18 : 0;
            return {
              r: 92 + n + seam,
              g: 56 + n * 0.8 + seam,
              b: 34 + n * 0.6 + seam,
              h: 140 + n * 2,
            };
          },
          0x959
        ).albedo,
        roughness: 0.84,
        metalness: 0.06,
        flatShading: true,
      })
    ),
    // === TIER 5 MUTED ACT 1 (FOREST / UNDEAD VILLAGE / FORT) MATERIALS ===
    t5RustyIron: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          2,
          2,
          (x, y, rng) => {
            const n = rng.range(-10, 10);
            const rivet = x % 12 === 2 && y % 12 === 2;
            if (rivet) return { r: 108, g: 106, b: 104, h: 225 };
            const rust = ((x * 7 + y * 13) % 19) < 4;
            if (rust) {
              return { r: 88 + n * 0.7, g: 68 + n * 0.5, b: 58 + n * 0.4, h: 120 + n };
            }
            const v = 80 + n;
            return { r: v * 0.96, g: v * 0.97, b: v * 1.0, h: 155 + n * 2 };
          },
          0xa01
        ).albedo,
        roughness: 0.78,
        metalness: 0.45,
        flatShading: true,
      })
    ),
    t5WornBurlap: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          2,
          2,
          (x, y, rng) => {
            const weave = (x + y) % 2 === 0 ? 5 : -5;
            const coarse = x % 4 === 0 || y % 4 === 0 ? -7 : 0;
            const n = rng.range(-6, 6);
            return {
              r: 108 + weave + coarse + n,
              g: 103 + weave + coarse + n,
              b: 94 + weave + coarse + n,
              h: 145 + weave * 4 + coarse * 3,
            };
          },
          0xa02
        ).albedo,
        roughness: 0.96,
        metalness: 0.0,
        flatShading: true,
      })
    ),
    t5PatchedHide: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          2,
          2,
          (x, y, rng) => {
            const patchEdge = x === 15 || y === 15;
            const stitch = (patchEdge && (x + y) % 3 === 0);
            const n = rng.range(-7, 7);
            if (stitch) return { r: 122, g: 115, b: 100, h: 210 };
            if (patchEdge) return { r: 48 + n * 0.5, g: 43 + n * 0.5, b: 39 + n * 0.5, h: 70 };
            const patchTint = (x < 15) !== (y < 15) ? -8 : 5;
            return {
              r: 86 + patchTint + n,
              g: 74 + patchTint * 0.9 + n * 0.85,
              b: 64 + patchTint * 0.8 + n * 0.75,
              h: 165 + n * 2,
            };
          },
          0xa03
        ).albedo,
        roughness: 0.88,
        metalness: 0.04,
        flatShading: true,
      })
    ),
    t5AshCloth: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          2,
          2,
          (x, y, rng) => {
            const warp = x % 3 === 0 ? -5 : 3;
            const fray = y > 28 ? -12 : 0;
            const n = rng.range(-6, 6);
            return {
              r: 92 + warp + fray + n,
              g: 94 + warp + fray + n,
              b: 98 + warp + fray + n,
              h: 140 + warp * 3,
            };
          },
          0xa04
        ).albedo,
        roughness: 0.95,
        metalness: 0.0,
        flatShading: true,
      })
    ),
    t5DullScale: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          2,
          2,
          (x, y, rng) => {
            const row = Math.floor(y / 6);
            const sx = (x + (row % 2) * 4) % 8;
            const sy = y % 6;
            const n = rng.range(-7, 7);
            if (sy === 5 || sx === 0) {
              return { r: 50 + n * 0.5, g: 47 + n * 0.5, b: 44 + n * 0.5, h: 65 };
            }
            const sheen = sy === 1 ? 10 : 0;
            return {
              r: 84 + sheen + n,
              g: 81 + sheen + n,
              b: 78 + sheen + n,
              h: 175 + sheen * 3,
            };
          },
          0xa05
        ).albedo,
        roughness: 0.76,
        metalness: 0.34,
        flatShading: true,
      })
    ),
    t5ChapelWool: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          2,
          2,
          (x, y, rng) => {
            const cross = (x % 8 === 0 && y % 8 < 3) || (y % 8 === 0 && x % 8 < 3) ? -9 : 0;
            const weave = (x + y) % 2 === 0 ? 3 : -3;
            const n = rng.range(-6, 6);
            return {
              r: 68 + weave + cross + n,
              g: 71 + weave + cross + n,
              b: 76 + weave + cross + n,
              h: 145 + weave * 3,
            };
          },
          0xa06
        ).albedo,
        roughness: 0.92,
        metalness: 0.06,
        flatShading: true,
      })
    ),
    t5HempRope: trackMat(
      new THREE.MeshStandardMaterial({
        map: registerMaps(
          32,
          2,
          2,
          (x, y, rng) => {
            const twist = (x + y) % 4 === 0 ? -16 : 6;
            const n = rng.range(-6, 6);
            return {
              r: 120 + twist + n,
              g: 110 + twist * 0.9 + n,
              b: 92 + twist * 0.7 + n,
              h: 160 + twist * 3,
            };
          },
          0xa07
        ).albedo,
        roughness: 0.95,
        metalness: 0.0,
        flatShading: true,
      })
    ),
    getInspectableTextures() {
      const entries: Array<[string, string, THREE.MeshStandardMaterial]> = [
        ['stoneFloor', 'Каменные плиты', this.stoneFloor],
        ['carvedStone', 'Резной камень', this.carvedStone],
        ['hammeredIron', 'Кованое железо (T4)', this.hammeredIron],
        ['agedBronze', 'Старая бронза (T4)', this.agedBronze],
        ['roughTimber', 'Дерево / Лук', this.roughTimber],
        ['quiltedLeather', 'Стёганая броня (T4)', this.quiltedLeather],
        ['darkBootsLeather', 'Тёмная кожа (T4)', this.darkBootsLeather],
        ['t5RustyIron', 'T5 Ржавое железо (STR)', this.t5RustyIron],
        ['t5WornBurlap', 'T5 Грубая дерюга', this.t5WornBurlap],
        ['t5PatchedHide', 'T5 Латаная кожа (DEX)', this.t5PatchedHide],
        ['t5AshCloth', 'T5 Пепельное сукно (INT)', this.t5AshCloth],
        ['t5DullScale', 'T5 Тусклая чешуя (STR/DEX)', this.t5DullScale],
        ['t5ChapelWool', 'T5 Сукно часовни (STR/INT)', this.t5ChapelWool],
        ['t5HempRope', 'T5 Пеньковый шнур', this.t5HempRope],
        ['cloakFabric', 'Плащ героя', this.cloakFabric],
        ['skinTone', 'Кожа героя', this.skinTone],
        ['levaFace', 'Лицо Лёвы (48×48)', this.levaFace],
        ['monkDarkShorts', 'Шорты со Шреком', this.monkDarkShorts],
        ['goblinSkin', 'Кожа Гоблина', this.goblinSkin],
        ['goblinRags', 'Лохмотья Гоблина', this.goblinRags],
        ['agedBone', 'Древняя Кость', this.agedBone],
        ['skeletonCloak', 'Капюшон Скелета', this.skeletonCloak],
        ['quiverLeather', 'Колчан (Кожа)', this.quiverLeather],
      ];
      return entries.map(([key, label, mat]) => ({
        key,
        label,
        map: mat.map instanceof THREE.DataTexture ? mat.map : null,
        colorHex: '#' + mat.color.getHexString(),
      }));
    },
    dispose: () => {
      texturesToDispose.forEach((t) => t.dispose());
      materialsToDispose.forEach((m) => m.dispose());
    },
  };
}
