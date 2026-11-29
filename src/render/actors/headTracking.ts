import { clamp, damp, wrapAngle } from '../../core/math/vec2';

export interface MobHeadLookAtParams {
  enemyX: number;
  enemyZ: number;
  enemyFacingAngle: number;
  spineYaw: number;
  hasFocus: boolean;
  targetX: number;
  targetZ: number;
  currentYaw: number;
  currentPitch: number;
  idleClock: number;
  dt: number;
  basePitch?: number;
  maxYaw?: number;
  maxPitchUp?: number;
  maxPitchDown?: number;
  eyeHeightDiff?: number;
}

/**
 * Universal immersive head-tracking solver for ALL enemies/NPCs.
 * - While the mob sees & focuses on its target, the head tracks the target cleanly
 *   (compensating for body yaw & spine twist) without any artificial side-to-side bobbing.
 * - Only when unfocused/idle does the head perform slow ambient scanning.
 */
export function computeMobHeadLookAt(p: MobHeadLookAtParams): { yaw: number; pitch: number } {
  const basePitch = p.basePitch ?? -0.18;
  const maxYaw = p.maxYaw ?? 0.95;
  const maxPitchUp = p.maxPitchUp ?? -0.45;
  const maxPitchDown = p.maxPitchDown ?? 0.35;
  const eyeHeightDiff = p.eyeHeightDiff ?? 0.42;

  let desiredYaw = 0;
  let desiredPitch = basePitch;

  if (p.hasFocus) {
    const dx = p.targetX - p.enemyX;
    const dz = p.targetZ - p.enemyZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const worldAngle = Math.atan2(dx, dz);
      const relYaw = wrapAngle(worldAngle - p.enemyFacingAngle - p.spineYaw);
      desiredYaw = clamp(relYaw, -maxYaw, maxYaw);
      // Look slightly up at taller hero when close, neutral when far
      const pitchOffset = -Math.atan2(eyeHeightDiff, Math.max(0.85, dist));
      desiredPitch = clamp(basePitch + pitchOffset * 0.65, maxPitchUp, maxPitchDown);
    }
  } else {
    desiredYaw = Math.sin(p.idleClock * 0.85) * 0.24;
    desiredPitch = basePitch;
  }

  const lambda = p.hasFocus ? 14.0 : 5.5;
  return {
    yaw: damp(p.currentYaw, desiredYaw, lambda, p.dt),
    pitch: damp(p.currentPitch, desiredPitch, lambda, p.dt),
  };
}
