import * as THREE from 'three';
import { Vec2, damp } from '../../core/math/vec2';

const MAX_FOG_LIGHTS = 8;

const InteractiveFogVertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const InteractiveFogFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uDensity;
  uniform float uLayerOffset;
  uniform vec2 uCenterXZ;
  uniform vec2 uHeroPos;
  uniform vec2 uWakePos;
  uniform float uClearRadius;
  uniform float uLanternStrength;
  uniform vec3 uBaseFogColor;
  uniform vec3 uLightPositions[${MAX_FOG_LIGHTS}];
  uniform vec3 uLightColors[${MAX_FOG_LIGHTS}];
  uniform int uLightCount;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // Pixel-stepped Valheim-style value noise for tactile rolling mist
  float valNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmMist(vec2 p) {
    float v = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 3; i++) {
      v += amp * valNoise(p);
      p = p * 2.03 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    // Subtle pixel quantization on world XZ so mist matches Valheim pixel-art grain
    vec2 worldXZ = floor(vWorldPos.xz * 6.0) / 6.0;
    float radialFromCenter = length(vWorldPos.xz - uCenterXZ);

    // Fade softly before outer mesh edge
    float arenaEnvelope = 1.0 - smoothstep(19.0, 26.5, radialFromCenter);
    if (arenaEnvelope <= 0.005) discard;

    // Dual-wind advected FBM billows
    vec2 windA = worldXZ * 0.24 + vec2(uTime * 0.26, uTime * 0.15) + uLayerOffset;
    vec2 windB = worldXZ * 0.41 - vec2(uTime * 0.17, -uTime * 0.21) - uLayerOffset * 1.7;
    float billow = fbmMist(windA) * 0.65 + fbmMist(windB) * 0.45;
    float mistDensity = smoothstep(0.32, 0.88, billow);

    // Slightly denser mist toward outer ruins, lighter on central stones
    mistDensity *= mix(0.62, 1.25, smoothstep(3.0, 15.0, radialFromCenter));

    // === 1. INTERACTIVE DISPERSION FROM HERO & BELT LANTERN ===
    float distHero = length(vWorldPos.xz - uHeroPos);
    float distWake = length(vWorldPos.xz - uWakePos);

    // Lantern melts/parts fog in a wide warm pocket; without lantern only body parts a tiny pocket
    float clearFactor = smoothstep(uClearRadius * 0.32, uClearRadius, distHero);
    // Keep ~15% faint wisps when lantern is active so light scattering is still visible
    float dispersion = mix(1.0 - 0.85 * uLanternStrength - 0.45 * (1.0 - uLanternStrength), 1.0, clearFactor);

    // Motion wake trail behind sprints & dodge rolls
    float wakeCarve = smoothstep(0.4, 2.1, distWake);
    dispersion *= mix(0.35, 1.0, wakeCarve);

    // === 2. SUBSURFACE LIGHT SCATTERING FROM BRAZIERS, RUNESTONE & LANTERN ===
    vec3 scatteredColor = uBaseFogColor;

    // Warm golden rim at the edge of the Hero's Lantern dispersion circle
    if (uLanternStrength > 0.05) {
      float lanternRim = exp(-pow((distHero - uClearRadius * 0.72) / 2.2, 2.0)) * uLanternStrength;
      scatteredColor += vec3(1.0, 0.56, 0.20) * lanternRim * 0.58;
    }

    for (int i = 0; i < ${MAX_FOG_LIGHTS}; i++) {
      if (i >= uLightCount) break;
      vec3 lPos = uLightPositions[i];
      float d = length(vWorldPos.xz - lPos.xz);
      float atten = 1.0 / (1.0 + 0.14 * d * d);
      // Fire heat also slightly thins fog right over the open brazier bowl
      dispersion *= mix(0.42, 1.0, smoothstep(0.6, 2.4, d));
      scatteredColor += uLightColors[i] * atten * 0.75;
    }

    float finalAlpha = clamp(mistDensity * dispersion * arenaEnvelope * uDensity * 0.52, 0.0, 0.78);
    if (finalAlpha < 0.01) discard;

    gl_FragColor = vec4(scatteredColor, finalAlpha);
  }
`;

export interface FogLightDescriptor {
  x: number;
  y: number;
  z: number;
  colorHex: string;
}

/**
 * Dual-layer interactive GLSL ground fog field that flows with wind,
 * glows warmly around braziers, and physically parts around the Hero's Belt Lantern.
 */
export class InteractiveFogField {
  public readonly group = new THREE.Group();
  private readonly uniformsLower: Record<string, THREE.IUniform>;
  private readonly uniformsUpper: Record<string, THREE.IUniform>;
  private readonly lightPosArray: THREE.Vector3[] = [];
  private readonly lightColArray: THREE.Vector3[] = [];
  private readonly scratchColor = new THREE.Color();
  private readonly ownedGeoms: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private smoothedClearRadius = 1.5;
  private smoothedLanternStrength = 0;
  private readonly wakePos: Vec2 = { x: 0, z: 3.6 };
  private clock = 0;

  constructor(lights: readonly FogLightDescriptor[] = []) {
    for (let i = 0; i < MAX_FOG_LIGHTS; i++) {
      if (i < lights.length) {
        const l = lights[i]!;
        this.lightPosArray.push(new THREE.Vector3(l.x, l.y, l.z));
        const c = new THREE.Color(l.colorHex);
        this.lightColArray.push(new THREE.Vector3(c.r, c.g, c.b));
      } else {
        this.lightPosArray.push(new THREE.Vector3(0, -100, 0));
        this.lightColArray.push(new THREE.Vector3(0, 0, 0));
      }
    }

    const buildLayer = (heightY: number, layerSeedOffset: number, opacityScale: number) => {
      const uniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uDensity: { value: opacityScale },
        uLayerOffset: { value: layerSeedOffset },
        uCenterXZ: { value: new THREE.Vector2(0, 0) },
        uHeroPos: { value: new THREE.Vector2(0, 3.6) },
        uWakePos: { value: new THREE.Vector2(0, 3.6) },
        uClearRadius: { value: 1.6 },
        uLanternStrength: { value: 0 },
        uBaseFogColor: { value: new THREE.Color('#233447') },
        uLightPositions: { value: this.lightPosArray },
        uLightColors: { value: this.lightColArray },
        uLightCount: { value: Math.min(lights.length, MAX_FOG_LIGHTS) },
      };

      const mat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: InteractiveFogVertexShader,
        fragmentShader: InteractiveFogFragmentShader,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const geo = new THREE.CircleGeometry(26.5, 48);
      this.ownedGeoms.push(geo);
      this.ownedMats.push(mat);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = heightY;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      return uniforms;
    };

    this.uniformsLower = buildLayer(0.24, 0.0, 1.0);
    this.uniformsUpper = buildLayer(0.68, 5.7, 0.58);
  }

  public setBaseFogColor(hex: string): void {
    this.scratchColor.set(hex).multiplyScalar(1.35);
    (this.uniformsLower['uBaseFogColor']!.value as THREE.Color).copy(this.scratchColor);
    (this.uniformsUpper['uBaseFogColor']!.value as THREE.Color).copy(this.scratchColor);
  }

  public setDynamicLights(lights: readonly FogLightDescriptor[]): void {
    const count = Math.min(lights.length, MAX_FOG_LIGHTS);
    for (let i = 0; i < MAX_FOG_LIGHTS; i++) {
      const p = this.lightPosArray[i]!;
      const c = this.lightColArray[i]!;
      if (i < count) {
        const l = lights[i]!;
        p.set(l.x, l.y, l.z);
        this.scratchColor.set(l.colorHex);
        c.set(this.scratchColor.r, this.scratchColor.g, this.scratchColor.b);
      } else {
        p.set(0, -100, 0);
        c.set(0, 0, 0);
      }
    }
    this.uniformsLower['uLightCount']!.value = count;
    this.uniformsUpper['uLightCount']!.value = count;
  }

  public update(
    dt: number,
    heroPos: Vec2,
    _hasLantern: boolean,
    fogDensitySetting: number,
    torchWarmth: number
  ): void {
    this.clock += dt;

    // Steady comfortable fog dispersion around the hero (no belt lantern required)
    const targetRadius = 3.2 * Math.max(0.8, torchWarmth * 0.92);
    const targetLantern = 0.25;

    this.smoothedClearRadius = damp(this.smoothedClearRadius, targetRadius, 4.5, dt);
    this.smoothedLanternStrength = damp(this.smoothedLanternStrength, targetLantern, 4.5, dt);

    // Trailing wake position lags slightly behind fast movement / dodge rolls
    this.wakePos.x = damp(this.wakePos.x, heroPos.x, 2.2, dt);
    this.wakePos.z = damp(this.wakePos.z, heroPos.z, 2.2, dt);

    for (const [u, mult] of [
      [this.uniformsLower, 1.0],
      [this.uniformsUpper, 0.58],
    ] as const) {
      u['uTime']!.value = this.clock;
      u['uDensity']!.value = fogDensitySetting * mult;
      (u['uCenterXZ']!.value as THREE.Vector2).set(this.group.position.x, this.group.position.z);
      (u['uHeroPos']!.value as THREE.Vector2).set(heroPos.x, heroPos.z);
      (u['uWakePos']!.value as THREE.Vector2).set(this.wakePos.x, this.wakePos.z);
      u['uClearRadius']!.value = this.smoothedClearRadius;
      u['uLanternStrength']!.value = this.smoothedLanternStrength;
    }
  }

  public dispose(): void {
    for (const g of this.ownedGeoms) g.dispose();
    for (const m of this.ownedMats) m.dispose();
  }
}
