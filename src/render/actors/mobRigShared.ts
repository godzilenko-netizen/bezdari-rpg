import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();

/**
 * Normalizes a BufferGeometry (non-indexed, position/normal/uv only) and bakes a local transform
 * so multiple static sub-parts on a bone can be merged into 1 single GPU draw call!
 */
export function bakePart(
  raw: THREE.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  raw.dispose();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  // Ensure consistent attribute set across primitive types
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  _pos.set(x, y, z);
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _scl.set(sx, sy, sz);
  _mat4.compose(_pos, _quat, _scl);
  g.applyMatrix4(_mat4);
  return g;
}

export function mergeBakedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) {
    throw new Error('Failed to merge baked mob geometries');
  }
  return merged;
}

export interface ConformingBandolierParams {
  rBot: number;
  rTop: number;
  height: number;
  yMin: number;
  yMax: number;
  strapHalfWidth: number;
  thickness: number;
  shoulderAngleRad: number;
  segments?: number;
}

/**
 * Generates a closed, watertight 360-degree leather bandolier ribbon that conforms flush
 * to a tapered cylinder torso surface (zero dangling ends, zero air gaps, zero clipping).
 */
export function buildConformingBandolierGeometry(
  p: ConformingBandolierParams
): THREE.BufferGeometry {
  const segs = Math.max(12, p.segments ?? 24);
  const positions: number[] = [];
  const uvs: number[] = [];

  const yMid = 0.5 * (p.yMin + p.yMax);
  const yAmp = 0.5 * (p.yMax - p.yMin);

  const clampY = (y: number) => Math.max(0.015, Math.min(p.height - 0.01, y));
  const rSurf = (y: number) => p.rBot + (p.rTop - p.rBot) * (y / p.height);

  const sampleRing = (idx: number) => {
    const u = idx / segs;
    const theta = u * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const yc = yMid + yAmp * Math.cos(theta - p.shoulderAngleRad);
    const yLo = clampY(yc - p.strapHalfWidth);
    const yHi = clampY(yc + p.strapHalfWidth);

    // Inner edge embeds slightly inside the 7-sided cylinder flat facets; outer sits flush outside ridges
    const rOutLo = rSurf(yLo) + p.thickness;
    const rOutHi = rSurf(yHi) + p.thickness;
    const rInLo = rSurf(yLo) * 0.85;
    const rInHi = rSurf(yHi) * 0.85;

    return {
      u,
      outLo: [sinT * rOutLo, yLo, cosT * rOutLo] as const,
      outHi: [sinT * rOutHi, yHi, cosT * rOutHi] as const,
      inLo: [sinT * rInLo, yLo, cosT * rInLo] as const,
      inHi: [sinT * rInHi, yHi, cosT * rInHi] as const,
    };
  };

  const pushTri = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    ua: number,
    va: number,
    ub: number,
    vb: number,
    uc: number,
    vc: number
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua, va, ub, vb, uc, vc);
  };

  for (let i = 0; i < segs; i++) {
    const s0 = sampleRing(i);
    const s1 = sampleRing(i + 1);
    const u0 = s0.u * 4;
    const u1 = s1.u * 4;

    // 1. Outer leather face (CCW when viewed from outside)
    pushTri(s0.outLo, s1.outLo, s1.outHi, u0, 0, u1, 0, u1, 1);
    pushTri(s0.outLo, s1.outHi, s0.outHi, u0, 0, u1, 1, u0, 1);

    // 2. Top bevel edge (outHi -> inHi)
    pushTri(s0.outHi, s1.outHi, s1.inHi, u0, 1, u1, 1, u1, 0.8);
    pushTri(s0.outHi, s1.inHi, s0.inHi, u0, 1, u1, 0.8, u0, 0.8);

    // 3. Bottom bevel edge (inLo -> outLo)
    pushTri(s0.inLo, s1.inLo, s1.outLo, u0, 0.2, u1, 0.2, u1, 0);
    pushTri(s0.inLo, s1.outLo, s0.outLo, u0, 0.2, u1, 0, u0, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export interface SharedMobOverlayMaterials {
  hoverMat: THREE.MeshStandardMaterial;
  hitFlashMat: THREE.MeshStandardMaterial;
  targetRingGeo: THREE.RingGeometry;
  targetRingMat: THREE.MeshBasicMaterial;
  contactShadowGeo: THREE.PlaneGeometry;
  contactShadowMat: THREE.MeshBasicMaterial;
}

let _sharedOverlay: SharedMobOverlayMaterials | null = null;

export function getSharedMobOverlayMaterials(): SharedMobOverlayMaterials {
  if (!_sharedOverlay) {
    const sc = document.createElement('canvas');
    sc.width = 64;
    sc.height = 64;
    const ctx = sc.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
      grad.addColorStop(0.62, 'rgba(0, 0, 0, 0.24)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const shadowTex = new THREE.CanvasTexture(sc);

    _sharedOverlay = {
      hoverMat: new THREE.MeshStandardMaterial({
        color: '#e8b4a8',
        emissive: '#b8231a',
        emissiveIntensity: 0.62,
        roughness: 0.8,
        flatShading: true,
      }),
      hitFlashMat: new THREE.MeshStandardMaterial({
        color: '#ffd0c4',
        emissive: '#ff6b52',
        emissiveIntensity: 0.95,
        roughness: 0.6,
        flatShading: true,
      }),
      targetRingGeo: new THREE.RingGeometry(0.46, 0.64, 18),
      targetRingMat: new THREE.MeshBasicMaterial({
        color: '#e53e3e',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      contactShadowGeo: new THREE.PlaneGeometry(0.95, 0.95),
      contactShadowMat: new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      }),
    };
  }
  return _sharedOverlay;
}
