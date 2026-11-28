import { DiagnosticLogger } from '../logging/logger';
import { SeededRandom } from '../math/random';
import {
  Vec2,
  clamp,
  cloneVec2,
  damp,
  dampAngle,
  lengthVec2,
  lerpAngle,
  lerpVec2,
  screenInputToIsoWorld,
} from '../math/vec2';

export type HeadgearStyle = 'hood' | 'helm' | 'bare';

export interface CircleCollider {
  kind: 'circle';
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface BoxCollider {
  kind: 'box';
  id: string;
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

export type StaticCollider = CircleCollider | BoxCollider;

export type PropKind =
  | 'brazier'
  | 'pillar_intact'
  | 'pillar_broken'
  | 'ruined_arch'
  | 'crate_cluster'
  | 'weapon_rack'
  | 'runestone'
  | 'pine_tree'
  | 'boulder';

export interface WorldProp {
  id: string;
  kind: PropKind;
  x: number;
  z: number;
  rotationY: number;
  scale: number;
}

export interface PlayerInputCommand {
  /** D (+1) / A (-1) */
  moveRight: number;
  /** W (+1) / S (-1) */
  moveForward: number;
  /** Sprint modifier (Shift) */
  sprint?: boolean;
  /** Camera azimuth in radians so WASD stays screen-aligned */
  cameraAzimuthRad: number;
}

export interface PlayerSimState {
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  facingAngle: number;
  prevFacingAngle: number;
  radius: number;
  baseMoveSpeed: number;
  /** 0..1 smoothed locomotion blend (0 = idle, 1 = full run) */
  strideBlend: number;
  prevStrideBlend: number;
  /** Continuous cycle angle in radians for skeletal legs & arms */
  gaitPhase: number;
  prevGaitPhase: number;
  /** Monotonic counter incremented every foot strike */
  stepCount: number;
  headgear: HeadgearStyle;
  cloakVisible: boolean;
  lanternVisible: boolean;
}

export interface InterpolatedPlayerView {
  position: Vec2;
  velocity: Vec2;
  speedRatio: number;
  facingAngle: number;
  strideBlend: number;
  gaitPhase: number;
  stepCount: number;
  headgear: HeadgearStyle;
  cloakVisible: boolean;
  lanternVisible: boolean;
}

export class PolygonWorld {
  public static readonly FIXED_DT = 1 / 60;
  public readonly arenaRadius = 21.5;
  public readonly seed: number;
  public readonly colliders: StaticCollider[] = [];
  public readonly props: WorldProp[] = [];
  public readonly player: PlayerSimState;
  private tickCounter = 0;

  constructor(seed: number, private readonly logger: DiagnosticLogger) {
    this.seed = seed >>> 0;
    this.player = {
      position: { x: 0, z: 3.4 },
      prevPosition: { x: 0, z: 3.4 },
      velocity: { x: 0, z: 0 },
      facingAngle: 0,
      prevFacingAngle: 0,
      radius: 0.46,
      baseMoveSpeed: 5.4,
      strideBlend: 0,
      prevStrideBlend: 0,
      gaitPhase: 0,
      prevGaitPhase: 0,
      stepCount: 0,
      headgear: 'hood',
      cloakVisible: true,
      lanternVisible: true,
    };

    this.generateSanctuaryLayout();
  }

  public getTickCount(): number {
    return this.tickCounter;
  }

  private generateSanctuaryLayout(): void {
    const rng = new SeededRandom(this.seed);
    this.colliders.length = 0;
    this.props.length = 0;

    // 1. Central Ancient Runestone Plinth at (0, -1.8)
    this.addPropWithCircle('runestone_center', 'runestone', 0, -1.8, 0, 1.0, 0.95);

    // 2. Four Symmetrical Blazing Iron Braziers framing the inner courtyard
    const brazierCoords: Array<[number, number]> = [
      [-4.6, -4.6],
      [4.6, -4.6],
      [-4.6, 4.2],
      [4.6, 4.2],
    ];
    brazierCoords.forEach(([bx, bz], idx) => {
      this.addPropWithCircle(`brazier_${idx}`, 'brazier', bx, bz, rng.range(0, Math.PI * 2), 1.0, 0.62);
    });

    // 3. Outer Ring of Gothic Ruined Pillars & Arches
    const ringCount = 8;
    const ringRadius = 11.2;
    for (let i = 0; i < ringCount; i++) {
      const angle = (i / ringCount) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(angle) * ringRadius;
      const pz = Math.sin(angle) * ringRadius;
      const isBroken = i % 3 === 1;
      this.addPropWithCircle(
        `ring_pillar_${i}`,
        isBroken ? 'pillar_broken' : 'pillar_intact',
        px,
        pz,
        -angle + Math.PI * 0.5,
        rng.range(0.95, 1.12),
        0.78
      );
    }

    // Northern Ruined Gothic Archway
    this.props.push({
      id: 'north_arch',
      kind: 'ruined_arch',
      x: 0,
      z: -10.8,
      rotationY: 0,
      scale: 1.15,
    });
    this.colliders.push(
      { kind: 'box', id: 'north_arch_left', x: -2.2, z: -10.8, halfWidth: 0.65, halfDepth: 0.65 },
      { kind: 'box', id: 'north_arch_right', x: 2.2, z: -10.8, halfWidth: 0.65, halfDepth: 0.65 }
    );

    // 4. Quartermaster Camp Props (Weapon Racks & Iron-bound Crates aligned cleanly with AABB colliders)
    this.props.push({
      id: 'weapon_rack_west',
      kind: 'weapon_rack',
      x: -7.4,
      z: -0.6,
      rotationY: 0,
      scale: 1.0,
    });
    this.colliders.push({
      kind: 'box',
      id: 'weapon_rack_west_col',
      x: -7.4,
      z: -0.6,
      halfWidth: 0.48,
      halfDepth: 1.12,
    });

    this.props.push({
      id: 'crates_east',
      kind: 'crate_cluster',
      x: 7.5,
      z: 0.5,
      rotationY: -0.35,
      scale: 1.0,
    });
    this.colliders.push({
      kind: 'box',
      id: 'crates_east_col',
      x: 7.5,
      z: 0.5,
      halfWidth: 0.95,
      halfDepth: 0.85,
    });

    // Two extra outer torches/braziers flanking the northern arch
    this.addPropWithCircle('brazier_arch_l', 'brazier', -3.6, -9.2, 0.2, 0.92, 0.58);
    this.addPropWithCircle('brazier_arch_r', 'brazier', 3.6, -9.2, 1.4, 0.92, 0.58);

    // 5. Valheim Perimeter Pines & Mossy Boulders around outer mist border
    const treeCount = 24;
    for (let i = 0; i < treeCount; i++) {
      const baseAngle = (i / treeCount) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const dist = rng.range(16.2, 20.6);
      const tx = Math.cos(baseAngle) * dist;
      const tz = Math.sin(baseAngle) * dist;
      this.addPropWithCircle(
        `pine_${i}`,
        'pine_tree',
        tx,
        tz,
        rng.range(0, Math.PI * 2),
        rng.range(0.85, 1.4),
        0.68
      );
    }

    for (let i = 0; i < 12; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const dist = rng.range(13.4, 18.8);
      const rx = Math.cos(angle) * dist;
      const rz = Math.sin(angle) * dist;
      this.addPropWithCircle(
        `boulder_${i}`,
        'boulder',
        rx,
        rz,
        rng.range(0, Math.PI * 2),
        rng.range(0.75, 1.35),
        0.85
      );
    }

    this.logger.recordGameEvent('WORLD_GENERATED', 'Sanctuary polygon generated deterministically', {
      seed: this.seed,
      propsCount: this.props.length,
      collidersCount: this.colliders.length,
    });
  }

  private addPropWithCircle(
    id: string,
    kind: PropKind,
    x: number,
    z: number,
    rotationY: number,
    scale: number,
    colliderRadius: number
  ): void {
    this.props.push({ id, kind, x, z, rotationY, scale });
    this.colliders.push({ kind: 'circle', id: `${id}_col`, x, z, radius: colliderRadius });
  }

  public resetPlayerPosition(): void {
    this.player.position = { x: 0, z: 3.4 };
    this.player.prevPosition = { x: 0, z: 3.4 };
    this.player.velocity = { x: 0, z: 0 };
    this.player.strideBlend = 0;
    this.player.prevStrideBlend = 0;
    this.logger.info('PolygonWorld', 'PLAYER_RESET', 'Player returned to sanctuary spawn');
  }

  public setHeadgear(style: HeadgearStyle): void {
    this.player.headgear = style;
    this.logger.recordGameEvent('EQUIPMENT_TOGGLED', `Headgear switched to ${style}`, { style });
  }

  public setCloakVisible(visible: boolean): void {
    this.player.cloakVisible = visible;
    this.logger.recordGameEvent('EQUIPMENT_TOGGLED', `Cloak visibility: ${visible}`, { visible });
  }

  public setLanternVisible(visible: boolean): void {
    this.player.lanternVisible = visible;
    this.logger.recordGameEvent('EQUIPMENT_TOGGLED', `Belt lantern visibility: ${visible}`, { visible });
  }

  public step(input: PlayerInputCommand, dt = PolygonWorld.FIXED_DT): void {
    this.tickCounter++;
    const p = this.player;

    p.prevPosition = cloneVec2(p.position);
    p.prevFacingAngle = p.facingAngle;
    p.prevStrideBlend = p.strideBlend;
    p.prevGaitPhase = p.gaitPhase;

    const wishDir = screenInputToIsoWorld(
      clamp(input.moveRight, -1, 1),
      clamp(input.moveForward, -1, 1),
      input.cameraAzimuthRad
    );

    const hasInput = wishDir.x !== 0 || wishDir.z !== 0;
    const maxSpeed = p.baseMoveSpeed * (input.sprint ? 1.32 : 1.0);
    const targetVx = wishDir.x * maxSpeed;
    const targetVz = wishDir.z * maxSpeed;

    // Snappy ARPG acceleration & grounded stop
    const responseLambda = hasInput ? 16.0 : 19.0;
    p.velocity.x = damp(p.velocity.x, targetVx, responseLambda, dt);
    p.velocity.z = damp(p.velocity.z, targetVz, responseLambda, dt);

    if (!hasInput && Math.hypot(p.velocity.x, p.velocity.z) < 0.02) {
      p.velocity.x = 0;
      p.velocity.z = 0;
    }

    p.position.x += p.velocity.x * dt;
    p.position.z += p.velocity.z * dt;

    this.resolveCollisions(p);

    // Recompute actual displacement velocity after sliding against walls/pillars
    const actualVx = (p.position.x - p.prevPosition.x) / dt;
    const actualVz = (p.position.z - p.prevPosition.z) / dt;
    const actualSpeed = Math.hypot(actualVx, actualVz);

    // Smooth 360° facing turn toward intended movement direction
    if (hasInput) {
      // Model forward is +Z in local space -> atan2(dx, dz)
      const desiredYaw = Math.atan2(wishDir.x, wishDir.z);
      p.facingAngle = dampAngle(p.facingAngle, desiredYaw, 15.0, dt);
    }

    const speedRatio = clamp(actualSpeed / p.baseMoveSpeed, 0, 1.35);
    p.strideBlend = damp(p.strideBlend, clamp(speedRatio, 0, 1), 12.5, dt);

    if (actualSpeed > 0.12) {
      const prevHalfSteps = Math.floor(p.gaitPhase / Math.PI);
      const cadence = 3.85; // ~0.82m per step -> crisp grounded ARPG stride without foot-sliding
      p.gaitPhase += actualSpeed * cadence * dt;
      const nextHalfSteps = Math.floor(p.gaitPhase / Math.PI);
      if (nextHalfSteps > prevHalfSteps) {
        p.stepCount += nextHalfSteps - prevHalfSteps;
      }
    }
  }

  private resolveCollisions(p: PlayerSimState): void {
    // 2 relaxation passes prevent corner snagging when wedged between two colliders
    for (let pass = 0; pass < 2; pass++) {
      for (const col of this.colliders) {
        if (col.kind === 'circle') {
          const dx = p.position.x - col.x;
          const dz = p.position.z - col.z;
          const minDist = p.radius + col.radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            if (dist < 1e-5) {
              p.position.z += minDist;
            } else {
              const push = (minDist - dist) / dist;
              p.position.x += dx * push;
              p.position.z += dz * push;
            }
          }
        } else {
          const closestX = clamp(p.position.x, col.x - col.halfWidth, col.x + col.halfWidth);
          const closestZ = clamp(p.position.z, col.z - col.halfDepth, col.z + col.halfDepth);
          const dx = p.position.x - closestX;
          const dz = p.position.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < p.radius * p.radius) {
            const dist = Math.sqrt(distSq);
            if (dist < 1e-5) {
              const overlapLeft = Math.abs(p.position.x - (col.x - col.halfWidth));
              const overlapRight = Math.abs(col.x + col.halfWidth - p.position.x);
              if (overlapLeft < overlapRight) {
                p.position.x = col.x - col.halfWidth - p.radius;
              } else {
                p.position.x = col.x + col.halfWidth + p.radius;
              }
            } else {
              const push = (p.radius - dist) / dist;
              p.position.x += dx * push;
              p.position.z += dz * push;
            }
          }
        }
      }

      // Outer Sanctuary Mist Barrier
      const maxRadial = this.arenaRadius - p.radius;
      const r = lengthVec2(p.position);
      if (r > maxRadial && r > 1e-5) {
        const scale = maxRadial / r;
        p.position.x *= scale;
        p.position.z *= scale;
      }
    }
  }

  public getInterpolatedPlayer(alpha: number): InterpolatedPlayerView {
    const p = this.player;
    const k = clamp(alpha, 0, 1);
    const speed = lengthVec2(p.velocity);
    return {
      position: lerpVec2(p.prevPosition, p.position, k),
      velocity: cloneVec2(p.velocity),
      speedRatio: clamp(speed / p.baseMoveSpeed, 0, 1.35),
      facingAngle: lerpAngle(p.prevFacingAngle, p.facingAngle, k),
      strideBlend: p.prevStrideBlend + (p.strideBlend - p.prevStrideBlend) * k,
      gaitPhase: p.prevGaitPhase + (p.gaitPhase - p.prevGaitPhase) * k,
      stepCount: p.stepCount,
      headgear: p.headgear,
      cloakVisible: p.cloakVisible,
      lanternVisible: p.lanternVisible,
    };
  }
}
