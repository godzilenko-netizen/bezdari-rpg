import * as THREE from 'three';
import { ArmorVisualId } from '../../core/items/itemDefinitions';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';

export type EquippedArmorVisualId = Exclude<ArmorVisualId, 'none'>;

export const ALL_EQUIPPED_ARMOR_VISUAL_IDS: readonly EquippedArmorVisualId[] = [
  't5_str',
  't5_dex',
  't5_int',
  't5_str_dex',
  't5_dex_int',
  't5_str_int',
  't4_str',
];

export interface HeroArmorAnchors {
  headPivot: THREE.Group;
  spine: THREE.Group;
  pelvis: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightAnkle: THREE.Group;
}

export interface HeroArmorSlotSelection {
  helm: ArmorVisualId;
  chest: ArmorVisualId;
  gloves: ArmorVisualId;
  boots: ArmorVisualId;
}

function castMesh(geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geom, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// =========================================================================
// HIGH-CRAFT INTEGRATED PROCEDURAL ARMOR GEOMETRY BUILDERS
// =========================================================================

/**
 * Replaces degenerate spherical/lathe polar UVs with smooth top-down planar dome UVs.
 * Completely eliminates radial "umbrella-spoke" starburst pinching on crowns of helms, caps, hoods & pauldrons!
 */
function applyDomePlanarUVs(geo: THREE.BufferGeometry, uvScale = 2.4): THREE.BufferGeometry {
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = Math.max(0.01, maxY - minY);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = (y - minY) / spanY; // 0 = rim, 1 = crown
    // Smooth spherical-cap conformal projection: expands slightly down the sides to avoid stretching
    const sideExpand = 1 + (1 - ny) * 0.45;
    uvs[i * 2] = 0.5 + x * uvScale * sideExpand;
    uvs[i * 2 + 1] = 0.5 + z * uvScale * sideExpand;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Evaluates the radial profile of our contoured torso at normalized height ty in [0..1].
 * Shared between createContouredTorsoGeo & createSurfaceConformingWrapGeo so straps/lapels sit 100% FLUSH!
 */
function evalTorsoRadius(
  rShoulder: number,
  rChest: number,
  rWaist: number,
  rHip: number,
  ty: number
): number {
  const t = Math.max(0, Math.min(1, ty));
  if (t < 0.08) return rHip * (0.98 + (t / 0.08) * 0.02);
  if (t < 0.32) {
    const k = (t - 0.08) / 0.24;
    return rHip + (rWaist - rHip) * k;
  }
  if (t < 0.56) {
    const k = (t - 0.32) / 0.24;
    return rWaist + ((rWaist + rChest) * 0.52 - rWaist) * k;
  }
  if (t < 0.78) {
    const k = (t - 0.56) / 0.22;
    const mid = (rWaist + rChest) * 0.52;
    return mid + (rChest - mid) * k;
  }
  if (t < 0.94) {
    const k = (t - 0.78) / 0.16;
    return rChest + (rShoulder - rChest) * k;
  }
  const k = (t - 0.94) / 0.06;
  return rShoulder + (0.084 - rShoulder) * k;
}

/**
 * Smooth anatomical contoured torso WITH CLOSED SHOULDER/COLLARBONE DECK down to neck radius (0.084).
 * Completely eliminates any dark hollow hole inside collars when viewed from high isometric angles!
 */
function createContouredTorsoGeo(
  rShoulder: number,
  rChest: number,
  rWaist: number,
  rHip: number,
  height: number,
  scaleX = 1.08,
  scaleZ = 0.84,
  radialSegs = 18
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rHip * 0.98, -0.03),
    new THREE.Vector2(rHip, height * 0.08),
    new THREE.Vector2(rWaist, height * 0.32),
    new THREE.Vector2((rWaist + rChest) * 0.52, height * 0.56),
    new THREE.Vector2(rChest, height * 0.78),
    new THREE.Vector2(rShoulder, height * 0.93),
    // Closed sloped shoulder/collarbone deck tapering cleanly to neck!
    new THREE.Vector2(rShoulder * 0.68, height * 0.99),
    new THREE.Vector2(0.084, height * 1.02),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * scaleX;
    const y = pos.getY(i);
    const z = pos.getZ(i) * scaleZ;
    const ny = Math.max(0, Math.min(1, y / Math.max(0.01, height)));
    const chestBump = z > 0 ? Math.sin(ny * Math.PI) * 0.011 : 0;
    pos.setXYZ(i, x, y, z + chestBump);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted sloped collar / fur-lined neck mantle / cowl resting flush on the closed shoulders.
 * Replaces ALL rigid "swimming-ring donut" TorusGeometry collars!
 */
function createSlopedCollarGeo(
  rNeck: number,
  rShoulderEdge: number,
  collarHeight: number,
  shoulderDrop: number,
  scaleX = 1.08,
  scaleZ = 0.88,
  radialSegs = 22
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rNeck, collarHeight * 0.15),
    new THREE.Vector2(rNeck + 0.008, collarHeight),
    new THREE.Vector2(rNeck + 0.032, collarHeight * 0.92),
    new THREE.Vector2((rNeck + rShoulderEdge) * 0.54, collarHeight * 0.35),
    new THREE.Vector2(rShoulderEdge, -shoulderDrop * 0.55),
    new THREE.Vector2(rShoulderEdge * 0.96, -shoulderDrop),
    new THREE.Vector2(rNeck + 0.02, -shoulderDrop * 0.6),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(x, z);
    const softRipple = Math.sin(a * 6) * 0.005;
    pos.setXYZ(i, x * scaleX, y + softRipple, z * scaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a diagonal cloth lapel or leather harness strap whose vertices conform STRICTLY
 * to the exact contoured torso surface (rTorso(y) + radialOffset).
 * ZERO floating corners or poking ends!
 */
function createSurfaceConformingWrapGeo(
  rShoulder: number,
  rChest: number,
  rWaist: number,
  rHip: number,
  torsoHeight: number,
  startAngle: number,
  endAngle: number,
  yBot: number,
  yTop: number,
  arcHalfWidth = 0.16,
  radialOffset = 0.01,
  scaleX = 1.08,
  scaleZ = 0.84
): THREE.BufferGeometry {
  const segY = 14;
  const segW = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const ty = iy / segY;
    const y = yBot + (yTop - yBot) * ty;
    const normTorsoY = Math.max(0, Math.min(0.92, y / Math.max(0.01, torsoHeight)));
    const rBase = evalTorsoRadius(rShoulder, rChest, rWaist, rHip, normTorsoY) + radialOffset;
    const centerA = startAngle + (endAngle - startAngle) * ty;
    const chestBump = Math.sin(normTorsoY * Math.PI) * 0.011;

    for (let iw = 0; iw <= segW; iw++) {
      const tw = iw / segW;
      const a = centerA + (tw - 0.5) * 2 * arcHalfWidth;
      // Soft pillowed bevel across band width so edges tuck smoothly into the torso
      const edgeTuck = Math.sin(tw * Math.PI) * 0.007;
      const r = rBase + edgeTuck;
      const x = Math.sin(a) * r * scaleX;
      const z = Math.cos(a) * r * scaleZ + (Math.cos(a) > 0 ? chestBump : 0);
      positions.push(x, y, z);
      uvs.push(tw, ty * 2.0);
    }
  }

  const row = segW + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let iw = 0; iw < segW; iw++) {
      const a = iy * row + iw;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * True parametric smooth OPEN-FRONT sculpted cloth hood!
 * Sweeps cleanly from a smooth rolled arched face opening backward over the cranium into a soft draped tail.
 * ZERO jagged triangle cuts, ZERO ski-mask occlusion, ZERO polar starburst pinching!
 */
function createSmoothOpenHoodGeo(radius = 0.19): THREE.BufferGeometry {
  const segU = 22; // around face arch (left jaw -> left cheek -> brow -> right cheek -> right jaw)
  const segV = 12; // depth from front rolled rim (0) -> crown (0.45) -> draped rear peak (1.0)
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      // Smoothly expand angular wrap from open front arch (±0.74π at v=0) to fully closed rear (±π at v>=0.35)
      // so the back of the head is 100% enclosed in cloth with ZERO bald skin gap from behind!
      const wrapSpan = Math.PI * (1.48 + Math.min(1, v * 2.4) * 0.52);
      const alpha = (u - 0.5) * wrapSpan;
      const sinA = Math.sin(alpha);
      const cosA = Math.cos(alpha);

      // Front opening curve (v = 0): cleanly frames eyes/nose/mouth (brow at y=0.325, z=+0.165)
      const frontX = sinA * (radius * 0.96);
      const frontY = 0.195 + cosA * (radius * 0.76);
      const frontZ = 0.145 + Math.max(0, cosA) * 0.032 - (1 - Math.max(0, cosA)) * 0.05;

      // Mid-crown curve (v = 0.5): generously domes OVER the entire cranium (yTop = 0.41 > cranium 0.34!)
      const midX = sinA * (radius * 1.1);
      const midY = 0.22 + cosA * (radius * 1.04);
      const midZ = -0.045 - Math.max(0, cosA) * 0.045;

      // Rear draped hood tail (v = 1.0): closes cleanly to a single draped cloth tip (zero rear pinhole!)
      const tailX = 0;
      const tailY = 0.245;
      const tailZ = -radius * 1.42;

      // Quadratic Bezier interpolation across v in [0..1]
      const omp = 1 - v;
      let x = omp * omp * frontX + 2 * omp * v * midX + v * v * tailX;
      let y = omp * omp * frontY + 2 * omp * v * midY + v * v * tailY;
      let z = omp * omp * frontZ + 2 * omp * v * midZ + v * v * tailZ;

      // Soft rolled front lip curl right at v = 0
      if (iv === 0) {
        x *= 0.96;
        z -= 0.012;
      }

      // Subtle organic cloth fold ripples along the sides
      const sideWave = Math.sin(v * Math.PI * 3 + alpha * 2) * 0.006 * Math.sin(v * Math.PI);
      x += sinA * sideWave;
      y += cosA * sideWave * 0.5;

      positions.push(x, y, z);
    }
  }

  const row = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  applyDomePlanarUVs(geo, 2.3);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted pleated cloth/leather skirt with sinusoidal vertical drapery folds & gentle hem wave.
 */
function createPleatedSkirtGeo(
  rTop: number,
  rBot: number,
  height: number,
  pleats = 8,
  pleatAmp = 0.024,
  scaleX = 1.06,
  scaleZ = 0.88,
  radialSegs = 24,
  heightSegs = 8
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, height, radialSegs, heightSegs, true);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(x, z);
    const t = Math.max(0, Math.min(1, (height * 0.5 - y) / Math.max(0.01, height)));
    const flare = 1 + t * t * 0.08;
    const fold = Math.sin(angle * pleats) * pleatAmp * Math.pow(t, 1.15);
    const subFold = Math.cos(angle * (pleats * 2) + 0.7) * (pleatAmp * 0.35) * t;
    const r = Math.sqrt(x * x + z * z);
    const nr = r * flare + fold + subFold;
    const nx = r > 1e-4 ? (x / r) * nr : x;
    const nz = r > 1e-4 ? (z / r) * nr : z;
    const hemWave = Math.sin(angle * pleats) * 0.012 * Math.pow(t, 2);
    pos.setXYZ(i, nx * scaleX, y + hemWave, nz * scaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Softly contoured, undulating draped cloth shoulder mantle/shawl.
 * Cleanly clears both the closed torso shoulders and the tucked capsule upper arms!
 */
function createDrapedMantleGeo(
  rNeck: number,
  rOuter: number,
  drop: number,
  waves = 8,
  waveAmp = 0.014,
  radialSegs = 24
): THREE.BufferGeometry {
  const rings = 7;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    // Convex shoulder-hugging curve: gently lifts over shoulders then hangs smoothly down
    const r = rNeck + (rOuter - rNeck) * Math.pow(t, 0.72);
    const y = -drop * Math.pow(t, 1.55);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(x, z);
    const t = Math.max(0, Math.min(1, -y / Math.max(0.01, drop)));
    const ripple = Math.sin(angle * waves) * waveAmp * t;
    const r = Math.sqrt(x * x + z * z);
    const nr = r + ripple;
    const nx = r > 1e-4 ? (x / r) * nr : x;
    const nz = r > 1e-4 ? (z / r) * nr : z;
    pos.setXYZ(i, nx * 1.15, y + Math.cos(angle * waves) * 0.012 * t, nz * 0.9);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved torso-hugging beveled armor plate centered on +Z (front) or -Z (back).
 */
function createCurvedPlateGeo(
  radius: number,
  height: number,
  arcRad: number,
  thickness: number,
  scaleX = 1.08,
  scaleZ = 0.84,
  facingBack = false
): THREE.BufferGeometry {
  const segs = 12;
  const hSegs = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const centerAngle = facingBack ? Math.PI : 0;

  const pushLayer = (rOffset: number, yScale: number) => {
    const baseIdx = positions.length / 3;
    for (let iy = 0; iy <= hSegs; iy++) {
      const ty = iy / hSegs;
      const y = (ty - 0.5) * height * yScale;
      const taper = 0.92 + ty * 0.14;
      for (let ix = 0; ix <= segs; ix++) {
        const tx = ix / segs;
        const a = centerAngle + (tx - 0.5) * arcRad;
        const r = (radius + rOffset) * taper;
        const x = Math.sin(a) * r * scaleX;
        const z = Math.cos(a) * r * scaleZ;
        positions.push(x, y, z);
        uvs.push(tx, ty);
      }
    }
    return baseIdx;
  };

  const outBase = pushLayer(thickness * 0.5, 1.0);
  const inBase = pushLayer(-thickness * 0.5, 0.96);
  const row = segs + 1;

  for (let iy = 0; iy < hSegs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = outBase + iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  for (let iy = 0; iy < hSegs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = inBase + iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }
  for (let ix = 0; ix < segs; ix++) {
    const oBot0 = outBase + ix;
    const oBot1 = oBot0 + 1;
    const iBot0 = inBase + ix;
    const iBot1 = iBot0 + 1;
    indices.push(oBot0, iBot1, oBot1, oBot0, iBot0, iBot1);

    const oTop0 = outBase + hSegs * row + ix;
    const oTop1 = oTop0 + 1;
    const iTop0 = inBase + hSegs * row + ix;
    const iTop1 = iTop0 + 1;
    indices.push(oTop0, oTop1, iTop1, oTop0, iTop1, iTop0);
  }
  for (let iy = 0; iy < hSegs; iy++) {
    const oL0 = outBase + iy * row;
    const oL1 = oL0 + row;
    const iL0 = inBase + iy * row;
    const iL1 = iL0 + row;
    indices.push(oL0, oL1, iL1, oL0, iL1, iL0);

    const oR0 = outBase + iy * row + segs;
    const oR1 = oR0 + row;
    const iR0 = inBase + iy * row + segs;
    const iR1 = iR0 + row;
    indices.push(oR0, iR1, oR1, oR0, iR0, iR1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted rounded boot/shoe foot mesh (tapered rounded toe, arched instep, flat sole at y = -height/2).
 */
function createSculptedBootVampGeo(
  width: number,
  height: number,
  length: number
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, length, 4, 3, 6);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hl = length * 0.5;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const tz = (z + hl) / length;
    const ty = (y + hh) / height;

    const toeTaperX = tz > 0.58 ? 1 - Math.pow((tz - 0.58) / 0.42, 1.6) * 0.34 : 1;
    const topRoundX = 1 - Math.pow(ty, 2) * 0.18;
    x *= toeTaperX * topRoundX;

    if (ty > 0.15) {
      const toeSlope = tz > 0.45 ? Math.pow((tz - 0.45) / 0.55, 1.4) * height * 0.38 : 0;
      const sideRound = Math.pow(Math.abs(x) / Math.max(0.01, hw), 2) * height * 0.14;
      y = Math.max(-hh + 0.012, y - toeSlope * ty - sideRound * ty);
    }

    if (tz < 0.18) {
      x *= 0.88 + (tz / 0.18) * 0.12;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Modular 3D Hero Armor System for the 4 visual armor slots (helm, chest, gloves, boots).
 * Belt is strictly invisible. All seams, collars, hoods, straps & hands are seamlessly integrated!
 */
export class HeroArmorRigSet {
  private readonly helmGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly chestUpperGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly chestLowerGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly leftGloveGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly rightGloveGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly leftBootShinGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly rightBootShinGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly leftBootFootGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly rightBootFootGroups = new Map<EquippedArmorVisualId, THREE.Group>();

  constructor(
    private readonly mats: PixelMaterialSet,
    anchors: HeroArmorAnchors
  ) {
    for (const id of ALL_EQUIPPED_ARMOR_VISUAL_IDS) {
      const helm = this.buildHelm(id);
      helm.visible = false;
      anchors.headPivot.add(helm);
      this.helmGroups.set(id, helm);

      const { upper, lower } = this.buildChest(id);
      upper.visible = false;
      lower.visible = false;
      anchors.spine.add(upper);
      anchors.pelvis.add(lower);
      this.chestUpperGroups.set(id, upper);
      this.chestLowerGroups.set(id, lower);

      const leftGlove = this.buildGlove(id, 1);
      leftGlove.visible = false;
      anchors.leftElbow.add(leftGlove);
      this.leftGloveGroups.set(id, leftGlove);

      const rightGlove = this.buildGlove(id, -1);
      rightGlove.visible = false;
      anchors.rightElbow.add(rightGlove);
      this.rightGloveGroups.set(id, rightGlove);

      const leftBoot = this.buildBoot(id, 1);
      leftBoot.shin.visible = false;
      leftBoot.foot.visible = false;
      anchors.leftKnee.add(leftBoot.shin);
      anchors.leftAnkle.add(leftBoot.foot);
      this.leftBootShinGroups.set(id, leftBoot.shin);
      this.leftBootFootGroups.set(id, leftBoot.foot);

      const rightBoot = this.buildBoot(id, -1);
      rightBoot.shin.visible = false;
      rightBoot.foot.visible = false;
      anchors.rightKnee.add(rightBoot.shin);
      anchors.rightAnkle.add(rightBoot.foot);
      this.rightBootShinGroups.set(id, rightBoot.shin);
      this.rightBootFootGroups.set(id, rightBoot.foot);
    }
  }

  public sync(sel: HeroArmorSlotSelection): void {
    for (const id of ALL_EQUIPPED_ARMOR_VISUAL_IDS) {
      this.helmGroups.get(id)!.visible = sel.helm === id;
      this.chestUpperGroups.get(id)!.visible = sel.chest === id;
      this.chestLowerGroups.get(id)!.visible = sel.chest === id;
      this.leftGloveGroups.get(id)!.visible = sel.gloves === id;
      this.rightGloveGroups.get(id)!.visible = sel.gloves === id;
      const showBoot = sel.boots === id;
      this.leftBootShinGroups.get(id)!.visible = showBoot;
      this.rightBootShinGroups.get(id)!.visible = showBoot;
      this.leftBootFootGroups.get(id)!.visible = showBoot;
      this.rightBootFootGroups.get(id)!.visible = showBoot;
    }
  }

  public getUpperArmMaterial(chest: ArmorVisualId): THREE.Material {
    switch (chest) {
      case 'none':
        return this.mats.skinTone;
      case 't5_str':
        return this.mats.t5WornBurlap;
      case 't5_dex':
        return this.mats.skinTone; // Sleeveless patched hunter vest!
      case 't5_int':
        return this.mats.t5AshCloth;
      case 't5_str_dex':
        return this.mats.t5DarkLeather;
      case 't5_dex_int':
        return this.mats.t5AshCloth;
      case 't5_str_int':
        return this.mats.t5ChapelWool;
      case 't4_str':
        return this.mats.quiltedLeather;
    }
  }

  public getThighMaterial(chest: ArmorVisualId): THREE.Material {
    switch (chest) {
      case 'none':
        return this.mats.skinTone;
      case 't5_str':
        return this.mats.t5WornBurlap;
      case 't5_dex':
        return this.mats.t5DarkLeather;
      case 't5_int':
        return this.mats.t5WornBurlap;
      case 't5_str_dex':
        return this.mats.t5DarkLeather;
      case 't5_dex_int':
        return this.mats.t5AshCloth;
      case 't5_str_int':
        return this.mats.t5ChapelWool;
      case 't4_str':
        return this.mats.quiltedLeather;
    }
  }

  public getForearmMaterial(gloves: ArmorVisualId): THREE.Material {
    switch (gloves) {
      case 'none':
        return this.mats.skinTone;
      case 't5_str':
        return this.mats.t5DarkLeather;
      case 't5_dex':
        return this.mats.t5PatchedHide;
      case 't5_int':
        return this.mats.t5AshCloth;
      case 't5_str_dex':
        return this.mats.t5DarkLeather;
      case 't5_dex_int':
        return this.mats.t5LinenWrap;
      case 't5_str_int':
        return this.mats.t5ChapelWool;
      case 't4_str':
        return this.mats.darkBootsLeather;
    }
  }

  /**
   * Cleanly swaps the sculpted rounded hand mesh material (eliminating box-vs-sphere clipping!).
   */
  public getHandMaterial(gloves: ArmorVisualId): THREE.Material {
    switch (gloves) {
      case 'none':
      case 't5_dex': // Fingerless hunter wraps leave fingers/hand skin visible!
        return this.mats.skinTone;
      case 't5_str':
        return this.mats.t5WornBurlap;
      case 't5_int':
      case 't5_dex_int':
        return this.mats.t5LinenWrap;
      case 't5_str_dex':
        return this.mats.t5DarkLeather;
      case 't5_str_int':
        return this.mats.t5ChapelWool;
      case 't4_str':
        return this.mats.darkBootsLeather;
    }
  }

  // =========================================================================
  // 1. HELMS (mounted on headPivot — ALL domes use planar UVs, ZERO polar spokes!)
  // =========================================================================

  private buildHelm(id: EquippedArmorVisualId): THREE.Group {
    const g = new THREE.Group();
    const m = this.mats;

    switch (id) {
      case 't4_str': {
        const domePts = [
          new THREE.Vector2(0.186, 0.148),
          new THREE.Vector2(0.182, 0.218),
          new THREE.Vector2(0.168, 0.285),
          new THREE.Vector2(0.124, 0.345),
          new THREE.Vector2(0.055, 0.392),
          new THREE.Vector2(0.0, 0.422),
        ];
        const dome = castMesh(
          applyDomePlanarUVs(new THREE.LatheGeometry(domePts, 18), 2.2),
          m.hammeredIron
        );
        const browTrim = castMesh(new THREE.TorusGeometry(0.183, 0.015, 8, 20), m.agedBronze);
        browTrim.rotation.x = Math.PI * 0.5;
        browTrim.position.y = 0.175;
        const nasal = castMesh(new THREE.BoxGeometry(0.028, 0.132, 0.032), m.agedBronze);
        nasal.position.set(0, 0.175, 0.178);
        g.add(dome, browTrim, nasal);
        break;
      }

      case 't5_str': {
        // Помятый железный колпак (planar-UV hammered kettle-cap + rolled iron rim + curved ear/nape flaps)
        const kettlePts = [
          new THREE.Vector2(0.192, 0.198),
          new THREE.Vector2(0.18, 0.225),
          new THREE.Vector2(0.172, 0.28),
          new THREE.Vector2(0.142, 0.332),
          new THREE.Vector2(0.085, 0.362),
          new THREE.Vector2(0.0, 0.372),
        ];
        const dome = castMesh(
          applyDomePlanarUVs(new THREE.LatheGeometry(kettlePts, 18), 2.3),
          m.t5RustyIron
        );
        const rimTorus = castMesh(new THREE.TorusGeometry(0.182, 0.013, 8, 20), m.t5RustyIron);
        rimTorus.rotation.x = Math.PI * 0.5;
        rimTorus.position.y = 0.214;

        for (const side of [-1, 1] as const) {
          const flap = castMesh(
            createCurvedPlateGeo(0.168, 0.11, 0.62, 0.02, 1.0, 1.0, false),
            m.t5DarkLeather
          );
          flap.rotation.y = side * Math.PI * 0.52;
          flap.position.set(0, 0.155, -0.01);
          g.add(flap);
        }
        const nape = castMesh(
          createCurvedPlateGeo(0.168, 0.105, 1.25, 0.02, 1.0, 1.0, true),
          m.t5DarkLeather
        );
        nape.position.set(0, 0.158, -0.005);

        g.add(dome, rimTorus, nape);
        break;
      }

      case 't5_dex': {
        // Потёртый кожаный чепец (planar-UV fitted leather cap + flush fur brow band + curved ear flaps)
        const capPts = [
          new THREE.Vector2(0.168, 0.195),
          new THREE.Vector2(0.172, 0.252),
          new THREE.Vector2(0.154, 0.312),
          new THREE.Vector2(0.102, 0.354),
          new THREE.Vector2(0.0, 0.368),
        ];
        const cap = castMesh(
          applyDomePlanarUVs(new THREE.LatheGeometry(capPts, 18), 2.2),
          m.t5PatchedHide
        );
        cap.scale.set(0.98, 1.0, 1.05);
        cap.position.z = -0.008;

        // Flush sculpted fur brow trim hugging the front rim of the cap (cleanly above eyebrows!)
        const furBrow = castMesh(
          createCurvedPlateGeo(0.172, 0.044, 2.2, 0.024, 0.99, 1.05, false),
          m.t5FurTrim
        );
        furBrow.position.set(0, 0.256, -0.006);

        for (const side of [-1, 1] as const) {
          const earFlap = castMesh(
            createCurvedPlateGeo(0.162, 0.115, 0.58, 0.018, 0.98, 1.04, false),
            m.t5PatchedHide
          );
          earFlap.rotation.y = side * Math.PI * 0.52;
          earFlap.position.set(0, 0.15, -0.012);
          g.add(earFlap);
        }
        const nape = castMesh(
          createCurvedPlateGeo(0.164, 0.12, 1.25, 0.018, 0.98, 1.04, true),
          m.t5PatchedHide
        );
        nape.position.set(0, 0.15, -0.01);

        g.add(cap, furBrow, nape);
        break;
      }

      case 't5_int': {
        // Драный суконный капюшон (smooth parametric OPEN-FRONT hood — zero jagged teeth, zero polar pinch!)
        const hood = castMesh(createSmoothOpenHoodGeo(0.194), m.t5AshCloth);
        // Sculpted sloped burlap cowl collar bridging hood cleanly to mantle (no donut!)
        const cowlCollar = castMesh(
          createSlopedCollarGeo(0.118, 0.178, 0.055, 0.045, 1.02, 0.98, 20),
          m.t5WornBurlap
        );
        cowlCollar.position.set(0, 0.035, -0.006);
        g.add(hood, cowlCollar);
        break;
      }

      case 't5_str_dex': {
        // Кожаная шапка с железным ободом (planar-UV leather skullcap + curved iron brow band + flush arches)
        const capPts = [
          new THREE.Vector2(0.174, 0.198),
          new THREE.Vector2(0.172, 0.265),
          new THREE.Vector2(0.148, 0.325),
          new THREE.Vector2(0.095, 0.362),
          new THREE.Vector2(0.0, 0.376),
        ];
        const cap = castMesh(
          applyDomePlanarUVs(new THREE.LatheGeometry(capPts, 18), 2.3),
          m.t5DarkLeather
        );
        const browBand = castMesh(
          new THREE.CylinderGeometry(0.178, 0.181, 0.044, 18),
          m.t5RustyIron
        );
        browBand.position.y = 0.224;

        const archFB = castMesh(
          new THREE.TorusGeometry(0.166, 0.014, 8, 18, Math.PI),
          m.t5RustyIron
        );
        archFB.rotation.y = Math.PI * 0.5;
        archFB.position.y = 0.216;

        const archLR = castMesh(
          new THREE.TorusGeometry(0.166, 0.014, 8, 18, Math.PI),
          m.t5RustyIron
        );
        archLR.position.y = 0.216;

        const finial = castMesh(new THREE.SphereGeometry(0.028, 10, 8), m.t5RustyIron);
        finial.position.y = 0.38;

        for (const side of [-1, 1] as const) {
          const cheek = castMesh(
            createCurvedPlateGeo(0.168, 0.105, 0.52, 0.018, 1.0, 1.0, false),
            m.t5DarkLeather
          );
          cheek.rotation.y = side * Math.PI * 0.48;
          cheek.position.set(0, 0.158, 0);
          g.add(cheek);
        }

        g.add(cap, browBand, archFB, archLR, finial);
        break;
      }

      case 't5_dex_int': {
        // Выцветший капюшон с повязкой (sleek planar-UV monastic cap + flush folded cloth headband + twin back ribbons + low sloped cowl)
        const wrapPts = [
          new THREE.Vector2(0.164, 0.205),
          new THREE.Vector2(0.166, 0.262),
          new THREE.Vector2(0.146, 0.318),
          new THREE.Vector2(0.094, 0.354),
          new THREE.Vector2(0.0, 0.366),
        ];
        const skullWrap = castMesh(
          applyDomePlanarUVs(new THREE.LatheGeometry(wrapPts, 18), 2.4),
          m.t5ChapelWool
        );

        // Sleek flush cloth headband (replaces chunky mushroom-donut torus!)
        const headband = castMesh(
          new THREE.CylinderGeometry(0.171, 0.173, 0.056, 20),
          m.t5AshCloth
        );
        headband.position.set(0, 0.242, -0.004);

        const knot = castMesh(new THREE.SphereGeometry(0.024, 8, 6), m.t5HempRope);
        knot.position.set(0, 0.242, -0.174);

        for (const side of [-1, 1] as const) {
          const rib = castMesh(new THREE.BoxGeometry(0.032, 0.175, 0.01), m.t5AshCloth);
          rib.position.set(side * 0.028, 0.155, -0.175);
          rib.rotation.set(0.16, 0, side * 0.14);
          g.add(rib);
        }

        // Low sculpted sloped cowl collar (replaces inflatable neck pillow!)
        const cowl = castMesh(
          createSlopedCollarGeo(0.112, 0.174, 0.052, 0.042, 1.04, 0.98, 20),
          m.t5AshCloth
        );
        cowl.position.set(0, 0.03, -0.006);

        g.add(skullWrap, headband, knot, cowl);
        break;
      }

      case 't5_str_int': {
        // Суконный чепец с железным обручем (smooth parametric OPEN-FRONT dark wool coif + flush iron circlet & keystone)
        const coif = castMesh(createSmoothOpenHoodGeo(0.186), m.t5ChapelWool);
        coif.scale.set(0.97, 0.97, 0.94);

        const circlet = castMesh(
          new THREE.CylinderGeometry(0.18, 0.182, 0.034, 20),
          m.t5RustyIron
        );
        circlet.position.set(0, 0.258, -0.004);

        const keystone = castMesh(
          createCurvedPlateGeo(0.184, 0.068, 0.32, 0.016, 1.0, 1.02, false),
          m.t5RustyIron
        );
        keystone.position.set(0, 0.26, -0.002);

        g.add(coif, circlet, keystone);
        break;
      }
    }

    return g;
  }

  // =========================================================================
  // 2. CHESTS (CLOSED shoulders, flush surface-conforming wraps, ZERO poking!)
  // =========================================================================

  private buildChest(id: EquippedArmorVisualId): { upper: THREE.Group; lower: THREE.Group } {
    const upper = new THREE.Group();
    const lower = new THREE.Group();
    const m = this.mats;

    switch (id) {
      case 't4_str': {
        // Reserved STR Tier 4: Closed-shoulder diamond-tufted gambeson + forged steel gorget + flush conforming leather harness + sculpted bronze-trimmed pauldrons
        const torso = castMesh(
          createContouredTorsoGeo(0.248, 0.258, 0.214, 0.222, 0.44, 1.08, 0.84, 18),
          m.quiltedLeather
        );
        const gorget = castMesh(
          createSlopedCollarGeo(0.115, 0.245, 0.048, 0.095, 1.1, 0.86, 20),
          m.hammeredIron
        );
        gorget.position.y = 0.43;

        // 100% flush surface-conforming diagonal leather strap (zero floating ends!)
        const strap = castMesh(
          createSurfaceConformingWrapGeo(
            0.248,
            0.258,
            0.214,
            0.222,
            0.44,
            -0.55,
            0.55,
            0.05,
            0.39,
            0.14,
            0.009,
            1.08,
            0.84
          ),
          m.darkBootsLeather
        );

        upper.add(torso, gorget, strap);
        for (const side of [-1, 1] as const) {
          const pGroup = new THREE.Group();
          pGroup.position.set(side * 0.268, 0.395, 0);
          pGroup.rotation.z = -side * 0.32;
          const dome = castMesh(
            applyDomePlanarUVs(
              new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
              2.6
            ),
            m.hammeredIron
          );
          dome.scale.set(1.05, 0.86, 1.12);
          const rim = castMesh(new THREE.TorusGeometry(0.125, 0.015, 8, 16), m.agedBronze);
          rim.rotation.x = Math.PI * 0.5;
          rim.scale.set(1.05, 1.12, 1);
          rim.position.y = -0.012;
          pGroup.add(dome, rim);
          upper.add(pGroup);
        }

        const skirt = castMesh(
          createPleatedSkirtGeo(0.214, 0.268, 0.28, 8, 0.014, 1.08, 0.86, 22, 6),
          m.quiltedLeather
        );
        skirt.position.y = -0.05;
        lower.add(skirt);
        break;
      }

      case 't5_str': {
        // Клёпаный жилет ополченца: closed-shoulder burlap jerkin + flush curved rusty-iron plates + sloped leather collar
        const jerkin = castMesh(
          createContouredTorsoGeo(0.242, 0.252, 0.212, 0.218, 0.44, 1.08, 0.84, 18),
          m.t5WornBurlap
        );

        const upperFrontPlate = castMesh(
          createCurvedPlateGeo(0.262, 0.162, 1.34, 0.022, 1.09, 0.86, false),
          m.t5RustyIron
        );
        upperFrontPlate.position.y = 0.322;

        const lowerFrontPlate = castMesh(
          createCurvedPlateGeo(0.246, 0.132, 1.2, 0.02, 1.08, 0.86, false),
          m.t5RustyIron
        );
        lowerFrontPlate.position.y = 0.155;

        const backPlate = castMesh(
          createCurvedPlateGeo(0.256, 0.255, 1.26, 0.02, 1.08, 0.86, true),
          m.t5RustyIron
        );
        backPlate.position.y = 0.255;

        const collar = castMesh(
          createSlopedCollarGeo(0.108, 0.215, 0.036, 0.055, 1.08, 0.86, 20),
          m.t5DarkLeather
        );
        collar.position.y = 0.428;

        upper.add(jerkin, upperFrontPlate, lowerFrontPlate, backPlate, collar);

        const skirt = castMesh(
          createPleatedSkirtGeo(0.214, 0.258, 0.24, 8, 0.015, 1.07, 0.86, 22, 6),
          m.t5WornBurlap
        );
        skirt.position.y = -0.03;
        for (const side of [-1, 1] as const) {
          const tasset = castMesh(
            createCurvedPlateGeo(0.254, 0.14, 0.5, 0.02, 1.07, 0.86, false),
            m.t5RustyIron
          );
          tasset.rotation.y = side * 0.42;
          tasset.position.y = -0.08;
          lower.add(tasset);
        }
        lower.add(skirt);
        break;
      }

      case 't5_dex': {
        // Латаная куртка охотника: closed-shoulder sleeveless patched leather vest + sculpted sloped fur collar (NO hollow neck, NO donut!)
        const vest = castMesh(
          createContouredTorsoGeo(0.236, 0.246, 0.202, 0.212, 0.435, 1.06, 0.82, 18),
          m.t5PatchedHide
        );

        // Sculpted sloped fur collar resting seamlessly on closed vest shoulders!
        const furCollar = castMesh(
          createSlopedCollarGeo(0.105, 0.218, 0.042, 0.068, 1.07, 0.87, 20),
          m.t5FurTrim
        );
        furCollar.position.y = 0.442;

        // Flush hemp chest lacing tucked tightly against the vest front
        for (let i = 0; i < 3; i++) {
          const lace = castMesh(
            new THREE.CylinderGeometry(0.007, 0.007, 0.088, 6),
            m.t5HempRope
          );
          lace.rotation.z = Math.PI * 0.5;
          lace.position.set(0, 0.325 - i * 0.056, 0.198 - i * 0.008);
          upper.add(lace);
        }

        const waistCord = castMesh(new THREE.TorusGeometry(0.208, 0.016, 8, 20), m.t5HempRope);
        waistCord.rotation.x = Math.PI * 0.5;
        waistCord.scale.set(1.06, 0.85, 1);
        waistCord.position.y = 0.04;

        upper.add(vest, furCollar, waistCord);

        const skirt = castMesh(
          createPleatedSkirtGeo(0.21, 0.248, 0.22, 6, 0.016, 1.06, 0.85, 20, 6),
          m.t5PatchedHide
        );
        skirt.position.y = -0.02;
        lower.add(skirt);
        break;
      }

      case 't5_int': {
        // Поношенная ряса из дерюги: ZERO piercing rims/stoles/shoulders!
        // Lower robeBody shoulder peak slightly (0.415) so the draped mantle completely covers it cleanly
        const robeBody = castMesh(
          createContouredTorsoGeo(0.232, 0.246, 0.214, 0.222, 0.415, 1.06, 0.84, 18),
          m.t5WornBurlap
        );

        // Smooth draped ash-cloth shoulder mantle sitting cleanly OVER the closed robe & tucked upper arms
        const mantle = castMesh(
          createDrapedMantleGeo(0.115, 0.322, 0.17, 8, 0.014, 24),
          m.t5AshCloth
        );
        mantle.position.y = 0.462;

        // Front & back scholar stole strips start STRICTLY BENEATH the mantle hem (y = 0.0..0.285 -> ZERO piercing!)
        const frontStole = castMesh(
          createSurfaceConformingWrapGeo(
            0.232,
            0.246,
            0.214,
            0.222,
            0.415,
            0,
            0,
            0.02,
            0.28,
            0.18,
            0.009,
            1.06,
            0.84
          ),
          m.t5AshCloth
        );

        const backStole = castMesh(
          createSurfaceConformingWrapGeo(
            0.232,
            0.246,
            0.214,
            0.222,
            0.415,
            Math.PI,
            Math.PI,
            0.02,
            0.28,
            0.2,
            0.009,
            1.06,
            0.84
          ),
          m.t5AshCloth
        );

        const hempCord = castMesh(new THREE.TorusGeometry(0.218, 0.018, 8, 20), m.t5HempRope);
        hempCord.rotation.x = Math.PI * 0.5;
        hempCord.scale.set(1.07, 0.86, 1);
        hempCord.position.y = 0.035;

        upper.add(robeBody, mantle, frontStole, backStole, hempCord);

        const robeSkirt = castMesh(
          createPleatedSkirtGeo(0.22, 0.31, 0.38, 8, 0.028, 1.07, 0.88, 24, 8),
          m.t5WornBurlap
        );
        robeSkirt.position.y = -0.1;

        const lowerStole = castMesh(
          createCurvedPlateGeo(0.252, 0.33, 0.38, 0.012, 1.07, 0.88, false),
          m.t5AshCloth
        );
        lowerStole.position.y = -0.105;
        lowerStole.rotation.x = -0.11;

        const tassel = castMesh(new THREE.CylinderGeometry(0.013, 0.016, 0.22, 8), m.t5HempRope);
        tassel.position.set(0.095, -0.075, 0.212);
        tassel.rotation.z = -0.12;

        lower.add(robeSkirt, lowerStole, tassel);
        break;
      }

      case 't5_str_dex': {
        // Стёганый камзол с чешуёй: closed-shoulder rounded-scale brigandine + sloped fur collar + planar-UV leather shoulder caps
        const gambeson = castMesh(
          createContouredTorsoGeo(0.245, 0.256, 0.212, 0.22, 0.44, 1.08, 0.84, 18),
          m.t5DullScale
        );

        const collar = castMesh(
          createSlopedCollarGeo(0.106, 0.215, 0.038, 0.062, 1.08, 0.86, 20),
          m.t5FurTrim
        );
        collar.position.y = 0.428;

        for (const side of [-1, 1] as const) {
          const cap = castMesh(
            applyDomePlanarUVs(
              new THREE.SphereGeometry(0.102, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
              2.6
            ),
            m.t5DarkLeather
          );
          cap.position.set(side * 0.242, 0.4, 0);
          cap.rotation.z = -side * 0.34;
          cap.scale.set(1.04, 0.72, 1.12);
          upper.add(cap);
        }

        const cinch = castMesh(new THREE.TorusGeometry(0.214, 0.016, 8, 20), m.t5DarkLeather);
        cinch.rotation.x = Math.PI * 0.5;
        cinch.scale.set(1.08, 0.85, 1);
        cinch.position.y = 0.04;

        upper.add(gambeson, collar, cinch);

        const guardSkirt = castMesh(
          createPleatedSkirtGeo(0.216, 0.264, 0.25, 8, 0.015, 1.08, 0.86, 22, 6),
          m.t5DullScale
        );
        guardSkirt.position.y = -0.035;
        lower.add(guardSkirt);
        break;
      }

      case 't5_dex_int': {
        // Латаная туника скитальца: closed-shoulder monk tunic + 100% FLUSH surface-conforming diagonal lapel + single left leather pad
        const tunic = castMesh(
          createContouredTorsoGeo(0.238, 0.248, 0.206, 0.216, 0.44, 1.07, 0.83, 18),
          m.t5AshCloth
        );

        // 100% flush surface-conforming kimono/monk diagonal wrap lapel (ZERO floating corners!)
        const lapel = castMesh(
          createSurfaceConformingWrapGeo(
            0.238,
            0.248,
            0.206,
            0.216,
            0.44,
            -0.36,
            0.44,
            0.05,
            0.4,
            0.16,
            0.008,
            1.07,
            0.83
          ),
          m.t5WornBurlap
        );

        // Asymmetric sculpted curved leather shoulder guard on LEFT shoulder only (planar UVs!)
        const leftPad = castMesh(
          applyDomePlanarUVs(
            new THREE.SphereGeometry(0.106, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
            2.6
          ),
          m.t5PatchedHide
        );
        leftPad.position.set(0.238, 0.398, 0);
        leftPad.rotation.z = -0.36;
        leftPad.scale.set(1.04, 0.76, 1.12);

        const sash = castMesh(
          new THREE.CylinderGeometry(0.216, 0.222, 0.088, 18),
          m.t5HempRope
        );
        sash.position.y = 0.048;
        sash.scale.set(1.07, 1, 0.86);

        upper.add(tunic, lapel, leftPad, sash);

        const hipWrap = castMesh(
          createPleatedSkirtGeo(0.212, 0.235, 0.15, 6, 0.014, 1.06, 0.85, 20, 4),
          m.t5AshCloth
        );
        hipWrap.position.y = 0.005;

        const frontPanel = castMesh(
          createCurvedPlateGeo(0.228, 0.31, 0.82, 0.014, 1.06, 0.86, false),
          m.t5AshCloth
        );
        frontPanel.position.y = -0.105;
        frontPanel.rotation.x = -0.06;

        const backPanel = castMesh(
          createCurvedPlateGeo(0.228, 0.31, 0.86, 0.014, 1.06, 0.86, true),
          m.t5AshCloth
        );
        backPanel.position.y = -0.105;
        backPanel.rotation.x = 0.06;

        lower.add(hipWrap, frontPanel, backPanel);
        break;
      }

      case 't5_str_int': {
        // Суконный кафтан с ржавой пластиной: closed-shoulder wool surcoat + flush curved iron heart-plate + sloped iron gorget
        const surcoat = castMesh(
          createContouredTorsoGeo(0.244, 0.254, 0.214, 0.222, 0.445, 1.08, 0.84, 18),
          m.t5ChapelWool
        );

        const heartPlate = castMesh(
          createCurvedPlateGeo(0.26, 0.24, 1.1, 0.022, 1.08, 0.85, false),
          m.t5RustyIron
        );
        heartPlate.position.y = 0.272;

        const centerTrim = castMesh(
          createCurvedPlateGeo(0.268, 0.24, 0.16, 0.01, 1.08, 0.85, false),
          m.t5WornBurlap
        );
        centerTrim.position.y = 0.272;

        const backPlate = castMesh(
          createCurvedPlateGeo(0.256, 0.215, 0.9, 0.02, 1.08, 0.85, true),
          m.t5RustyIron
        );
        backPlate.position.y = 0.272;

        const collar = castMesh(
          createSlopedCollarGeo(0.11, 0.225, 0.04, 0.072, 1.08, 0.86, 20),
          m.t5RustyIron
        );
        collar.position.y = 0.43;

        upper.add(surcoat, heartPlate, centerTrim, backPlate, collar);

        const coatSkirt = castMesh(
          createPleatedSkirtGeo(0.218, 0.292, 0.33, 8, 0.024, 1.07, 0.87, 24, 8),
          m.t5ChapelWool
        );
        coatSkirt.position.y = -0.078;

        const hemTrim = castMesh(new THREE.TorusGeometry(0.285, 0.013, 8, 24), m.t5RustyIron);
        hemTrim.rotation.x = Math.PI * 0.5;
        hemTrim.scale.set(1.07, 0.87, 1);
        hemTrim.position.y = -0.232;

        lower.add(coatSkirt, hemTrim);
        break;
      }
    }

    return { upper, lower };
  }

  // =========================================================================
  // 3. GLOVES (NO overlapping hand spheres — hand mesh swaps material cleanly!)
  // =========================================================================

  private buildGlove(id: EquippedArmorVisualId, side: 1 | -1): THREE.Group {
    const g = new THREE.Group();
    const m = this.mats;

    switch (id) {
      case 't4_str': {
        const cuff = castMesh(new THREE.CylinderGeometry(0.072, 0.065, 0.058, 14), m.hammeredIron);
        cuff.position.y = -0.045;
        const bronzeBand = castMesh(new THREE.TorusGeometry(0.069, 0.008, 6, 14), m.agedBronze);
        bronzeBand.rotation.x = Math.PI * 0.5;
        bronzeBand.position.y = -0.022;
        g.add(cuff, bronzeBand);
        break;
      }

      case 't5_str': {
        const cuff = castMesh(new THREE.CylinderGeometry(0.074, 0.064, 0.085, 14), m.t5DarkLeather);
        cuff.position.y = -0.065;
        const knuckleBar = castMesh(
          createCurvedPlateGeo(0.048, 0.032, 1.5, 0.012, 1.0, 1.08, false),
          m.t5RustyIron
        );
        knuckleBar.position.set(0, -0.255, 0.008);
        const outerGuard = castMesh(
          createCurvedPlateGeo(0.06, 0.125, 1.15, 0.014, 1.0, 1.0, false),
          m.t5RustyIron
        );
        outerGuard.rotation.y = side * Math.PI * 0.5;
        outerGuard.position.y = -0.145;
        g.add(cuff, knuckleBar, outerGuard);
        break;
      }

      case 't5_dex': {
        // Sleek fingerless hunter archery bracer + tight hemp cords + clean wrist band (zero dot on fist!)
        const bracer = castMesh(
          createCurvedPlateGeo(0.06, 0.155, 1.45, 0.014, 1.0, 1.0, false),
          m.t5PatchedHide
        );
        bracer.rotation.y = side * Math.PI * 0.5;
        bracer.position.y = -0.125;
        for (let i = 0; i < 3; i++) {
          const cord = castMesh(new THREE.TorusGeometry(0.059, 0.007, 6, 14), m.t5HempRope);
          cord.rotation.x = Math.PI * 0.5;
          cord.position.y = -0.07 - i * 0.05;
          g.add(cord);
        }
        const wristBand = castMesh(
          new THREE.CylinderGeometry(0.054, 0.052, 0.042, 12),
          m.t5DarkLeather
        );
        wristBand.position.y = -0.215;
        g.add(bracer, wristBand);
        break;
      }

      case 't5_int': {
        const sleeveFlare = castMesh(
          new THREE.CylinderGeometry(0.068, 0.09, 0.125, 16),
          m.t5AshCloth
        );
        sleeveFlare.position.y = -0.07;
        const wristBandage = castMesh(
          new THREE.CylinderGeometry(0.057, 0.053, 0.095, 14),
          m.t5LinenWrap
        );
        wristBandage.position.y = -0.185;
        g.add(sleeveFlare, wristBandage);
        break;
      }

      case 't5_str_dex': {
        const cuff = castMesh(new THREE.CylinderGeometry(0.072, 0.065, 0.06, 14), m.t5DarkLeather);
        cuff.position.y = -0.045;
        const splint = castMesh(
          createCurvedPlateGeo(0.06, 0.185, 1.0, 0.014, 1.0, 1.0, false),
          m.t5RustyIron
        );
        splint.rotation.y = side * Math.PI * 0.5;
        splint.position.y = -0.145;
        for (const sy of [-0.1, -0.185]) {
          const strap = castMesh(new THREE.TorusGeometry(0.061, 0.008, 6, 14), m.t5HempRope);
          strap.rotation.x = Math.PI * 0.5;
          strap.position.y = sy;
          g.add(strap);
        }
        g.add(cuff, splint);
        break;
      }

      case 't5_dex_int': {
        const wristCuff = castMesh(new THREE.CylinderGeometry(0.068, 0.064, 0.062, 14), m.t5AshCloth);
        wristCuff.position.y = -0.18;
        const forearmWrap = castMesh(
          new THREE.CylinderGeometry(0.063, 0.058, 0.13, 14),
          m.t5LinenWrap
        );
        forearmWrap.position.y = -0.095;
        g.add(wristCuff, forearmWrap);
        break;
      }

      case 't5_str_int': {
        const woolCuff = castMesh(new THREE.CylinderGeometry(0.074, 0.068, 0.07, 14), m.t5ChapelWool);
        woolCuff.position.y = -0.05;
        const ironRing = castMesh(new THREE.TorusGeometry(0.064, 0.01, 8, 14), m.t5RustyIron);
        ironRing.rotation.x = Math.PI * 0.5;
        ironRing.position.y = -0.165;
        const backPlate = castMesh(
          createCurvedPlateGeo(0.048, 0.06, 1.35, 0.012, 1.0, 1.08, false),
          m.t5RustyIron
        );
        backPlate.position.set(0, -0.252, 0.008);
        g.add(woolCuff, ironRing, backPlate);
        break;
      }
    }

    return g;
  }

  // =========================================================================
  // 4. BOOTS (shin on leftKnee/rightKnee, foot on leftAnkle/rightAnkle at y = -0.36;
  //    sole bottom stays at y = -0.083 under ankle === -0.443 under knee!)
  // =========================================================================

  private buildBoot(
    id: EquippedArmorVisualId,
    _side: 1 | -1
  ): { shin: THREE.Group; foot: THREE.Group } {
    const shin = new THREE.Group();
    const foot = new THREE.Group();
    const m = this.mats;
    const ANKLE_OFFSET_Y = 0.36;

    switch (id) {
      case 't4_str': {
        const kneeCop = castMesh(new THREE.SphereGeometry(0.066, 12, 8), m.hammeredIron);
        kneeCop.scale.set(0.92, 1.05, 0.72);
        kneeCop.position.set(0, 0.01, 0.052);
        const shinBoot = castMesh(
          new THREE.CylinderGeometry(0.084, 0.07, 0.36, 14),
          m.darkBootsLeather
        );
        shinBoot.position.y = -0.18;
        const bootFoot = castMesh(createSculptedBootVampGeo(0.128, 0.096, 0.244), m.darkBootsLeather);
        bootFoot.position.set(0, -0.395 + ANKLE_OFFSET_Y, 0.048);
        shin.add(kneeCop, shinBoot);
        foot.add(bootFoot);
        break;
      }

      case 't5_str': {
        const shaft = castMesh(new THREE.CylinderGeometry(0.086, 0.076, 0.35, 14), m.t5DarkLeather);
        shaft.position.y = -0.185;
        const topCuff = castMesh(new THREE.CylinderGeometry(0.092, 0.088, 0.06, 14), m.t5WornBurlap);
        topCuff.position.y = -0.04;
        const bootFoot = castMesh(createSculptedBootVampGeo(0.132, 0.096, 0.244), m.t5DarkLeather);
        bootFoot.position.set(0, -0.395 + ANKLE_OFFSET_Y, 0.046);
        const ironToe = castMesh(createSculptedBootVampGeo(0.134, 0.072, 0.105), m.t5RustyIron);
        ironToe.position.set(0, -0.405 + ANKLE_OFFSET_Y, 0.122);
        const ankleStrap = castMesh(new THREE.TorusGeometry(0.078, 0.01, 6, 14), m.t5RustyIron);
        ankleStrap.rotation.x = Math.PI * 0.5;
        ankleStrap.position.y = -0.335;
        shin.add(shaft, topCuff, ankleStrap);
        foot.add(bootFoot, ironToe);
        break;
      }

      case 't5_dex': {
        const shinBase = castMesh(
          new THREE.CylinderGeometry(0.074, 0.06, 0.35, 14),
          m.t5WornBurlap
        );
        shinBase.position.y = -0.185;
        for (let i = 0; i < 4; i++) {
          const rope = castMesh(
            new THREE.TorusGeometry(0.074 - i * 0.003, 0.009, 6, 14),
            m.t5HempRope
          );
          rope.rotation.x = Math.PI * 0.5;
          rope.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.14;
          rope.position.y = -0.075 - i * 0.068;
          shin.add(rope);
        }
        const furAnkle = castMesh(new THREE.TorusGeometry(0.074, 0.016, 8, 14), m.t5FurTrim);
        furAnkle.rotation.x = Math.PI * 0.5;
        furAnkle.position.y = -0.332;
        const moccasin = castMesh(createSculptedBootVampGeo(0.118, 0.082, 0.236), m.t5PatchedHide);
        moccasin.position.set(0, -0.402 + ANKLE_OFFSET_Y, 0.048);
        shin.add(shinBase, furAnkle);
        foot.add(moccasin);
        break;
      }

      case 't5_int': {
        const legWraps = castMesh(new THREE.CylinderGeometry(0.076, 0.064, 0.35, 14), m.t5AshCloth);
        legWraps.position.y = -0.185;
        const rolledGaiter = castMesh(new THREE.TorusGeometry(0.072, 0.018, 8, 14), m.t5WornBurlap);
        rolledGaiter.rotation.x = Math.PI * 0.5;
        rolledGaiter.position.y = -0.34;
        const slipper = castMesh(createSculptedBootVampGeo(0.114, 0.074, 0.23), m.t5DarkLeather);
        slipper.position.set(0, -0.406 + ANKLE_OFFSET_Y, 0.045);
        shin.add(legWraps, rolledGaiter);
        foot.add(slipper);
        break;
      }

      case 't5_str_dex': {
        const shaft = castMesh(new THREE.CylinderGeometry(0.082, 0.07, 0.35, 14), m.t5DarkLeather);
        shaft.position.y = -0.185;
        const shinGreave = castMesh(
          createCurvedPlateGeo(0.08, 0.24, 1.35, 0.016, 1.0, 1.0, false),
          m.t5RustyIron
        );
        shinGreave.position.y = -0.175;
        for (const sy of [-0.1, -0.25]) {
          const strap = castMesh(new THREE.TorusGeometry(0.08, 0.009, 6, 14), m.t5HempRope);
          strap.rotation.x = Math.PI * 0.5;
          strap.position.y = sy;
          shin.add(strap);
        }
        const bootFoot = castMesh(createSculptedBootVampGeo(0.124, 0.092, 0.24), m.t5DarkLeather);
        bootFoot.position.set(0, -0.397 + ANKLE_OFFSET_Y, 0.048);
        shin.add(shaft, shinGreave);
        foot.add(bootFoot);
        break;
      }

      case 't5_dex_int': {
        const puttees = castMesh(new THREE.CylinderGeometry(0.074, 0.06, 0.34, 14), m.t5LinenWrap);
        puttees.position.y = -0.18;
        const kneeTie = castMesh(new THREE.TorusGeometry(0.076, 0.008, 6, 14), m.t5HempRope);
        kneeTie.rotation.x = Math.PI * 0.5;
        kneeTie.position.y = -0.05;
        const sandalSole = castMesh(createSculptedBootVampGeo(0.118, 0.036, 0.236), m.t5DarkLeather);
        sandalSole.position.set(0, -0.425 + ANKLE_OFFSET_Y, 0.046);
        const footInstep = castMesh(createSculptedBootVampGeo(0.104, 0.05, 0.195), m.t5LinenWrap);
        footInstep.position.set(0, -0.392 + ANKLE_OFFSET_Y, 0.035);
        const toeStrap = castMesh(new THREE.BoxGeometry(0.11, 0.016, 0.03), m.t5DarkLeather);
        toeStrap.position.set(0, -0.398 + ANKLE_OFFSET_Y, 0.11);
        const ankleStrap = castMesh(new THREE.TorusGeometry(0.068, 0.008, 6, 14), m.t5HempRope);
        ankleStrap.rotation.x = Math.PI * 0.5;
        ankleStrap.position.y = -0.352;
        shin.add(puttees, kneeTie, ankleStrap);
        foot.add(sandalSole, footInstep, toeStrap);
        break;
      }

      case 't5_str_int': {
        const woolShaft = castMesh(
          new THREE.CylinderGeometry(0.082, 0.072, 0.35, 14),
          m.t5ChapelWool
        );
        woolShaft.position.y = -0.185;
        const ironCollar = castMesh(
          new THREE.CylinderGeometry(0.086, 0.084, 0.05, 14),
          m.t5RustyIron
        );
        ironCollar.position.y = -0.315;
        const bootFoot = castMesh(createSculptedBootVampGeo(0.126, 0.09, 0.238), m.t5ChapelWool);
        bootFoot.position.set(0, -0.398 + ANKLE_OFFSET_Y, 0.046);
        const ironVamp = castMesh(createSculptedBootVampGeo(0.13, 0.058, 0.128), m.t5RustyIron);
        ironVamp.position.set(0, -0.412 + ANKLE_OFFSET_Y, 0.102);
        shin.add(woolShaft, ironCollar);
        foot.add(bootFoot, ironVamp);
        break;
      }
    }

    return { shin, foot };
  }
}
