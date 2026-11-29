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

/**
 * Modular 3D Hero Armor System for the 4 visual armor slots (helm, chest, gloves, boots).
 * Belt is intentionally invisible on the 3D paperdoll.
 * Supports full mix-and-match across all 6 Tier 5 archetypes + reserved STR Tier 4 garrison set.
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
        return this.mats.t5PatchedHide;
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
        return this.mats.t5PatchedHide;
      case 't5_int':
        return this.mats.t5WornBurlap;
      case 't5_str_dex':
        return this.mats.t5PatchedHide;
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
        return this.mats.t5WornBurlap;
      case 't5_dex':
        return this.mats.t5PatchedHide;
      case 't5_int':
        return this.mats.t5AshCloth;
      case 't5_str_dex':
        return this.mats.t5PatchedHide;
      case 't5_dex_int':
        return this.mats.t5AshCloth;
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
        // Reserved existing forged-iron garrison nasal helm with bronze nose-guard
        const bowl = castMesh(new THREE.CylinderGeometry(0.168, 0.184, 0.18, 7), m.hammeredIron);
        bowl.position.set(0, 0.22, 0);
        const top = castMesh(new THREE.ConeGeometry(0.168, 0.11, 7), m.hammeredIron);
        top.position.set(0, 0.36, 0);
        const nasal = castMesh(new THREE.BoxGeometry(0.028, 0.13, 0.04), m.agedBronze);
        nasal.position.set(0, 0.185, 0.18);
        g.add(bowl, top, nasal);
        break;
      }

      case 't5_str': {
        // Помятый железный колпак (wide shallow dented village kettle-cap + leather ear flaps, no nasal/crest)
        const dome = castMesh(
          new THREE.SphereGeometry(0.172, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56),
          m.t5RustyIron
        );
        dome.position.set(0, 0.215, -0.002);
        dome.scale.set(1.02, 0.88, 1.04);

        const browBand = castMesh(
          new THREE.CylinderGeometry(0.178, 0.182, 0.042, 8),
          m.t5RustyIron
        );
        browBand.position.set(0, 0.228, -0.002);

        // Crude riveted repair patch on the crown (slightly tilted for dented village scrap look)
        const patch = castMesh(new THREE.BoxGeometry(0.095, 0.02, 0.075), m.t5RustyIron);
        patch.position.set(0.045, 0.348, 0.02);
        patch.rotation.set(0.18, 0.22, -0.26);

        // Rough burlap/leather ear flaps hanging from the rim
        for (const side of [-1, 1] as const) {
          const flap = castMesh(new THREE.BoxGeometry(0.032, 0.125, 0.105), m.t5WornBurlap);
          flap.position.set(side * 0.168, 0.155, -0.02);
          flap.rotation.z = side * 0.12;
          g.add(flap);
        }
        const napeFlap = castMesh(new THREE.BoxGeometry(0.22, 0.11, 0.032), m.t5WornBurlap);
        napeFlap.position.set(0, 0.16, -0.162);
        napeFlap.rotation.x = 0.16;

        g.add(dome, browBand, patch, napeFlap);
        break;
      }

      case 't5_dex': {
        // Потёртый кожаный чепец (snug stitched hunter leather cap + upturned brow cuff + side lacing)
        const cap = castMesh(new THREE.DodecahedronGeometry(0.172, 0), m.t5PatchedHide);
        cap.position.set(0, 0.225, -0.018);
        cap.scale.set(0.98, 0.88, 1.04);

        const browCuff = castMesh(new THREE.BoxGeometry(0.26, 0.052, 0.055), m.t5PatchedHide);
        browCuff.position.set(0, 0.255, 0.135);
        browCuff.rotation.x = -0.18;

        // Center stitched seam ridge
        const ridge = castMesh(new THREE.BoxGeometry(0.026, 0.03, 0.24), m.t5HempRope);
        ridge.position.set(0, 0.36, -0.01);
        ridge.rotation.x = 0.08;

        // Snug side ear covers + hanging hemp ties
        for (const side of [-1, 1] as const) {
          const earCover = castMesh(new THREE.BoxGeometry(0.03, 0.13, 0.115), m.t5PatchedHide);
          earCover.position.set(side * 0.156, 0.155, -0.015);
          const tie = castMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 4), m.t5HempRope);
          tie.position.set(side * 0.155, 0.075, 0.01);
          tie.rotation.z = side * 0.15;
          g.add(earCover, tie);
        }
        const backWrap = castMesh(new THREE.BoxGeometry(0.22, 0.13, 0.04), m.t5PatchedHide);
        backWrap.position.set(0, 0.145, -0.155);

        g.add(cap, browCuff, ridge, backWrap);
        break;
      }

      case 't5_int': {
        // Драный суконный капюшон (draped dusty-ash cloth cowl/hood with peaked tail down back)
        const hoodTop = castMesh(new THREE.CylinderGeometry(0.165, 0.205, 0.22, 7), m.t5AshCloth);
        hoodTop.position.set(0, 0.24, -0.025);
        hoodTop.scale.set(1.04, 1.0, 1.12);

        const hoodPeak = castMesh(new THREE.ConeGeometry(0.15, 0.19, 6), m.t5AshCloth);
        hoodPeak.position.set(0, 0.295, -0.13);
        hoodPeak.rotation.x = -Math.PI * 0.44;

        // Draped front brow overhang framing face (leaves eyes/nose clearly readable!)
        const browFold = castMesh(new THREE.BoxGeometry(0.28, 0.048, 0.095), m.t5AshCloth);
        browFold.position.set(0, 0.295, 0.118);
        browFold.rotation.x = 0.14;

        // Soft cheek drapes
        for (const side of [-1, 1] as const) {
          const drape = castMesh(new THREE.BoxGeometry(0.045, 0.2, 0.15), m.t5AshCloth);
          drape.position.set(side * 0.165, 0.155, 0.02);
          drape.rotation.z = -side * 0.1;
          g.add(drape);
        }
        // Loose neck cowl ring
        const neckCowl = castMesh(new THREE.CylinderGeometry(0.16, 0.195, 0.085, 7), m.t5WornBurlap);
        neckCowl.position.set(0, 0.04, -0.01);

        g.add(hoodTop, hoodPeak, browFold, neckCowl);
        break;
      }

      case 't5_str_dex': {
        // Кожаная шапка с железным ободом (leather skullcap + bolted iron brow band + crossed spangenhelm straps)
        const cap = castMesh(
          new THREE.SphereGeometry(0.168, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.58),
          m.t5PatchedHide
        );
        cap.position.set(0, 0.215, -0.004);
        cap.scale.set(1.01, 0.94, 1.03);

        const ironRim = castMesh(new THREE.CylinderGeometry(0.178, 0.18, 0.046, 8), m.t5RustyIron);
        ironRim.position.set(0, 0.228, -0.004);

        // Crossed dull-iron reinforcement bands over the crown
        const strapFB = castMesh(new THREE.BoxGeometry(0.036, 0.15, 0.34), m.t5RustyIron);
        strapFB.position.set(0, 0.305, -0.004);
        const strapLR = castMesh(new THREE.BoxGeometry(0.34, 0.15, 0.036), m.t5RustyIron);
        strapLR.position.set(0, 0.305, -0.004);
        const topBoss = castMesh(new THREE.CylinderGeometry(0.04, 0.048, 0.025, 6), m.t5RustyIron);
        topBoss.position.set(0, 0.382, -0.004);

        // Short leather cheek guards
        for (const side of [-1, 1] as const) {
          const cheek = castMesh(new THREE.BoxGeometry(0.028, 0.11, 0.095), m.t5PatchedHide);
          cheek.position.set(side * 0.164, 0.158, 0.01);
          g.add(cheek);
        }
        g.add(cap, ironRim, strapFB, strapLR, topBoss);
        break;
      }

      case 't5_dex_int': {
        // Выцветший капюшон с повязкой (snug ash skull-wrap + tight monastic brow-band + trailing back ribbons + neck cowl)
        const skullWrap = castMesh(
          new THREE.SphereGeometry(0.166, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.6),
          m.t5ChapelWool
        );
        skullWrap.position.set(0, 0.212, -0.006);
        skullWrap.scale.set(0.99, 0.94, 1.02);

        const browBand = castMesh(
          new THREE.CylinderGeometry(0.172, 0.174, 0.056, 8),
          m.t5AshCloth
        );
        browBand.position.set(0, 0.242, -0.004);

        const frontKnot = castMesh(new THREE.BoxGeometry(0.065, 0.062, 0.03), m.t5HempRope);
        frontKnot.position.set(0, 0.244, 0.168);

        // Twin trailing cloth tails hanging down the back of the head
        for (const side of [-1, 1] as const) {
          const tail = castMesh(new THREE.BoxGeometry(0.036, 0.18, 0.018), m.t5AshCloth);
          tail.position.set(side * 0.032, 0.155, -0.178);
          tail.rotation.set(0.18, 0, side * 0.14);
          g.add(tail);
        }

        // Folded low monastic neck cowl (flush with chest collar on both Wanderer & Leva Jr)
        const neckCowl = castMesh(new THREE.CylinderGeometry(0.148, 0.192, 0.105, 7), m.t5AshCloth);
        neckCowl.position.set(0, 0.022, -0.008);

        g.add(skullWrap, browBand, frontKnot, neckCowl);
        break;
      }

      case 't5_str_int': {
        // Суконный чепец с железным обручем (dark-ash wool coif + heavy iron circlet + forehead keystone tab)
        const coif = castMesh(new THREE.DodecahedronGeometry(0.174, 0), m.t5ChapelWool);
        coif.position.set(0, 0.215, -0.016);
        coif.scale.set(1.0, 0.96, 1.04);

        for (const side of [-1, 1] as const) {
          const coifSide = castMesh(new THREE.BoxGeometry(0.036, 0.16, 0.125), m.t5ChapelWool);
          coifSide.position.set(side * 0.156, 0.135, -0.01);
          g.add(coifSide);
        }
        const coifBack = castMesh(new THREE.BoxGeometry(0.24, 0.16, 0.045), m.t5ChapelWool);
        coifBack.position.set(0, 0.135, -0.156);

        // Forged dull-iron circlet + central keystone plate on forehead
        const circlet = castMesh(new THREE.CylinderGeometry(0.182, 0.184, 0.042, 8), m.t5RustyIron);
        circlet.position.set(0, 0.252, -0.006);
        const keystone = castMesh(new THREE.BoxGeometry(0.048, 0.082, 0.03), m.t5RustyIron);
        keystone.position.set(0, 0.256, 0.176);

        g.add(coif, coifBack, circlet, keystone);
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
        // Reserved existing forged-iron garrison brigandine + gorget + strap + bronze-trimmed pauldrons
        const chestTorso = castMesh(
          new THREE.CylinderGeometry(0.258, 0.208, 0.44, 7),
          m.quiltedLeather
        );
        chestTorso.position.y = 0.22;
        chestTorso.scale.set(1.08, 1, 0.83);

        const gorget = castMesh(
          new THREE.CylinderGeometry(0.21, 0.268, 0.14, 7),
          m.hammeredIron
        );
        gorget.position.y = 0.4;
        gorget.scale.set(1.12, 1, 0.86);

        const strap = castMesh(new THREE.BoxGeometry(0.07, 0.46, 0.42), m.darkBootsLeather);
        strap.position.set(0, 0.23, 0);
        strap.rotation.z = 0.56;

        upper.add(chestTorso, gorget, strap);
        for (const side of [-1, 1] as const) {
          const pGroup = new THREE.Group();
          pGroup.position.set(side * 0.31, 0.41, 0);
          pGroup.rotation.z = -side * 0.28;
          const plate = castMesh(
            new THREE.CylinderGeometry(0.115, 0.155, 0.13, 6),
            m.hammeredIron
          );
          const rim = castMesh(new THREE.BoxGeometry(0.18, 0.028, 0.2), m.agedBronze);
          rim.position.y = -0.055;
          pGroup.add(plate, rim);
          upper.add(pGroup);
        }

        const tunicSkirt = castMesh(
          new THREE.CylinderGeometry(0.21, 0.27, 0.28, 8),
          m.quiltedLeather
        );
        tunicSkirt.position.y = -0.04;
        lower.add(tunicSkirt);
        break;
      }

      case 't5_str': {
        // Клёпаный жилет ополченца (coarse burlap jerkin + 2 thick overlapping dull iron chest plates, NO pauldrons)
        const jerkin = castMesh(
          new THREE.CylinderGeometry(0.255, 0.206, 0.44, 7),
          m.t5WornBurlap
        );
        jerkin.position.y = 0.22;
        jerkin.scale.set(1.08, 1, 0.83);

        // Front & back battered iron plates strapped onto the jerkin
        const frontUpperPlate = castMesh(new THREE.BoxGeometry(0.32, 0.17, 0.042), m.t5RustyIron);
        frontUpperPlate.position.set(0, 0.32, 0.198);
        const frontLowerPlate = castMesh(new THREE.BoxGeometry(0.28, 0.14, 0.038), m.t5RustyIron);
        frontLowerPlate.position.set(0, 0.15, 0.182);

        const backPlate = castMesh(new THREE.BoxGeometry(0.3, 0.28, 0.038), m.t5RustyIron);
        backPlate.position.set(0, 0.25, -0.192);

        // Shoulder straps holding the front & back plates (no pauldrons!)
        for (const side of [-1, 1] as const) {
          const sStrap = castMesh(new THREE.BoxGeometry(0.068, 0.045, 0.36), m.t5PatchedHide);
          sStrap.position.set(side * 0.145, 0.438, 0);
          upper.add(sStrap);
        }
        // Raw stitched collar ring
        const collar = castMesh(new THREE.CylinderGeometry(0.155, 0.19, 0.065, 7), m.t5PatchedHide);
        collar.position.set(0, 0.44, 0);

        upper.add(jerkin, frontUpperPlate, frontLowerPlate, backPlate, collar);

        // Coarse burlap split skirt + front/back rusty iron tasset flaps
        const skirt = castMesh(
          new THREE.CylinderGeometry(0.212, 0.255, 0.24, 8),
          m.t5WornBurlap
        );
        skirt.position.y = -0.025;
        skirt.scale.set(1.06, 1, 0.86);
        for (const side of [-1, 1] as const) {
          const tasset = castMesh(new THREE.BoxGeometry(0.125, 0.145, 0.028), m.t5RustyIron);
          tasset.position.set(side * 0.105, -0.075, 0.178);
          tasset.rotation.x = -0.08;
          lower.add(tasset);
        }
        lower.add(skirt);
        break;
      }

      case 't5_dex': {
        // Латаная куртка охотника (slim patched leather sleeveless vest + V-collar lacing + stitched patches)
        const vest = castMesh(
          new THREE.CylinderGeometry(0.248, 0.198, 0.43, 7),
          m.t5PatchedHide
        );
        vest.position.y = 0.22;
        vest.scale.set(1.06, 1, 0.82);

        // Raw leather V-collar lapels + hemp chest lacing
        const collar = castMesh(new THREE.CylinderGeometry(0.175, 0.22, 0.075, 7), m.t5PatchedHide);
        collar.position.set(0, 0.42, 0.01);
        collar.scale.set(1.06, 1, 0.84);

        for (let i = 0; i < 3; i++) {
          const lace = castMesh(new THREE.BoxGeometry(0.11, 0.018, 0.024), m.t5HempRope);
          lace.position.set(0, 0.34 - i * 0.065, 0.205 - i * 0.008);
          upper.add(lace);
        }

        // Visible rectangular stitched leather patches flush on ribs & back
        const ribPatch = castMesh(new THREE.BoxGeometry(0.11, 0.12, 0.016), m.t5WornBurlap);
        ribPatch.position.set(-0.105, 0.17, 0.168);
        ribPatch.rotation.y = -0.35;
        const backPatch = castMesh(new THREE.BoxGeometry(0.14, 0.13, 0.016), m.t5WornBurlap);
        backPatch.position.set(0.065, 0.29, -0.184);
        backPatch.rotation.y = 0.18;

        // Lightweight waist tie (integral to vest)
        const waistCord = castMesh(new THREE.CylinderGeometry(0.21, 0.214, 0.042, 8), m.t5HempRope);
        waistCord.position.set(0, 0.035, 0);
        waistCord.scale.set(1.05, 1, 0.85);

        upper.add(vest, collar, ribPatch, backPatch, waistCord);

        // Short notched hunter skirt tabs
        const hipWrap = castMesh(
          new THREE.CylinderGeometry(0.208, 0.238, 0.2, 8),
          m.t5PatchedHide
        );
        hipWrap.position.y = -0.015;
        hipWrap.scale.set(1.05, 1, 0.85);
        for (const side of [-1, 1] as const) {
          const tab = castMesh(new THREE.BoxGeometry(0.08, 0.13, 0.024), m.t5PatchedHide);
          tab.position.set(side * 0.185, -0.065, 0.015);
          tab.rotation.z = side * 0.1;
          lower.add(tab);
        }
        lower.add(hipWrap);
        break;
      }

      case 't5_int': {
        // Поношенная ряса из дерюги (draped ash-grey robe + wide soft shoulder shawl + front stole + knotted hemp cord)
        const robeBody = castMesh(
          new THREE.CylinderGeometry(0.256, 0.218, 0.45, 8),
          m.t5WornBurlap
        );
        robeBody.position.y = 0.22;
        robeBody.scale.set(1.07, 1, 0.85);

        // Soft layered shoulder shawl / mantle (pure cloth, zero armor plates)
        const mantle = castMesh(
          new THREE.CylinderGeometry(0.21, 0.315, 0.15, 8),
          m.t5AshCloth
        );
        mantle.position.y = 0.395;
        mantle.scale.set(1.1, 1, 0.88);

        // Frayed vertical front & back scholar stole strips
        const frontStole = castMesh(new THREE.BoxGeometry(0.115, 0.42, 0.032), m.t5AshCloth);
        frontStole.position.set(0, 0.21, 0.208);
        const backStole = castMesh(new THREE.BoxGeometry(0.12, 0.38, 0.03), m.t5AshCloth);
        backStole.position.set(0, 0.22, -0.204);

        // Integral knotted hemp robe cord at waist
        const hempCord = castMesh(new THREE.CylinderGeometry(0.222, 0.226, 0.048, 8), m.t5HempRope);
        hempCord.position.set(0, 0.03, 0);
        hempCord.scale.set(1.06, 1, 0.86);

        upper.add(robeBody, mantle, frontStole, backStole, hempCord);

        // Long draped robe lower skirt + hanging rope knot tails
        const robeSkirt = castMesh(
          new THREE.CylinderGeometry(0.218, 0.295, 0.36, 8),
          m.t5WornBurlap
        );
        robeSkirt.position.y = -0.095;
        robeSkirt.scale.set(1.06, 1, 0.88);

        const lowerStole = castMesh(new THREE.BoxGeometry(0.11, 0.34, 0.032), m.t5AshCloth);
        lowerStole.position.set(0, -0.1, 0.225);
        lowerStole.rotation.x = -0.14;

        const knotTail = castMesh(new THREE.CylinderGeometry(0.016, 0.014, 0.24, 5), m.t5HempRope);
        knotTail.position.set(0.085, -0.075, 0.215);
        knotTail.rotation.z = -0.12;

        lower.add(robeSkirt, lowerStole, knotTail);
        break;
      }

      case 't5_str_dex': {
        // Стёганый камзол с чешуёй (fitted scale-studded gambeson + 3 lamellar strips + flat shoulder leather strips)
        const gambeson = castMesh(
          new THREE.CylinderGeometry(0.255, 0.205, 0.44, 7),
          m.t5DullScale
        );
        gambeson.position.y = 0.22;
        gambeson.scale.set(1.07, 1, 0.83);

        // 3 horizontal overlapping lamellar scale bands across front & back
        for (let i = 0; i < 3; i++) {
          const y = 0.34 - i * 0.1;
          const r = 0.252 - i * 0.016;
          const band = castMesh(new THREE.CylinderGeometry(r, r + 0.008, 0.052, 7), m.t5RustyIron);
          band.position.y = y;
          band.scale.set(1.08, 1, 0.84);
          upper.add(band);
        }

        // Low-profile flat stitched leather shoulder strips (no bulky pauldrons)
        for (const side of [-1, 1] as const) {
          const strip = castMesh(new THREE.BoxGeometry(0.11, 0.038, 0.22), m.t5PatchedHide);
          strip.position.set(side * 0.22, 0.435, 0);
          strip.rotation.z = -side * 0.22;
          upper.add(strip);
        }

        upper.add(gambeson);

        // Split scale-trimmed guard skirt
        const guardSkirt = castMesh(
          new THREE.CylinderGeometry(0.21, 0.255, 0.24, 8),
          m.t5DullScale
        );
        guardSkirt.position.y = -0.025;
        guardSkirt.scale.set(1.06, 1, 0.86);
        lower.add(guardSkirt);
        break;
      }

      case 't5_dex_int': {
        // Латаная туника скитальца (asymmetric diagonal-wrap martial monk tunic + single left leather shoulder pad + rope sash + split loin-panels)
        const tunic = castMesh(
          new THREE.CylinderGeometry(0.248, 0.202, 0.44, 7),
          m.t5AshCloth
        );
        tunic.position.y = 0.22;
        tunic.scale.set(1.06, 1, 0.82);

        // Bold diagonal wrap lapel fold across the chest
        const lapel = castMesh(new THREE.BoxGeometry(0.085, 0.44, 0.028), m.t5WornBurlap);
        lapel.position.set(0.02, 0.24, 0.198);
        lapel.rotation.z = -0.46;

        // Asymmetric stitched leather shoulder guard on LEFT shoulder only!
        const leftPad = castMesh(new THREE.CylinderGeometry(0.095, 0.125, 0.09, 6), m.t5PatchedHide);
        leftPad.position.set(0.265, 0.415, 0);
        leftPad.rotation.z = -0.34;

        // Wide wrapped martial cloth/hemp waist sash (integral to tunic)
        const sash = castMesh(new THREE.CylinderGeometry(0.215, 0.222, 0.088, 8), m.t5HempRope);
        sash.position.set(0, 0.045, 0);
        sash.scale.set(1.06, 1, 0.85);

        upper.add(tunic, lapel, leftPad, sash);

        // Split front & back martial loin-panels (open sides for agile legs!)
        const hipBase = castMesh(
          new THREE.CylinderGeometry(0.208, 0.224, 0.16, 8),
          m.t5AshCloth
        );
        hipBase.position.y = 0.0;
        hipBase.scale.set(1.05, 1, 0.85);

        const frontPanel = castMesh(new THREE.BoxGeometry(0.21, 0.3, 0.028), m.t5AshCloth);
        frontPanel.position.set(0, -0.1, 0.19);
        frontPanel.rotation.x = -0.06;
        const backPanel = castMesh(new THREE.BoxGeometry(0.22, 0.3, 0.028), m.t5AshCloth);
        backPanel.position.set(0, -0.1, -0.188);
        backPanel.rotation.x = 0.06;

        lower.add(hipBase, frontPanel, backPanel);
        break;
      }

      case 't5_str_int': {
        // Суконный кафтан с ржавой пластиной (dark-ash wool chapel surcoat + riveted iron heart-plate + iron collar rim)
        const surcoat = castMesh(
          new THREE.CylinderGeometry(0.256, 0.212, 0.45, 8),
          m.t5ChapelWool
        );
        surcoat.position.y = 0.22;
        surcoat.scale.set(1.08, 1, 0.84);

        // Single riveted dull-iron breast-plate buckled right over chest
        const heartPlate = castMesh(new THREE.BoxGeometry(0.27, 0.26, 0.044), m.t5RustyIron);
        heartPlate.position.set(0, 0.265, 0.198);
        const plateTrim = castMesh(new THREE.BoxGeometry(0.055, 0.26, 0.052), m.t5WornBurlap);
        plateTrim.position.set(0, 0.265, 0.204);

        // Iron collar gorget strip
        const collarRim = castMesh(
          new THREE.CylinderGeometry(0.18, 0.235, 0.075, 8),
          m.t5RustyIron
        );
        collarRim.position.set(0, 0.425, 0);
        collarRim.scale.set(1.08, 1, 0.86);

        // Back iron spine strip
        const backPlate = castMesh(new THREE.BoxGeometry(0.2, 0.24, 0.036), m.t5RustyIron);
        backPlate.position.set(0, 0.27, -0.196);

        upper.add(surcoat, heartPlate, plateTrim, collarRim, backPlate);

        // Mid-length wool surcoat skirt with dull-iron hem band
        const coatSkirt = castMesh(
          new THREE.CylinderGeometry(0.216, 0.28, 0.31, 8),
          m.t5ChapelWool
        );
        coatSkirt.position.y = -0.07;
        coatSkirt.scale.set(1.06, 1, 0.86);
        const hemTrim = castMesh(
          new THREE.CylinderGeometry(0.276, 0.286, 0.042, 8),
          m.t5RustyIron
        );
        hemTrim.position.y = -0.21;
        hemTrim.scale.set(1.06, 1, 0.86);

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
        // Reserved existing forged-iron cuff vambraces
        const cuff = castMesh(new THREE.CylinderGeometry(0.072, 0.068, 0.05, 6), m.hammeredIron);
        cuff.position.y = -0.04;
        const handWrap = castMesh(new THREE.BoxGeometry(0.088, 0.092, 0.098), m.darkBootsLeather);
        handWrap.position.set(0, -0.26, 0.01);
        g.add(cuff, handWrap);
        break;
      }

      case 't5_str': {
        // Грубые клёпаные рукавицы (flared leather wrist cuff + heavy grey mitt + rusty iron knuckle bar)
        const cuff = castMesh(new THREE.CylinderGeometry(0.078, 0.066, 0.085, 6), m.t5PatchedHide);
        cuff.position.y = -0.065;
        const mitt = castMesh(new THREE.BoxGeometry(0.092, 0.098, 0.104), m.t5WornBurlap);
        mitt.position.set(0, -0.258, 0.012);
        const knuckleBar = castMesh(new THREE.BoxGeometry(0.096, 0.036, 0.032), m.t5RustyIron);
        knuckleBar.position.set(side * 0.01, -0.255, 0.058);
        const outerGuard = castMesh(new THREE.BoxGeometry(0.028, 0.12, 0.072), m.t5RustyIron);
        outerGuard.position.set(side * 0.056, -0.145, 0);
        g.add(cuff, mitt, knuckleBar, outerGuard);
        break;
      }

      case 't5_dex': {
        // Охотничьи обмотки (archery bracer on outer forearm + crisscrossed hemp wraps + fingerless handguard)
        const bracer = castMesh(new THREE.BoxGeometry(0.034, 0.16, 0.082), m.t5PatchedHide);
        bracer.position.set(side * 0.052, -0.125, 0.01);
        for (let i = 0; i < 3; i++) {
          const cord = castMesh(new THREE.CylinderGeometry(0.064, 0.062, 0.018, 6), m.t5HempRope);
          cord.position.y = -0.07 - i * 0.055;
          g.add(cord);
        }
        const palmGuard = castMesh(new THREE.BoxGeometry(0.086, 0.062, 0.096), m.t5PatchedHide);
        palmGuard.position.set(0, -0.24, 0.01);
        g.add(bracer, palmGuard);
        break;
      }

      case 't5_int': {
        // Тряпичные обмотки послушника (loose draped ash-cloth cuff + layered pale bandages on wrist/hand)
        const sleeveFlare = castMesh(
          new THREE.CylinderGeometry(0.076, 0.088, 0.11, 7),
          m.t5AshCloth
        );
        sleeveFlare.position.y = -0.07;
        for (let i = 0; i < 3; i++) {
          const wrap = castMesh(new THREE.CylinderGeometry(0.062, 0.06, 0.026, 6), m.t5WornBurlap);
          wrap.position.y = -0.155 - i * 0.036;
          wrap.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.1;
          g.add(wrap);
        }
        const handBandage = castMesh(new THREE.BoxGeometry(0.086, 0.075, 0.096), m.t5WornBurlap);
        handBandage.position.set(0, -0.252, 0.01);
        g.add(sleeveFlare, handBandage);
        break;
      }

      case 't5_str_dex': {
        // Наручи дозорного (stiff leather cuff + longitudinal dull-iron forearm splint + studded wrist guard)
        const cuff = castMesh(new THREE.CylinderGeometry(0.074, 0.068, 0.06, 6), m.t5PatchedHide);
        cuff.position.y = -0.045;
        const splint = castMesh(new THREE.BoxGeometry(0.03, 0.195, 0.066), m.t5RustyIron);
        splint.position.set(side * 0.055, -0.145, 0.005);
        const strapA = castMesh(new THREE.CylinderGeometry(0.068, 0.066, 0.022, 6), m.t5HempRope);
        strapA.position.y = -0.105;
        const strapB = castMesh(new THREE.CylinderGeometry(0.064, 0.062, 0.022, 6), m.t5HempRope);
        strapB.position.y = -0.185;
        const gloveHand = castMesh(new THREE.BoxGeometry(0.088, 0.088, 0.098), m.t5PatchedHide);
        gloveHand.position.set(0, -0.258, 0.01);
        g.add(cuff, splint, strapA, strapB, gloveHand);
        break;
      }

      case 't5_dex_int': {
        // Боевые бинты скитальца (tight martial forearm & fist wraps + padded wrist cuffs + hemp knuckle band)
        const wristCuff = castMesh(new THREE.CylinderGeometry(0.072, 0.068, 0.065, 7), m.t5AshCloth);
        wristCuff.position.y = -0.18;
        for (let i = 0; i < 4; i++) {
          const wrap = castMesh(new THREE.CylinderGeometry(0.066 - i * 0.002, 0.064 - i * 0.002, 0.024, 6), m.t5HempRope);
          wrap.position.y = -0.055 - i * 0.038;
          wrap.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.12;
          g.add(wrap);
        }
        const fistWrap = castMesh(new THREE.BoxGeometry(0.09, 0.088, 0.1), m.t5AshCloth);
        fistWrap.position.set(0, -0.258, 0.012);
        const knuckleBand = castMesh(new THREE.BoxGeometry(0.094, 0.03, 0.104), m.t5HempRope);
        knuckleBand.position.set(0, -0.256, 0.014);
        g.add(wristCuff, fistWrap, knuckleBand);
        break;
      }

      case 't5_str_int': {
        // Рукавицы привратника (dark-wool mitts + iron wrist band + angled iron back-of-hand plate)
        const woolCuff = castMesh(new THREE.CylinderGeometry(0.078, 0.072, 0.07, 7), m.t5ChapelWool);
        woolCuff.position.y = -0.05;
        const ironRing = castMesh(new THREE.CylinderGeometry(0.074, 0.072, 0.03, 7), m.t5RustyIron);
        ironRing.position.y = -0.165;
        const mitt = castMesh(new THREE.BoxGeometry(0.09, 0.094, 0.102), m.t5ChapelWool);
        mitt.position.set(0, -0.258, 0.01);
        const backPlate = castMesh(new THREE.BoxGeometry(0.088, 0.075, 0.028), m.t5RustyIron);
        backPlate.position.set(0, -0.252, 0.056);
        backPlate.rotation.x = 0.12;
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
        // Reserved existing forged-iron knee-cop + dark leather garrison boots
        const kneeCop = castMesh(new THREE.OctahedronGeometry(0.068, 0), m.hammeredIron);
        kneeCop.position.set(0, 0.01, 0.055);
        const shinBoot = castMesh(
          new THREE.CylinderGeometry(0.082, 0.07, 0.36, 6),
          m.darkBootsLeather
        );
        shinBoot.position.y = -0.18;
        const bootFoot = castMesh(new THREE.BoxGeometry(0.126, 0.096, 0.24), m.darkBootsLeather);
        bootFoot.position.set(0, -0.395, 0.048);
        g.add(kneeCop, shinBoot, bootFoot);
        break;
      }

      case 't5_str': {
        // Подбитые сапоги лесоруба (chunky wide-shaft grey boots + riveted rusty iron toe-cap + ankle strap)
        const shaft = castMesh(new THREE.CylinderGeometry(0.086, 0.076, 0.35, 6), m.t5PatchedHide);
        shaft.position.y = -0.185;
        const topCuff = castMesh(new THREE.CylinderGeometry(0.092, 0.088, 0.06, 6), m.t5WornBurlap);
        topCuff.position.y = -0.04;
        const foot = castMesh(new THREE.BoxGeometry(0.132, 0.096, 0.242), m.t5PatchedHide);
        foot.position.set(0, -0.395, 0.046);
        const ironToe = castMesh(new THREE.BoxGeometry(0.136, 0.074, 0.095), m.t5RustyIron);
        ironToe.position.set(0, -0.404, 0.128);
        const ankleStrap = castMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.028, 6), m.t5RustyIron);
        ankleStrap.position.y = -0.335;
        g.add(shaft, topCuff, foot, ironToe, ankleStrap);
        break;
      }

      case 't5_dex': {
        // Мягкие поршни следопыта (low turned-cuff leather moccasins + spiral hemp shin wraps)
        const shinBase = castMesh(
          new THREE.CylinderGeometry(0.073, 0.058, 0.35, 6),
          m.t5WornBurlap
        );
        shinBase.position.y = -0.185;
        for (let i = 0; i < 4; i++) {
          const rope = castMesh(new THREE.CylinderGeometry(0.074 - i * 0.003, 0.072 - i * 0.003, 0.022, 6), m.t5HempRope);
          rope.position.y = -0.075 - i * 0.068;
          rope.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
          g.add(rope);
        }
        const ankleCuff = castMesh(new THREE.CylinderGeometry(0.078, 0.072, 0.055, 6), m.t5PatchedHide);
        ankleCuff.position.y = -0.33;
        const moccasin = castMesh(new THREE.BoxGeometry(0.116, 0.082, 0.235), m.t5PatchedHide);
        moccasin.position.set(0, -0.402, 0.048);
        g.add(shinBase, ankleCuff, moccasin);
        break;
      }

      case 't5_int': {
        // Стоптанные башмаки странника (thin low cloth slippers + rolled dusty gaiters)
        const legWraps = castMesh(new THREE.CylinderGeometry(0.075, 0.064, 0.35, 7), m.t5AshCloth);
        legWraps.position.y = -0.185;
        const rolledGaiter = castMesh(
          new THREE.CylinderGeometry(0.082, 0.078, 0.055, 7),
          m.t5WornBurlap
        );
        rolledGaiter.position.y = -0.34;
        const slipper = castMesh(new THREE.BoxGeometry(0.112, 0.072, 0.228), m.t5PatchedHide);
        slipper.position.set(0, -0.407, 0.045);
        const tieCord = castMesh(new THREE.BoxGeometry(0.118, 0.018, 0.03), m.t5HempRope);
        tieCord.position.set(0, -0.37, 0.055);
        g.add(legWraps, rolledGaiter, slipper, tieCord);
        break;
      }

      case 't5_str_dex': {
        // Походные сапоги сторожа (mid-calf leather boots + riveted front dull-iron shin splint + 2 straps)
        const shaft = castMesh(new THREE.CylinderGeometry(0.082, 0.07, 0.35, 6), m.t5PatchedHide);
        shaft.position.y = -0.185;
        const shinSplint = castMesh(new THREE.BoxGeometry(0.078, 0.25, 0.03), m.t5RustyIron);
        shinSplint.position.set(0, -0.175, 0.072);
        for (const sy of [-0.1, -0.25]) {
          const strap = castMesh(new THREE.CylinderGeometry(0.082, 0.08, 0.022, 6), m.t5HempRope);
          strap.position.y = sy;
          g.add(strap);
        }
        const foot = castMesh(new THREE.BoxGeometry(0.124, 0.092, 0.238), m.t5PatchedHide);
        foot.position.set(0, -0.397, 0.048);
        g.add(shaft, shinSplint, foot);
        break;
      }

      case 't5_dex_int': {
        // Обмотанные сандалии путника (flat leather/wood sandal sole + toe straps + spiral ash-cloth shin puttees)
        const putteeBase = castMesh(
          new THREE.CylinderGeometry(0.074, 0.06, 0.34, 7),
          m.t5AshCloth
        );
        putteeBase.position.y = -0.18;
        for (let i = 0; i < 4; i++) {
          const spiral = castMesh(
            new THREE.CylinderGeometry(0.076 - i * 0.003, 0.074 - i * 0.003, 0.024, 7),
            m.t5WornBurlap
          );
          spiral.position.y = -0.065 - i * 0.068;
          spiral.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
          g.add(spiral);
        }
        // Flat sandal sole (bottom strictly at y = -0.443) + visible bare/wrapped instep + leather toe-straps
        const sandalSole = castMesh(new THREE.BoxGeometry(0.118, 0.036, 0.236), m.t5PatchedHide);
        sandalSole.position.set(0, -0.425, 0.046);
        const footInstep = castMesh(new THREE.BoxGeometry(0.104, 0.046, 0.19), m.t5AshCloth);
        footInstep.position.set(0, -0.392, 0.035);
        const toeStrap = castMesh(new THREE.BoxGeometry(0.116, 0.02, 0.036), m.t5PatchedHide);
        toeStrap.position.set(0, -0.398, 0.115);
        const ankleStrap = castMesh(new THREE.BoxGeometry(0.114, 0.024, 0.036), m.t5HempRope);
        ankleStrap.position.set(0, -0.365, 0.035);
        g.add(putteeBase, sandalSole, footInstep, toeStrap, ankleStrap);
        break;
      }

      case 't5_str_int': {
        // Окованные полусапоги привратника (dark-wool shaft + dull-iron ankle guard collar + iron-shod lower vamp)
        const woolShaft = castMesh(
          new THREE.CylinderGeometry(0.082, 0.072, 0.35, 7),
          m.t5ChapelWool
        );
        woolShaft.position.y = -0.185;
        const ironCollar = castMesh(
          new THREE.CylinderGeometry(0.086, 0.084, 0.052, 7),
          m.t5RustyIron
        );
        ironCollar.position.y = -0.315;
        const foot = castMesh(new THREE.BoxGeometry(0.126, 0.09, 0.238), m.t5ChapelWool);
        foot.position.set(0, -0.398, 0.046);
        const ironVamp = castMesh(new THREE.BoxGeometry(0.132, 0.058, 0.13), m.t5RustyIron);
        ironVamp.position.set(0, -0.412, 0.102);
        g.add(woolShaft, ironCollar, foot, ironVamp);
        break;
      }
    }

    return g;
  }
}
