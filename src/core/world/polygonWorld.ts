import {
  ComputedManualSheet,
  DAMAGE_TYPE_META,
  DamageType,
  rollStrikeDamage,
} from '../combat/arpgManualStats';
import { InventorySystem, SpatialItemGrid } from '../inventory/inventorySystem';
import { ItemAudioMaterial, STARTER_CHEST_LOOT_IDS } from '../items/itemDefinitions';
import { DiagnosticLogger } from '../logging/logger';
import { SeededRandom } from '../math/random';
import {
  Vec2,
  clamp,
  cloneVec2,
  damp,
  dampAngle,
  distanceVec2,
  lengthVec2,
  lerpAngle,
  lerpVec2,
  normalizeVec2,
  screenInputToIsoWorld,
  wrapAngle,
} from '../math/vec2';

export type IdleFidgetKind = 'none' | 'scratch_butt' | 'inspect_hand';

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

export interface SupplyChestState {
  id: string;
  x: number;
  z: number;
  rotationY: number;
  isOpen: boolean;
  openAnim: number;
  readonly grid: SpatialItemGrid;
}

export interface TrainingDummyState {
  id: string;
  name: string;
  x: number;
  z: number;
  rotationY: number;
  radius: number;
  hp: number;
  maxHp: number;
  hitWobble: number;
  hitAngle: number;
  wobblePhase: number;
}

/**
 * Mobility constants strictly matching Section 5 of the Manual:
 * - Dodge Roll: 2 charges, 4.0s base cooldown, 0.25s i-frames, Cancel ONLY in Recovery!
 * - Sprint: 100 max, 20/s drain (5.0s), 1.2s regen delay, 25/s base regen, +25% speed!
 */
export interface DodgeProfile {
  id: string;
  maxCharges: number;
  baseRechargeSec: number;
  rollDurationSec: number;
  invulnerableSec: number;
  rollDistance: number;
  chainCooldownSec: number;
}

export const STARTER_DODGE_PROFILE: DodgeProfile = {
  id: 'wanderer_roll',
  maxCharges: 2,
  baseRechargeSec: 4.0,
  rollDurationSec: 0.42,
  invulnerableSec: 0.25,
  rollDistance: 3.35,
  chainCooldownSec: 0.1,
};

export interface SprintStaminaProfile {
  maxStamina: number;
  drainPerSec: number;
  regenDelaySec: number;
  baseRegenPerSec: number;
  speedBonusMultiplier: number;
}

export const MANUAL_SPRINT_PROFILE: SprintStaminaProfile = {
  maxStamina: 100,
  drainPerSec: 20.0,
  regenDelaySec: 1.2,
  baseRegenPerSec: 25.0,
  speedBonusMultiplier: 1.25,
};

export interface CombatHitFeedback {
  dummyId: string;
  worldX: number;
  worldZ: number;
  damage: number;
  isCrit: boolean;
  isUnarmed: boolean;
  dominantType: DamageType;
  colorHex: string;
}

export interface WorldStepFeedback {
  hits: CombatHitFeedback[];
  swingTriggered: boolean;
  swingIsUnarmed: boolean;
  dodgeTriggered: boolean;
  chestStateChanged: 'opened' | 'closed' | null;
}

export interface PlayerInputCommand {
  moveRight: number;
  moveForward: number;
  sprint?: boolean;
  cameraAzimuthRad: number;
  aimWorldPoint?: Vec2;
  attackRequested?: boolean;
  dodgeRequested?: boolean;
}

export interface PlayerSimState {
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  facingAngle: number;
  prevFacingAngle: number;
  radius: number;
  baseMoveSpeed: number;

  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  energyShield: number;
  maxEnergyShield: number;
  timeSinceLastHit: number;
  evasionEntropy: number;

  level: number;
  xpRatio: number;

  // Sprint (Section 5)
  stamina: number;
  maxStamina: number;
  staminaRegenDelay: number;
  isSprinting: boolean;
  stunRemainingSec: number;

  // Locomotion
  strideBlend: number;
  prevStrideBlend: number;
  gaitPhase: number;
  prevGaitPhase: number;
  stepCount: number;

  // Idle & Fidgets
  idleStillSeconds: number;
  nextFidgetThreshold: number;
  activeFidget: IdleFidgetKind;
  fidgetElapsed: number;
  fidgetDuration: number;

  // Dodge Roll
  dodgeCharges: number;
  dodgeRechargeProgress: number;
  isDodging: boolean;
  dodgeElapsed: number;
  dodgeDir: Vec2;
  postDodgeDelay: number;

  // Attack (Hit Frame at 40% -> Recovery from 40%..100% where Dodge Cancel is allowed!)
  isAttacking: boolean;
  attackElapsed: number;
  attackDuration: number;
  attackImpactApplied: boolean;
  comboIndex: 0 | 1;
  comboResetTimer: number;
  attackCooldown: number;
  lastSwingUnarmed: boolean;
}

export interface InterpolatedPlayerView {
  position: Vec2;
  velocity: Vec2;
  speedRatio: number;
  facingAngle: number;
  strideBlend: number;
  gaitPhase: number;
  stepCount: number;
  isBarefoot: boolean;

  stamina: number;
  maxStamina: number;
  isSprinting: boolean;

  activeFidget: IdleFidgetKind;
  fidgetProgress: number;

  isDodging: boolean;
  dodgeProgress: number;
  dodgeCharges: number;
  dodgeMaxCharges: number;
  dodgeRechargeProgress: number;

  isAttacking: boolean;
  attackProgress: number;
  comboIndex: 0 | 1;
  isUnarmedSwing: boolean;

  hasHelm: boolean;
  hasChest: boolean;
  hasGloves: boolean;
  hasBoots: boolean;
  hasCloak: boolean;
  hasBeltLantern: boolean;
  hasShield: boolean;
  mainHandDefId: string | null;
}

export class PolygonWorld {
  public static readonly FIXED_DT = 1 / 60;
  public static readonly CHEST_INTERACT_RANGE = 3.35;
  public static readonly CHEST_AUTO_CLOSE_RANGE = 4.15;
  public static readonly ATTACK_HIT_FRAME_RATIO = 0.4;

  public readonly arenaRadius = 21.5;
  public readonly seed: number;
  public readonly colliders: StaticCollider[] = [];
  public readonly props: WorldProp[] = [];
  public readonly inventory = new InventorySystem();
  public readonly dodgeProfile: DodgeProfile = { ...STARTER_DODGE_PROFILE };
  public readonly sprintProfile: SprintStaminaProfile = { ...MANUAL_SPRINT_PROFILE };
  public readonly chest: SupplyChestState;
  public readonly dummies: TrainingDummyState[] = [];
  public readonly player: PlayerSimState;

  private readonly fidgetRng: SeededRandom;
  private readonly combatRng: SeededRandom;
  private tickCounter = 0;
  private lastFidgetWasScratch = false;
  private hitstopTimer = 0;
  private autoWalkToChest = false;

  constructor(seed: number, private readonly logger: DiagnosticLogger) {
    this.seed = seed >>> 0;
    this.fidgetRng = new SeededRandom(this.seed ^ 0x51f2a);
    this.combatRng = new SeededRandom(this.seed ^ 0x99b31);

    const chestGrid = new SpatialItemGrid(
      InventorySystem.CHEST_COLS,
      InventorySystem.CHEST_ROWS
    );
    for (const defId of STARTER_CHEST_LOOT_IDS) {
      this.inventory.addItemByDefId(defId, chestGrid);
    }

    this.chest = {
      id: 'starter_supply_chest',
      x: -2.35,
      z: 2.15,
      rotationY: 0.58,
      isOpen: false,
      openAnim: 0,
      grid: chestGrid,
    };

    const initialSheet = this.inventory.computeManualSheet();

    this.player = {
      position: { x: 0, z: 3.6 },
      prevPosition: { x: 0, z: 3.6 },
      velocity: { x: 0, z: 0 },
      facingAngle: Math.PI,
      prevFacingAngle: Math.PI,
      radius: 0.46,
      baseMoveSpeed: 4.95,

      hp: initialSheet.maxHp,
      maxHp: initialSheet.maxHp,
      mana: initialSheet.maxMana,
      maxMana: initialSheet.maxMana,
      energyShield: initialSheet.maxEnergyShield,
      maxEnergyShield: initialSheet.maxEnergyShield,
      timeSinceLastHit: 10,
      evasionEntropy: Math.floor(this.combatRng.range(0, 100)),

      level: 1,
      xpRatio: 0.34,

      stamina: this.sprintProfile.maxStamina,
      maxStamina: this.sprintProfile.maxStamina,
      staminaRegenDelay: 0,
      isSprinting: false,
      stunRemainingSec: 0,

      strideBlend: 0,
      prevStrideBlend: 0,
      gaitPhase: 0,
      prevGaitPhase: 0,
      stepCount: 0,

      idleStillSeconds: 0,
      nextFidgetThreshold: 5.2,
      activeFidget: 'none',
      fidgetElapsed: 0,
      fidgetDuration: 2.4,

      dodgeCharges: this.dodgeProfile.maxCharges,
      dodgeRechargeProgress: 0,
      isDodging: false,
      dodgeElapsed: 0,
      dodgeDir: { x: 0, z: -1 },
      postDodgeDelay: 0,

      isAttacking: false,
      attackElapsed: 0,
      attackDuration: 0.38,
      attackImpactApplied: false,
      comboIndex: 0,
      comboResetTimer: 0,
      attackCooldown: 0,
      lastSwingUnarmed: true,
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
    this.dummies.length = 0;

    this.colliders.push({
      kind: 'box',
      id: 'starter_chest_col',
      x: this.chest.x,
      z: this.chest.z,
      halfWidth: 0.62,
      halfDepth: 0.44,
    });

    const dummySpecs: Array<{ id: string; name: string; x: number; z: number; rot: number }> = [
      { id: 'dummy_solo', name: 'Манекен Безднаря', x: 2.45, z: 1.45, rot: -0.65 },
      { id: 'dummy_pair_a', name: 'Групповой манекен I', x: 3.75, z: -0.95, rot: -0.85 },
      { id: 'dummy_pair_b', name: 'Групповой манекен II', x: 4.55, z: -0.15, rot: -0.95 },
    ];
    for (const d of dummySpecs) {
      this.dummies.push({
        id: d.id,
        name: d.name,
        x: d.x,
        z: d.z,
        rotationY: d.rot,
        radius: 0.44,
        hp: 300,
        maxHp: 300,
        hitWobble: 0,
        hitAngle: 0,
        wobblePhase: 0,
      });
      this.colliders.push({
        kind: 'circle',
        id: `${d.id}_col`,
        x: d.x,
        z: d.z,
        radius: 0.44,
      });
    }

    this.addPropWithCircle('runestone_center', 'runestone', 0, -2.2, 0, 1.0, 0.95);

    const brazierCoords: Array<[number, number]> = [
      [-4.8, -4.6],
      [4.8, -4.6],
      [-4.8, 4.4],
      [4.8, 4.4],
    ];
    brazierCoords.forEach(([bx, bz], idx) => {
      this.addPropWithCircle(`brazier_${idx}`, 'brazier', bx, bz, rng.range(0, Math.PI * 2), 1.0, 0.62);
    });

    const ringCount = 8;
    const ringRadius = 11.4;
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

    this.props.push({
      id: 'weapon_rack_west',
      kind: 'weapon_rack',
      x: -7.6,
      z: -0.6,
      rotationY: 0,
      scale: 1.0,
    });
    this.colliders.push({
      kind: 'box',
      id: 'weapon_rack_west_col',
      x: -7.6,
      z: -0.6,
      halfWidth: 0.48,
      halfDepth: 1.12,
    });

    this.props.push({
      id: 'crates_east',
      kind: 'crate_cluster',
      x: 7.8,
      z: 0.6,
      rotationY: -0.35,
      scale: 1.0,
    });
    this.colliders.push({
      kind: 'box',
      id: 'crates_east_col',
      x: 7.8,
      z: 0.6,
      halfWidth: 0.95,
      halfDepth: 0.85,
    });

    this.addPropWithCircle('brazier_arch_l', 'brazier', -3.6, -9.2, 0.2, 0.92, 0.58);
    this.addPropWithCircle('brazier_arch_r', 'brazier', 3.6, -9.2, 1.4, 0.92, 0.58);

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

    this.logger.recordGameEvent('WORLD_GENERATED', 'Sanctuary v0.0.1 generated with Manual stats', {
      seed: this.seed,
      chestItems: this.chest.grid.getPlacements().length,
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

  public syncVitalsWithEquipment(): void {
    const sheet = this.inventory.computeManualSheet();
    const hpPct = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
    const mpPct = this.player.maxMana > 0 ? this.player.mana / this.player.maxMana : 1;
    this.player.maxHp = sheet.maxHp;
    this.player.maxMana = sheet.maxMana;
    this.player.maxEnergyShield = sheet.maxEnergyShield;
    this.player.hp = clamp(this.player.hp > 0 ? sheet.maxHp * hpPct : sheet.maxHp, 1, sheet.maxHp);
    this.player.mana = clamp(sheet.maxMana * mpPct, 0, sheet.maxMana);
    this.player.energyShield = clamp(sheet.maxEnergyShield, 0, sheet.maxEnergyShield);
  }

  public requestInteractChest(): 'opened' | 'closed' | 'approaching' {
    if (this.chest.isOpen) {
      this.closeChest();
      return 'closed';
    }
    const dist = distanceVec2(this.player.position, { x: this.chest.x, z: this.chest.z });
    if (dist <= PolygonWorld.CHEST_INTERACT_RANGE) {
      this.chest.isOpen = true;
      this.autoWalkToChest = false;
      this.logger.info('World', 'CHEST_OPENED', 'Supply chest opened');
      return 'opened';
    }
    this.autoWalkToChest = true;
    return 'approaching';
  }

  public closeChest(): boolean {
    if (!this.chest.isOpen) return false;
    this.chest.isOpen = false;
    this.autoWalkToChest = false;
    this.logger.info('World', 'CHEST_CLOSED', 'Supply chest closed');
    return true;
  }

  public takeAllFromChest(): ItemAudioMaterial | null {
    let lastMat: ItemAudioMaterial | null = null;
    for (const entry of this.chest.grid.getPlacements()) {
      const res = this.inventory.transferGridToGrid(
        this.chest.grid,
        this.inventory.bag,
        entry.item.instanceId
      );
      if (res.ok && res.audioMaterial) {
        lastMat = res.audioMaterial;
      }
    }
    return lastMat;
  }

  public triggerFidgetManual(kind: 'scratch_butt' | 'inspect_hand'): void {
    const p = this.player;
    if (p.isDodging || p.isAttacking) return;
    p.velocity.x = 0;
    p.velocity.z = 0;
    p.activeFidget = kind;
    p.fidgetElapsed = 0;
    p.fidgetDuration = kind === 'scratch_butt' ? 2.35 : 2.65;
    p.idleStillSeconds = 0;
  }

  public resetPlayerPosition(): void {
    this.player.position = { x: 0, z: 3.6 };
    this.player.prevPosition = { x: 0, z: 3.6 };
    this.player.velocity = { x: 0, z: 0 };
    this.player.strideBlend = 0;
    this.player.prevStrideBlend = 0;
    this.player.isDodging = false;
    this.player.isAttacking = false;
    this.player.activeFidget = 'none';
    this.autoWalkToChest = false;
  }

  public step(input: PlayerInputCommand, dt = PolygonWorld.FIXED_DT): WorldStepFeedback {
    this.tickCounter++;
    const feedback: WorldStepFeedback = {
      hits: [],
      swingTriggered: false,
      swingIsUnarmed: false,
      dodgeTriggered: false,
      chestStateChanged: null,
    };

    const p = this.player;
    const sheet = this.inventory.computeManualSheet();
    p.maxHp = sheet.maxHp;
    p.maxMana = sheet.maxMana;
    p.maxEnergyShield = sheet.maxEnergyShield;

    // Continuous float regeneration (Section 2 & 4)
    p.hp = clamp(p.hp + sheet.hpRegenPerSec * dt, 0, p.maxHp);
    p.mana = clamp(p.mana + sheet.manaRegenPerSec * dt, 0, p.maxMana);
    p.timeSinceLastHit += dt;
    if (p.maxEnergyShield > 0 && p.timeSinceLastHit >= sheet.esRechargeDelaySec) {
      p.energyShield = clamp(p.energyShield + sheet.esRechargePerSec * dt, 0, p.maxEnergyShield);
    } else if (p.maxEnergyShield === 0) {
      p.energyShield = 0;
    }

    p.prevPosition = cloneVec2(p.position);
    p.prevFacingAngle = p.facingAngle;
    p.prevStrideBlend = p.strideBlend;
    p.prevGaitPhase = p.gaitPhase;

    // Chest Lid bidirectional animation
    const targetLid = this.chest.isOpen ? 1 : 0;
    if (this.chest.openAnim !== targetLid) {
      const dir = targetLid > this.chest.openAnim ? 1 : -1;
      this.chest.openAnim = clamp(this.chest.openAnim + dir * dt * 4.4, 0, 1);
    }

    for (const d of this.dummies) {
      if (d.hitWobble > 0.001) {
        d.wobblePhase += dt * 28;
        d.hitWobble = Math.max(0, d.hitWobble - dt * 2.4);
      }
    }

    // Sequential 2-charge Dodge Recharge (4.0s base scaled by CDR per Section 5)
    if (p.dodgeCharges < this.dodgeProfile.maxCharges) {
      p.dodgeRechargeProgress += dt / sheet.dodgeCooldownSec;
      if (p.dodgeRechargeProgress >= 1) {
        p.dodgeCharges++;
        p.dodgeRechargeProgress =
          p.dodgeCharges < this.dodgeProfile.maxCharges ? p.dodgeRechargeProgress - 1 : 0;
      }
    } else {
      p.dodgeRechargeProgress = 0;
    }

    if (p.postDodgeDelay > 0) p.postDodgeDelay = Math.max(0, p.postDodgeDelay - dt);
    if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    if (p.comboResetTimer > 0) {
      p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
      if (p.comboResetTimer === 0) p.comboIndex = 0;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return feedback;
    }

    if (p.stunRemainingSec > 0) {
      p.stunRemainingSec = Math.max(0, p.stunRemainingSec - dt);
      p.velocity.x = 0;
      p.velocity.z = 0;
      p.isSprinting = false;
      return feedback;
    }

    let wishDir = screenInputToIsoWorld(
      clamp(input.moveRight, -1, 1),
      clamp(input.moveForward, -1, 1),
      input.cameraAzimuthRad
    );
    const manualMoveInput = wishDir.x !== 0 || wishDir.z !== 0;

    if (manualMoveInput || input.dodgeRequested || input.attackRequested) {
      this.autoWalkToChest = false;
    }

    if (this.autoWalkToChest) {
      const toChest = {
        x: this.chest.x - p.position.x,
        z: this.chest.z - p.position.z,
      };
      const dist = lengthVec2(toChest);
      if (dist <= PolygonWorld.CHEST_INTERACT_RANGE * 0.78) {
        this.autoWalkToChest = false;
        if (!this.chest.isOpen) {
          this.chest.isOpen = true;
          feedback.chestStateChanged = 'opened';
          this.logger.info('World', 'CHEST_OPENED', 'Supply chest opened on arrival');
        }
        wishDir = { x: 0, z: 0 };
      } else {
        wishDir = normalizeVec2(toChest);
      }
    }

    const hasMoveInput = wishDir.x !== 0 || wishDir.z !== 0;

    // 1. DODGE ROLL TRIGGER (Section 5 Cancel Window Rule: CANNOT cancel Wind-up or Hit Frame! Only Recovery!)
    const canCancelCurrentAttack = !p.isAttacking || p.attackImpactApplied;
    if (
      input.dodgeRequested &&
      !p.isDodging &&
      canCancelCurrentAttack &&
      p.dodgeCharges > 0 &&
      p.postDodgeDelay <= 0
    ) {
      p.dodgeCharges--;
      p.isDodging = true;
      p.dodgeElapsed = 0;
      p.isAttacking = false;
      p.isSprinting = false;
      p.activeFidget = 'none';
      p.idleStillSeconds = 0;

      if (hasMoveInput) {
        p.dodgeDir = wishDir;
      } else if (input.aimWorldPoint) {
        const toAim = normalizeVec2({
          x: input.aimWorldPoint.x - p.position.x,
          z: input.aimWorldPoint.z - p.position.z,
        });
        p.dodgeDir =
          toAim.x !== 0 || toAim.z !== 0
            ? toAim
            : { x: Math.sin(p.facingAngle), z: Math.cos(p.facingAngle) };
      } else {
        p.dodgeDir = { x: Math.sin(p.facingAngle), z: Math.cos(p.facingAngle) };
      }

      p.facingAngle = Math.atan2(p.dodgeDir.x, p.dodgeDir.z);
      p.prevFacingAngle = p.facingAngle;
      feedback.dodgeTriggered = true;
    }

    // 2. ACTIVE DODGE ROLL
    if (p.isDodging) {
      p.dodgeElapsed += dt;
      const t = clamp(p.dodgeElapsed / this.dodgeProfile.rollDurationSec, 0, 1);
      const speedCurve = t < 0.58 ? 1.42 : 0.42 * (1 - (t - 0.58) / 0.42) + 0.15;
      const avgRollSpeed = this.dodgeProfile.rollDistance / this.dodgeProfile.rollDurationSec;
      const curSpeed = avgRollSpeed * speedCurve;

      p.velocity.x = p.dodgeDir.x * curSpeed;
      p.velocity.z = p.dodgeDir.z * curSpeed;
      p.position.x += p.velocity.x * dt;
      p.position.z += p.velocity.z * dt;
      this.resolveCollisions(p);
      this.checkChestAutoClose(feedback);

      p.strideBlend = damp(p.strideBlend, 0.25, 10, dt);

      if (p.dodgeElapsed >= this.dodgeProfile.rollDurationSec) {
        p.isDodging = false;
        p.postDodgeDelay = this.dodgeProfile.chainCooldownSec;
      }
      return feedback;
    }

    // 3. MELEE / FIST ATTACK TRIGGER
    if (input.attackRequested && !p.isAttacking && p.attackCooldown <= 0) {
      p.isAttacking = true;
      p.attackElapsed = 0;
      p.attackDuration = 1 / sheet.attackSpeed;
      p.attackImpactApplied = false;
      p.lastSwingUnarmed = sheet.weapon.isUnarmed;
      p.activeFidget = 'none';
      p.idleStillSeconds = 0;

      if (input.aimWorldPoint) {
        const dx = input.aimWorldPoint.x - p.position.x;
        const dz = input.aimWorldPoint.z - p.position.z;
        if (Math.hypot(dx, dz) > 0.08) {
          p.facingAngle = Math.atan2(dx, dz);
        }
      }

      feedback.swingTriggered = true;
      feedback.swingIsUnarmed = sheet.weapon.isUnarmed;
    }

    // 4. UPDATE ACTIVE SWING (Wind-up 0..40%, Hit Frame at 40%, Recovery 40..100%)
    if (p.isAttacking) {
      p.attackElapsed += dt;
      const swingT = clamp(p.attackElapsed / p.attackDuration, 0, 1);

      if (input.aimWorldPoint && swingT < 0.35) {
        const dx = input.aimWorldPoint.x - p.position.x;
        const dz = input.aimWorldPoint.z - p.position.z;
        if (Math.hypot(dx, dz) > 0.08) {
          p.facingAngle = dampAngle(p.facingAngle, Math.atan2(dx, dz), 22, dt);
        }
      }

      if (!p.attackImpactApplied && swingT >= PolygonWorld.ATTACK_HIT_FRAME_RATIO) {
        p.attackImpactApplied = true;
        const hits = this.evaluateMeleeStrike(sheet);
        if (hits.length > 0) {
          feedback.hits.push(...hits);
          this.hitstopTimer = sheet.weapon.isUnarmed ? 0.022 : 0.036;
          p.xpRatio = (p.xpRatio + 0.035 * hits.length) % 1;
          // Section 5: Basic attack restores 3-5 mana on hit!
          p.mana = clamp(p.mana + sheet.manaOnHit, 0, p.maxMana);
        }
      }

      if (p.attackElapsed >= p.attackDuration) {
        p.isAttacking = false;
        p.comboIndex = p.comboIndex === 0 ? 1 : 0;
        p.comboResetTimer = 0.85;
        p.attackCooldown = 0.05;
      }
    }

    // 5. SPRINT STAMINA (Section 5: 20/s drain, 1.2s delay, 25/s base regen, +25% speed above boot cap!)
    const wantsSprint = Boolean(input.sprint) && manualMoveInput && !p.isAttacking;
    const canSprint = wantsSprint && p.stamina > 0;
    p.isSprinting = canSprint;

    if (canSprint) {
      p.stamina = Math.max(0, p.stamina - this.sprintProfile.drainPerSec * dt);
      p.staminaRegenDelay = this.sprintProfile.regenDelaySec;
      if (p.stamina === 0) {
        p.isSprinting = false;
      }
    } else {
      if (p.staminaRegenDelay > 0) {
        p.staminaRegenDelay = Math.max(0, p.staminaRegenDelay - dt);
      } else if (p.stamina < p.maxStamina) {
        p.stamina = Math.min(p.maxStamina, p.stamina + sheet.sprintRegenPerSec * dt);
      }
    }

    const attackMovePenalty = p.isAttacking ? 0.52 : 1.0;
    const sprintMult = p.isSprinting ? this.sprintProfile.speedBonusMultiplier : 1.0;
    const maxSpeed =
      p.baseMoveSpeed * sheet.moveSpeedMultiplier * sprintMult * attackMovePenalty;

    let targetVx = wishDir.x * maxSpeed;
    let targetVz = wishDir.z * maxSpeed;

    if (p.isAttacking && !hasMoveInput && p.attackElapsed < p.attackDuration * 0.32) {
      targetVx = Math.sin(p.facingAngle) * 2.1;
      targetVz = Math.cos(p.facingAngle) * 2.1;
    }

    const responseLambda = hasMoveInput ? 16.0 : 19.0;
    p.velocity.x = damp(p.velocity.x, targetVx, responseLambda, dt);
    p.velocity.z = damp(p.velocity.z, targetVz, responseLambda, dt);

    if (!hasMoveInput && !p.isAttacking && Math.hypot(p.velocity.x, p.velocity.z) < 0.02) {
      p.velocity.x = 0;
      p.velocity.z = 0;
    }

    p.position.x += p.velocity.x * dt;
    p.position.z += p.velocity.z * dt;
    this.resolveCollisions(p);
    this.checkChestAutoClose(feedback);

    const actualVx = (p.position.x - p.prevPosition.x) / dt;
    const actualVz = (p.position.z - p.prevPosition.z) / dt;
    const actualSpeed = Math.hypot(actualVx, actualVz);

    if (hasMoveInput && !p.isAttacking) {
      const desiredYaw = Math.atan2(wishDir.x, wishDir.z);
      p.facingAngle = dampAngle(p.facingAngle, desiredYaw, 15.0, dt);
    }

    const speedRatio = clamp(actualSpeed / p.baseMoveSpeed, 0, 1.45);
    p.strideBlend = damp(p.strideBlend, clamp(speedRatio, 0, 1.15), 12.5, dt);

    if (actualSpeed > 0.12) {
      const prevHalfSteps = Math.floor(p.gaitPhase / Math.PI);
      const cadence = 3.85;
      p.gaitPhase += actualSpeed * cadence * dt;
      const nextHalfSteps = Math.floor(p.gaitPhase / Math.PI);
      if (nextHalfSteps > prevHalfSteps) {
        p.stepCount += nextHalfSteps - prevHalfSteps;
      }
    }

    // 6. IDLE BREATHING & RANDOM FIDGET PROCS
    if (hasMoveInput || p.isAttacking || actualSpeed > 0.08) {
      p.activeFidget = 'none';
      p.fidgetElapsed = 0;
      p.idleStillSeconds = 0;
    } else if (p.activeFidget !== 'none') {
      p.fidgetElapsed += dt;
      if (p.fidgetElapsed >= p.fidgetDuration) {
        p.activeFidget = 'none';
        p.fidgetElapsed = 0;
        p.idleStillSeconds = 0;
        p.nextFidgetThreshold = this.fidgetRng.range(5.2, 8.4);
      }
    } else {
      p.idleStillSeconds += dt;
      if (p.idleStillSeconds >= p.nextFidgetThreshold) {
        const pickScratch = this.fidgetRng.chance(0.25)
          ? this.fidgetRng.chance(0.5)
          : !this.lastFidgetWasScratch;
        this.lastFidgetWasScratch = pickScratch;
        p.activeFidget = pickScratch ? 'scratch_butt' : 'inspect_hand';
        p.fidgetElapsed = 0;
        p.fidgetDuration = pickScratch ? 2.35 : 2.65;
        p.idleStillSeconds = 0;
      }
    }

    return feedback;
  }

  private checkChestAutoClose(feedback: WorldStepFeedback): void {
    if (!this.chest.isOpen) return;
    const dist = distanceVec2(this.player.position, { x: this.chest.x, z: this.chest.z });
    if (dist > PolygonWorld.CHEST_AUTO_CLOSE_RANGE) {
      this.chest.isOpen = false;
      feedback.chestStateChanged = 'closed';
    }
  }

  private evaluateMeleeStrike(sheet: ComputedManualSheet): CombatHitFeedback[] {
    const p = this.player;
    const weapon = sheet.weapon;
    const halfArcRad = ((weapon.cleaveArcDeg * 0.5) * Math.PI) / 180;
    const results: CombatHitFeedback[] = [];

    for (const d of this.dummies) {
      const dx = d.x - p.position.x;
      const dz = d.z - p.position.z;
      const centerDist = Math.hypot(dx, dz);
      if (centerDist > weapon.range + d.radius) continue;

      const angleToDummy = Math.atan2(dx, dz);
      const angleDiff = Math.abs(wrapAngle(angleToDummy - p.facingAngle));
      if (angleDiff > halfArcRad && centerDist > 0.85) continue;

      const strike = rollStrikeDamage(sheet, this.combatRng, 0);
      d.hp -= strike.totalDamage;
      if (d.hp <= 0) d.hp = d.maxHp;
      d.hitWobble = 1.0;
      d.wobblePhase = 0;
      d.hitAngle = angleToDummy;

      results.push({
        dummyId: d.id,
        worldX: d.x,
        worldZ: d.z,
        damage: strike.totalDamage,
        isCrit: strike.isCrit,
        isUnarmed: weapon.isUnarmed,
        dominantType: strike.dominantType,
        colorHex: DAMAGE_TYPE_META[strike.dominantType].hexColor,
      });
    }

    return results;
  }

  private resolveCollisions(p: PlayerSimState): void {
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
    const vis = this.inventory.getVisualEquipment();
    const k = clamp(alpha, 0, 1);
    const speed = lengthVec2(p.velocity);

    return {
      position: lerpVec2(p.prevPosition, p.position, k),
      velocity: cloneVec2(p.velocity),
      speedRatio: clamp(speed / p.baseMoveSpeed, 0, 1.45),
      facingAngle: lerpAngle(p.prevFacingAngle, p.facingAngle, k),
      strideBlend: p.prevStrideBlend + (p.strideBlend - p.prevStrideBlend) * k,
      gaitPhase: p.prevGaitPhase + (p.gaitPhase - p.prevGaitPhase) * k,
      stepCount: p.stepCount,
      isBarefoot: !vis.hasBoots,

      stamina: p.stamina,
      maxStamina: p.maxStamina,
      isSprinting: p.isSprinting,

      activeFidget: p.activeFidget,
      fidgetProgress: p.fidgetDuration > 0 ? clamp(p.fidgetElapsed / p.fidgetDuration, 0, 1) : 0,

      isDodging: p.isDodging,
      dodgeProgress: clamp(p.dodgeElapsed / this.dodgeProfile.rollDurationSec, 0, 1),
      dodgeCharges: p.dodgeCharges,
      dodgeMaxCharges: this.dodgeProfile.maxCharges,
      dodgeRechargeProgress: p.dodgeRechargeProgress,

      isAttacking: p.isAttacking,
      attackProgress: p.attackDuration > 0 ? clamp(p.attackElapsed / p.attackDuration, 0, 1) : 0,
      comboIndex: p.comboIndex,
      isUnarmedSwing: p.lastSwingUnarmed,

      hasHelm: vis.hasHelm,
      hasChest: vis.hasChest,
      hasGloves: vis.hasGloves,
      hasBoots: vis.hasBoots,
      hasCloak: vis.hasCloak,
      hasBeltLantern: vis.hasBeltLantern,
      hasShield: vis.hasShield,
      mainHandDefId: vis.mainHandDefId,
    };
  }
}
