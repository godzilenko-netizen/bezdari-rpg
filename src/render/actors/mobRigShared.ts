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
