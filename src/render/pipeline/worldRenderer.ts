import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GameSettings, LightingPresetId } from '../../core/config/settings';
import { Vec2, clamp, damp } from '../../core/math/vec2';
import { EnemySimState, InterpolatedPlayerView, PolygonWorld } from '../../core/world/polygonWorld';
import { GoblinRig } from '../actors/goblinRig';
import { SkeletonArcherRig } from '../actors/skeletonArcherRig';
import { WandererRig } from '../actors/wandererRig';

interface EnemyRigLike {
  readonly root: THREE.Group;
  update(enemy: EnemySimState, dt: number, isHovered: boolean, highlightEnabled: boolean): void;
  consumeLandedCorpseBloodPoint?: () => { x: number; z: number } | null;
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
  private readonly tempVec3 = new THREE.Vector3();

  private materials: PixelMaterialSet;
  public environment: SanctuaryEnvironment;
  private heroRig: WandererRig;
  private world: PolygonWorld;
  private readonly enemyRigs = new Map<string, EnemyRigLike>();
  private readonly projectileMeshes = new Map<string, THREE.Group>();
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
  private menuOrbitAngle = 0.65;
  private currentSettings: GameSettings;
  private lastKnownStep = 0;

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

    this.camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 95);

    this.hemiLight = new THREE.HemisphereLight('#5878a0', '#1b1815', 0.75);
    this.scene.add(this.hemiLight);

    this.directionalMoon = new THREE.DirectionalLight('#9ab9e0', 1.08);
    this.directionalMoon.position.set(16, 26, 14);
    this.directionalMoon.castShadow = true;
    this.directionalMoon.shadow.camera.left = -22;
    this.directionalMoon.shadow.camera.right = 22;
    this.directionalMoon.shadow.camera.top = 22;
    this.directionalMoon.shadow.camera.bottom = -22;
    this.directionalMoon.shadow.camera.near = 2;
    this.directionalMoon.shadow.camera.far = 65;
    this.directionalMoon.shadow.bias = -0.0008;
    this.scene.add(this.directionalMoon);

    this.materials = createValheimMaterialLibrary(world.seed);
    this.environment = new SanctuaryEnvironment(world, this.materials);
    this.heroRig = new WandererRig(this.materials);

    this.scene.add(this.environment.group);
    this.scene.add(this.heroRig.root);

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

    this.applySettings(initialSettings);
    this.handleResize();

    (window as unknown as Record<string, unknown>)['__BEZDARI_PERF__'] = () => ({
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      enemies: this.world.enemies.length,
    });
  }

  public rebuildForWorld(world: PolygonWorld): void {
    this.world = world;
    for (const rig of this.enemyRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.enemyRigs.clear();

    this.scene.remove(this.environment.group);
    this.scene.remove(this.heroRig.root);
    this.materials.dispose();

    this.materials = createValheimMaterialLibrary(world.seed);
    this.environment = new SanctuaryEnvironment(world, this.materials);
    this.heroRig = new WandererRig(this.materials);

    this.scene.add(this.environment.group);
    this.scene.add(this.heroRig.root);
    this.lastKnownStep = world.player.stepCount;
    this.applySettings(this.currentSettings);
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
    let bestRayDistSq = 0.58 * 0.58;
    for (const e of this.world.enemies) {
      if (e.aiState === 'dead') continue;
      const bodyY = e.kind === 'skeleton_archer' ? 0.92 : 0.72;
      this.tempVec3.set(e.x, bodyY, e.z);
      const dSq = this.raycaster.ray.distanceSqToPoint(this.tempVec3);
      if (dSq < bestRayDistSq) {
        bestRayDistSq = dSq;
        bestRayId = e.id;
      }
    }
    if (bestRayId) return bestRayId;

    // Generous ARPG cursor magnetism fallback on ground plane
    const groundPt = this.raycaster.ray.intersectPlane(this.groundPlane, this.tempVec3);
    if (!groundPt) return null;
    let bestId: string | null = null;
    let bestDist = 0.85;
    for (const e of this.world.enemies) {
      if (e.aiState === 'dead') continue;
      const d = Math.hypot(e.x - groundPt.x, e.z - groundPt.z);
      if (d < bestDist) {
        bestDist = d;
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
    const d = settings.display;
    const preset = LIGHTING_PRESETS[d.lightingPreset];

    this.scene.background = new THREE.Color(preset.skyColor);
    this.fog.color.set(preset.fogColor);
    this.fog.density = preset.baseFogDensity * d.fogDensity * 0.72;
    this.environment?.interactiveFog.setBaseFogColor(preset.fogColor);

    this.hemiLight.color.set(preset.hemiSky);
    this.hemiLight.groundColor.set(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.directionalMoon.color.set(preset.moonColor);
    this.directionalMoon.intensity = preset.moonIntensity;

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

  public renderFrame(
    playerView: InterpolatedPlayerView,
    dt: number,
    inMainMenuDiorama: boolean,
    hoveredEnemyId: string | null,
    onFootstepSound?: (stepIndex: number, isBarefoot: boolean) => void
  ): void {
    const torchMult = this.currentSettings.display.torchIntensity;

    if (!inMainMenuDiorama && playerView.stepCount > this.lastKnownStep) {
      this.lastKnownStep = playerView.stepCount;
      this.environment.spawnFootstepDust(
        playerView.position,
        playerView.facingAngle,
        playerView.stepCount
      );
      onFootstepSound?.(playerView.stepCount, playerView.isBarefoot);
    }

    this.heroRig.update(playerView, dt, torchMult, (x, y, z) => {
      this.environment.spawnBloodDrip(x, y, z);
    });
    this.syncAndAnimateEnemies(dt, hoveredEnemyId);
    this.syncProjectiles();
    this.environment.update(
      dt,
      torchMult,
      playerView.position,
      playerView.hasBeltLantern,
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
    } else {
      const dist = this.currentSettings.gameplay.cameraZoom;
      const pitchRad = 0.76;
      const azimuthRad = (this.currentSettings.gameplay.cameraAzimuthDeg * Math.PI) / 180;

      this.camTarget.set(
        damp(this.camTarget.x, playerView.position.x, 11.0, dt),
        0.95,
        damp(this.camTarget.z, playerView.position.z, 11.0, dt)
      );

      const horizDist = dist * Math.cos(pitchRad);
      const vertDist = dist * Math.sin(pitchRad);

      this.camera.position.set(
        this.camTarget.x + Math.sin(azimuthRad) * horizDist,
        this.camTarget.y + vertDist,
        this.camTarget.z + Math.cos(azimuthRad) * horizDist
      );
      this.camera.lookAt(this.camTarget);
    }

    this.composer.render();
  }

  public addHeroBloodSplatter(isKill: boolean): void {
    this.heroRig.addBloodSplatter(isKill);
  }

  public clearHeroBloodStains(): void {
    this.heroRig.clearBloodStains();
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
            : new GoblinRig(enemy.id, this.materials);
        this.enemyRigs.set(enemy.id, rig);
        this.scene.add(rig.root);
      }
      rig.update(enemy, dt, hoveredEnemyId === enemy.id, hlEnabled);

      // Spawn Goblin blood pool directly underneath the landed corpse's actual torso position!
      if (enemy.aiState === 'dead' && enemy.kind === 'goblin' && rig.consumeLandedCorpseBloodPoint) {
        const pt = rig.consumeLandedCorpseBloodPoint();
        if (pt) {
          this.environment.spawnBloodPool(pt.x, pt.z, enemy.deathImpactAngle);
        }
      }
    }

    for (const [id, rig] of this.enemyRigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.enemyRigs.delete(id);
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
