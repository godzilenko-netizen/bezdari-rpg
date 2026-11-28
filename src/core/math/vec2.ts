export interface Vec2 {
  x: number;
  z: number;
}

export function vec2(x = 0, z = 0): Vec2 {
  return { x, z };
}

export function cloneVec2(v: Vec2): Vec2 {
  return { x: v.x, z: v.z };
}

export function addVec2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, z: a.z + b.z };
}

export function subVec2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, z: a.z - b.z };
}

export function scaleVec2(v: Vec2, scalar: number): Vec2 {
  return { x: v.x * scalar, z: v.z * scalar };
}

export function lengthSqVec2(v: Vec2): number {
  return v.x * v.x + v.z * v.z;
}

export function lengthVec2(v: Vec2): number {
  return Math.hypot(v.x, v.z);
}

export function distanceVec2(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function normalizeVec2(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.z);
  if (len < 1e-6) {
    return { x: 0, z: 0 };
  }
  return { x: v.x / len, z: v.z / len };
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

export function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  const k = clamp(t, 0, 1);
  return {
    x: a.x + (b.x - a.x) * k,
    z: a.z + (b.z - a.z) * k,
  };
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * Math.max(0, dt)));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function wrapAngle(angleRad: number): number {
  let a = (angleRad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

export function lerpAngle(fromRad: number, toRad: number, t: number): number {
  const diff = wrapAngle(toRad - fromRad);
  return wrapAngle(fromRad + diff * clamp(t, 0, 1));
}

export function dampAngle(currentRad: number, targetRad: number, lambda: number, dt: number): number {
  return lerpAngle(currentRad, targetRad, 1 - Math.exp(-lambda * Math.max(0, dt)));
}

/**
 * Converts screen-space WASD axes into normalized world XZ direction
 * aligned with an isometric camera sitting at polar angle `cameraAzimuthRad`.
 *
 * - `inputRight`: D (+1) / A (-1)
 * - `inputForward`: W (+1) / S (-1)
 */
export function screenInputToIsoWorld(
  inputRight: number,
  inputForward: number,
  cameraAzimuthRad: number
): Vec2 {
  const normInput = normalizeVec2({ x: inputRight, z: inputForward });
  if (normInput.x === 0 && normInput.z === 0) {
    return { x: 0, z: 0 };
  }

  const sinA = Math.sin(cameraAzimuthRad);
  const cosA = Math.cos(cameraAzimuthRad);

  // Camera ground forward = (-sinA, -cosA); camera ground right = (+cosA, -sinA)
  const worldX = normInput.x * cosA - normInput.z * sinA;
  const worldZ = -normInput.x * sinA - normInput.z * cosA;

  return normalizeVec2({ x: worldX, z: worldZ });
}
