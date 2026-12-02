import * as THREE from 'three';
import { ItemRarity } from '../../core/items/itemDefinitions';
import { GroundLootDrop, GroundLootVisualKey } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';

export interface GroundLootVisualInstance {
  readonly root: THREE.Group;
  readonly modelPivot: THREE.Group;
  readonly beamMesh: THREE.Mesh;
  readonly haloMesh: THREE.Mesh;
  readonly isGem: boolean;
}

/**
 * Factory producing distinct, recognizable 3D ground drop models for every item type
 * (8 weapons, 3 off-hands, 4 armor slots, 4 accessories, 2 flasks, 2 PoE 2 Skill Gems)
 * with cached geometries/materials and ZERO per-frame allocations!
 */
export class GroundLootMeshFactory {
  // Shared beam & halo geometries
  private readonly beamGeo = new THREE.CylinderGeometry(0.06, 0.24, 2.35, 10, 1, true);
  private readonly haloGeo = new THREE.RingGeometry(0.16, 0.34, 18);

  // Shared item primitive geometries
  private readonly boxUnit = new THREE.BoxGeometry(1, 1, 1);
  private readonly cylUnit = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  private readonly coneUnit = new THREE.ConeGeometry(0.5, 1, 6);
  private readonly sphereUnit = new THREE.SphereGeometry(0.5, 10, 8);
  private readonly torusUnit = new THREE.TorusGeometry(0.45, 0.14, 7, 14);
  private readonly octaUnit = new THREE.OctahedronGeometry(0.24, 0);

  // Shared rarity beam & accent materials
  private readonly beamMats: Record<ItemRarity | 'uncut_gem' | 'level_gem', THREE.MeshBasicMaterial>;
  private readonly haloMats: Record<ItemRarity | 'uncut_gem' | 'level_gem', THREE.MeshBasicMaterial>;
  private readonly rubyGlassMat: THREE.MeshStandardMaterial;
  private readonly sapphireGlassMat: THREE.MeshStandardMaterial;
  private readonly uncutGemMat: THREE.MeshStandardMaterial;
  private readonly levelGemMat: THREE.MeshStandardMaterial;
  private readonly arcaneOrbMat: THREE.MeshStandardMaterial;
  private readonly darkCloakMat: THREE.MeshStandardMaterial;
  private readonly featherRedMat: THREE.MeshStandardMaterial;

  constructor(private readonly materials: PixelMaterialSet) {
    this.beamGeo.translate(0, 1.18, 0);
    this.haloGeo.rotateX(-Math.PI * 0.5);

    const makeBeam = (hex: string, opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

    this.beamMats = {
      normal: makeBeam('#cbd5e1', 0.14),
      magic: makeBeam('#3b82f6', 0.28),
      rare: makeBeam('#fbbf24', 0.38),
      unique: makeBeam('#f97316', 0.44),
      uncut_gem: makeBeam('#2dd4bf', 0.48),
      level_gem: makeBeam('#c084fc', 0.45),
    };

    this.haloMats = {
      normal: makeBeam('#e2e8f0', 0.22),
      magic: makeBeam('#60a5fa', 0.42),
      rare: makeBeam('#fcd34d', 0.55),
      unique: makeBeam('#fb923c', 0.6),
      uncut_gem: makeBeam('#5eead4', 0.65),
      level_gem: makeBeam('#d8b4fe', 0.62),
    };

    this.rubyGlassMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#7f1d1d',
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.15,
    });
    this.sapphireGlassMat = new THREE.MeshStandardMaterial({
      color: '#2563eb',
      emissive: '#1e3a8a',
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.15,
    });
    this.uncutGemMat = new THREE.MeshStandardMaterial({
      color: '#14b8a6',
      emissive: '#2dd4bf',
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.35,
    });
    this.levelGemMat = new THREE.MeshStandardMaterial({
      color: '#a855f7',
      emissive: '#eab308',
      emissiveIntensity: 0.72,
      roughness: 0.15,
      metalness: 0.45,
    });
    this.arcaneOrbMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.7,
      roughness: 0.15,
      metalness: 0.25,
    });
    this.darkCloakMat = new THREE.MeshStandardMaterial({
      color: '#312c38',
      roughness: 0.92,
      metalness: 0.05,
    });
    this.featherRedMat = new THREE.MeshStandardMaterial({
      color: '#b91c1c',
      roughness: 0.82,
      metalness: 0.05,
    });
  }

  private resolveMetalForTier(tier: 1 | 2 | 3 | 4 | 5): THREE.Material {
    if (tier <= 2) return this.materials.gildedGold;
    if (tier === 3) return this.materials.burnishedSteel;
    return this.materials.hammeredIron;
  }

  private addPart(
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    sx: number,
    sy: number,
    sz: number,
    px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  private buildItemGeometry(key: GroundLootVisualKey, tier: 1 | 2 | 3 | 4 | 5): THREE.Group {
    const g = new THREE.Group();
    const metal = this.resolveMetalForTier(tier);
    const wood = this.materials.roughTimber;
    const leather = this.materials.t5DarkLeather;
    const gold = this.materials.gildedGold;

    switch (key) {
      case 'sword': {
        this.addPart(g, this.boxUnit, metal, 0.075, 0.025, 0.72, 0, 0.05, 0.16);
        this.addPart(g, this.coneUnit, metal, 0.075, 0.14, 0.028, 0, 0.05, 0.58, Math.PI * 0.5);
        this.addPart(g, this.boxUnit, gold, 0.26, 0.04, 0.05, 0, 0.055, -0.2);
        this.addPart(g, this.cylUnit, leather, 0.042, 0.22, 0.042, 0, 0.05, -0.32, Math.PI * 0.5);
        this.addPart(g, this.sphereUnit, gold, 0.068, 0.068, 0.068, 0, 0.05, -0.44);
        break;
      }
      case 'mace': {
        this.addPart(g, this.cylUnit, wood, 0.048, 0.68, 0.048, 0, 0.06, -0.05, Math.PI * 0.5);
        this.addPart(g, this.sphereUnit, metal, 0.19, 0.19, 0.21, 0, 0.1, 0.3);
        this.addPart(g, this.boxUnit, gold, 0.25, 0.04, 0.18, 0, 0.1, 0.3);
        this.addPart(g, this.boxUnit, gold, 0.04, 0.25, 0.18, 0, 0.1, 0.3);
        break;
      }
      case 'greathammer': {
        this.addPart(g, this.cylUnit, wood, 0.06, 1.08, 0.06, 0, 0.07, -0.08, Math.PI * 0.5);
        this.addPart(g, this.boxUnit, metal, 0.42, 0.22, 0.24, 0, 0.13, 0.42);
        this.addPart(g, this.boxUnit, gold, 0.46, 0.05, 0.26, 0, 0.13, 0.42);
        break;
      }
      case 'dagger': {
        this.addPart(g, this.coneUnit, metal, 0.055, 0.36, 0.022, 0, 0.04, 0.14, Math.PI * 0.5);
        this.addPart(g, this.boxUnit, gold, 0.15, 0.03, 0.03, 0, 0.04, -0.05);
        this.addPart(g, this.cylUnit, leather, 0.034, 0.15, 0.034, 0, 0.04, -0.14, Math.PI * 0.5);
        break;
      }
      case 'quarterstaff': {
        this.addPart(g, this.cylUnit, wood, 0.05, 1.24, 0.05, 0, 0.05, 0, Math.PI * 0.5);
        this.addPart(g, this.cylUnit, metal, 0.062, 0.16, 0.062, 0, 0.05, 0.56, Math.PI * 0.5);
        this.addPart(g, this.cylUnit, metal, 0.062, 0.16, 0.062, 0, 0.05, -0.56, Math.PI * 0.5);
        this.addPart(g, this.cylUnit, leather, 0.058, 0.26, 0.058, 0, 0.05, 0, Math.PI * 0.5);
        break;
      }
      case 'bow': {
        this.addPart(g, this.boxUnit, wood, 0.045, 0.04, 0.42, 0.14, 0.045, 0.24, 0, -0.42);
        this.addPart(g, this.boxUnit, wood, 0.045, 0.04, 0.42, 0.14, 0.045, -0.24, 0, 0.42);
        this.addPart(g, this.boxUnit, leather, 0.06, 0.05, 0.18, 0.22, 0.05, 0);
        this.addPart(g, this.cylUnit, this.materials.burnishedSteel, 0.012, 0.84, 0.012, 0.02, 0.045, 0, Math.PI * 0.5);
        break;
      }
      case 'wand': {
        this.addPart(g, this.cylUnit, wood, 0.032, 0.46, 0.032, 0, 0.045, -0.02, Math.PI * 0.5);
        this.addPart(g, this.octaUnit, this.arcaneOrbMat, 0.34, 0.34, 0.42, 0, 0.065, 0.25);
        break;
      }
      case 'staff': {
        this.addPart(g, this.cylUnit, wood, 0.048, 1.18, 0.048, 0, 0.06, -0.06, Math.PI * 0.5);
        this.addPart(g, this.torusUnit, gold, 0.24, 0.24, 0.24, 0, 0.09, 0.56, Math.PI * 0.5);
        this.addPart(g, this.octaUnit, this.arcaneOrbMat, 0.44, 0.44, 0.44, 0, 0.1, 0.56);
        break;
      }
      case 'shield': {
        this.addPart(g, this.boxUnit, metal, 0.44, 0.06, 0.56, 0, 0.055, 0);
        this.addPart(g, this.boxUnit, gold, 0.48, 0.035, 0.08, 0, 0.08, 0);
        this.addPart(g, this.sphereUnit, gold, 0.16, 0.09, 0.16, 0, 0.1, 0);
        break;
      }
      case 'focus': {
        this.addPart(g, this.boxUnit, leather, 0.28, 0.07, 0.34, 0, 0.05, 0);
        this.addPart(g, this.boxUnit, gold, 0.3, 0.02, 0.36, 0, 0.085, 0);
        this.addPart(g, this.octaUnit, this.arcaneOrbMat, 0.42, 0.42, 0.42, 0, 0.18, 0);
        break;
      }
      case 'quiver': {
        this.addPart(g, this.cylUnit, leather, 0.18, 0.54, 0.16, 0, 0.09, -0.02, Math.PI * 0.47);
        this.addPart(g, this.cylUnit, gold, 0.2, 0.05, 0.18, 0, 0.11, 0.2, Math.PI * 0.47);
        this.addPart(g, this.boxUnit, this.featherRedMat, 0.05, 0.05, 0.14, -0.04, 0.13, 0.32);
        this.addPart(g, this.boxUnit, this.featherRedMat, 0.05, 0.05, 0.14, 0.04, 0.14, 0.3);
        break;
      }
      case 'helm': {
        this.addPart(g, this.sphereUnit, metal, 0.34, 0.32, 0.34, 0, 0.16, 0);
        this.addPart(g, this.boxUnit, metal, 0.24, 0.14, 0.16, 0, 0.1, 0.12);
        this.addPart(g, this.boxUnit, gold, 0.05, 0.24, 0.32, 0, 0.24, -0.02);
        break;
      }
      case 'chest': {
        this.addPart(g, this.boxUnit, metal, 0.48, 0.16, 0.52, 0, 0.09, 0);
        this.addPart(g, this.boxUnit, gold, 0.52, 0.05, 0.12, 0, 0.16, -0.14);
        this.addPart(g, this.boxUnit, leather, 0.46, 0.06, 0.1, 0, 0.12, 0.2);
        break;
      }
      case 'gloves': {
        this.addPart(g, this.boxUnit, metal, 0.14, 0.08, 0.26, -0.12, 0.05, 0, 0, 0.18);
        this.addPart(g, this.boxUnit, leather, 0.12, 0.06, 0.12, -0.14, 0.05, 0.16, 0, 0.18);
        this.addPart(g, this.boxUnit, metal, 0.14, 0.08, 0.26, 0.12, 0.05, 0.03, 0, -0.2);
        this.addPart(g, this.boxUnit, leather, 0.12, 0.06, 0.12, 0.14, 0.05, 0.19, 0, -0.2);
        break;
      }
      case 'boots': {
        this.addPart(g, this.cylUnit, leather, 0.12, 0.28, 0.12, -0.11, 0.14, -0.04);
        this.addPart(g, this.boxUnit, leather, 0.13, 0.09, 0.26, -0.11, 0.05, 0.05);
        this.addPart(g, this.cylUnit, leather, 0.12, 0.28, 0.12, 0.11, 0.14, -0.02);
        this.addPart(g, this.boxUnit, leather, 0.13, 0.09, 0.26, 0.11, 0.05, 0.07);
        this.addPart(g, this.boxUnit, metal, 0.14, 0.04, 0.14, -0.11, 0.25, -0.04);
        this.addPart(g, this.boxUnit, metal, 0.14, 0.04, 0.14, 0.11, 0.25, -0.02);
        break;
      }
      case 'belt': {
        this.addPart(g, this.torusUnit, leather, 0.38, 0.38, 0.34, 0, 0.06, 0, Math.PI * 0.5);
        this.addPart(g, this.boxUnit, gold, 0.15, 0.08, 0.12, 0, 0.07, 0.18);
        break;
      }
      case 'amulet': {
        this.addPart(g, this.torusUnit, gold, 0.26, 0.26, 0.18, 0, 0.04, -0.04, Math.PI * 0.5);
        this.addPart(g, this.octaUnit, this.rubyGlassMat, 0.42, 0.25, 0.42, 0, 0.06, 0.12);
        break;
      }
      case 'ring': {
        this.addPart(g, this.torusUnit, gold, 0.2, 0.2, 0.2, 0, 0.04, 0, Math.PI * 0.5);
        this.addPart(g, this.octaUnit, this.arcaneOrbMat, 0.26, 0.26, 0.26, 0, 0.07, 0.09);
        break;
      }
      case 'cloak': {
        this.addPart(g, this.boxUnit, this.darkCloakMat, 0.44, 0.1, 0.38, 0, 0.06, 0);
        this.addPart(g, this.boxUnit, this.darkCloakMat, 0.36, 0.07, 0.3, 0, 0.12, 0.02, 0, 0.18);
        this.addPart(g, this.sphereUnit, gold, 0.09, 0.05, 0.09, 0.1, 0.16, 0.06);
        break;
      }
      case 'flask_life': {
        this.addPart(g, this.sphereUnit, this.rubyGlassMat, 0.22, 0.24, 0.22, 0, 0.12, 0);
        this.addPart(g, this.cylUnit, this.rubyGlassMat, 0.09, 0.14, 0.09, 0, 0.25, 0);
        this.addPart(g, this.cylUnit, wood, 0.08, 0.06, 0.08, 0, 0.33, 0);
        break;
      }
      case 'flask_mana': {
        this.addPart(g, this.sphereUnit, this.sapphireGlassMat, 0.22, 0.24, 0.22, 0, 0.12, 0);
        this.addPart(g, this.cylUnit, this.sapphireGlassMat, 0.09, 0.14, 0.09, 0, 0.25, 0);
        this.addPart(g, this.cylUnit, wood, 0.08, 0.06, 0.08, 0, 0.33, 0);
        break;
      }
      case 'uncut_skill_gem': {
        this.addPart(g, this.octaUnit, this.uncutGemMat, 0.95, 1.35, 0.95, 0, 0.28, 0);
        this.addPart(g, this.torusUnit, gold, 0.38, 0.38, 0.24, 0, 0.28, 0, Math.PI * 0.35, 0.4);
        break;
      }
      case 'skill_level_gem': {
        this.addPart(g, this.octaUnit, this.levelGemMat, 0.92, 1.25, 0.92, 0, 0.28, 0);
        this.addPart(g, this.coneUnit, gold, 0.22, 0.18, 0.22, 0, 0.56, 0);
        break;
      }
      case 'uncut_support_gem': {
        this.addPart(g, this.octaUnit, this.arcaneOrbMat, 0.88, 1.15, 0.88, 0, 0.27, 0);
        this.addPart(g, this.torusUnit, gold, 0.34, 0.34, 0.22, 0, 0.27, 0, Math.PI * 0.5, 0);
        break;
      }
      case 'jeweller_orb_lesser': {
        this.addPart(g, this.sphereUnit, this.arcaneOrbMat, 0.32, 0.32, 0.32, 0, 0.26, 0);
        this.addPart(g, this.torusUnit, metal, 0.38, 0.38, 0.2, 0, 0.26, 0, Math.PI * 0.4, 0.3);
        break;
      }
      case 'jeweller_orb_greater': {
        this.addPart(g, this.sphereUnit, this.levelGemMat, 0.36, 0.36, 0.36, 0, 0.28, 0);
        this.addPart(g, this.torusUnit, gold, 0.42, 0.42, 0.22, 0, 0.28, 0, Math.PI * 0.35, 0.4);
        this.addPart(g, this.torusUnit, gold, 0.42, 0.42, 0.22, 0, 0.28, 0, -Math.PI * 0.35, -0.4);
        break;
      }
      case 'jeweller_orb_perfect': {
        this.addPart(g, this.sphereUnit, this.uncutGemMat, 0.4, 0.4, 0.4, 0, 0.3, 0);
        this.addPart(g, this.torusUnit, gold, 0.48, 0.48, 0.24, 0, 0.3, 0, Math.PI * 0.5, 0);
        this.addPart(g, this.torusUnit, gold, 0.48, 0.48, 0.24, 0, 0.3, 0, 0, Math.PI * 0.25);
        this.addPart(g, this.octaUnit, gold, 0.45, 0.45, 0.45, 0, 0.58, 0);
        break;
      }
      case 'gold_coins': {
        this.addPart(g, this.cylUnit, gold, 0.22, 0.045, 0.22, -0.06, 0.03, 0.04);
        this.addPart(g, this.cylUnit, gold, 0.22, 0.045, 0.22, 0.07, 0.03, -0.03);
        this.addPart(g, this.cylUnit, gold, 0.22, 0.055, 0.22, 0.0, 0.065, 0.02);
        this.addPart(g, this.cylUnit, gold, 0.2, 0.045, 0.2, -0.02, 0.11, -0.02, 0.22, 0.4);
        break;
      }
    }

    return g;
  }

  public createDropVisual(drop: GroundLootDrop): GroundLootVisualInstance {
    const root = new THREE.Group();
    const isGem =
      drop.kind === 'uncut_skill_gem' ||
      drop.kind === 'skill_level_gem' ||
      drop.kind === 'uncut_support_gem' ||
      drop.kind === 'jeweller_orb_lesser' ||
      drop.kind === 'jeweller_orb_greater' ||
      drop.kind === 'jeweller_orb_perfect';
    const matKey: ItemRarity | 'uncut_gem' | 'level_gem' =
      drop.kind === 'uncut_skill_gem' || drop.kind === 'uncut_support_gem'
        ? 'uncut_gem'
        : drop.kind === 'skill_level_gem' || drop.kind === 'jeweller_orb_greater'
          ? 'level_gem'
          : drop.rarity;

    const beamMesh = new THREE.Mesh(this.beamGeo, this.beamMats[matKey]);
    beamMesh.scale.y = drop.isPrologueSword
      ? 1.25
      : drop.kind === 'gold_coins'
        ? 0.55
        : drop.rarity === 'normal' && !isGem
          ? 0.42
          : drop.rarity === 'magic'
            ? 0.78
            : 1.05;
    root.add(beamMesh);

    const haloMesh = new THREE.Mesh(this.haloGeo, this.haloMats[matKey]);
    haloMesh.position.y = 0.025;
    root.add(haloMesh);

    const modelPivot = this.buildItemGeometry(drop.visualModelKey, drop.tier);
    root.add(modelPivot);

    return { root, modelPivot, beamMesh, haloMesh, isGem };
  }

  public updateDropVisual(
    vis: GroundLootVisualInstance,
    drop: GroundLootDrop,
    elapsedTime: number
  ): void {
    vis.root.position.set(drop.x, 0, drop.z);
    const bob = drop.grounded && vis.isGem ? Math.sin(elapsedTime * 3.4 + drop.x) * 0.07 : 0;
    vis.modelPivot.position.y = drop.y + bob;
    vis.modelPivot.rotation.y = drop.grounded && vis.isGem ? drop.rotY + elapsedTime * 1.45 : drop.rotY;

    const pulse = 0.88 + Math.sin(elapsedTime * 4.2 + drop.z) * 0.14;
    vis.haloMesh.scale.set(pulse, 1, pulse);
    vis.beamMesh.visible = drop.grounded || drop.bounceCount > 0;
  }

  public dispose(): void {
    this.beamGeo.dispose();
    this.haloGeo.dispose();
    this.boxUnit.dispose();
    this.cylUnit.dispose();
    this.coneUnit.dispose();
    this.sphereUnit.dispose();
    this.torusUnit.dispose();
    this.octaUnit.dispose();
    Object.values(this.beamMats).forEach((m) => m.dispose());
    Object.values(this.haloMats).forEach((m) => m.dispose());
    this.rubyGlassMat.dispose();
    this.sapphireGlassMat.dispose();
    this.uncutGemMat.dispose();
    this.levelGemMat.dispose();
    this.arcaneOrbMat.dispose();
    this.darkCloakMat.dispose();
    this.featherRedMat.dispose();
  }
}
