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
// VALHEIM-POLY SCULPTED PROCEDURAL GEOMETRY BUILDERS
// =========================================================================

/**
 * Smooth anatomical contoured torso via LatheGeometry + oval chest/waist scaling.
 * Replaces rigid low-segment cylinders with a natural sculpted tunic/brigandine body.
 */
function createContouredTorsoGeo(
  rShoulder: number,
  rChest: number,
  rWaist: number,
  rHip: number,
  height: number,
  scaleX = 1.08,
  scaleZ = 0.84,
  radialSegs = 16
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rHip * 0.98, -0.028),
    new THREE.Vector2(rHip, height * 0.08),
    new THREE.Vector2(rWaist, height * 0.32),
    new THREE.Vector2((rWaist + rChest) * 0.52, height * 0.56),
    new THREE.Vector2(rChest, height * 0.78),
    new THREE.Vector2(rShoulder, height * 0.95),
    new THREE.Vector2(rShoulder * 0.76, height),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * scaleX;
    const y = pos.getY(i);
    const z = pos.getZ(i) * scaleZ;
    // Slight organic chest fullness on front (+Z)
    const ny = y / Math.max(0.01, height);
    const chestBump = z > 0 ? Math.sin(ny * Math.PI) * 0.012 : 0;
    pos.setXYZ(i, x, y, z + chestBump);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted pleated cloth/leather skirt with sinusoidal vertical drapery folds & gentle hem wave.
 * Immediately makes mage robes, monk tunics, and wool surcoats read as soft flowing cloth!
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
    // t = 0 at top (waist), 1 at bottom hem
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
 * Softly contoured, undulating draped cloth shoulder mantle/shawl (replaces stiff cone!).
 */
function createDrapedMantleGeo(
  rNeck: number,
  rOuter: number,
  drop: number,
  waves = 7,
  waveAmp = 0.016,
  radialSegs = 22
): THREE.BufferGeometry {
  const rings = 6;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    // Convex drape curve: gently slopes over shoulders, then hangs downward
    const r = rNeck + (rOuter - rNeck) * Math.pow(t, 0.78);
    const y = -drop * Math.pow(t, 1.45);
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
    // Slight oval fit to shoulders (wider X, snugger Z) + gentle scalloped hem
    pos.setXYZ(i, nx * 1.12, y + Math.cos(angle * waves) * 0.014 * t, nz * 0.88);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved torso-hugging iron breastplate / backplate (replaces flat boxy slabs!).
 * Built as a thickened curved shell segment centered on +Z (front) or -Z (back).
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
      // Subtle anatomical taper (wider at chest top, narrower at waist bottom)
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

  // Outer surface
  for (let iy = 0; iy < hSegs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = outBase + iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  // Inner surface (reversed winding)
  for (let iy = 0; iy < hSegs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = inBase + iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }
  // Beveled top & bottom edges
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
  // Side edges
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
 * Smooth organic sculpted OPEN-FRONT cloth hood wrapping the cranium, cheeks & nape
 * with a clean open face arch (zero ski-mask occlusion!) and soft draped rear hood tail.
 */
function createSculptedHoodGeo(radius = 0.195): THREE.BufferGeometry {
  const segU = 18;
  const segV = 12;
  const geo = new THREE.SphereGeometry(radius, segU, segV);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Soft peaked rear hood tail draping gently behind the crown
    if (z < -radius * 0.12 && y > -radius * 0.25) {
      const backWeight = Math.min(1, (-z - radius * 0.12) / (radius * 0.88));
      const topWeight = Math.max(0, 1 - Math.abs(y - radius * 0.32) / (radius * 0.78));
      z -= backWeight * topWeight * 0.12;
      y -= backWeight * topWeight * 0.032;
    }

    // Soft drapery pleats around lower rim
    if (y < 0) {
      const t = Math.min(1, -y / radius);
      const a = Math.atan2(x, z);
      const fold = Math.sin(a * 7) * 0.014 * t;
      x *= 1 + t * 0.14;
      z *= 1 + t * 0.08;
      x += Math.sin(a) * fold;
      z += Math.cos(a) * fold;
    }

    // Slight forward brow overhang at top-front of hood
    if (z > radius * 0.4 && y > radius * 0.3) {
      z += 0.025;
    }

    pos.setXYZ(i, x, y, z);
  }

  // Carve a clean arched face opening on +Z so eyes, nose & mouth are 100% clearly visible!
  const idxAttr = geo.index;
  if (idxAttr) {
    const kept: number[] = [];
    for (let i = 0; i < idxAttr.count; i += 3) {
      const a = idxAttr.getX(i);
      const b = idxAttr.getX(i + 1);
      const c = idxAttr.getX(i + 2);
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;

      // Drop triangles inside the front oval face arch (z > 0.06, |x| < 0.135, y in [-0.14, 0.075])
      const inFaceWindow =
        cz > radius * 0.3 &&
        (cx / (radius * 0.72)) ** 2 + ((cy + radius * 0.16) / (radius * 0.62)) ** 2 < 1.0;
      if (!inFaceWindow) {
        kept.push(a, b, c);
      }
    }
    geo.setIndex(kept);
  }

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

    const tz = (z + hl) / length; // 0 = heel, 1 = toe
    const ty = (y + hh) / height; // 0 = sole bottom, 1 = top of instep

    // Keep sole bottom flat (ty === 0), round top & taper toe naturally!
    const toeTaperX = tz > 0.58 ? 1 - Math.pow((tz - 0.58) / 0.42, 1.6) * 0.34 : 1;
    const topRoundX = 1 - Math.pow(ty, 2) * 0.18;
    x *= toeTaperX * topRoundX;

    if (ty > 0.15) {
      // Slope down gently toward toe & round side edges
      const toeSlope = tz > 0.45 ? Math.pow((tz - 0.45) / 0.55, 1.4) * height * 0.38 : 0;
      const sideRound = Math.pow(Math.abs(x) / Math.max(0.01, hw), 2) * height * 0.14;
      y = Math.max(-hh + 0.012, y - toeSlope * ty - sideRound * ty);
    }

    // Slight heel rounding at back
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
 * Belt is intentionally invisible on the 3D paperdoll.
 * Uses Valheim-grade sculpted geometry + 128x128 smooth painterly materials across all 6 T5 sets + T4 STR.
 */
export class HeroArmorRigSet {
  private readonly helmGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly chestUpperGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly chestLowerGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly leftGloveGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly rightGloveGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly leftBootGroups = new Map<EquippedArmorVisualId, THREE.Group>();
  private readonly rightBootGroups = new Map<EquippedArmorVisualId, THREE.Group>();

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
      leftBoot.visible = false;
      anchors.leftKnee.add(leftBoot);
      this.leftBootGroups.set(id, leftBoot);

      const rightBoot = this.buildBoot(id, -1);
      rightBoot.visible = false;
      anchors.rightKnee.add(rightBoot);
      this.rightBootGroups.set(id, rightBoot);
    }
  }

  public sync(sel: HeroArmorSlotSelection): void {
    for (const id of ALL_EQUIPPED_ARMOR_VISUAL_IDS) {
      this.helmGroups.get(id)!.visible = sel.helm === id;
      this.chestUpperGroups.get(id)!.visible = sel.chest === id;
      this.chestLowerGroups.get(id)!.visible = sel.chest === id;
      this.leftGloveGroups.get(id)!.visible = sel.gloves === id;
      this.rightGloveGroups.get(id)!.visible = sel.gloves === id;
      this.leftBootGroups.get(id)!.visible = sel.boots === id;
      this.rightBootGroups.get(id)!.visible = sel.boots === id;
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

  // =========================================================================
  // 1. HELMS (mounted on headPivot)
  // =========================================================================

  private buildHelm(id: EquippedArmorVisualId): THREE.Group {
    const g = new THREE.Group();
    const m = this.mats;

    switch (id) {
      case 't4_str': {
        // Reserved STR Tier 4: Sculpted domed garrison helmet with pointed finial + bronze brow/nasal guard
        const domePts = [
          new THREE.Vector2(0.186, 0.145),
          new THREE.Vector2(0.182, 0.215),
          new THREE.Vector2(0.168, 0.285),
          new THREE.Vector2(0.124, 0.345),
          new THREE.Vector2(0.055, 0.392),
          new THREE.Vector2(0.0, 0.422),
        ];
        const dome = castMesh(new THREE.LatheGeometry(domePts, 16), m.hammeredIron);
        const browTrim = castMesh(
          new THREE.TorusGeometry(0.183, 0.016, 8, 18),
          m.agedBronze
        );
        browTrim.rotation.x = Math.PI * 0.5;
        browTrim.position.y = 0.175;
        const nasal = castMesh(new THREE.BoxGeometry(0.03, 0.135, 0.034), m.agedBronze);
        nasal.position.set(0, 0.175, 0.178);
        g.add(dome, browTrim, nasal);
        break;
      }

      case 't5_str': {
        // Помятый железный колпак (sculpted shallow kettle-cap + rolled iron rim + curved leather ear/nape flaps)
        const kettlePts = [
          new THREE.Vector2(0.192, 0.195),
          new THREE.Vector2(0.18, 0.222),
          new THREE.Vector2(0.172, 0.278),
          new THREE.Vector2(0.142, 0.332),
          new THREE.Vector2(0.085, 0.362),
          new THREE.Vector2(0.0, 0.372),
        ];
        const dome = castMesh(new THREE.LatheGeometry(kettlePts, 16), m.t5RustyIron);
        const rimTorus = castMesh(new THREE.TorusGeometry(0.182, 0.014, 8, 18), m.t5RustyIron);
        rimTorus.rotation.x = Math.PI * 0.5;
        rimTorus.position.y = 0.212;

        // Small hammered repair patch on crown
        const patch = castMesh(
          new THREE.CylinderGeometry(0.052, 0.056, 0.014, 8),
          m.t5RustyIron
        );
        patch.position.set(0.048, 0.352, 0.022);
        patch.rotation.set(0.22, 0.2, -0.32);

        // Curved dark-leather ear & nape flaps
        for (const side of [-1, 1] as const) {
          const flap = castMesh(
            createCurvedPlateGeo(0.168, 0.115, 0.65, 0.022, 1.0, 1.0, false),
            m.t5DarkLeather
          );
          flap.rotation.y = side * Math.PI * 0.52;
          flap.position.set(0, 0.152, -0.01);
          g.add(flap);
        }
        const nape = castMesh(
          createCurvedPlateGeo(0.168, 0.105, 1.25, 0.022, 1.0, 1.0, true),
          m.t5DarkLeather
        );
        nape.position.set(0, 0.155, -0.005);

        g.add(dome, rimTorus, patch, nape);
        break;
      }

      case 't5_dex': {
        // Потёртый кожаный чепец (sculpted fitted hunter leather cap + soft fur-trimmed brow cuff + side lacing)
        const capPts = [
          new THREE.Vector2(0.168, 0.175),
          new THREE.Vector2(0.174, 0.245),
          new THREE.Vector2(0.155, 0.312),
          new THREE.Vector2(0.102, 0.356),
          new THREE.Vector2(0.0, 0.372),
        ];
        const cap = castMesh(new THREE.LatheGeometry(capPts, 16), m.t5PatchedHide);
        cap.scale.set(0.98, 1.0, 1.06);
        cap.position.z = -0.008;

        // Soft weathered fur brow cuff curving across forehead
        const furBrow = castMesh(
          new THREE.TorusGeometry(0.166, 0.028, 8, 16, Math.PI * 1.15),
          m.t5FurTrim
        );
        furBrow.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.075);
        furBrow.position.set(0, 0.245, 0.012);

        // Curved ear-flaps & braided hemp chin ties
        for (const side of [-1, 1] as const) {
          const earFlap = castMesh(
            createCurvedPlateGeo(0.162, 0.12, 0.62, 0.02, 0.98, 1.04, false),
            m.t5PatchedHide
          );
          earFlap.rotation.y = side * Math.PI * 0.52;
          earFlap.position.set(0, 0.145, -0.012);

          const tie = castMesh(new THREE.CylinderGeometry(0.01, 0.008, 0.095, 6), m.t5HempRope);
          tie.position.set(side * 0.154, 0.068, 0.01);
          tie.rotation.z = side * 0.16;
          g.add(earFlap, tie);
        }
        const nape = castMesh(
          createCurvedPlateGeo(0.164, 0.125, 1.25, 0.02, 0.98, 1.04, true),
          m.t5PatchedHide
        );
        nape.position.set(0, 0.145, -0.01);

        g.add(cap, furBrow, nape);
        break;
      }

      case 't5_int': {
        // Драный суконный капюшон (true sculpted draped cloth cowl wrapping head + soft neck scarf!)
        const hood = castMesh(createSculptedHoodGeo(0.194), m.t5AshCloth);
        hood.position.set(0, 0.205, -0.018);

        // Soft folded neck scarf ring bridging hood to shoulder mantle
        const scarf = castMesh(new THREE.TorusGeometry(0.145, 0.044, 10, 18), m.t5WornBurlap);
        scarf.rotation.x = Math.PI * 0.5;
        scarf.position.set(0, 0.045, -0.006);

        g.add(hood, scarf);
        break;
      }

      case 't5_str_dex': {
        // Кожаная шапка с железным ободом (rounded leather skullcap + curved iron brow band + crossed iron arches + finial)
        const capPts = [
          new THREE.Vector2(0.174, 0.195),
          new THREE.Vector2(0.172, 0.265),
          new THREE.Vector2(0.148, 0.325),
          new THREE.Vector2(0.095, 0.362),
          new THREE.Vector2(0.0, 0.378),
        ];
        const cap = castMesh(new THREE.LatheGeometry(capPts, 16), m.t5DarkLeather);
        const browBand = castMesh(
          new THREE.CylinderGeometry(0.178, 0.182, 0.046, 16),
          m.t5RustyIron
        );
        browBand.position.y = 0.225;

        // Smooth curved iron spangenhelm arches hugging the dome
        const archFB = castMesh(
          new THREE.TorusGeometry(0.168, 0.015, 8, 16, Math.PI),
          m.t5RustyIron
        );
        archFB.rotation.y = Math.PI * 0.5;
        archFB.position.y = 0.215;

        const archLR = castMesh(
          new THREE.TorusGeometry(0.168, 0.015, 8, 16, Math.PI),
          m.t5RustyIron
        );
        archLR.position.y = 0.215;

        const finial = castMesh(new THREE.SphereGeometry(0.032, 10, 8), m.t5RustyIron);
        finial.position.y = 0.382;

        // Curved leather cheek guards
        for (const side of [-1, 1] as const) {
          const cheek = castMesh(
            createCurvedPlateGeo(0.168, 0.11, 0.55, 0.02, 1.0, 1.0, false),
            m.t5DarkLeather
          );
          cheek.rotation.y = side * Math.PI * 0.48;
          cheek.position.set(0, 0.155, 0);
          g.add(cheek);
        }

        g.add(cap, browBand, archFB, archLR, finial);
        break;
      }

      case 't5_dex_int': {
        // Выцветший капюшон с повязкой (snug wool skull-wrap + pleated ash brow-band + twin flowing back ribbons + draped cowl)
        const wrapPts = [
          new THREE.Vector2(0.164, 0.19),
          new THREE.Vector2(0.168, 0.255),
          new THREE.Vector2(0.148, 0.315),
          new THREE.Vector2(0.095, 0.354),
          new THREE.Vector2(0.0, 0.368),
        ];
        const skullWrap = castMesh(new THREE.LatheGeometry(wrapPts, 16), m.t5ChapelWool);

        const browBand = castMesh(
          new THREE.TorusGeometry(0.164, 0.03, 10, 18),
          m.t5AshCloth
        );
        browBand.rotation.x = Math.PI * 0.5;
        browBand.position.set(0, 0.246, -0.004);
        browBand.scale.set(1.0, 1.03, 0.92);

        const knot = castMesh(new THREE.SphereGeometry(0.028, 8, 6), m.t5HempRope);
        knot.position.set(0, 0.246, -0.175);

        // Twin draped ribbons flowing gently down the back
        for (const side of [-1, 1] as const) {
          const rib = castMesh(new THREE.BoxGeometry(0.034, 0.185, 0.012), m.t5AshCloth);
          rib.position.set(side * 0.03, 0.155, -0.176);
          rib.rotation.set(0.16, 0, side * 0.15);
          g.add(rib);
        }

        // Sculpted soft neck cowl flush with tunic collar on both Wanderer & Leva Jr
        const cowl = castMesh(new THREE.TorusGeometry(0.142, 0.048, 10, 18), m.t5AshCloth);
        cowl.rotation.x = Math.PI * 0.5;
        cowl.position.set(0, 0.032, -0.008);
        cowl.scale.set(1.04, 1.04, 1.15);

        g.add(skullWrap, browBand, knot, cowl);
        break;
      }

      case 't5_str_int': {
        // Суконный чепец с железным обручем (sculpted dark wool coif + curved hammered iron circlet + forehead keystone)
        const coif = castMesh(createSculptedHoodGeo(0.186), m.t5ChapelWool);
        coif.position.set(0, 0.2, -0.014);
        coif.scale.set(0.96, 0.96, 0.92);

        const circlet = castMesh(new THREE.TorusGeometry(0.176, 0.018, 10, 18), m.t5RustyIron);
        circlet.rotation.x = Math.PI * 0.5;
        circlet.position.set(0, 0.256, -0.006);
        circlet.scale.set(1.0, 1.04, 1.15);

        const keystone = castMesh(
          createCurvedPlateGeo(0.182, 0.075, 0.34, 0.018, 1.0, 1.04, false),
          m.t5RustyIron
        );
        keystone.position.set(0, 0.258, -0.002);

        g.add(coif, circlet, keystone);
        break;
      }
    }

    return g;
  }

  // =========================================================================
  // 2. CHESTS (upper on spine, lower skirt/hem on pelvis — NO belt slot mesh!)
  // =========================================================================

  private buildChest(id: EquippedArmorVisualId): { upper: THREE.Group; lower: THREE.Group } {
    const upper = new THREE.Group();
    const lower = new THREE.Group();
    const m = this.mats;

    switch (id) {
      case 't4_str': {
        // Reserved STR Tier 4: Contoured diamond-tufted quilted gambeson + forged steel gorget + layered bronze-trimmed pauldrons
        const torso = castMesh(
          createContouredTorsoGeo(0.248, 0.258, 0.214, 0.222, 0.44, 1.08, 0.84, 16),
          m.quiltedLeather
        );
        const gorget = castMesh(
          createDrapedMantleGeo(0.145, 0.255, 0.115, 1, 0, 16),
          m.hammeredIron
        );
        gorget.position.y = 0.455;
        const gorgetRim = castMesh(new THREE.TorusGeometry(0.245, 0.014, 8, 18), m.agedBronze);
        gorgetRim.rotation.x = Math.PI * 0.5;
        gorgetRim.scale.set(1.1, 0.86, 1);
        gorgetRim.position.y = 0.352;

        // Diagonal leather chest bandolier (flush contoured curve)
        const strap = castMesh(
          createCurvedPlateGeo(0.246, 0.42, 0.22, 0.022, 1.09, 0.86, false),
          m.darkBootsLeather
        );
        strap.position.set(0, 0.22, 0);
        strap.rotation.z = 0.42;

        upper.add(torso, gorget, gorgetRim, strap);
        for (const side of [-1, 1] as const) {
          const pGroup = new THREE.Group();
          pGroup.position.set(side * 0.285, 0.405, 0);
          pGroup.rotation.z = -side * 0.32;
          const dome = castMesh(
            new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
            m.hammeredIron
          );
          dome.scale.set(1.05, 0.88, 1.12);
          const rim = castMesh(new THREE.TorusGeometry(0.132, 0.016, 8, 14), m.agedBronze);
          rim.rotation.x = Math.PI * 0.5;
          rim.scale.set(1.05, 1.12, 1);
          rim.position.y = -0.012;
          pGroup.add(dome, rim);
          upper.add(pGroup);
        }

        const skirt = castMesh(
          createPleatedSkirtGeo(0.214, 0.268, 0.28, 8, 0.014, 1.08, 0.86, 20, 6),
          m.quiltedLeather
        );
        skirt.position.y = -0.05;
        lower.add(skirt);
        break;
      }

      case 't5_str': {
        // Клёпаный жилет ополченца: contoured burlap jerkin + curved hammered iron front/back plates + leather straps (NO pauldrons!)
        const jerkin = castMesh(
          createContouredTorsoGeo(0.242, 0.252, 0.212, 0.218, 0.44, 1.08, 0.84, 16),
          m.t5WornBurlap
        );

        // Curved torso-hugging hammered rusty iron chest & belly plates
        const upperFrontPlate = castMesh(
          createCurvedPlateGeo(0.264, 0.165, 1.38, 0.026, 1.09, 0.86, false),
          m.t5RustyIron
        );
        upperFrontPlate.position.y = 0.325;

        const lowerFrontPlate = castMesh(
          createCurvedPlateGeo(0.248, 0.135, 1.24, 0.024, 1.08, 0.86, false),
          m.t5RustyIron
        );
        lowerFrontPlate.position.y = 0.155;

        const backPlate = castMesh(
          createCurvedPlateGeo(0.258, 0.26, 1.3, 0.024, 1.08, 0.86, true),
          m.t5RustyIron
        );
        backPlate.position.y = 0.255;

        // Curved dark-leather shoulder straps holding the plates
        for (const side of [-1, 1] as const) {
          const sStrap = castMesh(
            new THREE.TorusGeometry(0.165, 0.02, 8, 12, Math.PI),
            m.t5DarkLeather
          );
          sStrap.rotation.y = Math.PI * 0.5;
          sStrap.position.set(side * 0.14, 0.28, 0);
          sStrap.scale.set(1.15, 0.96, 1.2);
          upper.add(sStrap);
        }

        const collar = castMesh(new THREE.TorusGeometry(0.152, 0.028, 8, 16), m.t5DarkLeather);
        collar.rotation.x = Math.PI * 0.5;
        collar.position.y = 0.435;

        upper.add(jerkin, upperFrontPlate, lowerFrontPlate, backPlate, collar);

        // Pleated burlap skirt + curved iron front tasset plates
        const skirt = castMesh(
          createPleatedSkirtGeo(0.214, 0.258, 0.24, 8, 0.015, 1.07, 0.86, 20, 6),
          m.t5WornBurlap
        );
        skirt.position.y = -0.03;
        for (const side of [-1, 1] as const) {
          const tasset = castMesh(
            createCurvedPlateGeo(0.256, 0.145, 0.52, 0.022, 1.07, 0.86, false),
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
        // Латаная куртка охотника: contoured sleeveless patched leather vest + weathered fur collar + hemp chest lacing
        const vest = castMesh(
          createContouredTorsoGeo(0.236, 0.246, 0.202, 0.212, 0.435, 1.06, 0.82, 16),
          m.t5PatchedHide
        );

        // Subtle weathered fur-trimmed hunter collar
        const furCollar = castMesh(new THREE.TorusGeometry(0.168, 0.036, 10, 18), m.t5FurTrim);
        furCollar.rotation.x = Math.PI * 0.5;
        furCollar.scale.set(1.08, 0.92, 1.0);
        furCollar.position.set(0, 0.425, 0.005);

        // Crossed hemp chest-lacing on front
        for (let i = 0; i < 3; i++) {
          const lace = castMesh(
            new THREE.CylinderGeometry(0.008, 0.008, 0.095, 6),
            m.t5HempRope
          );
          lace.rotation.z = Math.PI * 0.5;
          lace.position.set(0, 0.34 - i * 0.062, 0.204 - i * 0.008);
          upper.add(lace);
        }

        // Braided hemp waist cord (integral to vest)
        const waistCord = castMesh(new THREE.TorusGeometry(0.208, 0.018, 8, 18), m.t5HempRope);
        waistCord.rotation.x = Math.PI * 0.5;
        waistCord.scale.set(1.06, 0.85, 1);
        waistCord.position.y = 0.04;

        upper.add(vest, furCollar, waistCord);

        // Soft flared patched leather hunting skirt
        const skirt = castMesh(
          createPleatedSkirtGeo(0.21, 0.248, 0.22, 6, 0.016, 1.06, 0.85, 18, 6),
          m.t5PatchedHide
        );
        skirt.position.y = -0.02;
        lower.add(skirt);
        break;
      }

      case 't5_int': {
        // Поношенная ряса из дерюги: contoured cloth robe + soft rippled draped mantle + deeply pleated flowing skirt + braided hemp cord
        const robeBody = castMesh(
          createContouredTorsoGeo(0.242, 0.25, 0.216, 0.224, 0.445, 1.07, 0.85, 16),
          m.t5WornBurlap
        );

        // Softly contoured undulating cloth shoulder mantle/shawl (TRUE flowing cloth!)
        const mantle = castMesh(
          createDrapedMantleGeo(0.145, 0.31, 0.165, 8, 0.016, 22),
          m.t5AshCloth
        );
        mantle.position.y = 0.455;

        // Draped front & back scholar stole strips curving softly along torso
        const frontStole = castMesh(
          createCurvedPlateGeo(0.246, 0.41, 0.42, 0.014, 1.07, 0.86, false),
          m.t5AshCloth
        );
        frontStole.position.y = 0.215;

        const backStole = castMesh(
          createCurvedPlateGeo(0.246, 0.38, 0.46, 0.014, 1.07, 0.86, true),
          m.t5AshCloth
        );
        backStole.position.y = 0.22;

        // Braided hemp cord tied around waist
        const hempCord = castMesh(new THREE.TorusGeometry(0.218, 0.02, 8, 20), m.t5HempRope);
        hempCord.rotation.x = Math.PI * 0.5;
        hempCord.scale.set(1.07, 0.86, 1);
        hempCord.position.y = 0.035;

        upper.add(robeBody, mantle, frontStole, backStole, hempCord);

        // Deeply pleated flowing robe skirt (24 segs, 8 organic vertical cloth folds!)
        const robeSkirt = castMesh(
          createPleatedSkirtGeo(0.22, 0.31, 0.38, 8, 0.028, 1.07, 0.88, 24, 8),
          m.t5WornBurlap
        );
        robeSkirt.position.y = -0.1;

        const lowerStole = castMesh(
          createCurvedPlateGeo(0.252, 0.34, 0.4, 0.014, 1.07, 0.88, false),
          m.t5AshCloth
        );
        lowerStole.position.y = -0.105;
        lowerStole.rotation.x = -0.11;

        const tassel = castMesh(new THREE.CylinderGeometry(0.014, 0.018, 0.24, 8), m.t5HempRope);
        tassel.position.set(0.095, -0.08, 0.212);
        tassel.rotation.z = -0.12;

        lower.add(robeSkirt, lowerStole, tassel);
        break;
      }

      case 't5_str_dex': {
        // Стёганый камзол с чешуёй: contoured ROUNDED-SCALE brigandine gambeson (ZERO bricks!) + fur collar + layered leather shoulder guards
        const gambeson = castMesh(
          createContouredTorsoGeo(0.245, 0.256, 0.212, 0.22, 0.44, 1.08, 0.84, 16),
          m.t5DullScale
        );

        // Weathered fur-lined scout collar
        const collar = castMesh(new THREE.TorusGeometry(0.166, 0.032, 10, 18), m.t5FurTrim);
        collar.rotation.x = Math.PI * 0.5;
        collar.scale.set(1.08, 0.9, 1);
        collar.position.y = 0.43;

        // Low-profile contoured dark-leather shoulder caps (distinct from T4 bulky steel pauldrons)
        for (const side of [-1, 1] as const) {
          const cap = castMesh(
            new THREE.SphereGeometry(0.105, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
            m.t5DarkLeather
          );
          cap.position.set(side * 0.255, 0.41, 0);
          cap.rotation.z = -side * 0.35;
          cap.scale.set(1.05, 0.72, 1.12);
          upper.add(cap);
        }

        // Dark leather waist cinch band
        const cinch = castMesh(new THREE.TorusGeometry(0.214, 0.018, 8, 18), m.t5DarkLeather);
        cinch.rotation.x = Math.PI * 0.5;
        cinch.scale.set(1.08, 0.85, 1);
        cinch.position.y = 0.04;

        upper.add(gambeson, collar, cinch);

        // Flared rounded-scale guard skirt
        const guardSkirt = castMesh(
          createPleatedSkirtGeo(0.216, 0.264, 0.25, 8, 0.015, 1.08, 0.86, 20, 6),
          m.t5DullScale
        );
        guardSkirt.position.y = -0.035;
        lower.add(guardSkirt);
        break;
      }

      case 't5_dex_int': {
        // Латаная туника скитальца: contoured draped cloth monk tunic + asymmetric diagonal lapel + single left curved leather shoulder guard + pleated martial loin-panels
        const tunic = castMesh(
          createContouredTorsoGeo(0.238, 0.248, 0.206, 0.216, 0.44, 1.07, 0.83, 16),
          m.t5AshCloth
        );

        // Diagonal overlapping cloth wrap lapel across chest
        const lapel = castMesh(
          createCurvedPlateGeo(0.244, 0.42, 0.3, 0.016, 1.07, 0.84, false),
          m.t5WornBurlap
        );
        lapel.position.set(0.01, 0.23, 0);
        lapel.rotation.z = -0.4;

        // Asymmetric sculpted curved leather shoulder pad on LEFT shoulder only!
        const leftPad = castMesh(
          new THREE.SphereGeometry(0.112, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
          m.t5PatchedHide
        );
        leftPad.position.set(0.252, 0.405, 0);
        leftPad.rotation.z = -0.38;
        leftPad.scale.set(1.05, 0.78, 1.14);

        // Wide wrapped braided cloth/hemp waist sash
        const sash = castMesh(
          new THREE.CylinderGeometry(0.218, 0.224, 0.092, 16),
          m.t5HempRope
        );
        sash.position.y = 0.048;
        sash.scale.set(1.07, 1, 0.86);

        upper.add(tunic, lapel, leftPad, sash);

        // Soft pleated martial front & back loin-panels (open sides for leg agility!)
        const hipWrap = castMesh(
          createPleatedSkirtGeo(0.212, 0.235, 0.15, 6, 0.014, 1.06, 0.85, 18, 4),
          m.t5AshCloth
        );
        hipWrap.position.y = 0.005;

        const frontPanel = castMesh(
          createCurvedPlateGeo(0.228, 0.31, 0.82, 0.016, 1.06, 0.86, false),
          m.t5AshCloth
        );
        frontPanel.position.y = -0.105;
        frontPanel.rotation.x = -0.06;

        const backPanel = castMesh(
          createCurvedPlateGeo(0.228, 0.31, 0.86, 0.016, 1.06, 0.86, true),
          m.t5AshCloth
        );
        backPanel.position.y = -0.105;
        backPanel.rotation.x = 0.06;

        lower.add(hipWrap, frontPanel, backPanel);
        break;
      }

      case 't5_str_int': {
        // Суконный кафтан с ржавой пластиной: contoured dark wool chapel surcoat + curved hammered iron heart-plate + pleated wool skirt
        const surcoat = castMesh(
          createContouredTorsoGeo(0.244, 0.254, 0.214, 0.222, 0.445, 1.08, 0.84, 16),
          m.t5ChapelWool
        );

        // Curved torso-hugging riveted dull-iron heart-plate + burlap center strip
        const heartPlate = castMesh(
          createCurvedPlateGeo(0.254, 0.245, 1.12, 0.024, 1.08, 0.85, false),
          m.t5RustyIron
        );
        heartPlate.position.y = 0.275;

        const centerTrim = castMesh(
          createCurvedPlateGeo(0.262, 0.245, 0.18, 0.012, 1.08, 0.85, false),
          m.t5WornBurlap
        );
        centerTrim.position.y = 0.275;

        const backPlate = castMesh(
          createCurvedPlateGeo(0.252, 0.22, 0.92, 0.022, 1.08, 0.85, true),
          m.t5RustyIron
        );
        backPlate.position.y = 0.275;

        // Curved iron collar gorget
        const collar = castMesh(
          createDrapedMantleGeo(0.145, 0.23, 0.085, 1, 0, 16),
          m.t5RustyIron
        );
        collar.position.y = 0.455;

        upper.add(surcoat, heartPlate, centerTrim, backPlate, collar);

        // Deeply pleated dark wool chapel surcoat skirt with dull-iron border
        const coatSkirt = castMesh(
          createPleatedSkirtGeo(0.218, 0.292, 0.33, 8, 0.024, 1.07, 0.87, 22, 8),
          m.t5ChapelWool
        );
        coatSkirt.position.y = -0.078;

        const hemTrim = castMesh(
          new THREE.TorusGeometry(0.285, 0.014, 8, 22),
          m.t5RustyIron
        );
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
  // 3. GLOVES (mounted on leftElbow / rightElbow)
  // =========================================================================

  private buildGlove(id: EquippedArmorVisualId, side: 1 | -1): THREE.Group {
    const g = new THREE.Group();
    const m = this.mats;

    switch (id) {
      case 't4_str': {
        const cuff = castMesh(new THREE.CylinderGeometry(0.075, 0.068, 0.058, 12), m.hammeredIron);
        cuff.position.y = -0.045;
        const bronzeBand = castMesh(new THREE.TorusGeometry(0.072, 0.008, 6, 12), m.agedBronze);
        bronzeBand.rotation.x = Math.PI * 0.5;
        bronzeBand.position.y = -0.022;
        const handWrap = castMesh(new THREE.SphereGeometry(0.058, 10, 8), m.darkBootsLeather);
        handWrap.scale.set(0.88, 0.96, 0.98);
        handWrap.position.set(0, -0.258, 0.01);
        g.add(cuff, bronzeBand, handWrap);
        break;
      }

      case 't5_str': {
        const cuff = castMesh(new THREE.CylinderGeometry(0.078, 0.066, 0.088, 12), m.t5DarkLeather);
        cuff.position.y = -0.068;
        const mitt = castMesh(new THREE.SphereGeometry(0.06, 10, 8), m.t5WornBurlap);
        mitt.scale.set(0.9, 1.0, 1.02);
        mitt.position.set(0, -0.258, 0.012);
        const knuckleBar = castMesh(
          createCurvedPlateGeo(0.056, 0.036, 1.6, 0.014, 1.0, 1.05, false),
          m.t5RustyIron
        );
        knuckleBar.position.set(0, -0.255, 0.012);
        const outerGuard = castMesh(
          createCurvedPlateGeo(0.062, 0.125, 1.15, 0.016, 1.0, 1.0, false),
          m.t5RustyIron
        );
        outerGuard.rotation.y = side * Math.PI * 0.5;
        outerGuard.position.y = -0.145;
        g.add(cuff, mitt, knuckleBar, outerGuard);
        break;
      }

      case 't5_dex': {
        const bracer = castMesh(
          createCurvedPlateGeo(0.062, 0.16, 1.45, 0.016, 1.0, 1.0, false),
          m.t5PatchedHide
        );
        bracer.rotation.y = side * Math.PI * 0.5;
        bracer.position.y = -0.125;
        for (let i = 0; i < 3; i++) {
          const cord = castMesh(new THREE.TorusGeometry(0.062, 0.008, 6, 12), m.t5HempRope);
          cord.rotation.x = Math.PI * 0.5;
          cord.position.y = -0.07 - i * 0.052;
          g.add(cord);
        }
        const palmGuard = castMesh(new THREE.SphereGeometry(0.054, 10, 8), m.t5PatchedHide);
        palmGuard.scale.set(0.88, 0.72, 0.96);
        palmGuard.position.set(0, -0.24, 0.01);
        g.add(bracer, palmGuard);
        break;
      }

      case 't5_int': {
        // Soft flared ash-cloth robe sleeve cuff + pale layered linen hand bandages
        const sleeveFlare = castMesh(
          new THREE.CylinderGeometry(0.072, 0.094, 0.125, 14),
          m.t5AshCloth
        );
        sleeveFlare.position.y = -0.072;
        const wristBandage = castMesh(
          new THREE.CylinderGeometry(0.06, 0.056, 0.09, 12),
          m.t5LinenWrap
        );
        wristBandage.position.y = -0.185;
        const handBandage = castMesh(new THREE.SphereGeometry(0.054, 10, 8), m.t5LinenWrap);
        handBandage.scale.set(0.88, 0.85, 0.96);
        handBandage.position.set(0, -0.252, 0.01);
        g.add(sleeveFlare, wristBandage, handBandage);
        break;
      }

      case 't5_str_dex': {
        const cuff = castMesh(new THREE.CylinderGeometry(0.074, 0.068, 0.06, 12), m.t5DarkLeather);
        cuff.position.y = -0.045;
        const splint = castMesh(
          createCurvedPlateGeo(0.062, 0.19, 1.0, 0.016, 1.0, 1.0, false),
          m.t5RustyIron
        );
        splint.rotation.y = side * Math.PI * 0.5;
        splint.position.y = -0.145;
        for (const sy of [-0.1, -0.185]) {
          const strap = castMesh(new THREE.TorusGeometry(0.064, 0.009, 6, 12), m.t5HempRope);
          strap.rotation.x = Math.PI * 0.5;
          strap.position.y = sy;
          g.add(strap);
        }
        const gloveHand = castMesh(new THREE.SphereGeometry(0.056, 10, 8), m.t5DarkLeather);
        gloveHand.scale.set(0.88, 0.94, 0.98);
        gloveHand.position.set(0, -0.258, 0.01);
        g.add(cuff, splint, gloveHand);
        break;
      }

      case 't5_dex_int': {
        // Layered linen martial fist/wrist wraps + soft ash cloth wrist cuff
        const wristCuff = castMesh(new THREE.CylinderGeometry(0.07, 0.066, 0.068, 12), m.t5AshCloth);
        wristCuff.position.y = -0.175;
        const forearmWrap = castMesh(
          new THREE.CylinderGeometry(0.066, 0.06, 0.13, 12),
          m.t5LinenWrap
        );
        forearmWrap.position.y = -0.095;
        const fistWrap = castMesh(new THREE.SphereGeometry(0.058, 10, 8), m.t5LinenWrap);
        fistWrap.scale.set(0.9, 0.96, 1.0);
        fistWrap.position.set(0, -0.258, 0.012);
        const knuckleBand = castMesh(new THREE.TorusGeometry(0.055, 0.009, 6, 12), m.t5HempRope);
        knuckleBand.rotation.x = Math.PI * 0.5;
        knuckleBand.position.set(0, -0.256, 0.012);
        g.add(wristCuff, forearmWrap, fistWrap, knuckleBand);
        break;
      }

      case 't5_str_int': {
        const woolCuff = castMesh(new THREE.CylinderGeometry(0.076, 0.07, 0.072, 12), m.t5ChapelWool);
        woolCuff.position.y = -0.05;
        const ironRing = castMesh(new THREE.TorusGeometry(0.068, 0.011, 8, 14), m.t5RustyIron);
        ironRing.rotation.x = Math.PI * 0.5;
        ironRing.position.y = -0.165;
        const mitt = castMesh(new THREE.SphereGeometry(0.058, 10, 8), m.t5ChapelWool);
        mitt.scale.set(0.9, 0.98, 1.0);
        mitt.position.set(0, -0.258, 0.01);
        const backPlate = castMesh(
          createCurvedPlateGeo(0.056, 0.072, 1.4, 0.014, 1.0, 1.04, false),
          m.t5RustyIron
        );
        backPlate.position.set(0, -0.252, 0.012);
        g.add(woolCuff, ironRing, mitt, backPlate);
        break;
      }
    }

    return g;
  }

  // =========================================================================
  // 4. BOOTS (mounted on leftKnee / rightKnee; sole bottom MUST stay at y = -0.443)
  // =========================================================================

  private buildBoot(id: EquippedArmorVisualId, _side: 1 | -1): THREE.Group {
    const g = new THREE.Group();
    const m = this.mats;

    switch (id) {
      case 't4_str': {
        const kneeCop = castMesh(new THREE.SphereGeometry(0.066, 10, 8), m.hammeredIron);
        kneeCop.scale.set(0.92, 1.05, 0.72);
        kneeCop.position.set(0, 0.01, 0.052);
        const shinBoot = castMesh(
          new THREE.CylinderGeometry(0.084, 0.07, 0.36, 12),
          m.darkBootsLeather
        );
        shinBoot.position.y = -0.18;
        const bootFoot = castMesh(createSculptedBootVampGeo(0.128, 0.096, 0.244), m.darkBootsLeather);
        bootFoot.position.set(0, -0.395, 0.048);
        g.add(kneeCop, shinBoot, bootFoot);
        break;
      }

      case 't5_str': {
        const shaft = castMesh(new THREE.CylinderGeometry(0.086, 0.076, 0.35, 12), m.t5DarkLeather);
        shaft.position.y = -0.185;
        const topCuff = castMesh(new THREE.CylinderGeometry(0.092, 0.088, 0.06, 12), m.t5WornBurlap);
        topCuff.position.y = -0.04;
        const foot = castMesh(createSculptedBootVampGeo(0.132, 0.096, 0.244), m.t5DarkLeather);
        foot.position.set(0, -0.395, 0.046);
        const ironToe = castMesh(createSculptedBootVampGeo(0.134, 0.072, 0.105), m.t5RustyIron);
        ironToe.position.set(0, -0.405, 0.122);
        const ankleStrap = castMesh(new THREE.TorusGeometry(0.078, 0.01, 6, 14), m.t5RustyIron);
        ankleStrap.rotation.x = Math.PI * 0.5;
        ankleStrap.position.y = -0.335;
        g.add(shaft, topCuff, foot, ironToe, ankleStrap);
        break;
      }

      case 't5_dex': {
        const shinBase = castMesh(
          new THREE.CylinderGeometry(0.074, 0.06, 0.35, 12),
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
          g.add(rope);
        }
        const furAnkle = castMesh(new THREE.TorusGeometry(0.074, 0.018, 8, 14), m.t5FurTrim);
        furAnkle.rotation.x = Math.PI * 0.5;
        furAnkle.position.y = -0.332;
        const moccasin = castMesh(createSculptedBootVampGeo(0.118, 0.082, 0.236), m.t5PatchedHide);
        moccasin.position.set(0, -0.402, 0.048);
        g.add(shinBase, furAnkle, moccasin);
        break;
      }

      case 't5_int': {
        const legWraps = castMesh(new THREE.CylinderGeometry(0.076, 0.064, 0.35, 12), m.t5AshCloth);
        legWraps.position.y = -0.185;
        const rolledGaiter = castMesh(new THREE.TorusGeometry(0.072, 0.02, 8, 14), m.t5WornBurlap);
        rolledGaiter.rotation.x = Math.PI * 0.5;
        rolledGaiter.position.y = -0.34;
        const slipper = castMesh(createSculptedBootVampGeo(0.114, 0.074, 0.23), m.t5DarkLeather);
        slipper.position.set(0, -0.406, 0.045);
        g.add(legWraps, rolledGaiter, slipper);
        break;
      }

      case 't5_str_dex': {
        const shaft = castMesh(new THREE.CylinderGeometry(0.082, 0.07, 0.35, 12), m.t5DarkLeather);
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
          g.add(strap);
        }
        const foot = castMesh(createSculptedBootVampGeo(0.124, 0.092, 0.24), m.t5DarkLeather);
        foot.position.set(0, -0.397, 0.048);
        g.add(shaft, shinGreave, foot);
        break;
      }

      case 't5_dex_int': {
        const puttees = castMesh(new THREE.CylinderGeometry(0.074, 0.06, 0.34, 12), m.t5LinenWrap);
        puttees.position.y = -0.18;
        const kneeTie = castMesh(new THREE.TorusGeometry(0.076, 0.009, 6, 14), m.t5HempRope);
        kneeTie.rotation.x = Math.PI * 0.5;
        kneeTie.position.y = -0.05;
        // Flat sandal sole (bottom strictly at y = -0.443) + wrapped instep + leather straps
        const sandalSole = castMesh(createSculptedBootVampGeo(0.118, 0.036, 0.236), m.t5DarkLeather);
        sandalSole.position.set(0, -0.425, 0.046);
        const footInstep = castMesh(createSculptedBootVampGeo(0.104, 0.05, 0.195), m.t5LinenWrap);
        footInstep.position.set(0, -0.392, 0.035);
        const toeStrap = castMesh(new THREE.BoxGeometry(0.114, 0.018, 0.034), m.t5DarkLeather);
        toeStrap.position.set(0, -0.398, 0.112);
        const ankleStrap = castMesh(new THREE.TorusGeometry(0.068, 0.009, 6, 14), m.t5HempRope);
        ankleStrap.rotation.x = Math.PI * 0.5;
        ankleStrap.position.y = -0.352;
        g.add(puttees, kneeTie, sandalSole, footInstep, toeStrap, ankleStrap);
        break;
      }

      case 't5_str_int': {
        const woolShaft = castMesh(
          new THREE.CylinderGeometry(0.082, 0.072, 0.35, 12),
          m.t5ChapelWool
        );
        woolShaft.position.y = -0.185;
        const ironCollar = castMesh(
          new THREE.CylinderGeometry(0.086, 0.084, 0.05, 14),
          m.t5RustyIron
        );
        ironCollar.position.y = -0.315;
        const foot = castMesh(createSculptedBootVampGeo(0.126, 0.09, 0.238), m.t5ChapelWool);
        foot.position.set(0, -0.398, 0.046);
        const ironVamp = castMesh(createSculptedBootVampGeo(0.13, 0.058, 0.128), m.t5RustyIron);
        ironVamp.position.set(0, -0.412, 0.102);
        g.add(woolShaft, ironCollar, foot, ironVamp);
        break;
      }
    }

    return g;
  }
}
