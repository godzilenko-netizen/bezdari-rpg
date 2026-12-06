import * as THREE from 'three';

export interface FoliageShaderUniforms {
  uTime: { value: number };
  uHeroPos: { value: THREE.Vector3 };
  uCamPos: { value: THREE.Vector3 };
}

export interface LivingFoliageOptions {
  windStrength: number;
  swayHeightStart?: number;
  brushStrength?: number;
  enableCutout?: boolean;
  cutoutRadius?: number;
  cutoutMinWorldY?: number;
}

export function createFoliageShaderUniforms(): FoliageShaderUniforms {
  return {
    uTime: { value: 0 },
    uHeroPos: { value: new THREE.Vector3(0, 0, 0) },
    uCamPos: { value: new THREE.Vector3(0, 12, 12) },
  };
}

/**
 * Adds zero-CPU dual-frequency wind sway, hero bush-aside bending, and Valheim/Diablo-style
 * Bayer 4x4 camera-ray cutout transparency on MeshStandardMaterial (instanced or static).
 */
export function applyLivingFoliageShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: FoliageShaderUniforms,
  opts: LivingFoliageOptions
): void {
  const windStrength = opts.windStrength;
  const swayStart = opts.swayHeightStart ?? 0.25;
  const brushStrength = opts.brushStrength ?? 0;
  const enableCutout = opts.enableCutout ?? false;
  const cutoutRadius = opts.cutoutRadius ?? 2.35;
  const cutoutMinWorldY = opts.cutoutMinWorldY ?? 0.45;

  const cacheKey = `lf_${windStrength.toFixed(2)}_${swayStart.toFixed(2)}_${brushStrength.toFixed(2)}_${enableCutout ? cutoutRadius.toFixed(2) : '0'}`;
  mat.customProgramCacheKey = () => cacheKey;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uTime'] = uniforms.uTime;
    shader.uniforms['uHeroPos'] = uniforms.uHeroPos;
    shader.uniforms['uCamPos'] = uniforms.uCamPos;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform vec3 uHeroPos;
varying vec3 vLfWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 lfLocal = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  lfLocal = instanceMatrix * lfLocal;
#endif
vec4 lfPreWorld = modelMatrix * lfLocal;
float lfHeight = max(0.0, transformed.y - ${swayStart.toFixed(3)});
if (lfHeight > 0.001) {
  float lfWindPhase = uTime * 1.45 + lfPreWorld.x * 0.37 + lfPreWorld.z * 0.29;
  float lfGustPhase = uTime * 2.6 + lfPreWorld.x * 0.71 - lfPreWorld.z * 0.53;
  float lfW = (sin(lfWindPhase) * 0.65 + cos(lfGustPhase) * 0.35) * ${windStrength.toFixed(3)} * min(lfHeight, 2.8);
  transformed.x += lfW;
  transformed.z += lfW * 0.65;
  ${
    brushStrength > 0.001
      ? `
  vec2 lfFromHero = lfPreWorld.xz - uHeroPos.xz;
  float lfDist = length(lfFromHero);
  if (lfDist > 0.01 && lfDist < 1.35) {
    float lfPush = (1.0 - lfDist / 1.35) * ${brushStrength.toFixed(3)} * clamp(lfHeight, 0.2, 1.4);
    vec2 lfPushDir = lfFromHero / lfDist;
    transformed.x += lfPushDir.x * lfPush;
    transformed.z += lfPushDir.y * lfPush;
  }`
      : ''
  }
}`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 lfFinalWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  lfFinalWorld = instanceMatrix * lfFinalWorld;
#endif
lfFinalWorld = modelMatrix * lfFinalWorld;
vLfWorldPos = lfFinalWorld.xyz;`
      );

    if (enableCutout) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uHeroPos;
uniform vec3 uCamPos;
varying vec3 vLfWorldPos;

float lfBayer4x4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int idx = x + y * 4;
  if (idx == 0) return 0.0625;
  if (idx == 1) return 0.5625;
  if (idx == 2) return 0.1875;
  if (idx == 3) return 0.6875;
  if (idx == 4) return 0.8125;
  if (idx == 5) return 0.3125;
  if (idx == 6) return 0.9375;
  if (idx == 7) return 0.4375;
  if (idx == 8) return 0.2500;
  if (idx == 9) return 0.7500;
  if (idx == 10) return 0.1250;
  if (idx == 11) return 0.6250;
  if (idx == 12) return 1.0000;
  if (idx == 13) return 0.5000;
  if (idx == 14) return 0.8750;
  return 0.3750;
}`
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
if (vLfWorldPos.y > ${cutoutMinWorldY.toFixed(3)}) {
  vec3 lfHeroChest = uHeroPos + vec3(0.0, 1.05, 0.0);
  vec3 lfRay = lfHeroChest - uCamPos;
  float lfRayLenSq = max(0.001, dot(lfRay, lfRay));
  float lfT = dot(vLfWorldPos - uCamPos, lfRay) / lfRayLenSq;
  if (lfT > 0.08 && lfT < 0.96) {
    vec3 lfClosest = uCamPos + lfRay * lfT;
    float lfDistPerp = length(vLfWorldPos - lfClosest);
    float lfRad = ${cutoutRadius.toFixed(3)};
    if (lfDistPerp < lfRad) {
      float lfKeep = smoothstep(lfRad * 0.28, lfRad, lfDistPerp);
      if (lfBayer4x4(gl_FragCoord.xy) > lfKeep) discard;
    }
  }
}`
        );
    }
  };
  mat.needsUpdate = true;
}
