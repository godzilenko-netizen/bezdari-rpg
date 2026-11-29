import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';

export interface RagdollClampArm {
  shoulder: THREE.Object3D;
  elbow: THREE.Object3D;
  handMarker: THREE.Object3D;
  elbowMarker: THREE.Object3D;
  minShoulderX?: number;
  maxShoulderX?: number;
  minShoulderZ?: number;
  maxShoulderZ?: number;
  minElbowX?: number;
  maxElbowX?: number;
}

const _tmpV = new THREE.Vector3();

function getArmMinY(arm: RagdollClampArm): number {
  arm.handMarker.getWorldPosition(_tmpV);
  const hy = _tmpV.y;
  arm.elbowMarker.getWorldPosition(_tmpV);
  const ey = _tmpV.y;
  return Math.min(hy, ey);
}

/**
 * Guarantees that NO hand, elbow, head, or foot clips below the floor plane (y = 0)
 * during death ragdoll, while keeping the torso lying naturally flush on the stones!
 *
 * Step 1: Analytically nudges sunken shoulders/elbows upward away from y = 0 so arms
 *         rest naturally on top of the flagstones instead of levitating the torso.
 * Step 2: Applies a minimal root-pivot lift if any extremity still dips below minClearance.
 *
 * Returns the final minimum extremity world Y after clamping.
 */
export function enforceRagdollAboveGround(
  root: THREE.Object3D,
  pivot: THREE.Object3D,
  scaleY: number,
  allMarkers: THREE.Object3D[],
  arms: RagdollClampArm[],
  minClearance = 0.035
): number {
  root.updateMatrixWorld(true);

  // 1. Fold/lift any arm whose hand or elbow penetrated the floor plane
  const stepSize = 0.16;
  for (const arm of arms) {
    const minSX = arm.minShoulderX ?? -2.65;
    const maxSX = arm.maxShoulderX ?? 1.35;
    const minSZ = arm.minShoulderZ ?? -2.35;
    const maxSZ = arm.maxShoulderZ ?? 2.35;
    const minEX = arm.minElbowX ?? -2.15;
    const maxEX = arm.maxElbowX ?? 0.08;

    for (let iter = 0; iter < 8; iter++) {
      let bestY = getArmMinY(arm);
      if (bestY >= minClearance) break;

      let improved = false;
      const candidates: Array<{ obj: THREE.Object3D; axis: 'x' | 'z'; delta: number; min: number; max: number }> = [
        { obj: arm.shoulder, axis: 'x', delta: stepSize, min: minSX, max: maxSX },
        { obj: arm.shoulder, axis: 'x', delta: -stepSize, min: minSX, max: maxSX },
        { obj: arm.shoulder, axis: 'z', delta: stepSize, min: minSZ, max: maxSZ },
        { obj: arm.shoulder, axis: 'z', delta: -stepSize, min: minSZ, max: maxSZ },
        { obj: arm.elbow, axis: 'x', delta: stepSize, min: minEX, max: maxEX },
        { obj: arm.elbow, axis: 'x', delta: -stepSize, min: minEX, max: maxEX },
      ];

      let bestCandidate: (typeof candidates)[number] | null = null;
      let bestCandidateVal = 0;

      for (const c of candidates) {
        const orig = c.obj.rotation[c.axis];
        const next = clamp(orig + c.delta, c.min, c.max);
        if (Math.abs(next - orig) < 1e-4) continue;

        c.obj.rotation[c.axis] = next;
        root.updateMatrixWorld(true);
        const yAfter = getArmMinY(arm);
        c.obj.rotation[c.axis] = orig;

        if (yAfter > bestY + 0.002) {
          bestY = yAfter;
          bestCandidate = c;
          bestCandidateVal = next;
          improved = true;
        }
      }

      if (improved && bestCandidate) {
        bestCandidate.obj.rotation[bestCandidate.axis] = bestCandidateVal;
        root.updateMatrixWorld(true);
      } else {
        break;
      }
    }
  }

  // 2. Final full-body floor clearance pass across all extremities (hands, elbows, head, feet, pelvis)
  root.updateMatrixWorld(true);
  let minY = Infinity;
  for (const m of allMarkers) {
    m.getWorldPosition(_tmpV);
    if (_tmpV.y < minY) minY = _tmpV.y;
  }

  if (minY < minClearance) {
    const sy = Math.max(0.5, scaleY);
    pivot.position.y += (minClearance - minY) / sy;
    root.updateMatrixWorld(true);
    minY = minClearance;
  }

  return minY;
}
