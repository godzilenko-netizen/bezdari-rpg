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
  // Tiered Weapon & Relic Materials (T3 Burnished Steel, T2 Obsidian + Gold, T1 Sacred Glow)
  burnishedSteel: THREE.MeshStandardMaterial;
  obsidianSteel: THREE.MeshStandardMaterial;
  gildedGold: THREE.MeshStandardMaterial;
  sacredRuneGlow: THREE.MeshStandardMaterial;
  // Tier 5 Muted Act 1 (Forest / Undead Village / Border Fort) Materials
  t5RustyIron: THREE.MeshStandardMaterial;
  t5WornBurlap: THREE.MeshStandardMaterial;
  t5PatchedHide: THREE.MeshStandardMaterial;
  t5AshCloth: THREE.MeshStandardMaterial;
  t5DullScale: THREE.MeshStandardMaterial;
  t5ChapelWool: THREE.MeshStandardMaterial;
  t5HempRope: THREE.MeshStandardMaterial;
  t5LinenWrap: THREE.MeshStandardMaterial;
  t5DarkLeather: THREE.MeshStandardMaterial;
  t5FurTrim: THREE.MeshStandardMaterial;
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
  roughness?: THREE.DataTexture;
}

function hash2DPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function tileNoise2D(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2DPeriodic(x0, y0, freq, seed);
  const n10 = hash2DPeriodic(x0 + 1, y0, freq, seed);
  const n01 = hash2DPeriodic(x0, y0 + 1, freq, seed);
  const n11 = hash2DPeriodic(x0 + 1, y0 + 1, freq, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileFbm2D(u: number, v: number, baseFreq: number, seed: number): number {
  const a = tileNoise2D(u, v, baseFreq, seed);
  const b = tileNoise2D(u, v, baseFreq * 2, seed + 17);
  const c = tileNoise2D(u, v, baseFreq * 4, seed + 53);
  return a * 0.56 + b * 0.29 + c * 0.15;
}

function makePainterlyTexture(
  width: number,
  height: number,
  data: Uint8Array<ArrayBuffer>,
  isSRGB: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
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

  /**
   * Valheim-style 128x128 smooth painterly material generator with paired Albedo + Bump + Roughness.
   * Uses seamless periodic fBm noise and LinearMipmapLinearFilter (no noisy pixel static!).
   */
  const registerPainterlyMaps = (
    size: number,
    repeatX: number,
    repeatY: number,
    painter: (
      u: number,
      v: number,
      x: number,
      y: number
    ) => { r: number; g: number; b: number; h: number; rough?: number },
    includeRoughness = false
  ): GeneratedMaps => {
    const albedoBuf = new Uint8Array(size * size * 4);
    const bumpBuf = new Uint8Array(size * size * 4);
    const roughBuf = includeRoughness ? new Uint8Array(size * size * 4) : null;

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = y * size + x;
        const p = painter(u, v, x, y);
        writePixel(albedoBuf, idx, p.r, p.g, p.b, 255);
        writePixel(bumpBuf, idx, p.h, p.h, p.h, 255);
        if (roughBuf) {
          const rv = p.rough !== undefined ? p.rough * 255 : 210;
          writePixel(roughBuf, idx, rv, rv, rv, 255);
        }
      }
    }

    const albedo = makePainterlyTexture(size, size, albedoBuf, true, repeatX, repeatY);
    const bump = makePainterlyTexture(size, size, bumpBuf, false, repeatX, repeatY);
    texturesToDispose.push(albedo, bump);
    if (roughBuf) {
      const roughness = makePainterlyTexture(size, size, roughBuf, false, repeatX, repeatY);
      texturesToDispose.push(roughness);
      return { albedo, bump, roughness };
    }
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

  const ironMaps = registerPainterlyMaps(
    256,
    1,
    1,
    (u, v) => {
      const fbm = tileFbm2D(u, v, 8, seed ^ 0x404);
      const scratch = tileNoise2D(u, v * 0.25, 32, seed ^ 0x411) - 0.5;
      // Soft forged hammer dimples (radial shading)
      const cx = (u * 6) % 1 - 0.5;
      const cy = (v * 6) % 1 - 0.5;
      const dimple = Math.max(0, 1 - Math.sqrt(cx * cx + cy * cy) * 2.2) * 14;
      const edge = Math.abs(Math.sin(u * Math.PI * 2)) < 0.04 ? -12 : 0;
      const val = 104 + (fbm - 0.5) * 34 + scratch * 12 - dimple * 0.55 + edge;
      return {
        r: val * 0.94,
        g: val * 0.98,
        b: val * 1.07,
        h: clamp(160 + (fbm - 0.5) * 65 - dimple * 2.4 + scratch * 25, 25, 245),
        rough: clamp(0.32 + (1 - fbm) * 0.24 + dimple * 0.01, 0.24, 0.65),
      };
    },
    true
  );

  const bronzeMaps = registerPainterlyMaps(
    256,
    1,
    1,
    (u, v) => {
      const fbm = tileFbm2D(u, v, 8, seed ^ 0x433);
      const patina = Math.max(0, 0.42 - fbm) * 2.2;
      const val = 148 + (fbm - 0.5) * 42;
      return {
        r: val * 1.08 - patina * 58,
        g: val * 0.84 - patina * 14,
        b: val * 0.44 + patina * 12,
        h: clamp(150 + (fbm - 0.5) * 70, 30, 240),
        rough: clamp(0.34 + patina * 0.45 + (1 - fbm) * 0.16, 0.26, 0.82),
      };
    },
    true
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

  const leatherMaps = registerPainterlyMaps(
    256,
    1,
    1,
    (u, v) => {
      // Puffy diamond-tufted T4 garrison gambeson leather with shaded pillowed diamonds & stitch valleys
      const fbm = tileFbm2D(u, v, 10, seed ^ 0x808);
      const grain = tileNoise2D(u, v, 32, seed ^ 0x811) - 0.5;
      const du = ((u + v) * 6) % 1;
      const dv = (((u - v) + 4) * 6) % 1;
      const dEdge = Math.min(Math.min(du, 1 - du), Math.min(dv, 1 - dv));
      const pillow = Math.pow(clamp(dEdge * 3.2, 0, 1), 0.55);
      const stitch = dEdge < 0.045 ? -26 : 0;
      const shade = 0.68 + pillow * 0.36;
      return {
        r: (96 + (fbm - 0.5) * 26 + grain * 10) * shade + stitch,
        g: (68 + (fbm - 0.5) * 20 + grain * 8) * shade + stitch * 0.85,
        b: (48 + (fbm - 0.5) * 16 + grain * 6) * shade + stitch * 0.7,
        h: clamp(70 + pillow * 145 + grain * 22 + stitch * 1.4, 20, 245),
        rough: clamp(0.56 + (1 - pillow) * 0.24 + (1 - fbm) * 0.14, 0.45, 0.92),
      };
    },
    true
  );

  const darkBootsMaps = registerPainterlyMaps(
    256,
    1,
    1,
    (u, v) => {
      const fbm = tileFbm2D(u, v, 8, seed ^ 0x842);
      const grain = tileNoise2D(u, v, 32, seed ^ 0x849) - 0.5;
      const crease = Math.sin(v * Math.PI * 6 + fbm * 2.4) * 8;
      const scuff = Math.max(0, fbm - 0.68) * 38;
      return {
        r: 58 + (fbm - 0.5) * 22 + crease + scuff + grain * 7,
        g: 43 + (fbm - 0.5) * 16 + crease * 0.8 + scuff * 0.78 + grain * 5,
        b: 33 + (fbm - 0.5) * 12 + crease * 0.65 + scuff * 0.62 + grain * 4,
        h: clamp(135 + crease * 4.5 + grain * 24 + (fbm - 0.5) * 45, 30, 235),
        rough: clamp(0.58 + (1 - fbm) * 0.22 + scuff * 0.008, 0.46, 0.92),
      };
    },
    true
  );

  const cloakMaps = registerPainterlyMaps(
    256,
    1,
    1,
    (u, v) => {
      const fbm = tileFbm2D(u, v, 8, seed ^ 0x909);
      const fold = Math.sin(u * Math.PI * 6 + fbm * 1.6) * 0.5 + 0.5;
      const weave = (Math.sin(u * Math.PI * 64) * Math.sin(v * Math.PI * 64)) * 4;
      const hem = v > 0.88 ? -18 : 0;
      const shade = 0.76 + fold * 0.3;
      return {
        r: (116 + (fbm - 0.5) * 22 + weave) * shade + hem,
        g: (34 + (fbm - 0.5) * 10 + weave * 0.4) * shade + hem * 0.4,
        b: (38 + (fbm - 0.5) * 10 + weave * 0.4) * shade + hem * 0.4,
        h: clamp(95 + fold * 95 + weave * 4, 25, 235),
      };
    },
    false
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
        bumpScale: 0.055,
        roughnessMap: ironMaps.roughness,
        roughness: 0.9,
        metalness: 0.68,
        flatShading: false,
      })
    ),
    agedBronze: trackMat(
      new THREE.MeshStandardMaterial({
        map: bronzeMaps.albedo,
        bumpMap: bronzeMaps.bump,
        bumpScale: 0.045,
        roughnessMap: bronzeMaps.roughness,
        roughness: 0.9,
        metalness: 0.65,
        flatShading: false,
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
        bumpScale: 0.065,
        roughnessMap: leatherMaps.roughness,
        roughness: 0.95,
        metalness: 0.06,
        flatShading: false,
      })
    ),
    darkBootsLeather: trackMat(
      new THREE.MeshStandardMaterial({
        map: darkBootsMaps.albedo,
        bumpMap: darkBootsMaps.bump,
        bumpScale: 0.055,
        roughnessMap: darkBootsMaps.roughness,
        roughness: 0.95,
        metalness: 0.08,
        flatShading: false,
      })
    ),
    cloakFabric: trackMat(
      new THREE.MeshStandardMaterial({
        map: cloakMaps.albedo,
        bumpMap: cloakMaps.bump,
        bumpScale: 0.05,
        roughness: 0.92,
        metalness: 0.02,
        side: THREE.DoubleSide,
        flatShading: false,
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
    // === TIER 5 VALHEIM-GRADE PAINTERLY 256x256 MATERIALS (SMOOTH + BUMP + ROUGHNESS) ===
    t5RustyIron: (() => {
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 8, seed ^ 0xa01);
          const fine = tileNoise2D(u, v, 32, seed ^ 0xa09) - 0.5;
          const rustFbm = tileFbm2D(u, v, 6, seed ^ 0xa13);
          const rust = clamp((rustFbm - 0.54) * 3.4, 0, 1);
          // Soft hammered dimples
          const cx = (u * 5) % 1 - 0.5;
          const cy = (v * 5) % 1 - 0.5;
          const dimple = Math.max(0, 1 - Math.sqrt(cx * cx + cy * cy) * 2.1);
          const base = 92 + (fbm - 0.5) * 34 - dimple * 10 + fine * 10;
          const r = base * (1 - rust) + (104 + fine * 12) * rust;
          const g = base * 0.99 * (1 - rust) + (68 + fine * 8) * rust;
          const b = base * 1.03 * (1 - rust) + (50 + fine * 6) * rust;
          return {
            r,
            g,
            b,
            h: clamp(150 + (fbm - 0.5) * 55 - dimple * 38 - rust * 25 + fine * 20, 20, 240),
            rough: clamp(0.46 + rust * 0.44 + (1 - fbm) * 0.16, 0.38, 0.96),
          };
        },
        true
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.05,
          roughnessMap: m.roughness,
          roughness: 0.95,
          metalness: 0.54,
          flatShading: false,
        })
      );
    })(),

    t5WornBurlap: (() => {
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 6, seed ^ 0xa02);
          // Soft vertical cloth drapery folds + genuine woven hemp warp/weft
          const fold = Math.sin(u * Math.PI * 6 + fbm * 2.0) * 0.5 + 0.5;
          const warp = Math.sin(u * Math.PI * 64) * 0.5 + 0.5;
          const weft = Math.sin(v * Math.PI * 64) * 0.5 + 0.5;
          const weave = (warp * 0.5 + weft * 0.5 - 0.5) * 14;
          const shade = 0.78 + fold * 0.28;
          return {
            r: (132 + (fbm - 0.5) * 24 + weave) * shade,
            g: (123 + (fbm - 0.5) * 22 + weave * 0.95) * shade,
            b: (106 + (fbm - 0.5) * 18 + weave * 0.85) * shade,
            h: clamp(85 + fold * 75 + weave * 4.2, 20, 240),
          };
        },
        false
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.045,
          roughness: 0.94,
          metalness: 0.0,
          side: THREE.DoubleSide,
          flatShading: false,
        })
      );
    })(),

    t5PatchedHide: (() => {
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 8, seed ^ 0xa03);
          const pebble = tileNoise2D(u, v, 48, seed ^ 0xa31) - 0.5;
          const crease = Math.sin(v * Math.PI * 4 + fbm * 2.8) * 7;
          // Delicate subtle whip-stitched leather seam (fine close-up craft!)
          const seamCurve = Math.abs(v - (0.5 + Math.sin(u * Math.PI * 2) * 0.05));
          const isSeam = seamCurve < 0.008;
          const isStitch = seamCurve < 0.015 && Math.sin(u * Math.PI * 44) > 0.68;
          const sideTint = v > 0.5 + Math.sin(u * Math.PI * 2) * 0.05 ? -5 : 4;
          if (isStitch) {
            return { r: 126, g: 116, b: 98, h: 204, rough: 0.9 };
          }
          const seamDark = isSeam ? -18 : 0;
          return {
            r: 102 + sideTint + (fbm - 0.5) * 24 + crease + pebble * 10 + seamDark,
            g: 85 + sideTint * 0.85 + (fbm - 0.5) * 20 + crease * 0.85 + pebble * 8 + seamDark,
            b: 70 + sideTint * 0.72 + (fbm - 0.5) * 16 + crease * 0.7 + pebble * 6 + seamDark,
            h: clamp(135 + crease * 3.5 + pebble * 28 + (fbm - 0.5) * 40 + seamDark * 2.5, 25, 235),
            rough: clamp(0.68 + (1 - fbm) * 0.22, 0.54, 0.94),
          };
        },
        true
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.045,
          roughnessMap: m.roughness,
          roughness: 0.95,
          metalness: 0.04,
          flatShading: false,
        })
      );
    })(),

    t5AshCloth: (() => {
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 6, seed ^ 0xa04);
          // Prominent soft vertical drapery folds + subtle woven linen grain + faded woven hem trim
          const foldPrimary = Math.sin(u * Math.PI * 8 + fbm * 2.2) * 0.5 + 0.5;
          const foldSecondary = Math.sin(u * Math.PI * 16 - fbm * 1.4) * 0.5 + 0.5;
          const fold = foldPrimary * 0.72 + foldSecondary * 0.28;
          const weave = (Math.sin(u * Math.PI * 80) * Math.sin(v * Math.PI * 80)) * 5.5;
          const hemTrim = v > 0.86 && v < 0.93 ? -16 : 0;
          const shade = 0.72 + fold * 0.36;
          return {
            r: (116 + (fbm - 0.5) * 20 + weave) * shade + hemTrim,
            g: (120 + (fbm - 0.5) * 20 + weave) * shade + hemTrim,
            b: (126 + (fbm - 0.5) * 22 + weave) * shade + hemTrim * 0.85,
            h: clamp(65 + fold * 125 + weave * 3.5, 20, 240),
          };
        },
        false
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.055,
          roughness: 0.92,
          metalness: 0.0,
          side: THREE.DoubleSide,
          flatShading: false,
        })
      );
    })(),

    t5DullScale: (() => {
      // COMPLETELY REDESIGNED: Rounded overlapping teardrop/fish-scale dull iron plates over dark leather (ZERO bricks!)
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 10, seed ^ 0xa05);
          const cols = 8;
          const rows = 9;
          const gx = u * cols;
          const gy = v * rows;

          // Evaluate current row & overlapping upper row so rounded scales overlap cleanly
          let bestHeight = -1;
          let scaleTone = 0;
          let isRivet = false;
          let isShadow = false;

          for (let dr = -1; dr <= 0; dr++) {
            const rIdx = Math.floor(gy) + dr;
            const rowShift = (((rIdx % 2) + 2) % 2) * 0.5;
            const cIdx = Math.floor(gx - rowShift);
            const lx = gx - rowShift - (cIdx + 0.5); // -0.5 .. 0.5
            const ly = gy - rIdx; // 0 .. 1.99
            // Rounded teardrop/shield profile: wide top, semicircular lower curve
            const distFromTip = Math.sqrt(lx * lx * 3.8 + Math.max(0, ly - 0.32) ** 2 * 1.45);
            if (ly >= 0 && distFromTip <= 0.96) {
              const dome = Math.max(0, 1 - distFromTip * 0.95);
              const rim = distFromTip > 0.78 ? 14 : 0;
              const hVal = 0.55 + dome * 0.45 + (dr === -1 ? 0.25 : 0);
              if (hVal > bestHeight) {
                bestHeight = hVal;
                scaleTone = 76 + dome * 34 + rim + (fbm - 0.5) * 22;
                const rivetDist = Math.sqrt(lx * lx * 9 + (ly - 0.28) ** 2 * 9);
                isRivet = rivetDist < 0.24;
                isShadow = false;
              }
            } else if (ly >= 0 && distFromTip <= 1.12 && bestHeight < 0) {
              isShadow = true;
            }
          }

          if (bestHeight < 0) {
            // Warm dark leather backing peeking between rounded scales
            const dark = isShadow ? 0.58 : 0.85;
            return {
              r: (66 + (fbm - 0.5) * 18) * dark,
              g: (54 + (fbm - 0.5) * 14) * dark,
              b: (44 + (fbm - 0.5) * 12) * dark,
              h: isShadow ? 32 : 68,
              rough: 0.88,
            };
          }

          if (isRivet) {
            return { r: 128, g: 126, b: 124, h: 242, rough: 0.36 };
          }

          return {
            r: scaleTone * 0.96,
            g: scaleTone * 0.95,
            b: scaleTone * 0.98,
            h: clamp(95 + bestHeight * 125, 40, 235),
            rough: clamp(0.44 + (1 - fbm) * 0.24, 0.34, 0.78),
          };
        },
        true
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.065,
          roughnessMap: m.roughness,
          roughness: 0.92,
          metalness: 0.42,
          flatShading: false,
        })
      );
    })(),

    t5ChapelWool: (() => {
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 6, seed ^ 0xa06);
          const fold = Math.sin(u * Math.PI * 8 + fbm * 2.0) * 0.5 + 0.5;
          const twill = Math.sin((u + v) * Math.PI * 64) * 5;
          const hemLine = v > 0.88 && v < 0.92 ? 16 : 0;
          const shade = 0.74 + fold * 0.34;
          return {
            r: (78 + (fbm - 0.5) * 18 + twill) * shade + hemLine,
            g: (82 + (fbm - 0.5) * 18 + twill) * shade + hemLine,
            b: (89 + (fbm - 0.5) * 20 + twill) * shade + hemLine,
            h: clamp(70 + fold * 115 + twill * 3.5, 20, 235),
          };
        },
        false
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.05,
          roughness: 0.9,
          metalness: 0.02,
          side: THREE.DoubleSide,
          flatShading: false,
        })
      );
    })(),

    t5HempRope: (() => {
      const m = registerPainterlyMaps(
        128,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 10, seed ^ 0xa07);
          const braid = Math.sin((u * 12 + v * 6) * Math.PI * 2) * 0.5 + 0.5;
          const fiber = Math.sin((u * 36 - v * 18) * Math.PI * 2) * 6;
          const shade = 0.68 + braid * 0.42;
          return {
            r: (136 + (fbm - 0.5) * 20 + fiber) * shade,
            g: (122 + (fbm - 0.5) * 18 + fiber * 0.9) * shade,
            b: (96 + (fbm - 0.5) * 15 + fiber * 0.75) * shade,
            h: clamp(55 + braid * 165 + fiber * 3, 20, 245),
          };
        },
        false
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.06,
          roughness: 0.94,
          metalness: 0.0,
          flatShading: false,
        })
      );
    })(),

    t5LinenWrap: (() => {
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 8, seed ^ 0xa08);
          // Diagonal layered cloth bandage strips with overlap crease shadows
          const bandPhase = (v * 6 + u * 1.2) % 1;
          const overlapShadow = bandPhase < 0.14 ? 0.62 + (bandPhase / 0.14) * 0.38 : 1.0;
          const weave = (Math.sin(u * Math.PI * 72) * Math.sin(v * Math.PI * 72)) * 4.5;
          return {
            r: (146 + (fbm - 0.5) * 22 + weave) * overlapShadow,
            g: (141 + (fbm - 0.5) * 20 + weave) * overlapShadow,
            b: (130 + (fbm - 0.5) * 18 + weave) * overlapShadow,
            h: clamp(65 + bandPhase * 135 + weave * 3, 20, 240),
          };
        },
        false
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.055,
          roughness: 0.93,
          metalness: 0.0,
          flatShading: false,
        })
      );
    })(),

    t5DarkLeather: (() => {
      const m = registerPainterlyMaps(
        256,
        1,
        1,
        (u, v) => {
          const fbm = tileFbm2D(u, v, 8, seed ^ 0xa0b);
          const grain = tileNoise2D(u, v, 32, seed ^ 0xa0c) - 0.5;
          const crease = Math.sin(v * Math.PI * 5 + fbm * 2.2) * 7;
          return {
            r: 68 + (fbm - 0.5) * 22 + crease + grain * 8,
            g: 60 + (fbm - 0.5) * 18 + crease * 0.85 + grain * 7,
            b: 54 + (fbm - 0.5) * 16 + crease * 0.75 + grain * 6,
            h: clamp(130 + crease * 4 + grain * 24 + (fbm - 0.5) * 42, 25, 235),
            rough: clamp(0.64 + (1 - fbm) * 0.24, 0.52, 0.94),
          };
        },
        true
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.048,
          roughnessMap: m.roughness,
          roughness: 0.95,
          metalness: 0.05,
          flatShading: false,
        })
      );
    })(),

    t5FurTrim: (() => {
      const m = registerPainterlyMaps(
        128,
        1,
        1,
        (u, v) => {
          const strand = tileNoise2D(u * 4, v * 0.45, 24, seed ^ 0xa0d);
          const clump = tileFbm2D(u, v, 8, seed ^ 0xa0e);
          const tip = Math.sin(v * Math.PI * 10 + clump * 3) * 10;
          const val = 82 + strand * 44 + (clump - 0.5) * 26 + tip;
          return {
            r: val * 1.02,
            g: val * 0.96,
            b: val * 0.88,
            h: clamp(60 + strand * 165, 20, 245),
          };
        },
        false
      );
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: m.albedo,
          bumpMap: m.bump,
          bumpScale: 0.07,
          roughness: 0.96,
          metalness: 0.0,
          flatShading: false,
        })
      );
    })(),

    burnishedSteel: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#bcc7d6',
        roughness: 0.32,
        metalness: 0.78,
        flatShading: false,
      })
    ),

    obsidianSteel: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3c4659',
        emissive: '#121c33',
        emissiveIntensity: 0.25,
        roughness: 0.26,
        metalness: 0.84,
        flatShading: false,
      })
    ),

    gildedGold: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dfb252',
        emissive: '#422c08',
        emissiveIntensity: 0.2,
        roughness: 0.24,
        metalness: 0.88,
        flatShading: false,
      })
    ),

    sacredRuneGlow: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8cecff',
        emissive: '#38bdf8',
        emissiveIntensity: 1.5,
        roughness: 0.18,
        metalness: 0.25,
        flatShading: false,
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
        ['t5DullScale', 'T5 Чешуя на коже (STR/DEX)', this.t5DullScale],
        ['t5ChapelWool', 'T5 Сукно часовни (STR/INT)', this.t5ChapelWool],
        ['t5HempRope', 'T5 Пеньковый шнур', this.t5HempRope],
        ['t5LinenWrap', 'T5 Льняные бинты', this.t5LinenWrap],
        ['t5DarkLeather', 'T5 Тёмная сыромять', this.t5DarkLeather],
        ['t5FurTrim', 'T5 Потёртый мех', this.t5FurTrim],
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
