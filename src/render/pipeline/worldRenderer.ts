import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AilmentType, getDominantVisualAilment } from '../../core/combat/ailmentSystem';
import type { EnemySurfaceKind } from '../../core/combat/impactProfile';
import { GameSettings, LightingPresetId } from '../../core/config/settings';
import { Vec2, clamp, damp } from '../../core/math/vec2';
import { ACT1_RIFT_POS, ACT1_SWORD_POS } from '../../core/world/act1Data';
import type { GroundSurfaceKind } from '../../core/world/surfaceResolver';
import {
  CombatHitFeedback,
  EnemyRarity,
  EnemySimState,
  InterpolatedPlayerView,
  PolygonWorld,
  StaticCollider,
} from '../../core/world/polygonWorld';
import type { CombatBodyController, CombatBodyEvent } from '../actors/combatBodyController';
import { GoblinRig } from '../actors/goblinRig';
import { GroundLootMeshFactory, GroundLootVisualInstance } from '../actors/groundLootMeshes';
import { SkeletonArcherRig } from '../actors/skeletonArcherRig';
import { WandererRig } from '../actors/wandererRig';
import { ZombieBasicRig } from '../actors/zombieBasicRig';
import { ZombieBruteRig } from '../actors/zombieBruteRig';
import { ImpactVfxPool } from '../effects/impactVfxPool';
import { Act1ForestEnvironment } from '../environment/act1ForestScene';
import { ClassSelectDiorama } from '../environment/classSelectDiorama';
import { VillageHubEnvironment } from '../environment/villageHubScene';

export type ScreenRenderMode = 'MAIN_MENU' | 'CLASS_SELECT' | 'GAMEPLAY';

function easeInOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface CircleTelegraphVisual {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
}

interface LineTelegraphVisual {
  group: THREE.Group;
  baseMesh: THREE.Mesh;
  borderMesh: THREE.Mesh;
  waveMesh: THREE.Mesh;
}

interface EnemyRigLike {
  readonly root: THREE.Group;
  readonly bodyController: CombatBodyController;
  update(
    enemy: EnemySimState,
    dt: number,
    isHovered: boolean,
    highlightEnabled: boolean,
    colliders?: readonly StaticCollider[]
  ): void;
  dispose(): void;
}
import { SanctuaryEnvironment } from '../environment/sanctuaryScene';
import { PixelMaterialSet, createValheimMaterialLibrary } from '../textures/valheimTextureFactory';

const RetroDitherVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uDitherStrength: { value: 0.35 },
    uVignetteStrength: { value: 0.48 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uDitherStrength;
    uniform float uVignetteStrength;
    varying vec2 vUv;

    float bayer4x4(vec2 pos) {
      int x = int(mod(pos.x, 4.0));
      int y = int(mod(pos.y, 4.0));
      int index = x + y * 4;
      if (index == 0) return 0.0 / 16.0;
      if (index == 1) return 8.0 / 16.0;
      if (index == 2) return 2.0 / 16.0;
      if (index == 3) return 10.0 / 16.0;
      if (index == 4) return 12.0 / 16.0;
      if (index == 5) return 4.0 / 16.0;
      if (index == 6) return 14.0 / 16.0;
      if (index == 7) return 6.0 / 16.0;
      if (index == 8) return 3.0 / 16.0;
      if (index == 9) return 11.0 / 16.0;
      if (index == 10) return 1.0 / 16.0;
      if (index == 11) return 9.0 / 16.0;
      if (index == 12) return 15.0 / 16.0;
      if (index == 13) return 7.0 / 16.0;
      if (index == 14) return 13.0 / 16.0;
      return 5.0 / 16.0;
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      if (uDitherStrength > 0.001) {
        float b = bayer4x4(gl_FragCoord.xy) - 0.5;
        float levels = mix(96.0, 28.0, uDitherStrength);
        col = floor((col + b * (0.032 * uDitherStrength)) * levels + 0.5) / levels;
      }

      vec2 centered = vUv - 0.5;
      float distSq = dot(centered, centered);
      float vig = clamp(1.0 - distSq * (1.35 * uVignetteStrength), 0.25, 1.0);
      col *= vig;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

interface PresetPalette {
  skyColor: string;
  fogColor: string;
  baseFogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  moonColor: string;
  moonIntensity: number;
}

const LIGHTING_PRESETS: Record<LightingPresetId, PresetPalette> = {
  valheim_mist: {
    skyColor: '#131c27',
    fogColor: '#182433',
    baseFogDensity: 0.038,
    hemiSky: '#5878a0',
    hemiGround: '#1b1815',
    hemiIntensity: 0.75,
    moonColor: '#9ab9e0',
    moonIntensity: 1.08,
  },
  diablo_catacombs: {
    skyColor: '#090b10',
    fogColor: '#0a0d13',
    baseFogDensity: 0.056,
    hemiSky: '#2c3648',
    hemiGround: '#120e0c',
    hemiIntensity: 0.38,
    moonColor: '#566b88',
    moonIntensity: 0.45,
  },
  ember_dusk: {
    skyColor: '#21161c',
    fogColor: '#2a1b21',
    baseFogDensity: 0.034,
    hemiSky: '#b56e57',
    hemiGround: '#211512',
    hemiIntensity: 0.8,
    moonColor: '#f2a672',
    moonIntensity: 1.25,
  },
};

export interface ScreenProjection {
  x: number;
  y: number;
  visible: boolean;
}

export class WorldRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly retroPass: ShaderPass;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly directionalMoon: THREE.DirectionalLight;
  private readonly fog: THREE.FogExp2;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickNdc = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly classPedestalPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
  private readonly tempVec3 = new THREE.Vector3();
  private readonly scratchBgColor = new THREE.Color('#131c27');

  private materials: PixelMaterialSet;
  public environment: SanctuaryEnvironment;
  public act1Environment: Act1ForestEnvironment | null = null;
  public villageHubEnvironment: VillageHubEnvironment | null = null;
  public classSelectDiorama: ClassSelectDiorama;
  private activeEnvLightingMode: 'preset' | 'act1_night' | 'village_hub' = 'preset';
  private heroRig: WandererRig;
  private world: PolygonWorld;
  private readonly introPlayerView = {} as InterpolatedPlayerView;
  private readonly circleTelegraphs: CircleTelegraphVisual[] = [];
  private readonly lineTelegraphs: LineTelegraphVisual[] = [];
  private readonly telegraphGeoms: THREE.BufferGeometry[] = [];
  private readonly telegraphMats: THREE.Material[] = [];
  private readonly enemyRigs = new Map<string, EnemyRigLike>();
  private readonly enemyAuraRings = new Map<
    string,
    { eliteRing: THREE.Mesh; statusRing: THREE.Mesh }
  >();
  private readonly lootVisuals = new Map<string, GroundLootVisualInstance>();
  private lootFactory!: GroundLootMeshFactory;
  private readonly eliteRingGeo = new THREE.RingGeometry(0.48, 0.72, 24);
  private readonly statusRingGeo = new THREE.RingGeometry(0.32, 0.44, 20);
  private readonly eliteRingMats: Record<Exclude<EnemyRarity, 'normal'>, THREE.MeshBasicMaterial>;
  private readonly ailmentRingMats: Record<AilmentType, THREE.MeshBasicMaterial>;
  private readonly heroStatusRing: THREE.Mesh;
  private readonly heroStatusVfxGroup = new THREE.Group();
  private readonly heroStatusMotes: THREE.Mesh[] = [];
  private readonly heroStatusMoteGeo = new THREE.OctahedronGeometry(0.055, 0);
  private readonly projectileMeshes = new Map<string, THREE.Group>();
  private elapsedClock = 0;
  private readonly arrowShaftGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.82, 5);
  private readonly arrowHeadGeo = new THREE.ConeGeometry(0.032, 0.13, 4);
  private readonly arrowFletchGeo = new THREE.BoxGeometry(0.068, 0.018, 0.12);
  private readonly arrowTrailGeo = new THREE.BoxGeometry(0.035, 0.035, 0.55);
  private readonly arrowFletchMat = new THREE.MeshBasicMaterial({ color: '#e53e3e' });
  private readonly arrowTrailMat = new THREE.MeshBasicMaterial({
    color: '#9bf2ff',
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  private readonly camTarget = new THREE.Vector3(0, 0.9, 3.6);
  private targetZoom = 12.2;
  private smoothedZoom = 12.2;
  private hasAimWorld = false;
  private aimWorldX = 0;
  private aimWorldZ = 0;
  private lookAheadX = 0;
  private lookAheadZ = 0;
  private camKickX = 0;
  private camKickZ = 0;
  private menuOrbitAngle = 0.65;
  private currentSettings: GameSettings;
  private lastKnownStep = 0;
  private lastSyncedWorldMode = '';
  public readonly impactVfx = new ImpactVfxPool();
  private readonly scratchBodyEvents: CombatBodyEvent[] = [];
  private onBodyAudioEvent?: (ev: {
    kind: 'touchdown' | 'wall_hit' | 'freeze_shatter';
    mass: number;
    surfaceKind: EnemySurfaceKind;
    isWall: boolean;
  }) => void;

  constructor(container: HTMLElement, world: PolygonWorld, initialSettings: GameSettings) {
    this.world = world;
    this.currentSettings = structuredClone(initialSettings);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.imageRendering = 'pixelated';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#182433', 0.038);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color('#131c27');

    this.camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 240);

    this.hemiLight = new THREE.HemisphereLight('#5878a0', '#1b1815', 0.75);
    this.scene.add(this.hemiLight);

    this.directionalMoon = new THREE.DirectionalLight('#9ab9e0', 1.08);
    this.directionalMoon.position.set(16, 26, 14);
    this.directionalMoon.castShadow = true;
    this.directionalMoon.shadow.camera.left = -24;
    this.directionalMoon.shadow.camera.right = 24;
    this.directionalMoon.shadow.camera.top = 24;
    this.directionalMoon.shadow.camera.bottom = -24;
    this.directionalMoon.shadow.camera.near = 2;
    this.directionalMoon.shadow.camera.far = 72;
    this.directionalMoon.shadow.bias = -0.0008;
    this.scene.add(this.directionalMoon);
    this.scene.add(this.directionalMoon.target);

    this.materials = createValheimMaterialLibrary(world.seed);
    this.lootFactory = new GroundLootMeshFactory(this.materials);
    this.eliteRingGeo.rotateX(-Math.PI * 0.5);
    this.statusRingGeo.rotateX(-Math.PI * 0.5);
    const makeAuraMat = (hex: string, opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    this.eliteRingMats = {
      magic: makeAuraMat('#3b82f6', 0.55),
      rare: makeAuraMat('#fbbf24', 0.65),
      boss: makeAuraMat('#ef4444', 0.72),
    };
    this.ailmentRingMats = {
      ignite: makeAuraMat('#f97316', 0.62),
      chill: makeAuraMat('#38bdf8', 0.56),
      freeze: makeAuraMat('#93c5fd', 0.75),
      shock: makeAuraMat('#facc15', 0.66),
      bleed: makeAuraMat('#ef4444', 0.62),
      poison: makeAuraMat('#22c55e', 0.62),
    };

    // Pre-allocated zero-GC 3D Ailment VFX on the Hero (when hit by enemy Ignite/Chill/Freeze/Shock/Bleed/Poison)
    this.heroStatusRing = new THREE.Mesh(this.statusRingGeo, this.ailmentRingMats.ignite);
    this.heroStatusRing.visible = false;
    this.scene.add(this.heroStatusRing);
    this.heroStatusVfxGroup.visible = false;
    for (let i = 0; i < 10; i++) {
      const mote = new THREE.Mesh(this.heroStatusMoteGeo, this.ailmentRingMats.ignite);
      this.heroStatusVfxGroup.add(mote);
      this.heroStatusMotes.push(mote);
    }
    this.scene.add(this.heroStatusVfxGroup);

    this.environment = new SanctuaryEnvironment(world, this.materials);
    this.classSelectDiorama = new ClassSelectDiorama(this.materials);
    this.heroRig = new WandererRig(this.materials);
    Object.assign(this.introPlayerView, world.getInterpolatedPlayer(1));

    this.scene.add(this.environment.group);
    this.scene.add(this.impactVfx.group);
    this.scene.add(this.classSelectDiorama.group);
    this.scene.add(this.heroRig.root);
    this.scene.add(this.heroRig.weaponTrailMesh);
    this.initTelegraphPool();

    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.55,
      0.48,
      0.78
    );
    this.retroPass = new ShaderPass(RetroDitherVignetteShader);
    const outputPass = new OutputPass();

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.retroPass);
    this.composer.addPass(outputPass);

    this.targetZoom = initialSettings.gameplay.cameraZoom;
    this.smoothedZoom = initialSettings.gameplay.cameraZoom;
    this.applySettings(initialSettings);
    this.handleResize();

    (window as unknown as Record<string, unknown>)['__BEZDARI_PERF__'] = () => ({
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      enemies: this.world.enemies.length,
    });
  }

  private initTelegraphPool(): void {
    const circleFillGeo = new THREE.CircleGeometry(1, 44);
    circleFillGeo.rotateX(-Math.PI * 0.5);
    const circleBorderGeo = new THREE.RingGeometry(0.955, 1.0, 44);
    circleBorderGeo.rotateX(-Math.PI * 0.5);

    const linePlaneGeo = new THREE.PlaneGeometry(1, 1);
    linePlaneGeo.rotateX(-Math.PI * 0.5);
    linePlaneGeo.translate(0, 0, 0.5);

    this.telegraphGeoms.push(circleFillGeo, circleBorderGeo, linePlaneGeo);

    const baseFillMat = new THREE.MeshBasicMaterial({
      color: '#B91C1C',
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerProgressMat = new THREE.MeshBasicMaterial({
      color: '#EF4444',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const borderMat = new THREE.MeshBasicMaterial({
      color: '#F87171',
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.telegraphMats.push(baseFillMat, innerProgressMat, borderMat);

    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const baseCircle = new THREE.Mesh(circleFillGeo, baseFillMat);
      const borderRing = new THREE.Mesh(circleBorderGeo, borderMat);
      borderRing.position.y = 0.004;
      const fillMesh = new THREE.Mesh(circleFillGeo, innerProgressMat);
      fillMesh.position.y = 0.002;
      group.add(baseCircle, fillMesh, borderRing);
      group.visible = false;
      this.scene.add(group);
      this.circleTelegraphs.push({ group, fillMesh });
    }

    const lineBorderMat = new THREE.MeshBasicMaterial({
      color: '#ff4b4b',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.telegraphMats.push(lineBorderMat);

    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const baseMesh = new THREE.Mesh(linePlaneGeo, baseFillMat);
      baseMesh.position.y = 0.002;
      const borderMesh = new THREE.Mesh(linePlaneGeo, lineBorderMat);
      borderMesh.position.y = 0.0;
      const waveMesh = new THREE.Mesh(linePlaneGeo, innerProgressMat);
      waveMesh.position.y = 0.005;
      group.add(borderMesh, baseMesh, waveMesh);
      group.visible = false;
      this.scene.add(group);
      this.lineTelegraphs.push({ group, baseMesh, borderMesh, waveMesh });
    }
  }

  private disposeTelegraphPool(): void {
    for (const ct of this.circleTelegraphs) this.scene.remove(ct.group);
    for (const lt of this.lineTelegraphs) this.scene.remove(lt.group);
    this.circleTelegraphs.length = 0;
    this.lineTelegraphs.length = 0;
    for (const g of this.telegraphGeoms) g.dispose();
    for (const m of this.telegraphMats) m.dispose();
    this.telegraphGeoms.length = 0;
    this.telegraphMats.length = 0;
  }

  private syncTelegraphs(): void {
    let cIdx = 0;
    let lIdx = 0;
    for (const t of this.world.activeTelegraphs) {
      const prog = clamp(t.progress, 0.02, 1);
      if (t.kind === 'circle' && cIdx < this.circleTelegraphs.length) {
        const cv = this.circleTelegraphs[cIdx++]!;
        cv.group.visible = true;
        cv.group.position.set(t.x, 0.042, t.z);
        cv.group.scale.set(t.radius, 1, t.radius);
        cv.fillMesh.scale.set(prog, 1, prog);
      } else if (t.kind === 'line' && lIdx < this.lineTelegraphs.length) {
        const lv = this.lineTelegraphs[lIdx++]!;
        lv.group.visible = true;
        lv.group.position.set(t.x, 0.042, t.z);
        lv.group.rotation.y = t.angle;
        lv.borderMesh.scale.set(t.width + 0.16, 1, t.length + 0.08);
        lv.baseMesh.scale.set(t.width, 1, t.length);
        lv.waveMesh.scale.set(t.width, 1, Math.max(0.05, t.length * prog));
      }
    }
    for (let i = cIdx; i < this.circleTelegraphs.length; i++) {
      this.circleTelegraphs[i]!.group.visible = false;
    }
    for (let i = lIdx; i < this.lineTelegraphs.length; i++) {
      this.lineTelegraphs[i]!.group.visible = false;
    }
  }

  public syncEnvironmentMode(screenMode: ScreenRenderMode = 'GAMEPLAY'): void {
    if (this.lastSyncedWorldMode && this.lastSyncedWorldMode !== this.world.worldMode) {
      this.impactVfx.clearAll();
      this.camKickX = 0;
      this.camKickZ = 0;
    }
    this.lastSyncedWorldMode = this.world.worldMode;

    if (screenMode === 'CLASS_SELECT') {
      this.environment.setStaticSanctuaryVisible(false);
      if (this.act1Environment) this.act1Environment.group.visible = false;
      if (this.villageHubEnvironment) this.villageHubEnvironment.group.visible = false;
      this.classSelectDiorama.setVisible(true);
      this.heroRig.root.visible = false;
      this.heroRig.weaponTrailMesh.visible = false;
      this.applyAct1NightLighting();
      return;
    }

    this.classSelectDiorama.setVisible(false);
    this.heroRig.root.visible = true;
    this.heroRig.weaponTrailMesh.visible = true;

    if (screenMode === 'MAIN_MENU' || this.world.worldMode === 'sandbox') {
      this.environment.setStaticSanctuaryVisible(true);
      if (this.act1Environment) this.act1Environment.group.visible = false;
      if (this.villageHubEnvironment) this.villageHubEnvironment.group.visible = false;
      if (this.activeEnvLightingMode !== 'preset') {
        this.activeEnvLightingMode = 'preset';
        this.applySettings(this.currentSettings);
      }
    } else if (this.world.worldMode === 'village_hub') {
      this.environment.setStaticSanctuaryVisible(false);
      if (this.act1Environment) this.act1Environment.group.visible = false;
      if (!this.villageHubEnvironment) {
        this.villageHubEnvironment = new VillageHubEnvironment(this.world, this.materials);
        this.scene.add(this.villageHubEnvironment.group);
      }
      this.villageHubEnvironment.group.visible = true;
      this.applyVillageHubLighting();
    } else {
      this.environment.setStaticSanctuaryVisible(false);
      if (this.villageHubEnvironment) this.villageHubEnvironment.group.visible = false;
      if (!this.act1Environment) {
        this.act1Environment = new Act1ForestEnvironment(this.world, this.materials);
        this.scene.add(this.act1Environment.group);
      }
      this.act1Environment.group.visible = true;
      this.applyAct1NightLighting();
    }
  }

  private applyAct1NightLighting(): void {
    this.activeEnvLightingMode = 'act1_night';
    const presetId = this.currentSettings.display.lightingPreset;
    const fogMult = Math.max(0, this.currentSettings.display.fogDensity);

    if (presetId === 'diablo_catacombs') {
      this.scratchBgColor.set('#06080E');
      this.scene.background = this.scratchBgColor;
      this.fog.color.set('#090C14');
      this.fog.density = 0.0155 * fogMult;
      this.hemiLight.color.set('#36445C');
      this.hemiLight.groundColor.set('#12161E');
      this.hemiLight.intensity = 0.6;
      this.directionalMoon.color.set('#748DB5');
      this.directionalMoon.intensity = 0.94;
      this.act1Environment?.interactiveFog.setBaseFogColor('#080A11');
      return;
    }

    if (presetId === 'ember_dusk') {
      this.scratchBgColor.set('#181018');
      this.scene.background = this.scratchBgColor;
      this.fog.color.set('#22161E');
      this.fog.density = 0.0112 * fogMult;
      this.hemiLight.color.set('#965D51');
      this.hemiLight.groundColor.set('#241615');
      this.hemiLight.intensity = 0.92;
      this.directionalMoon.color.set('#E39A6F');
      this.directionalMoon.intensity = 1.48;
      this.act1Environment?.interactiveFog.setBaseFogColor('#1D1219');
      return;
    }

    this.scratchBgColor.set('#0B101C');
    this.scene.background = this.scratchBgColor;
    this.fog.color.set('#0F1726');
    this.fog.density = 0.0115 * fogMult;
    this.hemiLight.color.set('#56749C');
    this.hemiLight.groundColor.set('#1E2634');
    this.hemiLight.intensity = 0.95;
    this.directionalMoon.color.set('#8FB4DE');
    this.directionalMoon.intensity = 1.48;
    this.act1Environment?.interactiveFog.setBaseFogColor('#0B101B');
  }

  private applyVillageHubLighting(): void {
    this.activeEnvLightingMode = 'village_hub';
    const presetId = this.currentSettings.display.lightingPreset;
    const fogMult = Math.max(0, this.currentSettings.display.fogDensity);

    if (presetId === 'diablo_catacombs') {
      this.scratchBgColor.set('#090B12');
      this.scene.background = this.scratchBgColor;
      this.fog.color.set('#0D101A');
      this.fog.density = 0.012 * fogMult;
      this.hemiLight.color.set('#4D5970');
      this.hemiLight.groundColor.set('#1E1815');
      this.hemiLight.intensity = 0.74;
      this.directionalMoon.color.set('#869EC2');
      this.directionalMoon.intensity = 1.04;
      this.villageHubEnvironment?.interactiveFog.setBaseFogColor('#0D101A');
      return;
    }

    if (presetId === 'ember_dusk') {
      this.scratchBgColor.set('#1A1318');
      this.scene.background = this.scratchBgColor;
      this.fog.color.set('#24191F');
      this.fog.density = 0.0088 * fogMult;
      this.hemiLight.color.set('#A66F5D');
      this.hemiLight.groundColor.set('#2E2019');
      this.hemiLight.intensity = 1.04;
      this.directionalMoon.color.set('#EAA97E');
      this.directionalMoon.intensity = 1.46;
      this.villageHubEnvironment?.interactiveFog.setBaseFogColor('#21171D');
      return;
    }

    this.scratchBgColor.set('#111520');
    this.scene.background = this.scratchBgColor;
    this.fog.color.set('#161B28');
    this.fog.density = 0.009 * fogMult;
    this.hemiLight.color.set('#7A88A8');
    this.hemiLight.groundColor.set('#2C241E');
    this.hemiLight.intensity = 1.05;
    this.directionalMoon.color.set('#B4C8E6');
    this.directionalMoon.intensity = 1.42;
    this.villageHubEnvironment?.interactiveFog.setBaseFogColor('#161B28');
  }

  public updateClassSelectHover(clientX: number, clientY: number): number {
    this.pickNdc.set(
      (clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      -(clientY / Math.max(1, window.innerHeight)) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pickNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.classPedestalPlane, this.tempVec3);
    const slot = hit ? this.classSelectDiorama.pickSlotAtWorldX(hit.x, hit.z) : -1;
    this.classSelectDiorama.setHoveredSlot(slot);
    return slot;
  }

  public getClassSelectPedestalScreenPos(slotIndex: number): ScreenProjection {
    const sx = this.classSelectDiorama.slotPositionsX[slotIndex] ?? 0;
    const oz = ClassSelectDiorama.STAGE_ORIGIN.z;
    return this.projectWorldToScreen(sx, 1.02, oz);
  }

  public snapCameraToPlayer(): void {
    const p = this.world.player.position;
    this.smoothedZoom = this.targetZoom;
    this.lookAheadX = 0;
    this.lookAheadZ = 0;
    this.camTarget.set(p.x, 1.05, p.z);
  }

  public spawnAct1Splinters(worldX: number, worldZ: number, count = 8): void {
    this.act1Environment?.spawnSplinterBurst(worldX, worldZ, count);
  }

  public spawnBossEarthShatter(worldX: number, worldZ: number, radius = 2.8, heavy = true): void {
    this.act1Environment?.spawnEarthShatter(worldX, worldZ, radius, heavy);
  }

  public spawnBossChargeDust(worldX: number, worldZ: number): void {
    this.act1Environment?.spawnChargeDust(worldX, worldZ, 3, 0.7);
  }

  public setBodyAudioCallback(
    cb: (ev: {
      kind: 'touchdown' | 'wall_hit' | 'freeze_shatter';
      mass: number;
      surfaceKind: EnemySurfaceKind;
      isWall: boolean;
    }) => void
  ): void {
    this.onBodyAudioEvent = cb;
  }

  public triggerCameraKick(angle: number, strength: number): void {
    this.camKickX += Math.sin(angle) * strength;
    this.camKickZ += Math.cos(angle) * strength;
    const mag = Math.hypot(this.camKickX, this.camKickZ);
    if (mag > 0.26) {
      const s = 0.26 / mag;
      this.camKickX *= s;
      this.camKickZ *= s;
    }
  }

  public spawnCombatImpact(hit: CombatHitFeedback): void {
    this.impactVfx.spawnHit(hit);
  }

  public applyCorpseImpulse(x: number, z: number, radius: number, force: number): void {
    for (let i = 0; i < this.world.enemies.length; i++) {
      const enemy = this.world.enemies[i]!;
      if (enemy.aiState !== 'dead') continue;
      const rig = this.enemyRigs.get(enemy.id);
      if (rig) {
        rig.bodyController.applyAoEImpulse(x, z, radius, force, enemy);
      }
    }
  }

  public rebuildForWorld(world: PolygonWorld): void {
    this.world = world;
    this.impactVfx.clearAll();
    this.camKickX = 0;
    this.camKickZ = 0;
    for (const rig of this.enemyRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.enemyRigs.clear();
    for (const aura of this.enemyAuraRings.values()) {
      this.scene.remove(aura.eliteRing);
      this.scene.remove(aura.statusRing);
    }
    this.enemyAuraRings.clear();
    for (const lv of this.lootVisuals.values()) {
      this.scene.remove(lv.root);
    }
    this.lootVisuals.clear();
    this.lootFactory.dispose();
    this.disposeTelegraphPool();

    if (this.act1Environment) {
      this.scene.remove(this.act1Environment.group);
      this.act1Environment.dispose();
      this.act1Environment = null;
    }
    if (this.villageHubEnvironment) {
      this.scene.remove(this.villageHubEnvironment.group);
      this.villageHubEnvironment.dispose();
      this.villageHubEnvironment = null;
    }
    this.scene.remove(this.classSelectDiorama.group);
    this.classSelectDiorama.dispose();

    this.scene.remove(this.environment.group);
    this.scene.remove(this.heroRig.root);
    this.scene.remove(this.heroRig.weaponTrailMesh);
    this.heroRig.dispose();
    this.materials.dispose();

    this.materials = createValheimMaterialLibrary(world.seed);
    this.lootFactory = new GroundLootMeshFactory(this.materials);
    this.environment = new SanctuaryEnvironment(world, this.materials);
    this.classSelectDiorama = new ClassSelectDiorama(this.materials);
    this.heroRig = new WandererRig(this.materials);
    Object.assign(this.introPlayerView, world.getInterpolatedPlayer(1));

    this.scene.add(this.environment.group);
    this.scene.add(this.impactVfx.group);
    this.scene.add(this.classSelectDiorama.group);
    this.scene.add(this.heroRig.root);
    this.scene.add(this.heroRig.weaponTrailMesh);
    this.initTelegraphPool();
    this.lastKnownStep = world.player.stepCount;
    this.applySettings(this.currentSettings);
    this.syncEnvironmentMode('GAMEPLAY');
  }

  public pickHoveredEnemy(clientX: number, clientY: number): string | null {
    if (this.world.enemies.length === 0) return null;

    this.pickNdc.set(
      (clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      -(clientY / Math.max(1, window.innerHeight)) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pickNdc, this.camera);

    // Fast O(N) analytical ray-to-body distance check (zero mesh triangle raycasting!)
    let bestRayId: string | null = null;
    let bestRayScore = 1.0;
    for (const e of this.world.enemies) {
      if (e.aiState === 'dead') continue;
      const bodyY =
        e.kind === 'zombie_brute'
          ? 1.45
          : e.kind === 'skeleton_archer'
            ? 0.92
            : e.kind === 'zombie_basic'
              ? 0.86
              : 0.72;
      const hitRad = e.kind === 'zombie_brute' ? 1.25 : 0.62;
      this.tempVec3.set(e.x, bodyY, e.z);
      const dSq = this.raycaster.ray.distanceSqToPoint(this.tempVec3);
      const normScore = dSq / (hitRad * hitRad);
      if (normScore < bestRayScore) {
        bestRayScore = normScore;
        bestRayId = e.id;
      }
    }
    if (bestRayId) return bestRayId;

    // Generous ARPG cursor magnetism fallback on ground plane
    const groundPt = this.raycaster.ray.intersectPlane(this.groundPlane, this.tempVec3);
    if (!groundPt) return null;
    let bestId: string | null = null;
    let bestScore = 1.0;
    for (const e of this.world.enemies) {
      if (e.aiState === 'dead') continue;
      const maxD = e.kind === 'zombie_brute' ? 1.65 : 0.9;
      const d = Math.hypot(e.x - groundPt.x, e.z - groundPt.z) / maxD;
      if (d < bestScore) {
        bestScore = d;
        bestId = e.id;
      }
    }
    return bestId;
  }

  public screenToGroundXZ(clientX: number, clientY: number): Vec2 | null {
    this.pickNdc.set(
      (clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      -(clientY / Math.max(1, window.innerHeight)) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pickNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.tempVec3);
    if (!hit) return null;
    return { x: hit.x, z: hit.z };
  }

  public projectWorldToScreen(worldX: number, worldY: number, worldZ: number): ScreenProjection {
    this.tempVec3.set(worldX, worldY, worldZ).project(this.camera);
    const visible = this.tempVec3.z >= -1 && this.tempVec3.z <= 1;
    return {
      x: (this.tempVec3.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this.tempVec3.y * 0.5 + 0.5) * window.innerHeight,
      visible,
    };
  }

  public applySettings(settings: GameSettings): void {
    this.currentSettings = structuredClone(settings);
    this.targetZoom = settings.gameplay.cameraZoom;
    const d = settings.display;
    const preset = LIGHTING_PRESETS[d.lightingPreset];

    if (this.activeEnvLightingMode === 'act1_night') {
      this.applyAct1NightLighting();
    } else if (this.activeEnvLightingMode === 'village_hub') {
      this.applyVillageHubLighting();
    } else {
      this.scratchBgColor.set(preset.skyColor);
      this.scene.background = this.scratchBgColor;
      this.fog.color.set(preset.fogColor);
      this.fog.density = preset.baseFogDensity * d.fogDensity * 0.72;
      this.environment?.interactiveFog.setBaseFogColor(preset.fogColor);

      this.hemiLight.color.set(preset.hemiSky);
      this.hemiLight.groundColor.set(preset.hemiGround);
      this.hemiLight.intensity = preset.hemiIntensity;

      this.directionalMoon.color.set(preset.moonColor);
      this.directionalMoon.intensity = preset.moonIntensity;
    }

    const shadowsOn = d.shadows !== 'off';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.directionalMoon.castShadow = shadowsOn;
    const mapRes = d.shadows === 'high' ? 2048 : 1024;
    if (this.directionalMoon.shadow.mapSize.x !== mapRes) {
      this.directionalMoon.shadow.mapSize.set(mapRes, mapRes);
      this.directionalMoon.shadow.map?.dispose();
      this.directionalMoon.shadow.map = null;
    }

    this.bloomPass.strength = d.bloomIntensity;
    this.retroPass.uniforms['uDitherStrength']!.value = d.retroDither;
    this.heroRig?.setFootArcsVisible(settings.hud.showFootArcs);

    this.handleResize();
  }

  public handleResize(): void {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    const pixelStep = clamp(this.currentSettings.display.pixelStep, 1, 3);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const renderW = Math.max(320, Math.floor((w * dpr) / pixelStep));
    const renderH = Math.max(200, Math.floor((h * dpr) / pixelStep));

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(renderW, renderH, false);
    this.composer.setSize(renderW, renderH);
    this.bloomPass.resolution.set(
      Math.max(160, Math.floor(renderW * 0.5)),
      Math.max(100, Math.floor(renderH * 0.5))
    );
    this.retroPass.uniforms['uResolution']!.value.set(renderW, renderH);
  }

  public setTargetZoom(zoom: number): void {
    this.targetZoom = clamp(zoom, 5.6, 21.5);
    this.currentSettings.gameplay.cameraZoom = this.targetZoom;
  }

  public setCursorAimWorld(pt: Vec2 | null): void {
    if (pt) {
      this.hasAimWorld = true;
      this.aimWorldX = pt.x;
      this.aimWorldZ = pt.z;
    } else {
      this.hasAimWorld = false;
    }
  }

  public triggerHeroHurtFlinch(impactAngle: number, heavy: boolean): void {
    this.heroRig?.triggerHeroHurtFlinch(impactAngle, heavy);
  }

  public renderFrame(
    playerView: InterpolatedPlayerView,
    dt: number,
    screenMode: ScreenRenderMode,
    hoveredEnemyId: string | null,
    onFootstepSound?: (stepIndex: number, isBarefoot: boolean, surface: GroundSurfaceKind) => void
  ): void {
    this.syncEnvironmentMode(screenMode);
    const torchMult = this.currentSettings.display.torchIntensity;
    this.elapsedClock += dt;

    if (screenMode === 'CLASS_SELECT') {
      this.classSelectDiorama.update(dt);
      const oz = ClassSelectDiorama.STAGE_ORIGIN.z;
      this.camTarget.set(0, 1.22, oz);
      this.camera.position.set(0, 3.05, oz + 9.4);
      this.camera.lookAt(this.camTarget);
      this.directionalMoon.position.set(12, 24, oz + 12);
      this.directionalMoon.target.position.set(0, 0, oz);
      this.directionalMoon.target.updateMatrixWorld();
      this.composer.render();
      return;
    }

    const inMainMenuDiorama = screenMode === 'MAIN_MENU';
    const inIntro = !inMainMenuDiorama && this.world.isInputLockedByIntro();
    const tIntro = this.world.introCameraElapsed;

    // Build Intro-adjusted PlayerView when dropping from the Spatial Rift (0..5.5s)
    let activePlayerView = playerView;
    let introDropY = 0;
    if (inIntro) {
      Object.assign(this.introPlayerView, playerView);
      if (tIntro < 1.5) {
        const fallT = clamp(tIntro / 0.46, 0, 1);
        introDropY = (1 - fallT * fallT) * 2.55;
        this.introPlayerView.isKnockedDown = true;
        this.introPlayerView.knockdownProgress = 0.28;
        this.introPlayerView.facingAngle = Math.PI;
      } else if (tIntro < 2.65) {
        const riseT = clamp((tIntro - 1.5) / 1.15, 0, 1);
        this.introPlayerView.isKnockedDown = true;
        this.introPlayerView.knockdownProgress = 0.64 + riseT * 0.36;
        this.introPlayerView.facingAngle = Math.PI;
      } else {
        this.introPlayerView.isKnockedDown = false;
        this.introPlayerView.knockdownProgress = 0;
        const lookWave = Math.sin(clamp((tIntro - 2.65) / 1.6, 0, 1) * Math.PI * 2) * 0.48;
        this.introPlayerView.facingAngle = Math.PI + lookWave;
      }
      activePlayerView = this.introPlayerView;
    }

    if (!inMainMenuDiorama && !inIntro && activePlayerView.stepCount > this.lastKnownStep) {
      this.lastKnownStep = activePlayerView.stepCount;
      const surface = this.world.getGroundSurfaceAt(
        activePlayerView.position.x,
        activePlayerView.position.z
      );
      this.impactVfx.spawnFootstepSurface(
        activePlayerView.position.x,
        activePlayerView.position.z,
        activePlayerView.facingAngle,
        activePlayerView.stepCount,
        surface,
        false
      );
      onFootstepSound?.(activePlayerView.stepCount, activePlayerView.isBarefoot, surface);
    }

    this.heroRig.update(activePlayerView, dt, torchMult, (x, y, z) => {
      this.environment.spawnBloodDrip(x, y, z);
    });
    if (introDropY > 0.001) {
      this.heroRig.root.position.y += introDropY;
    }

    this.updateHeroAilmentVfx(activePlayerView);
    this.syncAndAnimateEnemies(dt, hoveredEnemyId);
    this.syncGroundLoot();
    this.syncProjectiles();
    this.syncTelegraphs();
    this.impactVfx.update(dt);
    this.camKickX = damp(this.camKickX, 0, 15, dt);
    this.camKickZ = damp(this.camKickZ, 0, 15, dt);
    this.environment.update(
      dt,
      torchMult,
      activePlayerView.position,
      activePlayerView.hasBeltLantern,
      this.currentSettings.display.fogDensity
    );

    if (inMainMenuDiorama) {
      this.menuOrbitAngle += dt * 0.11;
      const dist = 11.8;
      const lookX = 0;
      const lookZ = 0.6;
      this.camTarget.set(
        damp(this.camTarget.x, lookX, 5, dt),
        damp(this.camTarget.y, 1.35, 5, dt),
        damp(this.camTarget.z, lookZ, 5, dt)
      );
      this.camera.position.set(
        lookX + Math.sin(this.menuOrbitAngle) * dist,
        6.2,
        lookZ + Math.cos(this.menuOrbitAngle) * dist
      );
      this.camera.lookAt(this.camTarget);
    } else if (inIntro) {
      const dist = this.currentSettings.gameplay.cameraZoom;
      const pitchRad = 0.76;
      const azimuthRad = (this.currentSettings.gameplay.cameraAzimuthDeg * Math.PI) / 180;
      const horizDist = dist * Math.cos(pitchRad);
      const vertDist = dist * Math.sin(pitchRad);

      const closeCamX = ACT1_RIFT_POS.x + 2.45;
      const closeCamY = 4.25;
      const closeCamZ = ACT1_RIFT_POS.z + 5.6;

      // Nudge target slightly north toward the Fallen Soldier's glowing sword at (0.25, 68.2) during Phase 3!
      const isoNudgeZ = playerView.position.z * 0.72 + ACT1_SWORD_POS.z * 0.28;
      const midTargetX = playerView.position.x;
      const midTargetZ = playerView.position.z;

      if (tIntro < 1.5) {
        const u = easeInOutCubic(tIntro / 1.5);
        this.camTarget.set(
          ACT1_RIFT_POS.x,
          1.65 - u * 0.7,
          ACT1_RIFT_POS.z
        );
        this.camera.position.set(closeCamX - u * 0.4, closeCamY - u * 0.25, closeCamZ - u * 0.35);
      } else if (tIntro < 3.8) {
        const u = easeInOutCubic((tIntro - 1.5) / 2.3);
        const endTargetX = midTargetX;
        const endTargetZ = midTargetZ * (1 - u * 0.5) + isoNudgeZ * (u * 0.5);
        this.camTarget.set(endTargetX, 0.95, endTargetZ);
        const isoCamX = endTargetX + Math.sin(azimuthRad) * (horizDist * 0.85);
        const isoCamY = 0.95 + vertDist * 0.85;
        const isoCamZ = endTargetZ + Math.cos(azimuthRad) * (horizDist * 0.85);
        this.camera.position.set(
          (closeCamX - 0.4) * (1 - u) + isoCamX * u,
          (closeCamY - 0.25) * (1 - u) + isoCamY * u,
          (closeCamZ - 0.35) * (1 - u) + isoCamZ * u
        );
      } else {
        const u = easeInOutCubic((tIntro - 3.8) / 1.7);
        const startZ = midTargetZ * 0.5 + isoNudgeZ * 0.5;
        const finalZ = isoNudgeZ * (1 - u * 0.65) + playerView.position.z * (u * 0.65);
        const tz = startZ * (1 - u) + finalZ * u;
        this.camTarget.set(playerView.position.x, 0.95, tz);
        const scaleDist = 0.85 + u * 0.15;
        this.camera.position.set(
          this.camTarget.x + Math.sin(azimuthRad) * horizDist * scaleDist,
          this.camTarget.y + vertDist * scaleDist,
          this.camTarget.z + Math.cos(azimuthRad) * horizDist * scaleDist
        );
      }
      this.camera.lookAt(this.camTarget);
    } else {
      this.smoothedZoom = damp(this.smoothedZoom, this.targetZoom, 11.0, dt);
      const dist = this.smoothedZoom;
      const pitchRad = 0.76;
      const azimuthRad = (this.currentSettings.gameplay.cameraAzimuthDeg * Math.PI) / 180;

      let targetLookX = 0;
      let targetLookZ = 0;
      if (this.hasAimWorld) {
        const dx = this.aimWorldX - playerView.position.x;
        const dz = this.aimWorldZ - playerView.position.z;
        const len = Math.hypot(dx, dz);
        if (len > 0.5) {
          const scale = Math.min(0.65, (len - 0.5) * 0.085) / len;
          targetLookX = dx * scale;
          targetLookZ = dz * scale;
        }
      }
      this.lookAheadX = damp(this.lookAheadX, targetLookX, 5.5, dt);
      this.lookAheadZ = damp(this.lookAheadZ, targetLookZ, 5.5, dt);

      this.camTarget.set(
        damp(this.camTarget.x, playerView.position.x + this.lookAheadX, 11.0, dt),
        0.95 + playerView.groundY * 0.5,
        damp(this.camTarget.z, playerView.position.z + this.lookAheadZ, 11.0, dt)
      );

      const horizDist = dist * Math.cos(pitchRad);
      const vertDist = dist * Math.sin(pitchRad);

      const shake = this.world.cameraShakeIntensity;
      const shakeX = shake > 0.005 ? Math.sin(this.elapsedClock * 54) * shake * 0.32 : 0;
      const shakeY = shake > 0.005 ? Math.cos(this.elapsedClock * 67) * shake * 0.24 : 0;

      this.camera.position.set(
        this.camTarget.x + Math.sin(azimuthRad) * horizDist + shakeX + this.camKickX,
        this.camTarget.y + vertDist + shakeY,
        this.camTarget.z + Math.cos(azimuthRad) * horizDist + this.camKickZ
      );
      this.camera.lookAt(this.camTarget);
    }

    if (this.act1Environment && this.act1Environment.group.visible) {
      this.act1Environment.update(
        dt,
        torchMult,
        activePlayerView.position,
        activePlayerView.hasBeltLantern,
        this.currentSettings.display.fogDensity,
        this.camera.position
      );
    }
    if (this.villageHubEnvironment && this.villageHubEnvironment.group.visible) {
      this.villageHubEnvironment.update(
        dt,
        torchMult,
        activePlayerView.position,
        activePlayerView.hasBeltLantern,
        this.currentSettings.display.fogDensity,
        this.camera.position
      );
    }

    // Keep Moon directional shadow frustum centered on camTarget across the 180m forest!
    this.directionalMoon.position.set(this.camTarget.x + 16, 26, this.camTarget.z + 14);
    this.directionalMoon.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    this.directionalMoon.target.updateMatrixWorld();

    this.composer.render();
  }

  public addHeroBloodSplatter(isKill: boolean): void {
    this.heroRig.addBloodSplatter(isKill);
  }

  public triggerHeroHitRecoil(isCrit: boolean): void {
    this.heroRig.triggerHitRecoil(isCrit);
  }

  public clearHeroBloodStains(): void {
    this.heroRig.clearBloodStains();
  }

  private updateHeroAilmentVfx(playerView: InterpolatedPlayerView): void {
    const domAil =
      !playerView.isDead ? getDominantVisualAilment(this.world.player.ailments) : null;
    if (!domAil) {
      this.heroStatusRing.visible = false;
      this.heroStatusVfxGroup.visible = false;
      return;
    }

    const mat = this.ailmentRingMats[domAil];
    const px = playerView.position.x;
    const pz = playerView.position.z;
    const t = this.elapsedClock;

    this.heroStatusRing.visible = true;
    this.heroStatusRing.material = mat;
    this.heroStatusRing.position.set(px, 0.06, pz);
    const ringScale = 1.25 + Math.sin(t * 7.2) * 0.14;
    this.heroStatusRing.scale.set(ringScale, 1, ringScale);

    this.heroStatusVfxGroup.visible = true;
    this.heroStatusVfxGroup.position.set(px, 0, pz);

    for (let i = 0; i < this.heroStatusMotes.length; i++) {
      const m = this.heroStatusMotes[i]!;
      m.material = mat;
      const frac = i / this.heroStatusMotes.length;
      if (domAil === 'ignite' || domAil === 'poison') {
        // Rising embers or toxic spores spiraling upward around hero body
        const cycle = (t * (domAil === 'ignite' ? 1.45 : 0.85) + frac) % 1;
        const ang = frac * Math.PI * 2 + t * (domAil === 'ignite' ? 2.4 : 1.3);
        const rad = 0.34 + Math.sin(cycle * Math.PI) * 0.16;
        m.position.set(Math.cos(ang) * rad, 0.25 + cycle * 1.45, Math.sin(ang) * rad);
        const sc = Math.sin(cycle * Math.PI) * (domAil === 'ignite' ? 1.2 : 1.35);
        m.scale.set(sc, sc * (domAil === 'ignite' ? 1.6 : 1.0), sc);
      } else if (domAil === 'chill' || domAil === 'freeze') {
        // Orbiting frost shards framing the hero
        const ang = frac * Math.PI * 2 + t * (domAil === 'freeze' ? 0.6 : 1.8);
        const rad = 0.44 + (i % 2) * 0.1;
        const y = 0.45 + ((i % 4) / 3) * 0.95 + Math.sin(t * 2.5 + i) * 0.06;
        m.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        m.rotation.set(t * 1.5 + i, t * 2.1, 0);
        const sc = domAil === 'freeze' ? 1.35 : 0.95;
        m.scale.set(sc * 0.7, sc * 1.5, sc * 0.7);
      } else if (domAil === 'shock') {
        // Crackling lightning sparks snapping around hero torso
        const step = Math.floor(t * 14 + i * 3);
        const ang = ((step * 1.618) % 1) * Math.PI * 2;
        const rad = 0.36 + ((step * 0.37) % 0.22);
        const y = 0.35 + ((step * 0.53) % 1.25);
        m.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        m.rotation.set(step, step * 0.7, step * 1.3);
        m.scale.set(0.55, 2.2, 0.55);
      } else {
        // Bleed: crimson droplets falling downward from hero torso
        const cycle = (t * 1.6 + frac) % 1;
        const ang = frac * Math.PI * 2 + 0.3;
        const rad = 0.3 + (i % 3) * 0.06;
        m.position.set(Math.cos(ang) * rad, 1.35 - cycle * 1.2, Math.sin(ang) * rad);
        const sc = (1 - cycle * 0.5) * 0.95;
        m.scale.set(sc * 0.7, sc * 1.4, sc * 0.7);
      }
    }
  }

  private syncAndAnimateEnemies(dt: number, hoveredEnemyId: string | null): void {
    const activeIds = new Set<string>();
    const hlEnabled = this.currentSettings.hud.enemyHoverHighlight;

    for (const enemy of this.world.enemies) {
      activeIds.add(enemy.id);
      let rig = this.enemyRigs.get(enemy.id);
      if (!rig) {
        rig =
          enemy.kind === 'skeleton_archer'
            ? new SkeletonArcherRig(enemy.id, this.materials)
            : enemy.kind === 'zombie_basic'
              ? new ZombieBasicRig(this.materials, enemy.id)
              : enemy.kind === 'zombie_brute'
                ? new ZombieBruteRig(this.materials, enemy.id)
                : new GoblinRig(enemy.id, this.materials);
        this.enemyRigs.set(enemy.id, rig);
        this.scene.add(rig.root);
      }
      rig.update(enemy, dt, hoveredEnemyId === enemy.id, hlEnabled, this.world.colliders);
      rig.root.scale.setScalar(enemy.scale);

      this.scratchBodyEvents.length = 0;
      rig.bodyController.consumeEvents(this.scratchBodyEvents);
      for (let ei = 0; ei < this.scratchBodyEvents.length; ei++) {
        const ev = this.scratchBodyEvents[ei]!;
        if (ev.kind === 'touchdown') {
          if (ev.isFirst) {
            this.impactVfx.spawnBloodPool(
              ev.worldX,
              ev.worldZ,
              ev.impactAngle,
              ev.surfaceKind,
              ev.scale * (ev.mass >= 2.0 ? 1.55 : 1.0)
            );
            if (ev.mass >= 2.2) {
              this.spawnBossEarthShatter(ev.worldX, ev.worldZ, 2.2, false);
              this.triggerCameraKick(ev.impactAngle, 0.16);
            }
          }
          this.onBodyAudioEvent?.({
            kind: 'touchdown',
            mass: ev.mass,
            surfaceKind: ev.surfaceKind,
            isWall: false,
          });
        } else if (ev.kind === 'wall_hit') {
          this.impactVfx.spawnWallImpact(ev.worldX, ev.worldZ, ev.impactAngle, ev.surfaceKind);
          this.onBodyAudioEvent?.({
            kind: 'wall_hit',
            mass: rig.bodyController.profile.mass,
            surfaceKind: ev.surfaceKind,
            isWall: true,
          });
        } else if (ev.kind === 'drag_streak') {
          this.impactVfx.spawnDragStreak(ev.worldX, ev.worldZ, ev.angle, ev.surfaceKind);
        } else if (ev.kind === 'freeze_shatter') {
          this.impactVfx.spawnFreezeShatter(ev.worldX, ev.worldZ, ev.scale);
          this.triggerCameraKick(enemy.deathImpactAngle, 0.12);
          this.onBodyAudioEvent?.({
            kind: 'freeze_shatter',
            mass: rig.bodyController.profile.mass,
            surfaceKind: rig.bodyController.profile.surfaceKind,
            isWall: false,
          });
        } else if (ev.kind === 'ignite_char') {
          this.impactVfx.spawnIgniteChar(ev.worldX, ev.worldZ, ev.scale);
        }
      }

      // Elite rarity ground aura ring + active ailment status ring (zero hot-loop allocations)
      let aura = this.enemyAuraRings.get(enemy.id);
      if (!aura) {
        const eliteRing = new THREE.Mesh(this.eliteRingGeo, this.eliteRingMats.magic);
        eliteRing.visible = false;
        const statusRing = new THREE.Mesh(this.statusRingGeo, this.ailmentRingMats.ignite);
        statusRing.visible = false;
        this.scene.add(eliteRing, statusRing);
        aura = { eliteRing, statusRing };
        this.enemyAuraRings.set(enemy.id, aura);
      }

      if (enemy.aiState !== 'dead' && enemy.rarity !== 'normal') {
        aura.eliteRing.visible = true;
        aura.eliteRing.material = this.eliteRingMats[enemy.rarity];
        aura.eliteRing.position.set(enemy.x, 0.035, enemy.z);
        const pulse = enemy.scale * (0.94 + Math.sin(this.elapsedClock * 3.8 + enemy.x) * 0.08);
        aura.eliteRing.scale.set(pulse, 1, pulse);
      } else {
        aura.eliteRing.visible = false;
      }

      const domAil = enemy.aiState !== 'dead' ? getDominantVisualAilment(enemy.ailments) : null;
      if (domAil) {
        aura.statusRing.visible = true;
        aura.statusRing.material = this.ailmentRingMats[domAil];
        aura.statusRing.position.set(enemy.x, 0.055, enemy.z);
        const sPulse = enemy.scale * (1.0 + Math.sin(this.elapsedClock * 7.5 + enemy.z) * 0.12);
        aura.statusRing.scale.set(sPulse, 1, sPulse);
      } else {
        aura.statusRing.visible = false;
      }
    }

    for (const [id, rig] of this.enemyRigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.enemyRigs.delete(id);
        const aura = this.enemyAuraRings.get(id);
        if (aura) {
          this.scene.remove(aura.eliteRing, aura.statusRing);
          this.enemyAuraRings.delete(id);
        }
      }
    }
  }

  private syncGroundLoot(): void {
    const activeIds = new Set<string>();
    for (const drop of this.world.groundLoot) {
      activeIds.add(drop.id);
      let vis = this.lootVisuals.get(drop.id);
      if (!vis) {
        vis = this.lootFactory.createDropVisual(drop);
        this.lootVisuals.set(drop.id, vis);
        this.scene.add(vis.root);
      }
      this.lootFactory.updateDropVisual(vis, drop, this.elapsedClock);
    }

    for (const [id, vis] of this.lootVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(vis.root);
        this.lootVisuals.delete(id);
      }
    }
  }

  private createArrowMesh(): THREE.Group {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(this.arrowShaftGeo, this.materials.roughTimber);
    shaft.rotation.x = Math.PI * 0.5;
    const head = new THREE.Mesh(this.arrowHeadGeo, this.materials.hammeredIron);
    head.rotation.x = Math.PI * 0.5;
    head.position.z = 0.46;
    const fletch = new THREE.Mesh(this.arrowFletchGeo, this.arrowFletchMat);
    fletch.position.z = -0.36;
    const trail = new THREE.Mesh(this.arrowTrailGeo, this.arrowTrailMat);
    trail.position.z = -0.58;
    g.add(shaft, head, fletch, trail);
    return g;
  }

  private createArcaneBoltMesh(): THREE.Group {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 1),
      new THREE.MeshBasicMaterial({ color: '#c4f1ff' })
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshBasicMaterial({
        color: '#4ea8ff',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.72, 6),
      new THREE.MeshBasicMaterial({
        color: '#6bb8ff',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    tail.rotation.x = -Math.PI * 0.5;
    tail.position.z = -0.4;
    g.add(core, halo, tail);
    return g;
  }

  private syncProjectiles(): void {
    const activeIds = new Set<string>();
    for (const proj of this.world.projectiles) {
      activeIds.add(proj.id);
      let mesh = this.projectileMeshes.get(proj.id);
      if (!mesh) {
        mesh = this.createArrowMesh();
        this.projectileMeshes.set(proj.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(proj.x, 1.08, proj.z);
      mesh.rotation.y = proj.angle;
    }

    for (const proj of this.world.playerProjectiles) {
      activeIds.add(proj.id);
      let mesh = this.projectileMeshes.get(proj.id);
      if (!mesh) {
        mesh = proj.kind === 'arcane_bolt' ? this.createArcaneBoltMesh() : this.createArrowMesh();
        this.projectileMeshes.set(proj.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(proj.x, 1.16, proj.z);
      mesh.rotation.y = proj.angle;
      if (proj.kind === 'arcane_bolt') {
        mesh.rotation.z = proj.lifeSec * 14;
      }
    }

    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }
  }
}
