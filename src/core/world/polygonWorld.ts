import {
  ComputedManualSheet,
  DAMAGE_TYPE_META,
  DamageType,
  computeArmorMitigationRatio,
  rollStrikeDamage,
  stepEvasionEntropy,
} from '../combat/arpgManualStats';
import { InventorySystem, SpatialItemGrid } from '../inventory/inventorySystem';
import {
  ArmorVisualId,
  ItemAudioMaterial,
  OffHandVisualKind,
  WeaponTier,
  WeaponVisualKind,
} from '../items/itemDefinitions';
import { DiagnosticLogger } from '../logging/logger';
import { SeededRandom } from '../math/random';
import { ArenaNavMesh } from '../navigation/navMeshSystem';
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
import {
  ActiveSkillEffectPattern,
  ComputedActiveSkillStats,
  HotbarSlotId,
} from '../skills/activeSkillsAndSockets';

export type IdleFidgetKind = 'none' | 'scratch_butt' | 'inspect_hand';

export type CharacterAppearanceId = 'wanderer' | 'leva_junior';

export interface CharacterAppearanceMeta {
  id: CharacterAppearanceId;
  name: string;
  classTitle: string;
  heightPctLabel: string;
  baseAttrsLabel: string;
  summary: string;
}

export const CHARACTER_APPEARANCES: Record<CharacterAppearanceId, CharacterAppearanceMeta> = {
  wanderer: {
    id: 'wanderer',
    name: 'Безымянный Попаданец',
    classTitle: 'Странник',
    heightPctLabel: 'Средний рост',
    baseAttrsLabel: '10 STR / 10 DEX / 10 INT',
    summary: 'Стойкий путник с уравновешенным развитием силы, ловкости и разума.',
  },
  leva_junior: {
    id: 'leva_junior',
    name: 'Лёва младший',
    classTitle: 'Монах',
    heightPctLabel: 'Компактный и юркий',
    baseAttrsLabel: '6 STR / 14 DEX / 10 INT',
    summary:
      'Ловкий и стремительный мастер ближнего боя, владеющий техникой Пустой Ладони и потоком Ци.',
  },
};

export type InteractiveStationKind = 'chest' | 'craft' | 'generator' | 'mirror' | 'summon';

export interface WorldStationNode {
  kind: InteractiveStationKind;
  id: string;
  label: string;
  x: number;
  z: number;
  rotationY: number;
  isOpen: boolean;
}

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
  targetKind: 'dummy' | EnemyKind;
  isKill: boolean;
  impactAngle: number;
  worldX: number;
  worldZ: number;
  damage: number;
  isCrit: boolean;
  isUnarmed: boolean;
  dominantType: DamageType;
  colorHex: string;
}

export type EnemyAiState = 'idle' | 'chase' | 'windup' | 'attack' | 'hitstun' | 'dead';
export type EnemyKind = 'goblin' | 'skeleton_archer';

export interface EnemyProjectile {
  id: string;
  ownerId: string;
  ownerName: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  angle: number;
  damage: number;
  level: number;
  radius: number;
  lifeSec: number;
  maxLifeSec: number;
}

export interface PlayerProjectile {
  id: string;
  kind: 'bow_arrow' | 'arcane_bolt';
  x: number;
  z: number;
  vx: number;
  vz: number;
  angle: number;
  damageMult: number;
  extraLightningPct: number;
  radius: number;
  lifeSec: number;
  maxLifeSec: number;
}

export interface EnemySimState {
  id: string;
  kind: EnemyKind;
  name: string;
  subtitle: string;
  level: number;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  facingAngle: number;
  radius: number;
  hp: number;
  maxHp: number;
  armor: number;
  damage: number;
  attackRange: number;
  aggroRange: number;
  moveSpeed: number;
  aiState: EnemyAiState;
  stateTimer: number;
  windupDuration: number;
  attackDuration: number;
  attackImpactApplied: boolean;
  attackCooldown: number;
  gaitPhase: number;
  hitFlash: number;
  deathTimer: number;
  deathImpactAngle: number;
  deathImpulse: number;
  attackVariant: 0 | 1;
  hasTargetFocus: boolean;
  lookTargetX: number;
  lookTargetZ: number;
  navRepathTimer: number;
  navTargetX: number;
  navTargetZ: number;
  hasNavWaypoint: boolean;
}

export interface PlayerHitTakenFeedback {
  damage: number;
  blocked: boolean;
  evaded: boolean;
  knockedDown: boolean;
  killedPlayer: boolean;
  worldX: number;
  worldZ: number;
}

export interface SkillBurstVisualEvent {
  x: number;
  z: number;
  radius: number;
  colorHex: string;
}

export interface WorldStepFeedback {
  hits: CombatHitFeedback[];
  playerHitsTaken: PlayerHitTakenFeedback[];
  skillBursts: SkillBurstVisualEvent[];
  swingTriggered: boolean;
  swingIsUnarmed: boolean;
  dodgeTriggered: boolean;
  chestStateChanged: 'opened' | 'closed' | null;
  stationOpened: InteractiveStationKind | null;
  stationClosed: InteractiveStationKind | null;
}

export interface PlayerInputCommand {
  moveRight: number;
  moveForward: number;
  sprint?: boolean;
  cameraAzimuthRad: number;
  aimWorldPoint?: Vec2;
  attackRequested?: boolean;
  requestedSkillSlot?: HotbarSlotId;
  dodgeRequested?: boolean;
}

export interface PlayerSimState {
  appearanceId: CharacterAppearanceId;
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

  // Monk Qi Resonance Spheres & Wind Step Buff
  qiCharges: number;
  maxQiCharges: number;
  qiDurationRemaining: number;
  windStepRemainingSec: number;

  level: number;
  xpRatio: number;

  // Sprint & Knockdown / Death
  stamina: number;
  maxStamina: number;
  staminaRegenDelay: number;
  isSprinting: boolean;
  stunRemainingSec: number;
  knockdownDurationSec: number;
  knockdownDirAngle: number;
  isDead: boolean;
  deathTimer: number;
  killedByName: string;
  deathImpactAngle: number;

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

  // Universal 3-Hit Combo & Active Skill Execution
  isAttacking: boolean;
  attackElapsed: number;
  attackDuration: number;
  attackImpactApplied: boolean;
  comboIndex: 0 | 1 | 2;
  comboResetTimer: number;
  attackCooldown: number;
  lastSwingUnarmed: boolean;
  activeExecutingSkillId: string | null;
  activeSkillPattern: ActiveSkillEffectPattern;
  skillDashVel: Vec2;
  skillCooldowns: Record<string, number>;
}

export interface InterpolatedPlayerView {
  appearanceId: CharacterAppearanceId;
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

  isKnockedDown: boolean;
  knockdownProgress: number;
  knockdownDirAngle: number;
  isDead: boolean;
  deathTimer: number;
  deathImpactAngle: number;

  qiCharges: number;
  maxQiCharges: number;

  activeFidget: IdleFidgetKind;
  fidgetProgress: number;

  isDodging: boolean;
  dodgeProgress: number;
  dodgeCharges: number;
  dodgeMaxCharges: number;
  dodgeRechargeProgress: number;

  isAttacking: boolean;
  attackProgress: number;
  comboIndex: 0 | 1 | 2;
  isUnarmedSwing: boolean;
  activeSkillPattern: ActiveSkillEffectPattern;

  hasHelm: boolean;
  hasChest: boolean;
  hasGloves: boolean;
  hasBoots: boolean;
  helmVisual: ArmorVisualId;
  chestVisual: ArmorVisualId;
  glovesVisual: ArmorVisualId;
  bootsVisual: ArmorVisualId;
  hasCloak: boolean;
  hasBeltLantern: boolean;
  hasShield: boolean;
  offHandVisual: OffHandVisualKind;
  offHandTier: WeaponTier;
  mainHandVisual: WeaponVisualKind;
  mainHandTier: WeaponTier;
}

export interface FlaskHudSlotState {
  equipped: boolean;
  name: string;
  tier: 5 | 4 | 3 | 2 | 1;
  sizeLabel: string;
  charges: number;
  maxCharges: number;
  recoverAmount: number;
  durationSec: number;
  activeRatio: number;
}

export interface FlaskHudState {
  life: FlaskHudSlotState;
  mana: FlaskHudSlotState;
}

export class PolygonWorld {
  public static readonly FIXED_DT = 1 / 60;
  public static readonly CHEST_INTERACT_RANGE = 3.45;
  public static readonly CHEST_AUTO_CLOSE_RANGE = 4.55;
  public static readonly ATTACK_HIT_FRAME_RATIO = 0.4;

  public readonly arenaRadius = 21.5;
  public readonly seed: number;
  public readonly colliders: StaticCollider[] = [];
  public readonly props: WorldProp[] = [];
  public readonly inventory = new InventorySystem();
  public readonly dodgeProfile: DodgeProfile = { ...STARTER_DODGE_PROFILE };
  public readonly sprintProfile: SprintStaminaProfile = { ...MANUAL_SPRINT_PROFILE };

  public readonly chest: SupplyChestState;
  public readonly craftingTable: WorldStationNode;
  public readonly itemGenerator: WorldStationNode;
  public readonly appearanceMirror: WorldStationNode;
  public readonly summoningAltar: WorldStationNode;

  public readonly dummies: TrainingDummyState[] = [];
  public readonly enemies: EnemySimState[] = [];
  public readonly projectiles: EnemyProjectile[] = [];
  public readonly playerProjectiles: PlayerProjectile[] = [];
  public enemiesAggressive = true;
  public lastHitEnemyId: string | null = null;
  public lastHitEnemyTimer = 0;
  public readonly player: PlayerSimState;

  private readonly fidgetRng: SeededRandom;
  private readonly combatRng: SeededRandom;
  private nextEnemySeq = 1;
  private nextProjectileSeq = 1;
  private tickCounter = 0;
  private lastFidgetWasScratch = false;
  private hitstopTimer = 0;
  private pendingStationApproach: InteractiveStationKind | null = null;
  private readonly navMesh = new ArenaNavMesh();
  private readonly navWaypointScratch: Vec2 = { x: 0, z: 0 };

  // Live Flask runtime state for slots [1] (flaskLife) and [2] (flaskMana)
  private lifeFlaskCharges = 4;
  private manaFlaskCharges = 4;
  private lifeFlaskActiveTimer = 0;
  private lifeFlaskDuration = 3.0;
  private lifeFlaskRatePerSec = 0;
  private manaFlaskActiveTimer = 0;
  private manaFlaskDuration = 3.0;
  private manaFlaskRatePerSec = 0;

  constructor(seed: number, private readonly logger: DiagnosticLogger) {
    this.seed = seed >>> 0;
    this.fidgetRng = new SeededRandom(this.seed ^ 0x51f2a);
    this.combatRng = new SeededRandom(this.seed ^ 0x99b31);

    const chestGrid = new SpatialItemGrid(
      InventorySystem.CHEST_COLS,
      InventorySystem.CHEST_ROWS
    );

    this.chest = {
      id: 'starter_supply_chest',
      x: -2.55,
      z: 2.55,
      rotationY: 0.58,
      isOpen: false,
      openAnim: 0,
      grid: chestGrid,
    };

    this.craftingTable = {
      kind: 'craft',
      id: 'station_crafting_table',
      label: '⚒ Стол Прокачки и Крафта [F]',
      x: -3.15,
      z: -0.95,
      rotationY: 0.42,
      isOpen: false,
    };

    this.itemGenerator = {
      kind: 'generator',
      id: 'station_item_generator',
      label: '🎲 Генератор Шмоток (Тест) [F]',
      x: -1.45,
      z: -2.45,
      rotationY: 0.18,
      isOpen: false,
    };

    this.appearanceMirror = {
      kind: 'mirror',
      id: 'station_appearance_mirror',
      label: '🪞 Зеркало Облика (Лёва младший) [F]',
      x: 2.25,
      z: -2.15,
      rotationY: -0.48,
      isOpen: false,
    };

    this.summoningAltar = {
      kind: 'summon',
      id: 'station_summoning_altar',
      label: '☠ Алтарь Призыва [F]',
      x: 3.15,
      z: 3.65,
      rotationY: -1.15,
      isOpen: false,
    };

    const initialSheet = this.inventory.computeManualSheet();

    this.player = {
      appearanceId: 'wanderer',
      position: { x: 0, z: 3.2 },
      prevPosition: { x: 0, z: 3.2 },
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

      qiCharges: 0,
      maxQiCharges: initialSheet.skillMods.maxQiCharges,
      qiDurationRemaining: 0,
      windStepRemainingSec: 0,

      level: initialSheet.level,
      xpRatio: 0.34,

      stamina: this.sprintProfile.maxStamina,
      maxStamina: this.sprintProfile.maxStamina,
      staminaRegenDelay: 0,
      isSprinting: false,
      stunRemainingSec: 0,
      knockdownDurationSec: 4.0,
      knockdownDirAngle: 0,
      isDead: false,
      deathTimer: 0,
      killedByName: '',
      deathImpactAngle: 0,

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
      activeExecutingSkillId: null,
      activeSkillPattern: 'basic_combo',
      skillDashVel: { x: 0, z: 0 },
      skillCooldowns: {},
    };

    this.generateSanctuaryLayout();
  }

  public getTickCount(): number {
    return this.tickCounter;
  }

  public async initNavigation(): Promise<boolean> {
    const ok = await this.navMesh.buildFromArena(this.arenaRadius, this.colliders);
    this.logger.info('Navigation', 'NAVMESH_BUILD', ok ? 'Recast NavMesh built' : 'Recast NavMesh failed', {
      ok,
      colliders: this.colliders.length,
    });
    return ok;
  }

  public isNavMeshReady(): boolean {
    return this.navMesh.isReady();
  }

  public findNavPath(from: Vec2, to: Vec2): Vec2[] {
    return this.navMesh.computePath(from.x, from.z, to.x, to.z);
  }

  private resolveChaseDirection(
    e: EnemySimState,
    targetX: number,
    targetZ: number,
    dt: number
  ): { dirX: number; dirZ: number } {
    if (this.navMesh.isReady()) {
      e.navRepathTimer -= dt;
      if (e.navRepathTimer <= 0 || !e.hasNavWaypoint) {
        e.navRepathTimer = 0.15;
        if (this.navMesh.computeNextWaypoint(e.x, e.z, targetX, targetZ, this.navWaypointScratch)) {
          e.navTargetX = this.navWaypointScratch.x;
          e.navTargetZ = this.navWaypointScratch.z;
          e.hasNavWaypoint = true;
        } else {
          e.hasNavWaypoint = false;
        }
      }
      if (e.hasNavWaypoint) {
        const ndx = e.navTargetX - e.x;
        const ndz = e.navTargetZ - e.z;
        const nd = Math.hypot(ndx, ndz);
        if (nd > 0.08) {
          return { dirX: ndx / nd, dirZ: ndz / nd };
        }
      }
    }
    const dx = targetX - e.x;
    const dz = targetZ - e.z;
    const d = Math.hypot(dx, dz);
    return d > 1e-4 ? { dirX: dx / d, dirZ: dz / d } : { dirX: 0, dirZ: 0 };
  }

  public setAppearance(next: CharacterAppearanceId): void {
    if (this.player.appearanceId === next) return;
    this.player.appearanceId = next;
    this.inventory.setActiveClassId(next);
    this.player.qiCharges = 0;
    this.player.qiDurationRemaining = 0;
    this.syncVitalsWithEquipment();
    this.logger.info('World', 'APPEARANCE_CHANGED', `Character switched to ${next}`, { next });
  }

  public toggleAppearance(): CharacterAppearanceId {
    const next: CharacterAppearanceId =
      this.player.appearanceId === 'wanderer' ? 'leva_junior' : 'wanderer';
    this.setAppearance(next);
    return next;
  }

  private generateSanctuaryLayout(): void {
    const rng = new SeededRandom(this.seed);
    this.colliders.length = 0;
    this.props.length = 0;
    this.dummies.length = 0;

    this.colliders.push(
      {
        kind: 'box',
        id: 'starter_chest_col',
        x: this.chest.x,
        z: this.chest.z,
        halfWidth: 0.62,
        halfDepth: 0.44,
      },
      {
        kind: 'box',
        id: 'crafting_table_col',
        x: this.craftingTable.x,
        z: this.craftingTable.z,
        halfWidth: 0.82,
        halfDepth: 0.56,
      },
      {
        kind: 'circle',
        id: 'item_generator_col',
        x: this.itemGenerator.x,
        z: this.itemGenerator.z,
        radius: 0.54,
      },
      {
        kind: 'circle',
        id: 'appearance_mirror_col',
        x: this.appearanceMirror.x,
        z: this.appearanceMirror.z,
        radius: 0.52,
      },
      {
        kind: 'circle',
        id: 'summoning_altar_col',
        x: this.summoningAltar.x,
        z: this.summoningAltar.z,
        radius: 0.68,
      }
    );

    const dummySpecs: Array<{ id: string; name: string; x: number; z: number; rot: number }> = [
      { id: 'dummy_solo', name: 'Манекен Безднаря', x: 2.75, z: 1.75, rot: -0.65 },
      { id: 'dummy_pair_a', name: 'Групповой манекен I', x: 4.15, z: -0.55, rot: -0.85 },
      { id: 'dummy_pair_b', name: 'Групповой манекен II', x: 4.95, z: 0.35, rot: -0.95 },
    ];
    for (const d of dummySpecs) {
      this.dummies.push({
        id: d.id,
        name: d.name,
        x: d.x,
        z: d.z,
        rotationY: d.rot,
        radius: 0.44,
        hp: 500,
        maxHp: 500,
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

    this.addPropWithCircle('runestone_center', 'runestone', 0, -4.6, 0, 1.0, 0.95);

    const brazierCoords: Array<[number, number]> = [
      [-5.2, -4.8],
      [5.2, -4.8],
      [-5.2, 4.6],
      [5.2, 4.6],
    ];
    brazierCoords.forEach(([bx, bz], idx) => {
      this.addPropWithCircle(
        `brazier_${idx}`,
        'brazier',
        bx,
        bz,
        rng.range(0, Math.PI * 2),
        1.0,
        0.62
      );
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

    this.logger.recordGameEvent('WORLD_GENERATED', 'Sanctuary generated', {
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

  public computeLiveSheet(): ComputedManualSheet {
    return this.inventory.computeManualSheet({
      activeQiCharges: this.player.qiCharges,
      windStepActive: this.player.windStepRemainingSec > 0,
    });
  }

  public syncVitalsWithEquipment(): void {
    const sheet = this.computeLiveSheet();
    const hpPct = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
    const mpPct = this.player.maxMana > 0 ? this.player.mana / this.player.maxMana : 1;
    this.player.level = sheet.level;
    this.player.maxHp = sheet.maxHp;
    this.player.maxMana = sheet.maxMana;
    this.player.maxEnergyShield = sheet.maxEnergyShield;
    this.player.maxQiCharges = sheet.skillMods.maxQiCharges;
    this.player.qiCharges = clamp(this.player.qiCharges, 0, this.player.maxQiCharges);
    this.player.hp = clamp(this.player.hp > 0 ? sheet.maxHp * hpPct : sheet.maxHp, 1, sheet.maxHp);
    this.player.mana = clamp(sheet.maxMana * mpPct, 0, sheet.maxMana);
    this.player.energyShield = clamp(sheet.maxEnergyShield, 0, sheet.maxEnergyShield);
  }

  public getStationPosition(kind: InteractiveStationKind): Vec2 {
    switch (kind) {
      case 'chest':
        return { x: this.chest.x, z: this.chest.z };
      case 'craft':
        return { x: this.craftingTable.x, z: this.craftingTable.z };
      case 'generator':
        return { x: this.itemGenerator.x, z: this.itemGenerator.z };
      case 'mirror':
        return { x: this.appearanceMirror.x, z: this.appearanceMirror.z };
      case 'summon':
        return { x: this.summoningAltar.x, z: this.summoningAltar.z };
    }
  }

  public isStationOpen(kind: InteractiveStationKind): boolean {
    switch (kind) {
      case 'chest':
        return this.chest.isOpen;
      case 'craft':
        return this.craftingTable.isOpen;
      case 'generator':
        return this.itemGenerator.isOpen;
      case 'mirror':
        return this.appearanceMirror.isOpen;
      case 'summon':
        return this.summoningAltar.isOpen;
    }
  }

  public getActiveOpenStation(): InteractiveStationKind | null {
    if (this.chest.isOpen) return 'chest';
    if (this.craftingTable.isOpen) return 'craft';
    if (this.itemGenerator.isOpen) return 'generator';
    if (this.appearanceMirror.isOpen) return 'mirror';
    if (this.summoningAltar.isOpen) return 'summon';
    return null;
  }

  public closeAllStations(): InteractiveStationKind | null {
    const prev = this.getActiveOpenStation();
    this.chest.isOpen = false;
    this.craftingTable.isOpen = false;
    this.itemGenerator.isOpen = false;
    this.appearanceMirror.isOpen = false;
    this.summoningAltar.isOpen = false;
    this.pendingStationApproach = null;
    return prev;
  }

  private openStationImmediate(kind: InteractiveStationKind): void {
    this.closeAllStations();
    if (kind === 'chest') this.chest.isOpen = true;
    else if (kind === 'craft') this.craftingTable.isOpen = true;
    else if (kind === 'generator') this.itemGenerator.isOpen = true;
    else if (kind === 'mirror') this.appearanceMirror.isOpen = true;
    else if (kind === 'summon') this.summoningAltar.isOpen = true;
  }

  public requestInteractStation(kind: InteractiveStationKind): 'opened' | 'closed' | 'approaching' {
    if (this.isStationOpen(kind)) {
      this.closeAllStations();
      return 'closed';
    }
    const pos = this.getStationPosition(kind);
    const dist = distanceVec2(this.player.position, pos);
    if (dist <= PolygonWorld.CHEST_INTERACT_RANGE) {
      this.openStationImmediate(kind);
      return 'opened';
    }
    this.pendingStationApproach = kind;
    return 'approaching';
  }

  public requestInteractNearestStation(): {
    kind: InteractiveStationKind;
    result: 'opened' | 'closed' | 'approaching';
  } {
    const openNow = this.getActiveOpenStation();
    if (openNow) {
      this.closeAllStations();
      return { kind: openNow, result: 'closed' };
    }

    const kinds: InteractiveStationKind[] = ['craft', 'generator', 'mirror', 'summon', 'chest'];
    let bestKind: InteractiveStationKind = 'craft';
    let bestDist = Infinity;
    for (const k of kinds) {
      const d = distanceVec2(this.player.position, this.getStationPosition(k));
      if (d < bestDist) {
        bestDist = d;
        bestKind = k;
      }
    }
    return { kind: bestKind, result: this.requestInteractStation(bestKind) };
  }

  public findClickedStationAtWorldPoint(pt: Vec2): InteractiveStationKind | null {
    const kinds: Array<{ kind: InteractiveStationKind; hitR: number }> = [
      { kind: 'craft', hitR: 1.25 },
      { kind: 'generator', hitR: 1.1 },
      { kind: 'mirror', hitR: 1.15 },
      { kind: 'summon', hitR: 1.2 },
      { kind: 'chest', hitR: 1.15 },
    ];
    for (const entry of kinds) {
      if (distanceVec2(pt, this.getStationPosition(entry.kind)) <= entry.hitR) {
        return entry.kind;
      }
    }
    return null;
  }

  public requestInteractChest(): 'opened' | 'closed' | 'approaching' {
    return this.requestInteractStation('chest');
  }

  public closeChest(): boolean {
    if (!this.chest.isOpen) return false;
    this.chest.isOpen = false;
    if (this.pendingStationApproach === 'chest') this.pendingStationApproach = null;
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
    this.player.position = { x: 0, z: 3.2 };
    this.player.prevPosition = { x: 0, z: 3.2 };
    this.player.velocity = { x: 0, z: 0 };
    this.player.strideBlend = 0;
    this.player.prevStrideBlend = 0;
    this.player.isDodging = false;
    this.player.isAttacking = false;
    this.player.activeFidget = 'none';
    this.pendingStationApproach = null;
    this.refillAllFlasksToMax();
  }

  public getSkillCooldownRemaining(skillId: string): number {
    return Math.max(0, this.player.skillCooldowns[skillId] ?? 0);
  }

  public getEnemyById(id: string): EnemySimState | null {
    return this.enemies.find((e) => e.id === id) ?? null;
  }

  public setEnemiesAggressive(aggro: boolean): void {
    this.enemiesAggressive = aggro;
    if (!aggro) {
      for (const e of this.enemies) {
        if (e.aiState !== 'dead') {
          e.aiState = 'idle';
          e.vx = 0;
          e.vz = 0;
        }
      }
    }
  }

  public clearEnemies(): void {
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.lastHitEnemyId = null;
    this.lastHitEnemyTimer = 0;
  }

  private findSafeMobSpawnPoint(minDist = 4.2, maxDist = 6.4): { x: number; z: number } {
    let spawnX = this.player.position.x + minDist;
    let spawnZ = this.player.position.z - 2.0;

    for (let attempt = 0; attempt < 24; attempt++) {
      const ang = this.combatRng.range(0, Math.PI * 2);
      const dist = this.combatRng.range(minDist, maxDist);
      const cx = this.player.position.x + Math.cos(ang) * dist;
      const cz = this.player.position.z + Math.sin(ang) * dist;
      if (Math.hypot(cx, cz) > this.arenaRadius - 2.2) continue;

      let blocked = false;
      for (const col of this.colliders) {
        if (col.kind === 'circle') {
          if (Math.hypot(cx - col.x, cz - col.z) < col.radius + 0.75) {
            blocked = true;
            break;
          }
        } else {
          if (
            Math.abs(cx - col.x) < col.halfWidth + 0.75 &&
            Math.abs(cz - col.z) < col.halfDepth + 0.75
          ) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        spawnX = cx;
        spawnZ = cz;
        break;
      }
    }
    return { x: spawnX, z: spawnZ };
  }

  public spawnGoblin(level = this.inventory.getLevel()): EnemySimState {
    const seq = this.nextEnemySeq++;
    const lvl = clamp(Math.floor(level), 1, 100);
    const { x: spawnX, z: spawnZ } = this.findSafeMobSpawnPoint(4.2, 6.2);

    const maxHp = Math.round(45 + lvl * 14);
    const facingAngle = Math.atan2(
      this.player.position.x - spawnX,
      this.player.position.z - spawnZ
    );

    const goblin: EnemySimState = {
      id: `goblin_${seq}`,
      kind: 'goblin',
      name: 'Пещерный Гоблин',
      subtitle: 'Обычный • Ближний бой',
      level: lvl,
      x: spawnX,
      z: spawnZ,
      prevX: spawnX,
      prevZ: spawnZ,
      vx: 0,
      vz: 0,
      facingAngle,
      radius: 0.42,
      hp: maxHp,
      maxHp,
      armor: Math.round(12 + lvl * 4),
      damage: Math.round(7 + lvl * 2),
      attackRange: 1.48,
      aggroRange: 9.5,
      moveSpeed: 3.15,
      aiState: 'idle',
      stateTimer: 0,
      windupDuration: 0.44,
      attackDuration: 0.36,
      attackImpactApplied: false,
      attackCooldown: 0.35,
      gaitPhase: this.combatRng.range(0, Math.PI * 2),
      hitFlash: 0,
      deathTimer: 0,
      deathImpactAngle: 0,
      deathImpulse: 3.8,
      attackVariant: 0,
      hasTargetFocus: false,
      lookTargetX: this.player.position.x,
      lookTargetZ: this.player.position.z,
      navRepathTimer: 0,
      navTargetX: this.player.position.x,
      navTargetZ: this.player.position.z,
      hasNavWaypoint: false,
    };
    this.enemies.push(goblin);
    return goblin;
  }

  public spawnGoblinPack(count = 3, level = this.inventory.getLevel()): EnemySimState[] {
    const list: EnemySimState[] = [];
    for (let i = 0; i < count; i++) {
      list.push(this.spawnGoblin(level));
    }
    return list;
  }

  public spawnSkeletonArcher(level = this.inventory.getLevel()): EnemySimState {
    const seq = this.nextEnemySeq++;
    const lvl = clamp(Math.floor(level), 1, 100);
    const { x: spawnX, z: spawnZ } = this.findSafeMobSpawnPoint(5.2, 7.6);

    const maxHp = Math.round(36 + lvl * 11);
    const facingAngle = Math.atan2(
      this.player.position.x - spawnX,
      this.player.position.z - spawnZ
    );

    const archer: EnemySimState = {
      id: `skeleton_archer_${seq}`,
      kind: 'skeleton_archer',
      name: 'Скелет-Лучник',
      subtitle: 'Обычный • Дальний бой',
      level: lvl,
      x: spawnX,
      z: spawnZ,
      prevX: spawnX,
      prevZ: spawnZ,
      vx: 0,
      vz: 0,
      facingAngle,
      radius: 0.42,
      hp: maxHp,
      maxHp,
      armor: Math.round(8 + lvl * 3),
      damage: Math.round(8 + lvl * 2),
      attackRange: 7.8,
      aggroRange: 11.5,
      moveSpeed: 2.65,
      aiState: 'idle',
      stateTimer: 0,
      windupDuration: 0.62,
      attackDuration: 0.34,
      attackImpactApplied: false,
      attackCooldown: 0.55,
      gaitPhase: this.combatRng.range(0, Math.PI * 2),
      hitFlash: 0,
      deathTimer: 0,
      deathImpactAngle: 0,
      deathImpulse: 4.1,
      attackVariant: 0,
      hasTargetFocus: false,
      lookTargetX: this.player.position.x,
      lookTargetZ: this.player.position.z,
      navRepathTimer: 0,
      navTargetX: this.player.position.x,
      navTargetZ: this.player.position.z,
      hasNavWaypoint: false,
    };
    this.enemies.push(archer);
    return archer;
  }

  public spawnSkeletonArcherPack(count = 3, level = this.inventory.getLevel()): EnemySimState[] {
    const list: EnemySimState[] = [];
    for (let i = 0; i < count; i++) {
      list.push(this.spawnSkeletonArcher(level));
    }
    return list;
  }

  public spawnMixedSquad(level = this.inventory.getLevel()): EnemySimState[] {
    return [
      this.spawnGoblin(level),
      this.spawnGoblin(level),
      this.spawnSkeletonArcher(level),
      this.spawnSkeletonArcher(level),
    ];
  }

  public respawnPlayer(): void {
    const p = this.player;
    const sheet = this.computeLiveSheet();
    p.isDead = false;
    p.deathTimer = 0;
    p.killedByName = '';
    p.stunRemainingSec = 0;
    p.maxHp = sheet.maxHp;
    p.maxMana = sheet.maxMana;
    p.maxEnergyShield = sheet.maxEnergyShield;
    p.hp = sheet.maxHp;
    p.mana = sheet.maxMana;
    p.energyShield = sheet.maxEnergyShield;
    p.stamina = p.maxStamina;
    p.dodgeCharges = this.dodgeProfile.maxCharges;
    p.dodgeRechargeProgress = 0;
    p.isDodging = false;
    p.isAttacking = false;
    p.isSprinting = false;
    p.position = { x: 0, z: 3.2 };
    p.prevPosition = { x: 0, z: 3.2 };
    p.velocity = { x: 0, z: 0 };
    p.facingAngle = Math.PI;
    p.prevFacingAngle = Math.PI;
    p.strideBlend = 0;
    p.prevStrideBlend = 0;
    this.pendingStationApproach = null;
    this.refillAllFlasksToMax();

    // Push nearby living goblins safely away from respawn point
    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      const dx = e.x - p.position.x;
      const dz = e.z - p.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 5.5) {
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0;
        e.x = p.position.x + nx * 6.0;
        e.z = p.position.z + nz * 6.0;
        e.aiState = 'idle';
        e.attackCooldown = 1.25;
        this.resolveEnemyCollisions(e);
      }
    }
    this.projectiles.length = 0;
    this.playerProjectiles.length = 0;
    this.logger.info('Combat', 'PLAYER_RESPAWNED', 'Hero respawned at Sanctuary center');
  }

  public step(input: PlayerInputCommand, dt = PolygonWorld.FIXED_DT): WorldStepFeedback {
    this.tickCounter++;
    const feedback: WorldStepFeedback = {
      hits: [],
      playerHitsTaken: [],
      skillBursts: [],
      swingTriggered: false,
      swingIsUnarmed: false,
      dodgeTriggered: false,
      chestStateChanged: null,
      stationOpened: null,
      stationClosed: null,
    };

    const p = this.player;

    // Tick Qi sphere expiration, Wind Step haste & Active Skill cooldowns
    if (p.qiDurationRemaining > 0) {
      p.qiDurationRemaining = Math.max(0, p.qiDurationRemaining - dt);
      if (p.qiDurationRemaining === 0) {
        p.qiCharges = 0;
      }
    }
    if (p.windStepRemainingSec > 0) {
      p.windStepRemainingSec = Math.max(0, p.windStepRemainingSec - dt);
    }
    for (const k of Object.keys(p.skillCooldowns)) {
      if (p.skillCooldowns[k]! > 0) {
        p.skillCooldowns[k] = Math.max(0, p.skillCooldowns[k]! - dt);
      }
    }

    const sheet = this.computeLiveSheet();
    p.level = sheet.level;
    p.maxHp = sheet.maxHp;
    p.maxMana = sheet.maxMana;
    p.maxEnergyShield = sheet.maxEnergyShield;
    p.maxQiCharges = sheet.skillMods.maxQiCharges;
    if (p.qiCharges > p.maxQiCharges) p.qiCharges = p.maxQiCharges;

    if (!p.isDead) {
      let extraHp = 0;
      let extraMp = 0;
      if (this.lifeFlaskActiveTimer > 0) {
        const dtUsed = Math.min(dt, this.lifeFlaskActiveTimer);
        extraHp = this.lifeFlaskRatePerSec * dtUsed;
        this.lifeFlaskActiveTimer = Math.max(0, this.lifeFlaskActiveTimer - dt);
      }
      if (this.manaFlaskActiveTimer > 0) {
        const dtUsed = Math.min(dt, this.manaFlaskActiveTimer);
        extraMp = this.manaFlaskRatePerSec * dtUsed;
        this.manaFlaskActiveTimer = Math.max(0, this.manaFlaskActiveTimer - dt);
      }
      p.hp = clamp(p.hp + sheet.hpRegenPerSec * dt + extraHp, 0, p.maxHp);
      p.mana = clamp(p.mana + sheet.manaRegenPerSec * dt + extraMp, 0, p.maxMana);
      p.timeSinceLastHit += dt;
      if (p.maxEnergyShield > 0 && p.timeSinceLastHit >= sheet.esRechargeDelaySec) {
        p.energyShield = clamp(p.energyShield + sheet.esRechargePerSec * dt, 0, p.maxEnergyShield);
      } else if (p.maxEnergyShield === 0) {
        p.energyShield = 0;
      }
    } else {
      p.hp = 0;
      p.energyShield = 0;
    }

    p.prevPosition = cloneVec2(p.position);
    p.prevFacingAngle = p.facingAngle;
    p.prevStrideBlend = p.strideBlend;
    p.prevGaitPhase = p.gaitPhase;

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

    if (p.isDead) {
      p.deathTimer += dt;
      p.velocity.x = damp(p.velocity.x, 0, 8, dt);
      p.velocity.z = damp(p.velocity.z, 0, 8, dt);
      p.isSprinting = false;
      p.isAttacking = false;
      p.isDodging = false;
      this.stepEnemies(sheet, feedback, dt);
      return feedback;
    }

    if (p.stunRemainingSec > 0) {
      p.stunRemainingSec = Math.max(0, p.stunRemainingSec - dt);
      p.velocity.x = damp(p.velocity.x, 0, 6.5, dt);
      p.velocity.z = damp(p.velocity.z, 0, 6.5, dt);
      p.position.x += p.velocity.x * dt;
      p.position.z += p.velocity.z * dt;
      this.resolveCollisions(p);
      p.strideBlend = damp(p.strideBlend, 0, 14, dt);
      p.isSprinting = false;
      p.isAttacking = false;
      p.isDodging = false;
      this.stepEnemies(sheet, feedback, dt);
      return feedback;
    }

    let wishDir = screenInputToIsoWorld(
      clamp(input.moveRight, -1, 1),
      clamp(input.moveForward, -1, 1),
      input.cameraAzimuthRad
    );
    const manualMoveInput = wishDir.x !== 0 || wishDir.z !== 0;
    const anySkillRequest = Boolean(input.attackRequested || input.requestedSkillSlot);

    if (manualMoveInput || input.dodgeRequested || anySkillRequest) {
      this.pendingStationApproach = null;
    }

    if (this.pendingStationApproach) {
      const targetKind = this.pendingStationApproach;
      const stPos = this.getStationPosition(targetKind);
      const toSt = { x: stPos.x - p.position.x, z: stPos.z - p.position.z };
      const dist = lengthVec2(toSt);
      if (dist <= PolygonWorld.CHEST_INTERACT_RANGE * 0.78) {
        this.pendingStationApproach = null;
        this.openStationImmediate(targetKind);
        feedback.stationOpened = targetKind;
        if (targetKind === 'chest') feedback.chestStateChanged = 'opened';
        wishDir = { x: 0, z: 0 };
      } else {
        wishDir = normalizeVec2(toSt);
      }
    }

    const hasMoveInput = wishDir.x !== 0 || wishDir.z !== 0;

    // 1. DODGE ROLL TRIGGER (Cancel Window strictly in Recovery >= 40%)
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
      p.windStepRemainingSec = 1.2;

      // Monk Keystone "Танец Тростника" (reed_dance): restore % of max ES immediately on Dodge!
      if (sheet.skillMods.esRestoreOnDodgePct > 0 && p.maxEnergyShield > 0) {
        p.energyShield = clamp(
          p.energyShield + (p.maxEnergyShield * sheet.skillMods.esRestoreOnDodgePct) / 100,
          0,
          p.maxEnergyShield
        );
      }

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
      this.checkStationAutoClose(feedback);

      p.strideBlend = damp(p.strideBlend, 0.25, 10, dt);

      if (p.dodgeElapsed >= this.dodgeProfile.rollDurationSec) {
        p.isDodging = false;
        p.postDodgeDelay = this.dodgeProfile.chainCooldownSec;
      }
      return feedback;
    }

    // 3. ACTIVE SKILL / UNIVERSAL 3-HIT LMB TRIGGER
    const requestedSlot: HotbarSlotId | null =
      input.requestedSkillSlot ?? (input.attackRequested ? 'LMB' : null);

    if (requestedSlot && !p.isAttacking && p.attackCooldown <= 0) {
      const bindings = this.inventory.getHotbarBindings();
      const boundSkillId = bindings[requestedSlot];
      const compSkill = boundSkillId ? this.inventory.getComputedActiveSkill(boundSkillId) : null;

      // Fallback to basic LMB strike if LMB is unbound
      if (compSkill) {
        const cdRem = this.getSkillCooldownRemaining(compSkill.def.id);
        if (cdRem <= 0 && p.mana >= compSkill.finalManaCost) {
          p.mana = Math.max(0, p.mana - compSkill.finalManaCost);
          if (compSkill.finalCooldownSec > 0) {
            p.skillCooldowns[compSkill.def.id] = compSkill.finalCooldownSec;
          }
          this.beginSkillSwing(p, sheet, compSkill, input.aimWorldPoint);
          feedback.swingTriggered = true;
          feedback.swingIsUnarmed = sheet.weapon.isUnarmed;
        }
      } else if (requestedSlot === 'LMB') {
        this.beginSkillSwing(p, sheet, null, input.aimWorldPoint);
        feedback.swingTriggered = true;
        feedback.swingIsUnarmed = sheet.weapon.isUnarmed;
      }
    }

    // 4. UPDATE ACTIVE SWING / SKILL EXECUTION
    if (p.isAttacking) {
      p.attackElapsed += dt;
      const swingT = clamp(p.attackElapsed / p.attackDuration, 0, 1);

      if (input.aimWorldPoint && swingT < 0.35 && p.activeSkillPattern !== 'dash_palm') {
        const dx = input.aimWorldPoint.x - p.position.x;
        const dz = input.aimWorldPoint.z - p.position.z;
        if (Math.hypot(dx, dz) > 0.08) {
          p.facingAngle = dampAngle(p.facingAngle, Math.atan2(dx, dz), 22, dt);
        }
      }

      if (!p.attackImpactApplied && swingT >= PolygonWorld.ATTACK_HIT_FRAME_RATIO) {
        p.attackImpactApplied = true;
        const activeComp = p.activeExecutingSkillId
          ? this.inventory.getComputedActiveSkill(p.activeExecutingSkillId)
          : null;
        this.executeStrikeImpact(sheet, activeComp, feedback);
      }

      if (p.attackElapsed >= p.attackDuration) {
        p.isAttacking = false;
        p.skillDashVel = { x: 0, z: 0 };
        if (p.activeSkillPattern === 'basic_combo') {
          p.comboIndex = ((p.comboIndex + 1) % 3) as 0 | 1 | 2;
          p.comboResetTimer = 1.05;
        }
        p.attackCooldown = 0.04;
      }
    }

    // 5. SPRINT STAMINA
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

    if (p.isAttacking && p.activeSkillPattern === 'dash_palm' && p.attackElapsed < p.attackDuration * 0.52) {
      targetVx = p.skillDashVel.x;
      targetVz = p.skillDashVel.z;
    } else if (p.isAttacking && !hasMoveInput && p.attackElapsed < p.attackDuration * 0.34) {
      // Crisp micro-step forward into every universal 3-hit LMB strike!
      targetVx = Math.sin(p.facingAngle) * 2.35;
      targetVz = Math.cos(p.facingAngle) * 2.35;
    }

    const responseLambda = hasMoveInput || p.isAttacking ? 17.5 : 19.0;
    p.velocity.x = damp(p.velocity.x, targetVx, responseLambda, dt);
    p.velocity.z = damp(p.velocity.z, targetVz, responseLambda, dt);

    if (!hasMoveInput && !p.isAttacking && Math.hypot(p.velocity.x, p.velocity.z) < 0.02) {
      p.velocity.x = 0;
      p.velocity.z = 0;
    }

    p.position.x += p.velocity.x * dt;
    p.position.z += p.velocity.z * dt;
    this.resolveCollisions(p);
    this.checkStationAutoClose(feedback);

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
      const cadence = p.appearanceId === 'leva_junior' ? 4.22 : 3.85;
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

    this.stepEnemies(sheet, feedback, dt);

    return feedback;
  }

  private stepEnemies(
    sheet: ComputedManualSheet,
    feedback: WorldStepFeedback,
    dt: number
  ): void {
    if (this.lastHitEnemyTimer > 0) {
      this.lastHitEnemyTimer = Math.max(0, this.lastHitEnemyTimer - dt);
      if (this.lastHitEnemyTimer === 0) {
        this.lastHitEnemyId = null;
      }
    }

    const p = this.player;
    const isPlayerInvuln = p.isDodging && p.dodgeElapsed <= this.dodgeProfile.invulnerableSec;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      e.prevX = e.x;
      e.prevZ = e.z;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 4.5);
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      if (e.aiState === 'dead') {
        e.deathTimer += dt;
        e.vx = damp(e.vx, 0, 6.5, dt);
        e.vz = damp(e.vz, 0, 6.5, dt);
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        this.resolveEnemyCollisions(e);
        if (e.deathTimer >= 4.5) {
          if (this.lastHitEnemyId === e.id) {
            this.lastHitEnemyId = null;
            this.lastHitEnemyTimer = 0;
          }
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.aiState === 'hitstun') {
        e.stateTimer -= dt;
        e.vx = damp(e.vx, 0, 12, dt);
        e.vz = damp(e.vz, 0, 12, dt);
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        this.resolveEnemyCollisions(e);
        if (e.stateTimer <= 0) {
          e.aiState = 'idle';
        }
        continue;
      }

      const dx = p.position.x - e.x;
      const dz = p.position.z - e.z;
      const dist = Math.hypot(dx, dz);
      const angleToPlayer = Math.atan2(dx, dz);
      const canSeePlayer = this.enemiesAggressive && !p.isDead && dist <= e.aggroRange;
      e.hasTargetFocus = canSeePlayer;
      if (canSeePlayer) {
        e.lookTargetX = p.position.x;
        e.lookTargetZ = p.position.z;
      }

      if (!this.enemiesAggressive || p.isDead) {
        e.aiState = 'idle';
        e.vx = damp(e.vx, 0, 12, dt);
        e.vz = damp(e.vz, 0, 12, dt);
        e.gaitPhase += dt * 2.2;
        continue;
      }

      if (e.aiState === 'windup') {
        e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 7.5, dt);
        e.vx = damp(e.vx, 0, 14, dt);
        e.vz = damp(e.vz, 0, 14, dt);
        e.stateTimer += dt;
        if (e.stateTimer >= e.windupDuration) {
          e.aiState = 'attack';
          e.stateTimer = 0;
          e.attackImpactApplied = false;
        }
        continue;
      }

      if (e.aiState === 'attack') {
        e.stateTimer += dt;
        const hitFrame = e.kind === 'skeleton_archer' ? 0.25 : 0.35;
        if (!e.attackImpactApplied && e.stateTimer >= e.attackDuration * hitFrame) {
          e.attackImpactApplied = true;
          if (e.kind === 'skeleton_archer') {
            this.fireEnemyArrow(e, angleToPlayer);
          } else if (dist <= e.attackRange + p.radius + 0.35 && !isPlayerInvuln) {
            this.resolveEnemyStrikeOnPlayer(e, sheet, feedback);
          }
        }
        if (e.stateTimer >= e.attackDuration) {
          e.aiState = 'idle';
          e.stateTimer = 0;
          e.attackCooldown = e.kind === 'skeleton_archer' ? 1.55 : 1.15;
        }
        continue;
      }

      // Idle, Chase or Archer Kiting
      if (e.kind === 'skeleton_archer') {
        if (dist <= e.attackRange && dist >= 2.2 && e.attackCooldown <= 0) {
          e.aiState = 'windup';
          e.stateTimer = 0;
          e.attackVariant = this.combatRng.chance(0.7)
            ? e.attackVariant === 0
              ? 1
              : 0
            : e.attackVariant;
          e.vx = 0;
          e.vz = 0;
        } else if (dist < 3.2 && dist <= e.aggroRange) {
          // Archer kites backward while keeping eyes & bow facing the hero!
          e.aiState = 'chase';
          e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 8.5, dt);
          const awayX = dist > 1e-4 ? -dx / dist : 0;
          const awayZ = dist > 1e-4 ? -dz / dist : 0;
          e.vx = damp(e.vx, awayX * e.moveSpeed * 0.82, 10, dt);
          e.vz = damp(e.vz, awayZ * e.moveSpeed * 0.82, 10, dt);
          e.x += e.vx * dt;
          e.z += e.vz * dt;
          this.resolveEnemyCollisions(e);
          e.gaitPhase -= Math.hypot(e.vx, e.vz) * 4.4 * dt;
        } else if (dist > e.attackRange * 0.88 && dist <= e.aggroRange) {
          e.aiState = 'chase';
          const { dirX, dirZ } = this.resolveChaseDirection(e, p.position.x, p.position.z, dt);
          const steerAngle = Math.atan2(dirX, dirZ);
          e.facingAngle = dampAngle(e.facingAngle, steerAngle, 7.2, dt);
          e.vx = damp(e.vx, dirX * e.moveSpeed, 10, dt);
          e.vz = damp(e.vz, dirZ * e.moveSpeed, 10, dt);
          e.x += e.vx * dt;
          e.z += e.vz * dt;
          this.resolveEnemyCollisions(e);
          e.gaitPhase += Math.hypot(e.vx, e.vz) * 4.6 * dt;
        } else {
          e.aiState = 'idle';
          if (canSeePlayer) {
            e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 6.5, dt);
          }
          e.vx = damp(e.vx, 0, 12, dt);
          e.vz = damp(e.vz, 0, 12, dt);
          e.gaitPhase += dt * 2.0;
        }
      } else if (dist <= e.attackRange && e.attackCooldown <= 0) {
        e.aiState = 'windup';
        e.stateTimer = 0;
        e.attackVariant = this.combatRng.chance(0.7) ? (e.attackVariant === 0 ? 1 : 0) : e.attackVariant;
        e.vx = 0;
        e.vz = 0;
      } else if (dist <= e.aggroRange && dist > e.attackRange * 0.85) {
        e.aiState = 'chase';
        const { dirX, dirZ } = this.resolveChaseDirection(e, p.position.x, p.position.z, dt);
        const steerAngle = Math.atan2(dirX, dirZ);
        e.facingAngle = dampAngle(e.facingAngle, steerAngle, 7.0, dt);
        e.vx = damp(e.vx, dirX * e.moveSpeed, 11, dt);
        e.vz = damp(e.vz, dirZ * e.moveSpeed, 11, dt);
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        this.resolveEnemyCollisions(e);
        e.gaitPhase += Math.hypot(e.vx, e.vz) * 5.2 * dt;
      } else {
        e.aiState = 'idle';
        if (canSeePlayer) {
          e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 5.5, dt);
        }
        e.vx = damp(e.vx, 0, 12, dt);
        e.vz = damp(e.vz, 0, 12, dt);
        e.gaitPhase += dt * 2.2;
      }
    }

    // Soft separation between living goblins
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i]!;
      if (a.aiState === 'dead') continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j]!;
        if (b.aiState === 'dead') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const minD = a.radius + b.radius + 0.15;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-6 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
        }
      }
    }

    this.stepEnemyProjectiles(sheet, feedback, dt, isPlayerInvuln);
    this.stepPlayerProjectiles(sheet, feedback, dt);
  }

  private fireEnemyArrow(e: EnemySimState, angle: number): void {
    const speed = 11.8;
    const vx = Math.sin(angle) * speed;
    const vz = Math.cos(angle) * speed;
    this.projectiles.push({
      id: `arrow_${this.nextProjectileSeq++}`,
      ownerId: e.id,
      ownerName: e.name,
      x: e.x + Math.sin(angle) * 0.65,
      z: e.z + Math.cos(angle) * 0.65,
      vx,
      vz,
      angle,
      damage: e.damage,
      level: e.level,
      radius: 0.22,
      lifeSec: 0,
      maxLifeSec: 2.2,
    });
  }

  private stepEnemyProjectiles(
    sheet: ComputedManualSheet,
    feedback: WorldStepFeedback,
    dt: number,
    isPlayerInvuln: boolean
  ): void {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i]!;
      proj.x += proj.vx * dt;
      proj.z += proj.vz * dt;
      proj.lifeSec += dt;

      if (proj.lifeSec >= proj.maxLifeSec || Math.hypot(proj.x, proj.z) > this.arenaRadius - 0.5) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Stop arrow on pillars, stations & walls
      let hitWall = false;
      for (const col of this.colliders) {
        if (col.kind === 'circle') {
          if (Math.hypot(proj.x - col.x, proj.z - col.z) < col.radius + 0.14) {
            hitWall = true;
            break;
          }
        } else {
          if (
            Math.abs(proj.x - col.x) < col.halfWidth + 0.14 &&
            Math.abs(proj.z - col.z) < col.halfDepth + 0.14
          ) {
            hitWall = true;
            break;
          }
        }
      }
      if (hitWall) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Hit player check
      if (
        !p.isDead &&
        !isPlayerInvuln &&
        Math.hypot(proj.x - p.position.x, proj.z - p.position.z) <= p.radius + proj.radius
      ) {
        this.applyIncomingEnemyHit(
          proj.ownerName,
          proj.level,
          proj.damage,
          proj.angle,
          sheet,
          feedback
        );
    this.projectiles.splice(i, 1);
      }
    }
  }

  private firePlayerProjectile(
    kind: 'bow_arrow' | 'arcane_bolt',
    angle: number,
    damageMult: number,
    extraLightningPct: number
  ): void {
    const p = this.player;
    const speed = kind === 'bow_arrow' ? 19.5 : 17.2;
    this.playerProjectiles.push({
      id: `pproj_${this.nextProjectileSeq++}`,
      kind,
      x: p.position.x + Math.sin(angle) * 0.62,
      z: p.position.z + Math.cos(angle) * 0.62,
      vx: Math.sin(angle) * speed,
      vz: Math.cos(angle) * speed,
      angle,
      damageMult,
      extraLightningPct,
      radius: kind === 'arcane_bolt' ? 0.3 : 0.24,
      lifeSec: 0,
      maxLifeSec: 0.95,
    });
  }

  private stepPlayerProjectiles(
    sheet: ComputedManualSheet,
    feedback: WorldStepFeedback,
    dt: number
  ): void {
    const p = this.player;
    for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
      const proj = this.playerProjectiles[i]!;
      proj.x += proj.vx * dt;
      proj.z += proj.vz * dt;
      proj.lifeSec += dt;

      if (proj.lifeSec >= proj.maxLifeSec || Math.hypot(proj.x, proj.z) > this.arenaRadius - 0.5) {
        this.playerProjectiles.splice(i, 1);
        continue;
      }

      // Stop on static arena obstacles
      let hitWall = false;
      for (const col of this.colliders) {
        if (col.kind === 'circle') {
          if (Math.hypot(proj.x - col.x, proj.z - col.z) < col.radius + 0.12) {
            hitWall = true;
            break;
          }
        } else if (
          Math.abs(proj.x - col.x) < col.halfWidth + 0.12 &&
          Math.abs(proj.z - col.z) < col.halfDepth + 0.12
        ) {
          hitWall = true;
          break;
        }
      }
      if (hitWall) {
        this.playerProjectiles.splice(i, 1);
        continue;
      }

      // 1. Check hit against living enemies
      let consumed = false;
      for (const e of this.enemies) {
        if (e.aiState === 'dead') continue;
        if (Math.hypot(proj.x - e.x, proj.z - e.z) <= e.radius + proj.radius) {
          const strike = rollStrikeDamage(sheet, this.combatRng, e.armor);
          let finalDmg = strike.totalDamage * proj.damageMult;
          if (proj.extraLightningPct > 0) {
            finalDmg *= 1 + proj.extraLightningPct / 100;
          }
          const rounded = Math.max(1, Math.round(finalDmg));
          e.hp = Math.max(0, e.hp - rounded);
          e.hitFlash = 1.0;
          this.lastHitEnemyId = e.id;
          this.lastHitEnemyTimer = 5.0;

          if (sheet.manaOnHit > 0) {
            p.mana = clamp(p.mana + sheet.manaOnHit, 0, p.maxMana);
          }

          let targetKilled = false;
          if (e.hp <= 0) {
            e.aiState = 'dead';
            e.deathTimer = 0;
            e.deathImpactAngle = proj.angle;
            e.deathImpulse = strike.isCrit ? 5.2 : 3.8;
            e.vx = Math.sin(proj.angle) * e.deathImpulse;
            e.vz = Math.cos(proj.angle) * e.deathImpulse;
            p.xpRatio = (p.xpRatio + 0.14) % 1;
            targetKilled = true;
            this.grantFlaskChargesOnKill(1);
          } else {
            e.aiState = 'hitstun';
            e.stateTimer = 0.16;
            e.vx = Math.sin(proj.angle) * 2.2;
            e.vz = Math.cos(proj.angle) * 2.2;
          }

          const domType =
            proj.kind === 'arcane_bolt' && strike.dominantType === 'physical'
              ? 'lightning'
              : strike.dominantType;
          feedback.hits.push({
            dummyId: e.id,
            targetKind: e.kind,
            isKill: targetKilled,
            impactAngle: proj.angle,
            worldX: e.x,
            worldZ: e.z,
            damage: rounded,
            isCrit: strike.isCrit,
            isUnarmed: false,
            dominantType: domType,
            colorHex:
              proj.kind === 'arcane_bolt' ? '#7dd3fc' : DAMAGE_TYPE_META[domType].hexColor,
          });
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.playerProjectiles.splice(i, 1);
        continue;
      }

      // 2. Check hit against training dummies
      for (const d of this.dummies) {
        if (Math.hypot(proj.x - d.x, proj.z - d.z) <= d.radius + proj.radius) {
          const strike = rollStrikeDamage(sheet, this.combatRng, 0);
          let finalDmg = strike.totalDamage * proj.damageMult;
          if (proj.extraLightningPct > 0) {
            finalDmg *= 1 + proj.extraLightningPct / 100;
          }
          const rounded = Math.max(1, Math.round(finalDmg));
          d.hitWobble = 1.0;
          d.wobblePhase = 0;
          d.hitAngle = proj.angle;
          if (sheet.manaOnHit > 0) {
            p.mana = clamp(p.mana + sheet.manaOnHit, 0, p.maxMana);
          }
          const domType =
            proj.kind === 'arcane_bolt' && strike.dominantType === 'physical'
              ? 'lightning'
              : strike.dominantType;
          feedback.hits.push({
            dummyId: d.id,
            targetKind: 'dummy',
            isKill: false,
            impactAngle: proj.angle,
            worldX: d.x,
            worldZ: d.z,
            damage: rounded,
            isCrit: strike.isCrit,
            isUnarmed: false,
            dominantType: domType,
            colorHex:
              proj.kind === 'arcane_bolt' ? '#7dd3fc' : DAMAGE_TYPE_META[domType].hexColor,
          });
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.playerProjectiles.splice(i, 1);
      }
    }
  }

  private resolveEnemyStrikeOnPlayer(
    e: EnemySimState,
    sheet: ComputedManualSheet,
    feedback: WorldStepFeedback
  ): void {
    const impactAngle = Math.atan2(this.player.position.x - e.x, this.player.position.z - e.z);
    this.applyIncomingEnemyHit(e.name, e.level, e.damage, impactAngle, sheet, feedback);
  }

  private applyIncomingEnemyHit(
    attackerName: string,
    attackerLevel: number,
    baseDamage: number,
    impactAngle: number,
    sheet: ComputedManualSheet,
    feedback: WorldStepFeedback
  ): void {
    const p = this.player;
    const enemyAccuracy = 100 + attackerLevel * 12;
    const eva = stepEvasionEntropy(p.evasionEntropy, enemyAccuracy, sheet.evasion);
    p.evasionEntropy = eva.nextEntropy;
    if (!eva.hit) {
      feedback.playerHitsTaken.push({
        damage: 0,
        blocked: false,
        evaded: true,
        knockedDown: false,
        killedPlayer: false,
        worldX: p.position.x,
        worldZ: p.position.z,
      });
      return;
    }

    let dmg = baseDamage * this.combatRng.range(0.88, 1.14);
    let blocked = false;
    if (sheet.blockChancePct > 0 && this.combatRng.chance(sheet.blockChancePct / 100)) {
      blocked = true;
      dmg *= 0.42;
    }

    const armorDr = computeArmorMitigationRatio(sheet.armor);
    const finalDmg = Math.max(1, Math.round(dmg * (1 - armorDr)));

    p.timeSinceLastHit = 0;
    let rem = finalDmg;
    if (p.energyShield > 0) {
      const esAbsorb = Math.min(p.energyShield, rem);
      p.energyShield -= esAbsorb;
      rem -= esAbsorb;
    }
    if (rem > 0) {
      p.hp = Math.max(0, p.hp - rem);
    }

    let knockedDown = false;
    let killedPlayer = false;

    if (p.hp <= 0) {
      p.isDead = true;
      p.hp = 0;
      p.energyShield = 0;
      p.deathTimer = 0;
      p.killedByName = attackerName;
      p.deathImpactAngle = impactAngle;
      p.stunRemainingSec = 0;
      p.isSprinting = false;
      p.isAttacking = false;
      p.isDodging = false;
      killedPlayer = true;
      this.logger.info('Combat', 'PLAYER_DIED', `Hero slain by ${attackerName}`);
    } else if (p.isSprinting && finalDmg > 0) {
      // Any damage while sprinting triggers the 4.0s Sprint Knockdown with backward tumble slide & get-up!
      p.stunRemainingSec = 4.0;
      p.knockdownDurationSec = 4.0;
      p.knockdownDirAngle = impactAngle;
      p.velocity.x = Math.sin(impactAngle) * 5.4;
      p.velocity.z = Math.cos(impactAngle) * 5.4;
      p.isSprinting = false;
      p.isAttacking = false;
      p.isDodging = false;
      knockedDown = true;
    }

    feedback.playerHitsTaken.push({
      damage: finalDmg,
      blocked,
      evaded: false,
      knockedDown,
      killedPlayer,
      worldX: p.position.x,
      worldZ: p.position.z,
    });
  }

  private resolveEnemyCollisions(e: EnemySimState): void {
    for (const col of this.colliders) {
      if (col.kind === 'circle') {
        const dx = e.x - col.x;
        const dz = e.z - col.z;
        const minDist = e.radius + col.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-6 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const push = (minDist - d) / d;
          e.x += dx * push;
          e.z += dz * push;
        }
      } else {
        const clampedX = clamp(e.x, col.x - col.halfWidth, col.x + col.halfWidth);
        const clampedZ = clamp(e.z, col.z - col.halfDepth, col.z + col.halfDepth);
        const dx = e.x - clampedX;
        const dz = e.z - clampedZ;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-6 && dSq < e.radius * e.radius) {
          const d = Math.sqrt(dSq);
          const push = (e.radius - d) / d;
          e.x += dx * push;
          e.z += dz * push;
        }
      }
    }
    const radial = Math.hypot(e.x, e.z);
    if (radial > this.arenaRadius - e.radius) {
      const s = (this.arenaRadius - e.radius) / radial;
      e.x *= s;
      e.z *= s;
    }
  }

  private beginSkillSwing(
    p: PlayerSimState,
    sheet: ComputedManualSheet,
    compSkill: ComputedActiveSkillStats | null,
    aimWorldPoint?: Vec2
  ): void {
    p.isAttacking = true;
    p.attackElapsed = 0;
    const speedMult = compSkill ? compSkill.speedMultiplier : 1.0;
    p.attackDuration = clamp(1 / (sheet.attackSpeed * speedMult), 0.22, 1.15);
    p.attackImpactApplied = false;
    p.lastSwingUnarmed = sheet.weapon.isUnarmed;
    p.activeExecutingSkillId = compSkill?.def.id ?? null;
    p.activeSkillPattern = compSkill?.def.pattern ?? 'basic_combo';
    p.activeFidget = 'none';
    p.idleStillSeconds = 0;

    if (aimWorldPoint) {
      const dx = aimWorldPoint.x - p.position.x;
      const dz = aimWorldPoint.z - p.position.z;
      if (Math.hypot(dx, dz) > 0.08) {
        p.facingAngle = Math.atan2(dx, dz);
      }
    }

    if (p.activeSkillPattern === 'dash_palm') {
      const dashDist = compSkill?.def.dashDistance ?? 3.1;
      const dashSpd = dashDist / (p.attackDuration * 0.5);
      p.skillDashVel = {
        x: Math.sin(p.facingAngle) * dashSpd,
        z: Math.cos(p.facingAngle) * dashSpd,
      };
    } else {
      p.skillDashVel = { x: 0, z: 0 };
    }
  }

  private executeStrikeImpact(
    sheet: ComputedManualSheet,
    compSkill: ComputedActiveSkillStats | null,
    feedback: WorldStepFeedback
  ): void {
    const p = this.player;
    const pattern = compSkill?.def.pattern ?? 'basic_combo';
    const isRadialNova =
      pattern === 'qi_nova' || pattern === 'frost_whirl' || pattern === 'seven_strikes';

    const effRange = compSkill ? compSkill.effectiveRadius : sheet.weapon.range;
    const halfArcRad = isRadialNova
      ? Math.PI
      : (((pattern === 'thunder_cone' ? 150 : sheet.weapon.cleaveArcDeg) * 0.5) * Math.PI) / 180;

    let dmgMult = compSkill ? compSkill.totalDamageMultiplier : 1.0;
    let consumedQiCount = 0;

    // Active Qi Nova / Seven Strikes consumes all Qi Spheres for +40% MORE damage per sphere!
    if (compSkill?.def.consumesAllQiForBonus && p.qiCharges > 0) {
      consumedQiCount = p.qiCharges;
      dmgMult *= 1 + consumedQiCount * 0.4;
      p.qiCharges = 0;
      p.qiDurationRemaining = 0;
    }

    // Ranged Basic Attacks (Bow Arrows & Wand/Mage-Staff Arcane Bolts!) fire physical 3D projectiles!
    if (
      pattern === 'basic_combo' &&
      (sheet.weapon.attackMode === 'bow_arrow' || sheet.weapon.attackMode === 'arcane_bolt')
    ) {
      this.firePlayerProjectile(
        sheet.weapon.attackMode,
        p.facingAngle,
        dmgMult,
        compSkill?.extraLightningPct ?? 0
      );
      return;
    }

    // Visual 3D Ring Burst for Non-basic skills!
    if (pattern !== 'basic_combo') {
      const burstColor = compSkill?.def.accentHex ?? '#63B3ED';
      feedback.skillBursts.push({
        x: p.position.x + (isRadialNova ? 0 : Math.sin(p.facingAngle) * 1.15),
        z: p.position.z + (isRadialNova ? 0 : Math.cos(p.facingAngle) * 1.15),
        radius: effRange,
        colorHex: burstColor,
      });
    }

    let totalDealt = 0;
    let anyCrit = false;

    for (const d of this.dummies) {
      const dx = d.x - p.position.x;
      const dz = d.z - p.position.z;
      const centerDist = Math.hypot(dx, dz);
      if (centerDist > effRange + d.radius) continue;

      const angleToDummy = Math.atan2(dx, dz);
      const angleDiff = Math.abs(wrapAngle(angleToDummy - p.facingAngle));
      if (!isRadialNova && angleDiff > halfArcRad && centerDist > 0.85) continue;

      const strike = rollStrikeDamage(sheet, this.combatRng, 0);
      let finalDmg = strike.totalDamage * dmgMult;
      if (compSkill?.extraLightningPct) {
        finalDmg *= 1 + compSkill.extraLightningPct / 100;
      }
      if (compSkill?.addedFlatHoly) {
        finalDmg += compSkill.addedFlatHoly * 0.8; // Holy 80% fixed!
      }
      const roundedDmg = Math.max(1, Math.floor(finalDmg));

      d.hp -= roundedDmg;
      if (d.hp <= 0) d.hp = d.maxHp;
      d.hitWobble = 1.0;
      d.wobblePhase = 0;
      d.hitAngle = angleToDummy;

      const domType = compSkill?.def.forcedDominantElement ?? strike.dominantType;
      totalDealt += roundedDmg;
      if (strike.isCrit) anyCrit = true;

      feedback.hits.push({
        dummyId: d.id,
        targetKind: 'dummy',
        isKill: false,
        impactAngle: angleToDummy,
        worldX: d.x,
        worldZ: d.z,
        damage: roundedDmg,
        isCrit: strike.isCrit,
        isUnarmed: sheet.weapon.isUnarmed,
        dominantType: domType,
        colorHex: DAMAGE_TYPE_META[domType].hexColor,
      });
    }

    // Strike living enemies (Goblins) in range & arc!
    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      const dx = e.x - p.position.x;
      const dz = e.z - p.position.z;
      const centerDist = Math.hypot(dx, dz);
      if (centerDist > effRange + e.radius) continue;

      const angleToEnemy = Math.atan2(dx, dz);
      const angleDiff = Math.abs(wrapAngle(angleToEnemy - p.facingAngle));
      if (!isRadialNova && angleDiff > halfArcRad && centerDist > 0.85) continue;

      const strike = rollStrikeDamage(sheet, this.combatRng, e.armor);
      let finalDmg = strike.totalDamage * dmgMult;
      if (compSkill?.extraLightningPct) {
        finalDmg *= 1 + compSkill.extraLightningPct / 100;
      }
      if (compSkill?.addedFlatHoly) {
        finalDmg += compSkill.addedFlatHoly * 0.8;
      }
      const roundedDmg = Math.max(1, Math.floor(finalDmg));

      e.hp = Math.max(0, e.hp - roundedDmg);
      e.hitFlash = 1.0;
      this.lastHitEnemyId = e.id;
      this.lastHitEnemyTimer = 3.5;

      const kbDirX = centerDist > 1e-4 ? dx / centerDist : Math.sin(p.facingAngle);
      const kbDirZ = centerDist > 1e-4 ? dz / centerDist : Math.cos(p.facingAngle);
      if (e.hp <= 0) {
        e.aiState = 'dead';
        e.deathTimer = 0;
        e.deathImpactAngle = Math.atan2(kbDirX, kbDirZ);
        e.deathImpulse = strike.isCrit ? 5.6 : 3.9;
        e.vx = kbDirX * (strike.isCrit ? 3.8 : 2.5);
        e.vz = kbDirZ * (strike.isCrit ? 3.8 : 2.5);
        p.xpRatio = (p.xpRatio + 0.12) % 1;
        this.grantFlaskChargesOnKill(1);
      } else {
        e.aiState = 'hitstun';
        e.stateTimer = 0.2;
        e.vx = kbDirX * 2.6;
        e.vz = kbDirZ * 2.6;
      }

      const domType = compSkill?.def.forcedDominantElement ?? strike.dominantType;
      totalDealt += roundedDmg;
      if (strike.isCrit) anyCrit = true;

      feedback.hits.push({
        dummyId: e.id,
        targetKind: e.kind,
        isKill: e.aiState === 'dead',
        impactAngle: Math.atan2(kbDirX, kbDirZ),
        worldX: e.x,
        worldZ: e.z,
        damage: roundedDmg,
        isCrit: strike.isCrit,
        isUnarmed: sheet.weapon.isUnarmed,
        dominantType: domType,
        colorHex: DAMAGE_TYPE_META[domType].hexColor,
      });
    }

    if (feedback.hits.length > 0) {
      this.hitstopTimer = sheet.weapon.isUnarmed ? 0.022 : 0.034;
      p.xpRatio = (p.xpRatio + 0.035 * feedback.hits.length) % 1;

      if (pattern === 'basic_combo') {
        p.mana = clamp(p.mana + sheet.manaOnHit, 0, p.maxMana);
      }

      if (sheet.lifeLeechPct > 0 && totalDealt > 0) {
        const leechAmt = Math.min(p.maxHp * 0.15, (totalDealt * sheet.lifeLeechPct) / 100);
        p.hp = clamp(p.hp + leechAmt, 0, p.maxHp);
      }

      // === MONK QI RESONANCE SPHERES GENERATION & 3RD-HIT AUTO WAVE ===
      if (p.maxQiCharges > 0) {
        const isThirdComboFinisher = pattern === 'basic_combo' && p.comboIndex === 2;

        // If already AT MAX Qi Spheres on the 3rd combo finisher -> DISCHARGE AUTOMATIC QI WAVE!
        if (isThirdComboFinisher && p.qiCharges >= p.maxQiCharges) {
          p.qiCharges = 0;
          p.qiDurationRemaining = 0;
          if (sheet.skillMods.qiWaveHealFlat > 0) {
            p.hp = clamp(p.hp + sheet.skillMods.qiWaveHealFlat, 0, p.maxHp);
          }
          feedback.skillBursts.push({
            x: p.position.x,
            z: p.position.z,
            radius: sheet.skillMods.qiWaveRadius,
            colorHex: '#63B3ED',
          });
          for (const d of this.dummies) {
            if (Math.hypot(d.x - p.position.x, d.z - p.position.z) <= sheet.skillMods.qiWaveRadius + d.radius) {
              const waveStrike = rollStrikeDamage(sheet, this.combatRng, 0);
              const waveDmg = Math.max(
                1,
                Math.floor(waveStrike.totalDamage * sheet.skillMods.qiWaveDamageMultiplier)
              );
              d.hp -= waveDmg;
              if (d.hp <= 0) d.hp = d.maxHp;
              d.hitWobble = 1.0;
              feedback.hits.push({
                dummyId: d.id,
                targetKind: 'dummy',
                isKill: false,
                impactAngle: Math.atan2(d.x - p.position.x, d.z - p.position.z),
                worldX: d.x,
                worldZ: d.z,
                damage: waveDmg,
                isCrit: waveStrike.isCrit,
                isUnarmed: true,
                dominantType: 'lightning',
                colorHex: DAMAGE_TYPE_META.lightning.hexColor,
              });
            }
          }
          for (const e of this.enemies) {
            if (e.aiState === 'dead') continue;
            if (Math.hypot(e.x - p.position.x, e.z - p.position.z) <= sheet.skillMods.qiWaveRadius + e.radius) {
              const waveStrike = rollStrikeDamage(sheet, this.combatRng, e.armor);
              const waveDmg = Math.max(
                1,
                Math.floor(waveStrike.totalDamage * sheet.skillMods.qiWaveDamageMultiplier)
              );
              e.hp = Math.max(0, e.hp - waveDmg);
              e.hitFlash = 1.0;
              this.lastHitEnemyId = e.id;
              this.lastHitEnemyTimer = 3.5;
              if (e.hp <= 0) {
                e.aiState = 'dead';
                e.deathTimer = 0;
                e.deathImpactAngle = Math.atan2(e.x - p.position.x, e.z - p.position.z);
                e.deathImpulse = 5.4;
                p.xpRatio = (p.xpRatio + 0.12) % 1;
                this.grantFlaskChargesOnKill(1);
              } else {
                e.aiState = 'hitstun';
                e.stateTimer = 0.22;
              }
              feedback.hits.push({
                dummyId: e.id,
                targetKind: e.kind,
                isKill: e.aiState === 'dead',
                impactAngle: Math.atan2(e.x - p.position.x, e.z - p.position.z),
                worldX: e.x,
                worldZ: e.z,
                damage: waveDmg,
                isCrit: waveStrike.isCrit,
                isUnarmed: true,
                dominantType: 'lightning',
                colorHex: DAMAGE_TYPE_META.lightning.hexColor,
              });
            }
          }
        } else if (!compSkill?.def.consumesAllQiForBonus) {
          let gained = 0;
          if (compSkill?.def.grantsGuaranteedQiOnHit || isThirdComboFinisher) {
            gained += 1;
          } else if (anyCrit && this.combatRng.chance(sheet.skillMods.qiCritGainChance)) {
            gained += 1;
          }
          if (compSkill?.extraQiChance && this.combatRng.chance(compSkill.extraQiChance)) {
            gained += 1;
          }
          if (
            gained > 0 &&
            sheet.skillMods.qiDoubleChargeChance > 0 &&
            this.combatRng.chance(sheet.skillMods.qiDoubleChargeChance)
          ) {
            gained += 1;
          }
          if (gained > 0) {
            p.qiCharges = clamp(p.qiCharges + gained, 0, p.maxQiCharges);
            p.qiDurationRemaining = sheet.skillMods.qiDurationSec;
          }
        }
      }
    }
  }

  private checkStationAutoClose(feedback: WorldStepFeedback): void {
    const active = this.getActiveOpenStation();
    if (!active) return;
    const dist = distanceVec2(this.player.position, this.getStationPosition(active));
    if (dist > PolygonWorld.CHEST_AUTO_CLOSE_RANGE) {
      this.closeAllStations();
      feedback.stationClosed = active;
      if (active === 'chest') feedback.chestStateChanged = 'closed';
    }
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

  public refillAllFlasksToMax(): void {
    const lifeMax = this.inventory.getEquipped('flaskLife')?.def.flask?.maxCharges ?? 3;
    const manaMax = this.inventory.getEquipped('flaskMana')?.def.flask?.maxCharges ?? 3;
    this.lifeFlaskCharges = lifeMax;
    this.manaFlaskCharges = manaMax;
    this.lifeFlaskActiveTimer = 0;
    this.manaFlaskActiveTimer = 0;
  }

  public grantFlaskChargesOnKill(amount = 1): void {
    const lifeMax = this.inventory.getEquipped('flaskLife')?.def.flask?.maxCharges ?? 3;
    const manaMax = this.inventory.getEquipped('flaskMana')?.def.flask?.maxCharges ?? 3;
    this.lifeFlaskCharges = Math.min(lifeMax, this.lifeFlaskCharges + amount);
    this.manaFlaskCharges = Math.min(manaMax, this.manaFlaskCharges + amount);
  }

  public useFlask(slot: 'flaskLife' | 'flaskMana'): { ok: boolean; kind: 'life' | 'mana' } {
    const kind: 'life' | 'mana' = slot === 'flaskLife' ? 'life' : 'mana';
    if (this.player.isDead) return { ok: false, kind };
    const item = this.inventory.getEquipped(slot);
    const spec = item?.def.flask;
    if (!item || !spec) return { ok: false, kind };

    if (slot === 'flaskLife') {
      this.lifeFlaskCharges = Math.min(this.lifeFlaskCharges, spec.maxCharges);
      if (this.lifeFlaskCharges < spec.chargeCost) return { ok: false, kind };
      this.lifeFlaskCharges -= spec.chargeCost;
      this.lifeFlaskDuration = Math.max(0.4, spec.durationSec);
      this.lifeFlaskActiveTimer = this.lifeFlaskDuration;
      this.lifeFlaskRatePerSec = spec.recoverAmount / this.lifeFlaskDuration;
      return { ok: true, kind };
    } else {
      this.manaFlaskCharges = Math.min(this.manaFlaskCharges, spec.maxCharges);
      if (this.manaFlaskCharges < spec.chargeCost) return { ok: false, kind };
      this.manaFlaskCharges -= spec.chargeCost;
      this.manaFlaskDuration = Math.max(0.4, spec.durationSec);
      this.manaFlaskActiveTimer = this.manaFlaskDuration;
      this.manaFlaskRatePerSec = spec.recoverAmount / this.manaFlaskDuration;
      return { ok: true, kind };
    }
  }

  public getFlaskHudState(): FlaskHudState {
    const lifeItem = this.inventory.getEquipped('flaskLife');
    const manaItem = this.inventory.getEquipped('flaskMana');
    const lSpec = lifeItem?.def.flask;
    const mSpec = manaItem?.def.flask;
    const lMax = lSpec?.maxCharges ?? 4;
    const mMax = mSpec?.maxCharges ?? 4;
    this.lifeFlaskCharges = Math.min(this.lifeFlaskCharges, lMax);
    this.manaFlaskCharges = Math.min(this.manaFlaskCharges, mMax);

    return {
      life: {
        equipped: Boolean(lifeItem && lSpec),
        name: lifeItem?.def.name ?? 'Флакон жизни [1]',
        tier: lSpec?.tier ?? 5,
        sizeLabel: lSpec?.sizeLabel ?? 'Малый',
        charges: lSpec ? this.lifeFlaskCharges : 0,
        maxCharges: lMax,
        recoverAmount: lSpec?.recoverAmount ?? 0,
        durationSec: lSpec?.durationSec ?? 0,
        activeRatio:
          this.lifeFlaskDuration > 0
            ? clamp(this.lifeFlaskActiveTimer / this.lifeFlaskDuration, 0, 1)
            : 0,
      },
      mana: {
        equipped: Boolean(manaItem && mSpec),
        name: manaItem?.def.name ?? 'Флакон маны [2]',
        tier: mSpec?.tier ?? 5,
        sizeLabel: mSpec?.sizeLabel ?? 'Малый',
        charges: mSpec ? this.manaFlaskCharges : 0,
        maxCharges: mMax,
        recoverAmount: mSpec?.recoverAmount ?? 0,
        durationSec: mSpec?.durationSec ?? 0,
        activeRatio:
          this.manaFlaskDuration > 0
            ? clamp(this.manaFlaskActiveTimer / this.manaFlaskDuration, 0, 1)
            : 0,
      },
    };
  }

  public getInterpolatedPlayer(alpha: number): InterpolatedPlayerView {
    const p = this.player;
    const vis = this.inventory.getVisualEquipment();
    const k = clamp(alpha, 0, 1);
    const speed = lengthVec2(p.velocity);

    return {
      appearanceId: p.appearanceId,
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

      isKnockedDown: !p.isDead && p.stunRemainingSec > 0,
      knockdownProgress:
        p.knockdownDurationSec > 0 && p.stunRemainingSec > 0
          ? clamp(1 - p.stunRemainingSec / p.knockdownDurationSec, 0, 1)
          : 0,
      knockdownDirAngle: p.knockdownDirAngle,
      isDead: p.isDead,
      deathTimer: p.deathTimer,
      deathImpactAngle: p.deathImpactAngle,

      qiCharges: p.qiCharges,
      maxQiCharges: p.maxQiCharges,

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
      activeSkillPattern: p.activeSkillPattern,

      hasHelm: vis.hasHelm,
      hasChest: vis.hasChest,
      hasGloves: vis.hasGloves,
      hasBoots: vis.hasBoots,
      helmVisual: vis.helmVisual,
      chestVisual: vis.chestVisual,
      glovesVisual: vis.glovesVisual,
      bootsVisual: vis.bootsVisual,
      hasCloak: vis.hasCloak,
      hasBeltLantern: vis.hasBeltLantern,
      hasShield: vis.hasShield,
      offHandVisual: vis.offHandVisual,
      offHandTier: vis.offHandTier,
      mainHandVisual: vis.mainHandVisual,
      mainHandTier: vis.mainHandTier,
    };
  }
}
