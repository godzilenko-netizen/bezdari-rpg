import {
  AilmentEntityState,
  AilmentType,
  applyHitAilment,
  createEmptyAilmentState,
  resetAilmentState,
  tickAilmentState,
} from '../combat/ailmentSystem';
import {
  DeathStyle,
  EnemySurfaceKind,
  HitImpactRecord,
  WeaponImpactWeight,
  computeCameraKickStrength,
  computeHitstopSec,
  computeImpactPower,
  computeRagdollLaunchSpeed,
  getEnemyPhysicsProfile,
  resolveDeathStyle,
  resolveWeaponImpactWeight,
} from '../combat/impactProfile';
import {
  ComputedManualSheet,
  DAMAGE_TYPE_META,
  DamageType,
  computeArmorMitigationRatio,
  rollStrikeDamage,
  stepEvasionEntropy,
} from '../combat/arpgManualStats';
import { generateProceduralItem } from '../crafting/craftingAndGenerator';
import { InventorySystem, ItemInstance, SpatialItemGrid } from '../inventory/inventorySystem';
import { rollEnemyDropPlan } from '../loot/lootTable';
import {
  ArmorBaseArchetypeId,
  ArmorVisualId,
  ItemAudioMaterial,
  ItemDefinition,
  ItemRarity,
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
  MAX_SKILL_GEM_LEVEL,
} from '../skills/activeSkillsAndSockets';
import { MonologueController } from '../narrative/monologueSystem';
import {
  ACT1_BOSS_ARENA_CENTER,
  ACT1_BOSS_ARENA_RADIUS,
  ACT1_BOUNDS,
  ACT1_BRUTE_SPAWN_POS,
  ACT1_FIRST_ZOMBIE_POS,
  ACT1_HUB_PORTAL_POS,
  ACT1_PROLOGUE_GATE_POS,
  ACT1_RIFT_POS,
  ACT1_SPAWN_ZONES,
  ACT1_SWORD_POS,
  Act1StaticLayout,
  DestructiblePropKind,
  PROLOGUE_SWORD_GATE_ID,
  VILLAGE_MAIN_GATE_ID,
  WorldMode,
  buildAct1StaticLayout,
} from './act1Data';
import { FogOfWarGrid } from './fogOfWarMap';
import {
  GroundSurfaceKind,
  resolveGroundHeight,
  resolveGroundSurface,
} from './surfaceResolver';
import {
  ALL_HUB_NPCS,
  HUB_NPC_DEFINITIONS,
  HubNpcId,
  STARTER_QUESTS,
  StarterQuestId,
} from './hubNpcSystem';
import { buildSpawnInstructionsFromZones, isEnemyBeyondLeash } from './spawnSystem';
import { VendorShopSystem } from './vendorShopSystem';
import {
  VILLAGE_HUB_ARRIVAL_POS,
  VILLAGE_HUB_BOUNDS,
  VILLAGE_HUB_EXIT_POS,
  VILLAGE_HUB_STASH_POS,
  VILLAGE_HUB_WAYPOINT_POS,
  VillageHubStaticLayout,
  buildVillageHubLayout,
} from './villageHubData';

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
  weaponWeight: WeaponImpactWeight;
  surfaceKind: EnemySurfaceKind | 'wood';
  overkillRatio: number;
  isArrow: boolean;
  deathStyle?: DeathStyle;
  cameraKickStrength: number;
}

export type EnemyAiState = 'idle' | 'chase' | 'windup' | 'attack' | 'recovery' | 'hitstun' | 'dead';
export type EnemyKind = 'goblin' | 'skeleton_archer' | 'zombie_basic' | 'zombie_brute';
export type EnemyRarity = 'normal' | 'magic' | 'rare' | 'boss';
export type BruteAttackKind = 'club_swing' | 'overhead_smash' | 'line_slam';

export interface ActiveGroundTelegraph {
  id: string;
  ownerId: string;
  kind: 'circle' | 'line';
  x: number;
  z: number;
  angle: number;
  radius: number;
  width: number;
  length: number;
  progress: number;
}

export type EnemyModId =
  | 'hasted'
  | 'armored'
  | 'fiery'
  | 'frostbound'
  | 'stormcharged'
  | 'bleeding';

export interface EnemyModMeta {
  id: EnemyModId;
  labelRu: string;
  prefixRu: string;
  colorHex: string;
  ailment?: AilmentType;
}

export const ENEMY_MOD_META: Record<EnemyModId, EnemyModMeta> = {
  hasted: {
    id: 'hasted',
    labelRu: 'Стремительный',
    prefixRu: 'Стремительный',
    colorHex: '#68d391',
  },
  armored: {
    id: 'armored',
    labelRu: 'Панцирный',
    prefixRu: 'Панцирный',
    colorHex: '#cbd5e0',
  },
  fiery: {
    id: 'fiery',
    labelRu: 'Огненный',
    prefixRu: 'Пылающий',
    colorHex: '#f97316',
    ailment: 'ignite',
  },
  frostbound: {
    id: 'frostbound',
    labelRu: 'Ледяной',
    prefixRu: 'Хладный',
    colorHex: '#38bdf8',
    ailment: 'chill',
  },
  stormcharged: {
    id: 'stormcharged',
    labelRu: 'Грозовой',
    prefixRu: 'Грозовой',
    colorHex: '#facc15',
    ailment: 'shock',
  },
  bleeding: {
    id: 'bleeding',
    labelRu: 'Кровожадный',
    prefixRu: 'Кровожадный',
    colorHex: '#ef4444',
    ailment: 'bleed',
  },
};

export const ALL_ENEMY_MOD_IDS: readonly EnemyModId[] = [
  'hasted',
  'armored',
  'fiery',
  'frostbound',
  'stormcharged',
  'bleeding',
];

const RARE_NAME_FIRST = [
  'Гнилозуб',
  'Кровавый',
  'Пепельный',
  'Костолом',
  'Мракокрыл',
  'Железноклык',
  'Хладовей',
  'Громобой',
];

const RARE_NAME_SECOND = [
  'Неумолимый',
  'Пожиратель',
  'Проклятый',
  'Лютый',
  'Свирепый',
  'Древний',
  'Безжалостный',
  'Разоритель',
];

export type GroundLootKind =
  | 'equipment'
  | 'gold_coins'
  | 'uncut_skill_gem'
  | 'skill_level_gem'
  | 'uncut_support_gem'
  | 'jeweller_orb_lesser'
  | 'jeweller_orb_greater'
  | 'jeweller_orb_perfect';

export type GroundLootVisualKey =
  | 'sword'
  | 'mace'
  | 'greathammer'
  | 'dagger'
  | 'quarterstaff'
  | 'bow'
  | 'wand'
  | 'staff'
  | 'shield'
  | 'focus'
  | 'quiver'
  | 'helm'
  | 'chest'
  | 'gloves'
  | 'boots'
  | 'belt'
  | 'amulet'
  | 'ring'
  | 'cloak'
  | 'flask_life'
  | 'flask_mana'
  | 'gold_coins'
  | 'uncut_skill_gem'
  | 'skill_level_gem'
  | 'uncut_support_gem'
  | 'jeweller_orb_lesser'
  | 'jeweller_orb_greater'
  | 'jeweller_orb_perfect';

export interface GroundLootDrop {
  id: string;
  kind: GroundLootKind;
  label: string;
  rarity: ItemRarity;
  accentHex: string;
  item?: ItemInstance;
  gemLevel?: number;
  goldAmount?: number;
  isPrologueSword?: boolean;
  visualModelKey: GroundLootVisualKey;
  tier: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  spinY: number;
  grounded: boolean;
  bounceCount: number;
  ageSec: number;
}

export function resolveGroundLootVisualKey(def: ItemDefinition): GroundLootVisualKey {
  if (def.slot === 'mainHand') {
    return def.visualWeaponKind ?? 'sword';
  }
  if (def.slot === 'offHand') {
    return def.offHandKind ?? 'shield';
  }
  if (def.slot === 'helm') return 'helm';
  if (def.slot === 'chest') return 'chest';
  if (def.slot === 'gloves') return 'gloves';
  if (def.slot === 'boots') return 'boots';
  if (def.slot === 'belt') return 'belt';
  if (def.slot === 'amulet') return 'amulet';
  if (def.slot === 'ring1' || def.slot === 'ring2') return 'ring';
  if (def.slot === 'cosmeticCloak') return 'cloak';
  if (def.slot === 'flaskLife') return 'flask_life';
  if (def.slot === 'flaskMana') return 'flask_mana';
  return 'chest';
}

export function computeXpForNextLevel(level: number): number {
  const safeLvl = clamp(Math.floor(level), 1, 100);
  return Math.round(100 * Math.pow(safeLvl, 1.38));
}

/**
 * Maps enemy zone level (1..80) + rarity bonus (+0 normal, +1 magic, +2 rare/boss)
 * onto balanced Skill Level Gem tiers (2..15) aligned with the 8 Circles (Lv 1..74+).
 */
export function computeDroppedSkillGemLevel(enemyLevel: number, rarityBonus = 0): number {
  const effLvl = Math.max(1, enemyLevel + rarityBonus);
  return clamp(Math.round(2 + ((effLvl - 1) * (MAX_SKILL_GEM_LEVEL - 2)) / 73), 2, MAX_SKILL_GEM_LEVEL);
}

export interface EnemyProjectile {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerMods?: EnemyModId[];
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
  rarity: EnemyRarity;
  mods: EnemyModId[];
  scale: number;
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
  resistances: { fire: number; cold: number; lightning: number; chaos: number; holy: number };
  ailments: AilmentEntityState;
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
  homeX?: number;
  homeZ?: number;
  leashRange?: number;
  returningHome?: boolean;
  recoveryDuration?: number;
  brutePreAggroGateBash?: boolean;
  bruteGateBashPhase?: number;
  bruteAttackKind?: BruteAttackKind;
  bruteComboCounter?: number;
  bruteChargeHitPlayer?: boolean;
  bruteWallStun?: boolean;
  telegraphX?: number;
  telegraphZ?: number;
  telegraphAngle?: number;
  lastImpact?: HitImpactRecord;
  deathStyle?: DeathStyle;
  impactSeq?: number;
  aggroSoundPlayed?: boolean;
}

export interface PlayerHitTakenFeedback {
  damage: number;
  blocked: boolean;
  evaded: boolean;
  knockedDown: boolean;
  killedPlayer: boolean;
  esBroken: boolean;
  impactAngle: number;
  hpRatioAfter: number;
  worldX: number;
  worldZ: number;
}

export interface EnemyAudioEvent {
  kind: 'aggro' | 'swing' | 'bow_shot' | 'brute_roar';
  enemyKind: EnemyKind;
  x: number;
  z: number;
}

export interface DestructiblePropState {
  id: string;
  kind: DestructiblePropKind;
  x: number;
  z: number;
  rotY: number;
  radius: number;
  broken: boolean;
}

export interface DestructibleBreakEvent {
  id: string;
  kind: DestructiblePropKind;
  x: number;
  z: number;
}

export interface SkillBurstVisualEvent {
  x: number;
  z: number;
  radius: number;
  colorHex: string;
}

export interface LevelUpVisualEvent {
  newLevel: number;
  x: number;
  z: number;
}

export interface AilmentDotFeedback {
  target: 'player' | 'enemy';
  worldX: number;
  worldZ: number;
  damage: number;
  ailment: AilmentType;
  colorHex: string;
}

export interface WorldStepFeedback {
  hits: CombatHitFeedback[];
  playerHitsTaken: PlayerHitTakenFeedback[];
  skillBursts: SkillBurstVisualEvent[];
  levelUps: LevelUpVisualEvent[];
  lootSpawned: GroundLootDrop[];
  lootPickedUp: GroundLootDrop[];
  lootPickupFailedBagFull: boolean;
  ailmentTicks: AilmentDotFeedback[];
  swingTriggered: boolean;
  swingIsUnarmed: boolean;
  swingWeaponWeight: WeaponImpactWeight;
  swingMode: 'melee' | 'bow_arrow' | 'arcane_bolt';
  dodgeTriggered: boolean;
  chestStateChanged: 'opened' | 'closed' | null;
  stationOpened: InteractiveStationKind | null;
  stationClosed: InteractiveStationKind | null;
  gateBashEvent?: { x: number; z: number };
  bossSlamEvent?: { x: number; z: number; radius: number; heavy?: boolean };
  bossChargeDustEvent?: { x: number; z: number };
  corpseImpulses: Array<{ x: number; z: number; radius: number; force: number }>;
  enemyAudioEvents: EnemyAudioEvent[];
  brokenDestructibles: DestructibleBreakEvent[];
}

export interface PlayerInputCommand {
  moveRight: number;
  moveForward: number;
  sprint?: boolean;
  standStill?: boolean;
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
  xp: number;
  xpToNextLevel: number;
  xpRatio: number;
  ailments: AilmentEntityState;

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
  groundY: number;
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
  public readonly destructibles: DestructiblePropState[] = [];
  public readonly projectiles: EnemyProjectile[] = [];
  public readonly playerProjectiles: PlayerProjectile[] = [];
  public readonly groundLoot: GroundLootDrop[] = [];
  public readonly activeTelegraphs: ActiveGroundTelegraph[] = [];
  public enemiesAggressive = true;
  public lastHitEnemyId: string | null = null;
  public lastHitEnemyTimer = 0;
  public readonly player: PlayerSimState;

  // Act 1 Prologue -> Winding Ash Forest & River -> Boss Arena <-> Separate Village Hub state
  public worldMode: WorldMode = 'sandbox';
  public act1Layout: Act1StaticLayout | null = null;
  public villageHubLayout: VillageHubStaticLayout | null = null;
  public readonly vendorShop = new VendorShopSystem();
  public readonly fogOfWar = new FogOfWarGrid(
    ACT1_BOUNDS.minX,
    ACT1_BOUNDS.maxX,
    ACT1_BOUNDS.minZ,
    ACT1_BOUNDS.maxZ
  );
  public readonly monologues = new MonologueController();
  public static readonly INTRO_DURATION_SEC = 5.5;
  public introCameraActive = false;
  public introCameraElapsed = 0;
  private introSpawnVoiceFired = false;
  public prologueSwordPickedUp = false;
  public prologueSwordHighlightTimer = 0;
  public villageGateOpen = false;
  public villageGateOpenAnim = 0;
  public gateShudderTimer = 0;
  public cameraShakeIntensity = 0;
  public waypointActivated = false;
  public activeHubNpc: HubNpcId | null = null;
  private pendingHubNpcApproach: HubNpcId | null = null;
  public readonly acceptedQuests = new Set<StarterQuestId>();
  public readonly completedQuests = new Set<StarterQuestId>();

  private readonly fidgetRng: SeededRandom;
  private readonly combatRng: SeededRandom;
  private nextEnemySeq = 1;
  private nextProjectileSeq = 1;
  private nextLootSeq = 1;
  private nextImpactSeq = 1;
  private normalLootDryStreak = 0;
  private tickCounter = 0;
  private lastFidgetWasScratch = false;
  private hitstopTimer = 0;
  private bufferedDodgeTimer = 0;
  private bufferedSkillSlot: HotbarSlotId | null = null;
  private bufferedSkillTimer = 0;
  private bufferedAimPoint: Vec2 | undefined = undefined;
  private pendingStationApproach: InteractiveStationKind | null = null;
  private pendingLootPickupId: string | null = null;
  private pendingLevelUpEvents: LevelUpVisualEvent[] = [];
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
      label: '🎲 Генератор Шмоток [F]',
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
      xp: 0,
      xpToNextLevel: computeXpForNextLevel(initialSheet.level),
      xpRatio: 0,
      ailments: createEmptyAilmentState(),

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
    const ok =
      this.worldMode === 'act1_prologue'
        ? await this.navMesh.buildFromRect(
            ACT1_BOUNDS.minX,
            ACT1_BOUNDS.maxX,
            ACT1_BOUNDS.minZ,
            ACT1_BOUNDS.maxZ,
            this.colliders,
            0.55
          )
        : this.worldMode === 'village_hub'
          ? await this.navMesh.buildFromRect(
              VILLAGE_HUB_BOUNDS.minX,
              VILLAGE_HUB_BOUNDS.maxX,
              VILLAGE_HUB_BOUNDS.minZ,
              VILLAGE_HUB_BOUNDS.maxZ,
              this.colliders,
              0.42
            )
          : await this.navMesh.buildFromArena(this.arenaRadius, this.colliders);
    this.logger.info('Navigation', 'NAVMESH_BUILD', ok ? 'Recast NavMesh built' : 'Recast NavMesh failed', {
      ok,
      mode: this.worldMode,
      colliders: this.colliders.length,
    });
    return ok;
  }

  /**
   * Starts a brand-new Level-1 Act 1 Prologue game:
   * - Clean 0-item, 0-skill, 0-gold start for the chosen hero (Leva Jr Monk).
   * - Scorched Glade with Collider Gate locked until Soldier's Sword pickup.
   * - Winding S-curve Ash Forest + Black Stream River (wooden bridge & rocky ford) + Circular Boss Arena!
   * - Separate Village Hub unlocked via the Northern Boss Arena Gate after defeating Brute!
   */
  public startAct1Prologue(
    appearanceId: CharacterAppearanceId = 'leva_junior',
    withIntroCamera = true
  ): void {
    this.worldMode = 'act1_prologue';
    this.closeAllStations();
    this.activeHubNpc = null;
    this.pendingHubNpcApproach = null;
    this.pendingLootPickupId = null;
    this.pendingStationApproach = null;
    this.enemies.length = 0;
    this.dummies.length = 0;
    this.clearInputBuffers();
    this.normalLootDryStreak = 0;
    this.projectiles.length = 0;
    this.playerProjectiles.length = 0;
    this.groundLoot.length = 0;
    this.activeTelegraphs.length = 0;

    this.inventory.resetForNewGamePrologue(appearanceId);
    this.lifeFlaskCharges = 0;
    this.manaFlaskCharges = 0;

    this.act1Layout = buildAct1StaticLayout(this.seed);
    this.villageHubLayout = buildVillageHubLayout(this.seed);
    this.vendorShop.regenerateAllStock(this.inventory.getLevel(), this.seed);
    this.colliders.length = 0;
    this.props.length = 0;
    this.destructibles.length = 0;
    for (const c of this.act1Layout.colliders) {
      this.colliders.push({ ...c });
    }
    for (const d of this.act1Layout.destructibles) {
      this.destructibles.push({
        id: d.id,
        kind: d.kind,
        x: d.x,
        z: d.z,
        rotY: d.rotY,
        radius: d.radius,
        broken: false,
      });
    }

    this.fogOfWar.reset();
    this.monologues.reset();
    this.acceptedQuests.clear();
    this.completedQuests.clear();

    this.prologueSwordPickedUp = false;
    this.prologueSwordHighlightTimer = 0;
    this.villageGateOpen = false;
    this.villageGateOpenAnim = 0;
    this.gateShudderTimer = 0;
    this.cameraShakeIntensity = 0;
    this.waypointActivated = false;

    this.introCameraActive = withIntroCamera;
    this.introCameraElapsed = 0;
    this.introSpawnVoiceFired = false;
    if (!withIntroCamera) {
      this.monologues.trigger(
        'TRIGGER_SPAWN',
        this.monologues.mapAppearanceToCharacterId(appearanceId)
      );
      this.introSpawnVoiceFired = true;
    }

    const p = this.player;
    p.appearanceId = appearanceId;
    p.isDead = false;
    p.deathTimer = 0;
    p.stunRemainingSec = 0;
    p.isDodging = false;
    p.isAttacking = false;
    p.isSprinting = false;
    p.position = { x: ACT1_RIFT_POS.x, z: ACT1_RIFT_POS.z };
    p.prevPosition = { x: ACT1_RIFT_POS.x, z: ACT1_RIFT_POS.z };
    p.velocity = { x: 0, z: 0 };
    p.facingAngle = Math.atan2(ACT1_SWORD_POS.x - ACT1_RIFT_POS.x, ACT1_SWORD_POS.z - ACT1_RIFT_POS.z);
    p.prevFacingAngle = p.facingAngle;
    p.xp = 0;
    p.xpRatio = 0;
    resetAilmentState(p.ailments);
    this.syncVitalsWithEquipment(true);
    this.fogOfWar.revealCircle(p.position.x, p.position.z, 18.5);

    // 1. Place the White Placeholder Sword beside the Fallen Soldier at the Glade Exit
    const swordInst = this.inventory.createInstance('rusty_prologue_sword');
    const swordDrop = this.spawnGroundDrop(ACT1_SWORD_POS.x, ACT1_SWORD_POS.z, {
      kind: 'equipment',
      item: swordInst,
    });
    swordDrop.x = ACT1_SWORD_POS.x;
    swordDrop.z = ACT1_SWORD_POS.z;
    swordDrop.y = 0;
    swordDrop.vx = 0;
    swordDrop.vy = 0;
    swordDrop.vz = 0;
    swordDrop.grounded = true;
    swordDrop.isPrologueSword = true;

    // 2. Place a Small Life Flask beside the roadside peasant corpse past the first zombie
    const trailFlask = this.inventory.createInstance('starter_life_flask');
    const flaskDrop = this.spawnGroundDrop(4.5, 43.2, {
      kind: 'equipment',
      item: trailFlask,
    });
    flaskDrop.x = 4.5;
    flaskDrop.z = 43.2;
    flaskDrop.y = 0;
    flaskDrop.vx = 0;
    flaskDrop.vy = 0;
    flaskDrop.vz = 0;
    flaskDrop.grounded = true;

    // 3. Stage 2: Single Weakened Tutorial Night Zombie right past the glade exit
    const firstZombie = this.spawnZombieBasic(ACT1_FIRST_ZOMBIE_POS.x, ACT1_FIRST_ZOMBIE_POS.z, {
      isTutorialWeakened: true,
      aggroRange: 9.5,
      leashRange: 20.0,
    });
    firstZombie.facingAngle = Math.atan2(
      ACT1_PROLOGUE_GATE_POS.x - ACT1_FIRST_ZOMBIE_POS.x,
      ACT1_PROLOGUE_GATE_POS.z - ACT1_FIRST_ZOMBIE_POS.z
    );

    // 4. Stage 3: Universal Spawn Zones across the winding forest bends, ruins & graveyard (all Level 1!)
    const spawnInstructions = buildSpawnInstructionsFromZones(ACT1_SPAWN_ZONES, this.combatRng);
    for (const inst of spawnInstructions) {
      this.spawnZombieBasic(inst.x, inst.z, {
        rarity: inst.rarity,
        aggroRange: inst.aggroRange,
        leashRange: inst.leashRange,
        homeX: inst.homeX,
        homeZ: inst.homeZ,
      });
    }

    // 5. Stage 4: Enclosed Circular Forest Boss Arena Mini-Boss «Громила-таран» bashing the Northern Gate!
    this.spawnZombieBrute(ACT1_BRUTE_SPAWN_POS.x, ACT1_BRUTE_SPAWN_POS.z, true);
  }

  /**
   * Transitions the hero into the separate, independent peaceful Village Hub («Лагерь у частокола»).
   */
  public enterVillageHub(fromPrologueGate = true): void {
    this.worldMode = 'village_hub';
    this.closeAllStations();
    this.activeHubNpc = null;
    this.pendingHubNpcApproach = null;
    this.pendingLootPickupId = null;
    this.pendingStationApproach = null;
    this.enemies.length = 0;
    this.dummies.length = 0;
    this.clearInputBuffers();
    this.normalLootDryStreak = 0;
    this.projectiles.length = 0;
    this.playerProjectiles.length = 0;
    this.groundLoot.length = 0;
    this.activeTelegraphs.length = 0;
    this.introCameraActive = false;

    if (!this.villageHubLayout) {
      this.villageHubLayout = buildVillageHubLayout(this.seed);
    }
    this.colliders.length = 0;
    for (const c of this.villageHubLayout.colliders) {
      this.colliders.push({ ...c });
    }

    // Reposition Stash Chest into the Village Hub beside the Bonfire
    this.chest.x = VILLAGE_HUB_STASH_POS.x;
    this.chest.z = VILLAGE_HUB_STASH_POS.z;
    this.chest.rotationY = 0.55;
    this.chest.isOpen = false;
    this.chest.openAnim = 0;

    // Ensure PoE 2 vendor stock matches current hero level
    this.vendorShop.ensureStockForHeroLevel(this.inventory.getLevel(), this.seed);

    const p = this.player;
    const spawnPos = fromPrologueGate
      ? { x: VILLAGE_HUB_ARRIVAL_POS.x, z: VILLAGE_HUB_ARRIVAL_POS.z }
      : { x: VILLAGE_HUB_WAYPOINT_POS.x, z: VILLAGE_HUB_WAYPOINT_POS.z + 2.4 };
    p.position = { ...spawnPos };
    p.prevPosition = { ...spawnPos };
    p.velocity = { x: 0, z: 0 };
    p.facingAngle = Math.PI;
    p.prevFacingAngle = Math.PI;
    p.isDodging = false;
    p.isAttacking = false;
    p.isSprinting = false;
    p.stunRemainingSec = 0;
    resetAilmentState(p.ailments);

    this.activateVillageWaypoint();
    this.logger.info('World', 'ENTER_VILLAGE_HUB', 'Hero transitioned to independent Village Hub', {
      fromPrologueGate,
      level: this.inventory.getLevel(),
    });
  }

  /**
   * Transitions the hero back out of the Village Hub into the Act 1 Winding Ash Forest!
   * Preserves unlocked gates and does NOT respawn the defeated Boss.
   */
  public returnToAct1FromHub(): void {
    this.worldMode = 'act1_prologue';
    this.clearInputBuffers();
    this.closeAllStations();
    this.activeHubNpc = null;
    this.pendingHubNpcApproach = null;
    this.pendingLootPickupId = null;
    this.pendingStationApproach = null;
    this.enemies.length = 0;
    this.dummies.length = 0;
    this.clearInputBuffers();
    this.normalLootDryStreak = 0;
    this.projectiles.length = 0;
    this.playerProjectiles.length = 0;
    this.groundLoot.length = 0;
    this.activeTelegraphs.length = 0;
    this.introCameraActive = false;

    if (!this.act1Layout) {
      this.act1Layout = buildAct1StaticLayout(this.seed);
    }
    this.colliders.length = 0;
    for (const c of this.act1Layout.colliders) {
      if (this.prologueSwordPickedUp && c.id === PROLOGUE_SWORD_GATE_ID) continue;
      if (this.villageGateOpen && c.id === VILLAGE_MAIN_GATE_ID) continue;
      this.colliders.push({ ...c });
    }

    // Repopulate forest roaming packs for exploration & farming (Brute stays dead if gate already opened!)
    const spawnInstructions = buildSpawnInstructionsFromZones(ACT1_SPAWN_ZONES, this.combatRng);
    for (const inst of spawnInstructions) {
      this.spawnZombieBasic(inst.x, inst.z, {
        rarity: inst.rarity,
        aggroRange: inst.aggroRange,
        leashRange: inst.leashRange,
        homeX: inst.homeX,
        homeZ: inst.homeZ,
      });
    }
    if (!this.villageGateOpen) {
      this.spawnZombieBrute(ACT1_BRUTE_SPAWN_POS.x, ACT1_BRUTE_SPAWN_POS.z, true);
    }

    const p = this.player;
    const arrive = this.villageGateOpen
      ? { x: ACT1_BOSS_ARENA_CENTER.x, z: -71.5 }
      : { x: ACT1_RIFT_POS.x, z: ACT1_RIFT_POS.z };
    p.position = { ...arrive };
    p.prevPosition = { ...arrive };
    p.velocity = { x: 0, z: 0 };
    p.facingAngle = 0; // Facing south into the forest
    p.prevFacingAngle = 0;
    p.isDodging = false;
    p.isAttacking = false;
    p.isSprinting = false;
    this.fogOfWar.revealCircle(p.position.x, p.position.z, 19.5);
    this.logger.info('World', 'RETURN_ACT1_FOREST', 'Hero returned to Ash Forest from Village Hub');
  }

  public isInputLockedByIntro(): boolean {
    return this.worldMode === 'act1_prologue' && this.introCameraActive;
  }

  public unlockPrologueSwordGate(): void {
    this.prologueSwordPickedUp = true;
    const idx = this.colliders.findIndex((c) => c.id === PROLOGUE_SWORD_GATE_ID);
    if (idx >= 0) this.colliders.splice(idx, 1);
    this.monologues.trigger(
      'TRIGGER_SWORD_PICKUP',
      this.monologues.mapAppearanceToCharacterId(this.player.appearanceId)
    );
  }

  public unlockVillageMainGate(): void {
    this.villageGateOpen = true;
    const idx = this.colliders.findIndex((c) => c.id === VILLAGE_MAIN_GATE_ID);
    if (idx >= 0) this.colliders.splice(idx, 1);
  }

  public activateVillageWaypoint(): boolean {
    const wasActive = this.waypointActivated;
    this.waypointActivated = true;
    this.syncVitalsWithEquipment(true);
    this.refillAllFlasksToMax();
    if (!wasActive) {
      this.monologues.trigger(
        'TRIGGER_VILLAGE_ENTER',
        this.monologues.mapAppearanceToCharacterId(this.player.appearanceId)
      );
    }
    return !wasActive;
  }

  public requestInteractHubNpc(npcId: HubNpcId): 'opened' | 'closed' | 'approaching' {
    if (this.worldMode !== 'village_hub') return 'closed';
    if (this.activeHubNpc === npcId) {
      this.activeHubNpc = null;
      this.pendingHubNpcApproach = null;
      return 'closed';
    }
    this.vendorShop.ensureStockForHeroLevel(this.inventory.getLevel(), this.seed);
    const npc = HUB_NPC_DEFINITIONS[npcId];
    const dist = Math.hypot(npc.x - this.player.position.x, npc.z - this.player.position.z);
    if (dist <= 3.6) {
      this.activeHubNpc = npcId;
      this.pendingHubNpcApproach = null;
      return 'opened';
    }
    this.pendingHubNpcApproach = npcId;
    return 'approaching';
  }

  public closeHubNpcModal(): boolean {
    if (this.activeHubNpc || this.pendingHubNpcApproach) {
      this.activeHubNpc = null;
      this.pendingHubNpcApproach = null;
      return true;
    }
    return false;
  }

  public interactAct1Nearest(): {
    action: 'loot' | 'waypoint' | 'npc' | 'stash' | 'enter_hub' | 'enter_act1' | 'none';
    npcId?: HubNpcId;
  } {
    if (this.activeHubNpc) {
      this.activeHubNpc = null;
      this.pendingHubNpcApproach = null;
      return { action: 'npc' };
    }
    if (this.chest.isOpen) {
      this.chest.isOpen = false;
      return { action: 'stash' };
    }

    const px = this.player.position.x;
    const pz = this.player.position.z;

    if (this.worldMode === 'act1_prologue') {
      // 1. Nearby ground loot (e.g. Prologue Sword)
      let bestLoot: GroundLootDrop | null = null;
      let bestLootDist = 3.2;
      for (const d of this.groundLoot) {
        const dist = Math.hypot(d.x - px, d.z - pz);
        if (dist < bestLootDist) {
          bestLootDist = dist;
          bestLoot = d;
        }
      }
      if (bestLoot) {
        this.requestPickupGroundLoot(bestLoot.id);
        return { action: 'loot' };
      }

      // 2. Northern Boss-Arena Gate Portal into the separate Village Hub!
      if (
        this.villageGateOpen &&
        Math.hypot(ACT1_HUB_PORTAL_POS.x - px, ACT1_HUB_PORTAL_POS.z - pz) <= 4.4
      ) {
        this.enterVillageHub(true);
        return { action: 'enter_hub' };
      }
      return { action: 'none' };
    }

    if (this.worldMode === 'village_hub') {
      // 1. South Gate back to Ash Forest
      if (Math.hypot(VILLAGE_HUB_EXIT_POS.x - px, VILLAGE_HUB_EXIT_POS.z - pz) <= 4.0) {
        this.returnToAct1FromHub();
        return { action: 'enter_act1' };
      }

      // 2. Player Stash Chest
      if (Math.hypot(VILLAGE_HUB_STASH_POS.x - px, VILLAGE_HUB_STASH_POS.z - pz) <= 3.1) {
        this.openStationImmediate('chest');
        return { action: 'stash' };
      }

      // 3. Village Waypoint Obelisk
      if (Math.hypot(VILLAGE_HUB_WAYPOINT_POS.x - px, VILLAGE_HUB_WAYPOINT_POS.z - pz) <= 3.6) {
        this.activateVillageWaypoint();
        return { action: 'waypoint' };
      }

      // 4. Nearest Hub NPC
      let bestNpc: HubNpcId | null = null;
      let bestNpcDist = 6.5;
      for (const npc of ALL_HUB_NPCS) {
        const d = Math.hypot(npc.x - px, npc.z - pz);
        if (d < bestNpcDist) {
          bestNpcDist = d;
          bestNpc = npc.id;
        }
      }
      if (bestNpc) {
        this.requestInteractHubNpc(bestNpc);
        return { action: 'npc', npcId: bestNpc };
      }
    }

    return { action: 'none' };
  }

  public acceptStarterQuest(questId: StarterQuestId): boolean {
    if (!STARTER_QUESTS[questId] || this.acceptedQuests.has(questId)) return false;
    this.acceptedQuests.add(questId);
    this.inventory.bumpVersion();
    return true;
  }

  /**
   * PoE 2 Spatial-Grid Purchase from Blacksmith (3 tabs) or Herbalist (2 tabs).
   */
  public buyVendorGridItem(
    npcId: 'blacksmith' | 'herbalist',
    tabIndex: number,
    instanceId: string
  ): { ok: boolean; message: string; item?: ItemInstance } {
    const grid = this.vendorShop.getTabGrid(npcId, tabIndex);
    const pl = grid.getPlacement(instanceId);
    if (!pl) return { ok: false, message: 'Товар уже куплен или недоступен' };

    const price = this.vendorShop.getItemPrice(instanceId);
    if (this.inventory.getGold() < price) {
      return { ok: false, message: `Недостаточно золота: нужно ${price}` };
    }

    // Check if gem or regular equipment fits in player's bag (or auto-equips empty flask slot)
    const item = pl.item;
    if (
      (item.def.slot === 'flaskLife' || item.def.slot === 'flaskMana') &&
      !this.inventory.getEquipped(item.def.slot)
    ) {
      this.vendorShop.removePurchasedItem(npcId, tabIndex, instanceId);
      this.inventory.spendGold(price);
      this.inventory.equipItemInstance(item, item.def.slot);
      this.refillAllFlasksToMax();
      this.inventory.bumpVersion();
      return { ok: true, message: `Куплено и экипировано: ${item.def.name}`, item };
    }

    if (!this.inventory.bag.findFirstFreeSlot(item.def.gridWidth, item.def.gridHeight)) {
      return { ok: false, message: 'В рюкзаке нет свободного места' };
    }

    const removed = this.vendorShop.removePurchasedItem(npcId, tabIndex, instanceId);
    if (!removed) return { ok: false, message: 'Товар недоступен' };

    this.inventory.spendGold(removed.priceGold);
    this.inventory.bag.putFirstFree(removed.item);
    this.inventory.bumpVersion();
    return { ok: true, message: `Куплено: ${removed.item.def.name}`, item: removed.item };
  }

  /**
   * Gambler Voron Pure Casino Roll: pays gold for a chosen equipment slot,
   * rolls random Magic / Rare / Jackpot item directly into player backpack!
   */
  public buyGamblerCasinoSlot(slotId: string): {
    ok: boolean;
    message: string;
    item?: ItemInstance;
    jackpot?: boolean;
  } {
    const rolled = this.vendorShop.rollGamblerCasinoItem(
      slotId,
      this.inventory.getLevel(),
      this.combatRng
    );
    if (!rolled.ok || !rolled.item || rolled.costGold === undefined) {
      return { ok: false, message: rolled.error ?? 'Неизвестный тип предмета' };
    }
    if (this.inventory.getGold() < rolled.costGold) {
      return { ok: false, message: `Недостаточно золота: нужно ${rolled.costGold}` };
    }
    if (!this.inventory.bag.putFirstFree(rolled.item)) {
      return { ok: false, message: 'В рюкзаке нет свободного места' };
    }

    this.inventory.spendGold(rolled.costGold);
    if (this.acceptedQuests.has('quest_beyond_edge') && !this.completedQuests.has('quest_beyond_edge')) {
      this.completedQuests.add('quest_beyond_edge');
      this.inventory.addGold(STARTER_QUESTS.quest_beyond_edge.rewardGold);
    }
    this.inventory.bumpVersion();

    const rarityLabel = rolled.jackpot
      ? 'ДЖЕКПОТ! Редкий (+2 iLvl)'
      : rolled.item.def.rarity === 'rare'
        ? 'Редкий'
        : 'Магический';
    return {
      ok: true,
      message: `${rarityLabel}: ${rolled.item.def.name}`,
      item: rolled.item,
      jackpot: rolled.jackpot,
    };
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

  public syncVitalsWithEquipment(restoreFull = false): void {
    const sheet = this.computeLiveSheet();
    const hpPct = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
    const mpPct = this.player.maxMana > 0 ? this.player.mana / this.player.maxMana : 1;
    this.player.level = sheet.level;
    this.player.maxHp = sheet.maxHp;
    this.player.maxMana = sheet.maxMana;
    this.player.maxEnergyShield = sheet.maxEnergyShield;
    this.player.maxQiCharges = sheet.skillMods.maxQiCharges;
    this.player.qiCharges = clamp(this.player.qiCharges, 0, this.player.maxQiCharges);
    if (restoreFull) {
      this.player.hp = sheet.maxHp;
      this.player.mana = sheet.maxMana;
      this.player.energyShield = sheet.maxEnergyShield;
      this.player.stamina = this.player.maxStamina;
      this.player.dodgeCharges = this.dodgeProfile.maxCharges;
    } else {
      this.player.hp = clamp(this.player.hp > 0 ? sheet.maxHp * hpPct : sheet.maxHp, 1, sheet.maxHp);
      this.player.mana = clamp(sheet.maxMana * mpPct, 0, sheet.maxMana);
      this.player.energyShield = clamp(sheet.maxEnergyShield, 0, sheet.maxEnergyShield);
    }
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

  private rollEnemyMods(rarity: EnemyRarity): EnemyModId[] {
    if (rarity === 'normal') return [];
    const count = rarity === 'magic' ? 1 : rarity === 'rare' ? 2 : 3;
    const pool = [...ALL_ENEMY_MOD_IDS];
    const picked: EnemyModId[] = [];
    for (let i = 0; i < count && pool.length > 0; i++) {
      const idx = Math.floor(this.combatRng.range(0, pool.length));
      picked.push(pool.splice(idx, 1)[0]!);
    }
    return picked;
  }

  private applyRarityAndModsToEnemy(enemy: EnemySimState): void {
    const { rarity, mods } = enemy;
    if (rarity === 'magic') {
      enemy.maxHp = Math.round(enemy.maxHp * 1.8);
      enemy.hp = enemy.maxHp;
      enemy.damage = Math.round(enemy.damage * 1.22);
      enemy.scale = 1.16;
      enemy.radius = Number((enemy.radius * 1.12).toFixed(2));
      const firstMod = mods[0];
      const prefix = firstMod ? ENEMY_MOD_META[firstMod].prefixRu : 'Элитный';
      enemy.name = `${prefix} ${enemy.name}`;
      enemy.subtitle = `Магический • ${mods.map((m) => ENEMY_MOD_META[m].labelRu).join(', ')}`;
    } else if (rarity === 'rare') {
      enemy.maxHp = Math.round(enemy.maxHp * 3.1);
      enemy.hp = enemy.maxHp;
      enemy.damage = Math.round(enemy.damage * 1.45);
      enemy.scale = 1.32;
      enemy.radius = Number((enemy.radius * 1.22).toFixed(2));
      const n1 = RARE_NAME_FIRST[Math.floor(this.combatRng.range(0, RARE_NAME_FIRST.length))]!;
      const n2 = RARE_NAME_SECOND[Math.floor(this.combatRng.range(0, RARE_NAME_SECOND.length))]!;
      enemy.name = `${n1} ${n2}`;
      enemy.subtitle = `Редкий • ${mods.map((m) => ENEMY_MOD_META[m].labelRu).join(' • ')}`;
    } else if (rarity === 'boss') {
      enemy.maxHp = Math.round(enemy.maxHp * 7.5);
      enemy.hp = enemy.maxHp;
      enemy.damage = Math.round(enemy.damage * 1.85);
      enemy.scale = 1.55;
      enemy.radius = Number((enemy.radius * 1.38).toFixed(2));
      enemy.subtitle = `Босс • ${mods.map((m) => ENEMY_MOD_META[m].labelRu).join(' • ')}`;
    }

    for (const mod of mods) {
      if (mod === 'hasted') {
        enemy.moveSpeed *= 1.26;
        enemy.windupDuration *= 0.82;
        enemy.attackDuration *= 0.84;
      } else if (mod === 'armored') {
        enemy.armor = Math.round(enemy.armor * 2.1 + 45);
        enemy.maxHp = Math.round(enemy.maxHp * 1.2);
        enemy.hp = enemy.maxHp;
      } else if (mod === 'fiery') {
        enemy.resistances.fire = 40;
      } else if (mod === 'frostbound') {
        enemy.resistances.cold = 40;
      } else if (mod === 'stormcharged') {
        enemy.resistances.lightning = 40;
      }
    }
  }

  public spawnGoblin(
    level = this.inventory.getLevel(),
    rarity: EnemyRarity = 'normal'
  ): EnemySimState {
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
      rarity,
      mods: this.rollEnemyMods(rarity),
      scale: 1.0,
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
      resistances: { fire: 0, cold: 0, lightning: 0, chaos: 0, holy: 0 },
      ailments: createEmptyAilmentState(),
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
    this.applyRarityAndModsToEnemy(goblin);
    this.enemies.push(goblin);
    return goblin;
  }

  public spawnGoblinPack(count = 3, level = this.inventory.getLevel()): EnemySimState[] {
    const list: EnemySimState[] = [];
    for (let i = 0; i < count; i++) {
      const rarity: EnemyRarity = i === 0 && count >= 3 && this.combatRng.chance(0.25) ? 'magic' : 'normal';
      list.push(this.spawnGoblin(level, rarity));
    }
    return list;
  }

  public spawnSkeletonArcher(
    level = this.inventory.getLevel(),
    rarity: EnemyRarity = 'normal'
  ): EnemySimState {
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
      rarity,
      mods: this.rollEnemyMods(rarity),
      scale: 1.0,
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
      resistances: { fire: 0, cold: 0, lightning: 0, chaos: 15, holy: 0 },
      ailments: createEmptyAilmentState(),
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
    this.applyRarityAndModsToEnemy(archer);
    this.enemies.push(archer);
    return archer;
  }

  public spawnSkeletonArcherPack(count = 3, level = this.inventory.getLevel()): EnemySimState[] {
    const list: EnemySimState[] = [];
    for (let i = 0; i < count; i++) {
      const rarity: EnemyRarity = i === 0 && count >= 3 && this.combatRng.chance(0.25) ? 'magic' : 'normal';
      list.push(this.spawnSkeletonArcher(level, rarity));
    }
    return list;
  }

  public spawnEliteEnemy(
    kind: EnemyKind,
    level = this.inventory.getLevel(),
    rarity: 'magic' | 'rare' = 'rare'
  ): EnemySimState {
    return kind === 'skeleton_archer'
      ? this.spawnSkeletonArcher(level, rarity)
      : this.spawnGoblin(level, rarity);
  }

  public spawnMixedSquad(level = this.inventory.getLevel()): EnemySimState[] {
    return [
      this.spawnGoblin(level, 'magic'),
      this.spawnGoblin(level, 'normal'),
      this.spawnSkeletonArcher(level, 'normal'),
      this.spawnSkeletonArcher(level, 'normal'),
    ];
  }

  public spawnZombieBasic(
    x: number,
    z: number,
    opts?: {
      rarity?: EnemyRarity;
      isTutorialWeakened?: boolean;
      aggroRange?: number;
      leashRange?: number;
      homeX?: number;
      homeZ?: number;
    }
  ): EnemySimState {
    const seq = this.nextEnemySeq++;
    const rarity = opts?.rarity ?? 'normal';
    const isTut = Boolean(opts?.isTutorialWeakened);
    const maxHp = isTut ? 26 : 46;
    const baseDmg = isTut ? 4 : 6;

    const zombie: EnemySimState = {
      id: `zombie_${seq}`,
      kind: 'zombie_basic',
      rarity,
      mods: this.rollEnemyMods(rarity),
      scale: 1.0,
      name: 'Бродячий мертвец',
      subtitle: 'Нежить Разлома • Ур. 1',
      level: 1,
      x,
      z,
      prevX: x,
      prevZ: z,
      vx: 0,
      vz: 0,
      facingAngle: this.combatRng.range(-Math.PI, Math.PI),
      radius: 0.45,
      hp: maxHp,
      maxHp,
      armor: 10,
      resistances: { fire: 0, cold: 10, lightning: 0, chaos: 20, holy: -10 },
      ailments: createEmptyAilmentState(),
      damage: baseDmg,
      attackRange: 1.58,
      aggroRange: opts?.aggroRange ?? 10.0,
      moveSpeed: isTut ? 2.25 : 2.55,
      aiState: 'idle',
      stateTimer: 0,
      // Spec 5.1: Wind-up 0.6s -> Hit 0.1s -> Recovery 0.7s
      windupDuration: 0.6,
      attackDuration: 0.1,
      recoveryDuration: 0.7,
      attackImpactApplied: false,
      attackCooldown: 0.4,
      gaitPhase: this.combatRng.range(0, Math.PI * 2),
      hitFlash: 0,
      deathTimer: 0,
      deathImpactAngle: 0,
      deathImpulse: 3.6,
      attackVariant: 0,
      hasTargetFocus: false,
      lookTargetX: x,
      lookTargetZ: z + 2,
      navRepathTimer: 0,
      navTargetX: x,
      navTargetZ: z,
      hasNavWaypoint: false,
      homeX: opts?.homeX ?? x,
      homeZ: opts?.homeZ ?? z,
      leashRange: opts?.leashRange ?? 25.0,
      returningHome: false,
    };
    if (rarity !== 'normal') {
      this.applyRarityAndModsToEnemy(zombie);
    }
    this.enemies.push(zombie);
    return zombie;
  }

  public spawnZombieBrute(x: number, z: number, preAggroGateBash = true): EnemySimState {
    const seq = this.nextEnemySeq++;
    const maxHp = 340;
    const brute: EnemySimState = {
      id: `zombie_brute_${seq}`,
      kind: 'zombie_brute',
      rarity: 'boss',
      mods: [],
      scale: 1.0,
      name: 'Громила-таран',
      subtitle: 'Мини-босс у ворот • Ур. 1',
      level: 1,
      x,
      z,
      prevX: x,
      prevZ: z,
      vx: 0,
      vz: 0,
      // Facing -Z (Math.PI) = standing with back to player, slamming the closed Village Gate!
      facingAngle: Math.PI,
      radius: 0.92,
      hp: maxHp,
      maxHp,
      armor: 22,
      resistances: { fire: 0, cold: 10, lightning: 0, chaos: 25, holy: -10 },
      ailments: createEmptyAilmentState(),
      damage: 11,
      attackRange: 2.85,
      aggroRange: 15.0,
      moveSpeed: 2.45,
      aiState: 'idle',
      stateTimer: 0,
      windupDuration: 0.65,
      attackDuration: 0.15,
      recoveryDuration: 0.6,
      attackImpactApplied: false,
      attackCooldown: 0.45,
      gaitPhase: 0,
      hitFlash: 0,
      deathTimer: 0,
      deathImpactAngle: 0,
      deathImpulse: 4.5,
      attackVariant: 0,
      hasTargetFocus: false,
      lookTargetX: x,
      lookTargetZ: z - 3,
      navRepathTimer: 0,
      navTargetX: x,
      navTargetZ: z,
      hasNavWaypoint: false,
      homeX: x,
      homeZ: z,
      leashRange: 28.0,
      returningHome: false,
      brutePreAggroGateBash: preAggroGateBash,
      bruteGateBashPhase: 0,
      bruteAttackKind: 'club_swing',
      bruteComboCounter: 0,
    };
    this.enemies.push(brute);
    return brute;
  }

  // =========================================================================
  // LIVE XP -> LEVEL-UP PROGRESSION
  // =========================================================================

  public awardXp(amount: number, feedback?: WorldStepFeedback): number {
    const p = this.player;
    if (amount <= 0 || p.level >= 100) return 0;

    p.xp += Math.round(amount);
    let levelsGained = 0;

    while (p.level < 100 && p.xp >= p.xpToNextLevel) {
      p.xp -= p.xpToNextLevel;
      this.inventory.addLevels(1);
      p.level = this.inventory.getLevel();
      p.xpToNextLevel = computeXpForNextLevel(p.level);
      this.syncVitalsWithEquipment();
      p.hp = p.maxHp;
      p.mana = p.maxMana;
      p.energyShield = p.maxEnergyShield;
      levelsGained++;

      const evt: LevelUpVisualEvent = {
        newLevel: p.level,
        x: p.position.x,
        z: p.position.z,
      };
      if (feedback) {
        feedback.levelUps.push(evt);
      } else {
        this.pendingLevelUpEvents.push(evt);
      }
      this.logger.info('Progression', 'PLAYER_LEVEL_UP', `Hero reached Level ${p.level}`, {
        level: p.level,
      });
    }

    if (levelsGained > 0) {
      this.vendorShop.ensureStockForHeroLevel(p.level, this.seed);
    }

    p.xpRatio = p.level >= 100 ? 1 : clamp(p.xp / Math.max(1, p.xpToNextLevel), 0, 1);
    return levelsGained;
  }

  public grantSandboxLevelUp(): void {
    const needed = Math.max(1, this.player.xpToNextLevel - this.player.xp);
    this.awardXp(needed);
  }

  public setPlayerXpDirect(xp: number): void {
    const p = this.player;
    p.level = this.inventory.getLevel();
    p.xpToNextLevel = computeXpForNextLevel(p.level);
    p.xp = clamp(Math.floor(xp), 0, Math.max(0, p.xpToNextLevel - 1));
    p.xpRatio = p.level >= 100 ? 1 : clamp(p.xp / Math.max(1, p.xpToNextLevel), 0, 1);
  }

  public getFlaskChargesRaw(): { life: number; mana: number } {
    return { life: this.lifeFlaskCharges, mana: this.manaFlaskCharges };
  }

  public setFlaskChargesDirect(life: number, mana: number): void {
    const lifeMax = this.inventory.getEquipped('flaskLife')?.def.flask?.maxCharges ?? 4;
    const manaMax = this.inventory.getEquipped('flaskMana')?.def.flask?.maxCharges ?? 4;
    this.lifeFlaskCharges = clamp(Math.floor(life), 0, lifeMax);
    this.manaFlaskCharges = clamp(Math.floor(mana), 0, manaMax);
    this.lifeFlaskActiveTimer = 0;
    this.manaFlaskActiveTimer = 0;
  }

  // =========================================================================
  // GROUND LOOT SYSTEM (Distinct 3D Models + Parabolic Bounce + Click Pickup)
  // =========================================================================

  private static readonly LOOT_PRESET_POOL: readonly string[] = [
    'main_sword',
    'main_mace',
    'main_greathammer',
    'main_dagger',
    'main_staff',
    'main_bow',
    'main_wand',
    'main_mage_staff',
    'off_shield',
    'off_focus',
    'off_quiver',
    'helm',
    'chest',
    'gloves',
    'boots',
    'belt',
    'amulet',
    'ring1',
    'cosmeticCloak',
    'flaskLife',
    'flaskMana',
  ];

  private static readonly LOOT_ARMOR_ARCHETYPES: readonly ArmorBaseArchetypeId[] = [
    'str_armor',
    'dex_evasion',
    'int_es',
    'str_dex_hybrid',
    'dex_int_monk',
    'str_int_hybrid',
  ];

  private spawnGroundDrop(
    originX: number,
    originZ: number,
    payload:
      | { kind: 'equipment'; item: ItemInstance }
      | { kind: 'gold_coins'; amount: number }
      | { kind: 'uncut_skill_gem' }
      | { kind: 'skill_level_gem'; gemLevel: number }
      | { kind: 'uncut_support_gem' }
      | { kind: 'jeweller_orb_lesser' }
      | { kind: 'jeweller_orb_greater' }
      | { kind: 'jeweller_orb_perfect' },
    feedback?: WorldStepFeedback
  ): GroundLootDrop {
    const angle = this.combatRng.range(0, Math.PI * 2);
    const hSpeed = this.combatRng.range(1.4, 3.1);
    const id = `loot_${this.nextLootSeq++}`;

    let label = '';
    let rarity: ItemRarity = 'normal';
    let accentHex = '#e2e8f0';
    let visualModelKey: GroundLootVisualKey = 'sword';
    let tier: 1 | 2 | 3 | 4 | 5 = 5;

    if (payload.kind === 'equipment') {
      const def = payload.item.def;
      label = def.name;
      rarity = def.rarity;
      accentHex =
        rarity === 'rare'
          ? '#fbbf24'
          : rarity === 'magic'
            ? '#60a5fa'
            : rarity === 'unique'
              ? '#fb923c'
              : '#e2e8f0';
      visualModelKey = resolveGroundLootVisualKey(def);
      tier = def.weaponTier ?? def.offHandTier ?? def.armorTier ?? def.flask?.tier ?? 5;
    } else if (payload.kind === 'gold_coins') {
      label = `${payload.amount} золота`;
      rarity = 'rare';
      accentHex = '#fbbf24';
      visualModelKey = 'gold_coins';
      tier = payload.amount >= 30 ? 2 : 5;
    } else if (payload.kind === 'uncut_skill_gem') {
      label = 'Неогранённый камень умения';
      rarity = 'unique';
      accentHex = '#2dd4bf';
      visualModelKey = 'uncut_skill_gem';
      tier = 2;
    } else if (payload.kind === 'uncut_support_gem') {
      label = 'Неогранённый камень поддержки';
      rarity = 'magic';
      accentHex = '#38bdf8';
      visualModelKey = 'uncut_support_gem';
      tier = 2;
    } else if (payload.kind === 'jeweller_orb_lesser') {
      label = 'Малая сфера ювелира';
      rarity = 'magic';
      accentHex = '#63b3ed';
      visualModelKey = 'jeweller_orb_lesser';
      tier = 3;
    } else if (payload.kind === 'jeweller_orb_greater') {
      label = 'Большая сфера ювелира';
      rarity = 'rare';
      accentHex = '#c084fc';
      visualModelKey = 'jeweller_orb_greater';
      tier = 2;
    } else if (payload.kind === 'jeweller_orb_perfect') {
      label = 'Совершенная сфера ювелира';
      rarity = 'unique';
      accentHex = '#f6ad55';
      visualModelKey = 'jeweller_orb_perfect';
      tier = 1;
    } else {
      label = `Камень уровня умения • Ур. ${payload.gemLevel}`;
      rarity = 'rare';
      accentHex = '#c084fc';
      visualModelKey = 'skill_level_gem';
      tier = 2;
    }

    const drop: GroundLootDrop = {
      id,
      kind: payload.kind,
      label,
      rarity,
      accentHex,
      item: payload.kind === 'equipment' ? payload.item : undefined,
      gemLevel: payload.kind === 'skill_level_gem' ? payload.gemLevel : undefined,
      goldAmount: payload.kind === 'gold_coins' ? payload.amount : undefined,
      visualModelKey,
      tier,
      x: originX,
      y: 0.42,
      z: originZ,
      vx: Math.cos(angle) * hSpeed,
      vy: this.combatRng.range(4.2, 5.8),
      vz: Math.sin(angle) * hSpeed,
      rotY: this.combatRng.range(0, Math.PI * 2),
      spinY: this.combatRng.range(-5.5, 5.5),
      grounded: false,
      bounceCount: 0,
      ageSec: 0,
    };

    this.groundLoot.push(drop);
    // Keep arena tidy if > 60 drops without ever evicting the Prologue Soldier Sword!
    if (this.groundLoot.length > 60) {
      const evictIdx = this.groundLoot.findIndex((d) => !d.isPrologueSword);
      if (evictIdx >= 0) this.groundLoot.splice(evictIdx, 1);
    }
    if (feedback) {
      feedback.lootSpawned.push(drop);
    }
    return drop;
  }

  private createDroppedEquipment(itemLevel: number, rarity: ItemRarity, preset?: string): ItemInstance {
    const chosenPreset =
      preset ??
      PolygonWorld.LOOT_PRESET_POOL[
        Math.floor(this.combatRng.range(0, PolygonWorld.LOOT_PRESET_POOL.length))
      ]!;
    const arch =
      PolygonWorld.LOOT_ARMOR_ARCHETYPES[
        Math.floor(this.combatRng.range(0, PolygonWorld.LOOT_ARMOR_ARCHETYPES.length))
      ]!;
    const seq = this.nextLootSeq++;
    const defId = `drop_${chosenPreset}_${seq}`;
    const { def, craftMeta } = generateProceduralItem(
      defId,
      chosenPreset,
      clamp(itemLevel, 1, 80),
      rarity,
      this.combatRng,
      arch
    );
    return {
      instanceId: `item_drop_${seq}`,
      defId,
      def,
      craftMeta,
    };
  }

  public spawnLootForEnemy(enemy: EnemySimState, feedback?: WorldStepFeedback): GroundLootDrop[] {
    const spawned: GroundLootDrop[] = [];
    const isAct1 = this.worldMode === 'act1_prologue';
    const ilvlBonus = isAct1
      ? 0
      : enemy.rarity === 'magic'
        ? 1
        : enemy.rarity === 'rare' || enemy.rarity === 'boss'
          ? 2
          : 0;
    const dropIlvl = isAct1 ? 1 : clamp(enemy.level + ilvlBonus, 1, 80);

    const plan = rollEnemyDropPlan({
      worldMode: this.worldMode,
      enemyRarity: enemy.rarity,
      enemyKind: enemy.kind,
      enemyLevel: enemy.level,
      normalDryStreak: this.normalLootDryStreak,
      rng: this.combatRng,
    });
    this.normalLootDryStreak = plan.nextNormalDryStreak;

    for (const rar of plan.equipRarities) {
      spawned.push(
        this.spawnGroundDrop(
          enemy.x,
          enemy.z,
          { kind: 'equipment', item: this.createDroppedEquipment(dropIlvl, rar) },
          feedback
        )
      );
    }

    if (plan.skillGemKind === 'uncut_skill_gem') {
      spawned.push(this.spawnGroundDrop(enemy.x, enemy.z, { kind: 'uncut_skill_gem' }, feedback));
    } else if (plan.skillGemKind === 'skill_level_gem') {
      const gemLvl = computeDroppedSkillGemLevel(enemy.level, plan.skillGemLevelBonus);
      spawned.push(
        this.spawnGroundDrop(enemy.x, enemy.z, { kind: 'skill_level_gem', gemLevel: gemLvl }, feedback)
      );
    }

    if (plan.dropSupportGem) {
      spawned.push(this.spawnGroundDrop(enemy.x, enemy.z, { kind: 'uncut_support_gem' }, feedback));
    }

    if (plan.jewellerOrb !== 'none') {
      spawned.push(this.spawnGroundDrop(enemy.x, enemy.z, { kind: plan.jewellerOrb }, feedback));
    }

    if (plan.goldAmount > 0) {
      spawned.push(
        this.spawnGroundDrop(
          enemy.x,
          enemy.z,
          { kind: 'gold_coins', amount: plan.goldAmount },
          feedback
        )
      );
    }

    return spawned;
  }

  public spawnTestLootShower(): GroundLootDrop[] {
    const px = this.player.position.x;
    const pz = this.player.position.z - 1.4;
    const lvl = this.inventory.getLevel();
    const showcase: Array<{ preset: string; rarity: ItemRarity }> = [
      { preset: 'main_greathammer', rarity: 'rare' },
      { preset: 'main_bow', rarity: 'magic' },
      { preset: 'main_mage_staff', rarity: 'rare' },
      { preset: 'off_shield', rarity: 'magic' },
      { preset: 'helm', rarity: 'rare' },
      { preset: 'chest', rarity: 'normal' },
      { preset: 'flaskLife', rarity: 'magic' },
      { preset: 'flaskMana', rarity: 'normal' },
    ];
    const out: GroundLootDrop[] = [];
    for (const s of showcase) {
      out.push(
        this.spawnGroundDrop(px, pz, {
          kind: 'equipment',
          item: this.createDroppedEquipment(lvl + 1, s.rarity, s.preset),
        })
      );
    }
    out.push(this.spawnGroundDrop(px, pz, { kind: 'uncut_skill_gem' }));
    out.push(
      this.spawnGroundDrop(px, pz, {
        kind: 'skill_level_gem',
        gemLevel: clamp(computeDroppedSkillGemLevel(lvl, 2) + 1, 2, MAX_SKILL_GEM_LEVEL),
      })
    );
    return out;
  }

  public clearGroundLoot(): void {
    this.groundLoot.length = 0;
    this.pendingLootPickupId = null;
  }

  private tryCollectGroundDropImmediate(dropId: string): {
    status: 'picked' | 'bag_full' | 'missing';
    drop?: GroundLootDrop;
  } {
    const idx = this.groundLoot.findIndex((d) => d.id === dropId);
    if (idx < 0) return { status: 'missing' };
    const drop = this.groundLoot[idx]!;

    if (drop.kind === 'gold_coins') {
      this.inventory.addGold(drop.goldAmount ?? 1);
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    if (drop.kind === 'uncut_skill_gem') {
      if (!this.inventory.addUncutSkillGems(1)) {
        return { status: 'bag_full', drop };
      }
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    if (drop.kind === 'uncut_support_gem') {
      if (!this.inventory.addUncutSupportGems(1)) {
        return { status: 'bag_full', drop };
      }
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    if (drop.kind === 'jeweller_orb_lesser') {
      if (!this.inventory.addJewellerOrb('lesser', 1)) {
        return { status: 'bag_full', drop };
      }
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    if (drop.kind === 'jeweller_orb_greater') {
      if (!this.inventory.addJewellerOrb('greater', 1)) {
        return { status: 'bag_full', drop };
      }
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    if (drop.kind === 'jeweller_orb_perfect') {
      if (!this.inventory.addJewellerOrb('perfect', 1)) {
        return { status: 'bag_full', drop };
      }
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    if (drop.kind === 'skill_level_gem') {
      if (!this.inventory.addSkillLevelGem(drop.gemLevel ?? 2, 1)) {
        return { status: 'bag_full', drop };
      }
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    if (drop.item) {
      if (drop.isPrologueSword && !this.inventory.getEquipped('mainHand')) {
        this.inventory.equipItemInstance(drop.item, 'mainHand');
        this.syncVitalsWithEquipment();
        this.groundLoot.splice(idx, 1);
        this.unlockPrologueSwordGate();
        return { status: 'picked', drop };
      }
      if (!this.inventory.bag.putFirstFree(drop.item)) {
        return { status: 'bag_full', drop };
      }
      if (drop.isPrologueSword && !this.prologueSwordPickedUp) {
        this.unlockPrologueSwordGate();
      }
      if (drop.item.def.slot === 'flaskLife' && !this.inventory.getEquipped('flaskLife')) {
        // Auto-slot first picked Life Flask if slot [1] is empty!
        const bagP = this.inventory.bag.getPlacement(drop.item.instanceId);
        if (bagP) {
          this.inventory.equipFromBag(drop.item.instanceId, 'flaskLife');
          this.refillAllFlasksToMax();
        }
      }
      this.inventory.bumpVersion();
      this.groundLoot.splice(idx, 1);
      return { status: 'picked', drop };
    }
    this.groundLoot.splice(idx, 1);
    return { status: 'missing' };
  }

  public requestPickupGroundLoot(
    dropId: string
  ): { status: 'picked' | 'approaching' | 'bag_full' | 'missing'; drop?: GroundLootDrop } {
    const drop = this.groundLoot.find((d) => d.id === dropId);
    if (!drop) return { status: 'missing' };

    const dist = Math.hypot(drop.x - this.player.position.x, drop.z - this.player.position.z);
    if (dist <= 2.45) {
      this.pendingLootPickupId = null;
      return this.tryCollectGroundDropImmediate(dropId);
    }

    this.pendingStationApproach = null;
    this.pendingLootPickupId = dropId;
    return { status: 'approaching', drop };
  }

  private stepGroundLoot(dt: number, feedback?: WorldStepFeedback): void {
    const maxR = this.arenaRadius - 0.85;
    for (let i = this.groundLoot.length - 1; i >= 0; i--) {
      const d = this.groundLoot[i]!;
      d.ageSec += dt;
      if (!d.grounded) {
        d.vy -= 19.5 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.rotY += d.spinY * dt;

        if (this.worldMode === 'sandbox') {
          const r = Math.hypot(d.x, d.z);
          if (r > maxR && r > 1e-4) {
            const s = maxR / r;
            d.x *= s;
            d.z *= s;
            d.vx *= -0.4;
            d.vz *= -0.4;
          }
        } else if (this.worldMode === 'village_hub') {
          d.x = clamp(d.x, VILLAGE_HUB_BOUNDS.minX + 1.5, VILLAGE_HUB_BOUNDS.maxX - 1.5);
          d.z = clamp(d.z, VILLAGE_HUB_BOUNDS.minZ + 1.5, VILLAGE_HUB_BOUNDS.maxZ - 1.5);
        } else {
          d.x = clamp(d.x, ACT1_BOUNDS.minX + 1.5, ACT1_BOUNDS.maxX - 1.5);
          d.z = clamp(d.z, ACT1_BOUNDS.minZ + 1.5, ACT1_BOUNDS.maxZ - 1.5);
        }

        if (d.y <= 0) {
          d.y = 0;
          if (d.bounceCount < 2 && Math.abs(d.vy) > 1.2) {
            d.vy = -d.vy * 0.42;
            d.vx *= 0.56;
            d.vz *= 0.56;
            d.spinY *= 0.5;
            d.bounceCount++;
          } else {
            d.vy = 0;
            d.vx = 0;
            d.vz = 0;
            d.spinY = 0;
            d.grounded = true;
          }
        }
      } else if (
        d.kind === 'gold_coins' &&
        !this.player.isDead &&
        Math.hypot(d.x - this.player.position.x, d.z - this.player.position.z) <= 1.9
      ) {
        // Walk-over auto-pickup for Gold Coins!
        this.inventory.addGold(d.goldAmount ?? 1);
        this.groundLoot.splice(i, 1);
        feedback?.lootPickedUp.push(d);
      }
    }
  }

  private recordEnemyHitImpact(
    e: EnemySimState,
    opts: {
      angle: number;
      damage: number;
      hpBefore: number;
      weaponWeight: WeaponImpactWeight;
      damageType: DamageType;
      isCrit: boolean;
      isArrow: boolean;
      isDot: boolean;
      hitHeightRatio?: number;
    }
  ): HitImpactRecord {
    const isKill = e.hp <= 0;
    const overkillRatio = isKill
      ? clamp((opts.damage - Math.max(0, opts.hpBefore)) / Math.max(1, e.maxHp), 0, 2.0)
      : 0;
    const power = computeImpactPower(opts.weaponWeight, opts.isCrit, overkillRatio, opts.isDot);
    const rec: HitImpactRecord = {
      seq: this.nextImpactSeq++,
      angle: opts.angle,
      power,
      weaponWeight: opts.weaponWeight,
      damageType: opts.damageType,
      isCrit: opts.isCrit,
      isKill,
      isArrow: opts.isArrow,
      isDot: opts.isDot,
      overkillRatio,
      hitHeightRatio: opts.hitHeightRatio ?? 0.62,
    };
    e.lastImpact = rec;
    e.impactSeq = rec.seq;
    return rec;
  }

  private handleEnemyKilled(
    e: EnemySimState,
    impactAngle: number,
    isCrit: boolean,
    feedback: WorldStepFeedback,
    impact?: HitImpactRecord
  ): void {
    const isFrozen = Boolean(e.ailments.freeze);
    const isIgnited = Boolean(e.ailments.ignite);
    const profile = getEnemyPhysicsProfile(e.kind);
    const finalImpact: HitImpactRecord =
      impact ??
      e.lastImpact ?? {
        seq: this.nextImpactSeq++,
        angle: impactAngle,
        power: isCrit ? 1.25 : 0.9,
        weaponWeight: 'medium',
        damageType: 'physical',
        isCrit,
        isKill: true,
        isArrow: false,
        isDot: false,
        overkillRatio: 0,
        hitHeightRatio: 0.62,
      };

    e.aiState = 'dead';
    e.deathTimer = 0;
    e.deathImpactAngle = impactAngle;
    e.deathStyle = resolveDeathStyle(finalImpact, isFrozen, isIgnited);
    e.deathImpulse = computeRagdollLaunchSpeed(finalImpact, profile.mass);
    // Keep simulation root anchored on death so ArticulatedRagdoll owns 100% of displacement & wall bounces
    e.vx = 0;
    e.vz = 0;
    resetAilmentState(e.ailments);

    if (e.kind === 'zombie_brute') {
      this.unlockVillageMainGate();
    }

    const rarityXpMult =
      e.rarity === 'boss' ? 4.2 : e.rarity === 'rare' ? 4.5 : e.rarity === 'magic' ? 2.2 : 1.0;
    const baseMobXp = e.kind === 'zombie_basic' ? 16 : 28 + e.level * 14;
    const xpGain = Math.round(baseMobXp * rarityXpMult);
    this.awardXp(xpGain, feedback);
    this.grantFlaskChargesOnKill(e.rarity === 'rare' || e.rarity === 'boss' ? 2 : 1);
    this.spawnLootForEnemy(e, feedback);
  }

  private applyAilmentFromPlayerHit(
    e: EnemySimState,
    sheet: ComputedManualSheet,
    compSkill: ComputedActiveSkillStats | null,
    preCritBaseDmg: number,
    dealtDmg: number,
    isCrit: boolean,
    explicitAilment?: { tag: AilmentType; chancePct: number }
  ): void {
    // Per COMBAT_MANUAL.md §2: weapons & basic attacks NEVER inflict ailments passively;
    // statuses come strictly from explicit abilities (ailmentTag) or class/passive mechanics.
    const ailment: AilmentType | undefined = explicitAilment?.tag ?? compSkill?.def.ailmentTag;
    if (!ailment) return;

    const baseChance = explicitAilment?.chancePct ?? compSkill?.def.ailmentChancePct ?? 0;
    if (baseChance <= 0) return;

    const useBuildupOrbs = e.rarity !== 'normal';

    applyHitAilment(e.ailments, {
      ailment,
      baseHitDamage: preCritBaseDmg,
      dealtDamage: dealtDmg,
      targetMaxHp: e.maxHp,
      targetMaxEs: 0,
      targetTier: e.rarity,
      isCrit,
      chancePct: baseChance,
      statusEfficiencyPct: sheet.statusEffectivenessPct,
      useBuildupOrbs,
      rng: this.combatRng,
    });

    // Cold skills that target freeze also apply Chill cleanly
    if (ailment === 'freeze') {
      applyHitAilment(e.ailments, {
        ailment: 'chill',
        baseHitDamage: preCritBaseDmg,
        dealtDamage: dealtDmg,
        targetMaxHp: e.maxHp,
        targetMaxEs: 0,
        targetTier: e.rarity,
        isCrit,
        chancePct: 80,
        statusEfficiencyPct: sheet.statusEffectivenessPct,
        useBuildupOrbs: false,
        rng: this.combatRng,
      });
    }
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
    const respawnPos =
      this.worldMode === 'village_hub'
        ? { x: VILLAGE_HUB_WAYPOINT_POS.x, z: VILLAGE_HUB_WAYPOINT_POS.z + 2.5 }
        : this.worldMode === 'act1_prologue'
          ? this.prologueSwordPickedUp
            ? { x: ACT1_PROLOGUE_GATE_POS.x + 2.0, z: ACT1_PROLOGUE_GATE_POS.z - 2.0 }
            : { x: ACT1_RIFT_POS.x, z: ACT1_RIFT_POS.z }
          : { x: 0, z: 3.2 };
    p.position = { ...respawnPos };
    p.prevPosition = { ...respawnPos };
    p.velocity = { x: 0, z: 0 };
    p.facingAngle = Math.PI;
    p.prevFacingAngle = Math.PI;
    p.strideBlend = 0;
    p.prevStrideBlend = 0;
    resetAilmentState(p.ailments);
    this.pendingStationApproach = null;
    this.pendingLootPickupId = null;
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
    this.clearInputBuffers();
    this.logger.info('Combat', 'PLAYER_RESPAWNED', 'Hero respawned at Sanctuary center');
  }

  public clearInputBuffers(): void {
    this.bufferedDodgeTimer = 0;
    this.bufferedSkillSlot = null;
    this.bufferedSkillTimer = 0;
    this.bufferedAimPoint = undefined;
  }

  public getGroundSurfaceAt(x: number, z: number): GroundSurfaceKind {
    return resolveGroundSurface(this.worldMode, x, z);
  }

  public getGroundHeightAt(x: number, z: number): number {
    return resolveGroundHeight(this.worldMode, x, z);
  }

  public step(input: PlayerInputCommand, dt = PolygonWorld.FIXED_DT): WorldStepFeedback {
    this.tickCounter++;
    const feedback: WorldStepFeedback = {
      hits: [],
      playerHitsTaken: [],
      skillBursts: [],
      levelUps: [],
      lootSpawned: [],
      lootPickedUp: [],
      lootPickupFailedBagFull: false,
      ailmentTicks: [],
      swingTriggered: false,
      swingIsUnarmed: false,
      swingWeaponWeight: 'light',
      swingMode: 'melee',
      dodgeTriggered: false,
      chestStateChanged: null,
      stationOpened: null,
      stationClosed: null,
      corpseImpulses: [],
      enemyAudioEvents: [],
      brokenDestructibles: [],
    };

    // Decay & capture short ~150ms input buffer BEFORE hitstop/intro checks so presses during hitstop aren't lost!
    this.bufferedDodgeTimer = Math.max(0, this.bufferedDodgeTimer - dt);
    if (this.bufferedSkillTimer > 0) {
      this.bufferedSkillTimer = Math.max(0, this.bufferedSkillTimer - dt);
      if (this.bufferedSkillTimer === 0) {
        this.bufferedSkillSlot = null;
      }
    }
    if (!this.introCameraActive && !this.player.isDead) {
      if (input.dodgeRequested) {
        this.bufferedDodgeTimer = 0.16;
      }
      if (input.requestedSkillSlot) {
        this.bufferedSkillSlot = input.requestedSkillSlot;
        this.bufferedSkillTimer = 0.15;
        this.bufferedAimPoint = input.aimWorldPoint;
      } else if (input.attackRequested && !this.bufferedSkillSlot) {
        this.bufferedSkillSlot = 'LMB';
        this.bufferedSkillTimer = 0.13;
        this.bufferedAimPoint = input.aimWorldPoint;
      }
    }

    if (this.pendingLevelUpEvents.length > 0) {
      feedback.levelUps.push(...this.pendingLevelUpEvents);
      this.pendingLevelUpEvents.length = 0;
    }

    this.stepGroundLoot(dt, feedback);
    this.monologues.step(dt);
    if (this.prologueSwordHighlightTimer > 0) {
      this.prologueSwordHighlightTimer = Math.max(0, this.prologueSwordHighlightTimer - dt);
    }
    if (this.gateShudderTimer > 0) {
      this.gateShudderTimer = Math.max(0, this.gateShudderTimer - dt);
    }
    if (this.cameraShakeIntensity > 0) {
      this.cameraShakeIntensity = Math.max(0, this.cameraShakeIntensity - dt * 1.35);
    }
    if (this.villageGateOpen && this.villageGateOpenAnim < 1) {
      this.villageGateOpenAnim = Math.min(1, this.villageGateOpenAnim + dt * 0.85);
    }

    const p = this.player;

    if (this.worldMode === 'act1_prologue') {
      this.fogOfWar.revealCircle(p.position.x, p.position.z, 18.5);
      const charNarrativeId = this.monologues.mapAppearanceToCharacterId(p.appearanceId);

      // Intro Camera Sequence (0.0 -> 5.5s): lock player input, fire TRIGGER_SPAWN at 1.5s
      if (this.introCameraActive) {
        this.introCameraElapsed += dt;
        if (!this.introSpawnVoiceFired && this.introCameraElapsed >= 1.5) {
          this.introSpawnVoiceFired = true;
          this.monologues.trigger('TRIGGER_SPAWN', charNarrativeId);
        }
        if (this.introCameraElapsed >= PolygonWorld.INTRO_DURATION_SEC) {
          this.introCameraActive = false;
        } else {
          p.prevPosition = cloneVec2(p.position);
          p.prevFacingAngle = p.facingAngle;
          p.prevStrideBlend = 0;
          p.strideBlend = 0;
          p.velocity.x = 0;
          p.velocity.z = 0;
          const introSheet = this.computeLiveSheet();
          this.stepEnemies(introSheet, feedback, dt);
          return feedback;
        }
      }

      // Trigger: Pushing against Prologue Glade exit before picking up the Soldier's Sword
      if (
        !this.prologueSwordPickedUp &&
        Math.hypot(p.position.x - ACT1_PROLOGUE_GATE_POS.x, p.position.z - ACT1_PROLOGUE_GATE_POS.z) < 3.6
      ) {
        this.prologueSwordHighlightTimer = 3.2;
        this.monologues.trigger('TRIGGER_GATE_BLOCKED', charNarrativeId);
      }

      // Trigger: First encounter with the lone Zombie on the Moonlit Trail
      if (this.prologueSwordPickedUp && !this.monologues.hasTriggered('TRIGGER_FIRST_ZOMBIE')) {
        for (const e of this.enemies) {
          if (e.kind === 'zombie_basic' && e.aiState !== 'dead') {
            if (Math.hypot(e.x - p.position.x, e.z - p.position.z) <= 11.0) {
              this.monologues.trigger('TRIGGER_FIRST_ZOMBIE', charNarrativeId);
              break;
            }
          }
        }
      }

      // Starter Quest Exploration Objectives (Western Ruins & Eastern Graveyard)
      if (
        this.acceptedQuests.has('quest_cold_steel') &&
        !this.completedQuests.has('quest_cold_steel') &&
        p.position.x < -38 &&
        p.position.z > -10 &&
        p.position.z < 12
      ) {
        this.completedQuests.add('quest_cold_steel');
        this.inventory.addGold(STARTER_QUESTS.quest_cold_steel.rewardGold);
      }
      if (
        this.acceptedQuests.has('quest_black_rot') &&
        !this.completedQuests.has('quest_black_rot') &&
        p.position.x > 36 &&
        p.position.z > -18 &&
        p.position.z < 4
      ) {
        this.completedQuests.add('quest_black_rot');
        this.inventory.addGold(STARTER_QUESTS.quest_black_rot.rewardGold);
      }
    } else if (this.worldMode === 'village_hub') {
      // Auto-close NPC vendor modal if walking away in the separate Village Hub
      if (this.activeHubNpc) {
        const npc = HUB_NPC_DEFINITIONS[this.activeHubNpc];
        if (Math.hypot(npc.x - p.position.x, npc.z - p.position.z) > 5.0) {
          this.activeHubNpc = null;
        }
      }
    }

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

      // Tick Player Ailments (Ignite hits ES then HP; Bleed & Poison bypass ES directly into HP!)
      const isPlayerMoving = Math.hypot(p.velocity.x, p.velocity.z) > 0.25;
      const pAil = tickAilmentState(p.ailments, dt, isPlayerMoving, {
        fire: sheet.resistances.fire.current,
        cold: sheet.resistances.cold.current,
        lightning: sheet.resistances.lightning.current,
        chaos: sheet.resistances.chaos.current,
        holy: sheet.resistances.holy.current,
      });
      if (pAil.totalDotDamage > 0) {
        p.timeSinceLastHit = 0;
        let esDmg = pAil.fireDot;
        if (esDmg > 0 && p.energyShield > 0) {
          const absorbed = Math.min(p.energyShield, esDmg);
          p.energyShield -= absorbed;
          esDmg -= absorbed;
        }
        const hpLoss = esDmg + pAil.esBypassDamage;
        if (hpLoss > 0) {
          p.hp = Math.max(0, p.hp - hpLoss);
        }
        if (pAil.floatingDotPopup) {
          feedback.ailmentTicks.push({
            target: 'player',
            worldX: p.position.x,
            worldZ: p.position.z,
            damage: pAil.floatingDotPopup.damage,
            ailment: pAil.floatingDotPopup.ailment,
            colorHex: pAil.floatingDotPopup.colorHex,
          });
        }
        if (p.hp <= 0) {
          p.isDead = true;
          p.hp = 0;
          p.energyShield = 0;
          p.deathTimer = 0;
          p.killedByName = 'Статусный эффект';
          p.stunRemainingSec = 0;
          p.isSprinting = false;
          p.isAttacking = false;
          p.isDodging = false;
        }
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
      this.checkDestructibleRollSmash(p.position.x, p.position.z, p.radius, feedback);
      p.strideBlend = damp(p.strideBlend, 0, 14, dt);
      p.isSprinting = false;
      p.isAttacking = false;
      p.isDodging = false;
      this.stepEnemies(sheet, feedback, dt);
      return feedback;
    }

    let wishDir = input.standStill
      ? { x: 0, z: 0 }
      : screenInputToIsoWorld(
          clamp(input.moveRight, -1, 1),
          clamp(input.moveForward, -1, 1),
          input.cameraAzimuthRad
        );
    const manualMoveInput = !input.standStill && (wishDir.x !== 0 || wishDir.z !== 0);
    const anySkillRequest = Boolean(input.attackRequested || input.requestedSkillSlot);

    if (manualMoveInput || input.dodgeRequested || anySkillRequest) {
      this.pendingStationApproach = null;
      this.pendingLootPickupId = null;
      this.pendingHubNpcApproach = null;
    }

    if (this.pendingHubNpcApproach) {
      const npc = HUB_NPC_DEFINITIONS[this.pendingHubNpcApproach];
      const toNpc = { x: npc.x - p.position.x, z: npc.z - p.position.z };
      const dist = lengthVec2(toNpc);
      if (dist <= 2.9) {
        this.activeHubNpc = this.pendingHubNpcApproach;
        this.pendingHubNpcApproach = null;
        wishDir = { x: 0, z: 0 };
      } else {
        wishDir = normalizeVec2(toNpc);
      }
    }

    if (this.pendingLootPickupId) {
      const targetDrop = this.groundLoot.find((d) => d.id === this.pendingLootPickupId);
      if (!targetDrop) {
        this.pendingLootPickupId = null;
      } else {
        const toDrop = { x: targetDrop.x - p.position.x, z: targetDrop.z - p.position.z };
        const dist = lengthVec2(toDrop);
        if (dist <= 2.3) {
          const res = this.tryCollectGroundDropImmediate(targetDrop.id);
          this.pendingLootPickupId = null;
          if (res.status === 'picked' && res.drop) {
            feedback.lootPickedUp.push(res.drop);
          } else if (res.status === 'bag_full') {
            feedback.lootPickupFailedBagFull = true;
          }
          wishDir = { x: 0, z: 0 };
        } else {
          wishDir = normalizeVec2(toDrop);
        }
      }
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

    // 1. DODGE ROLL TRIGGER (Cancel Window strictly in Recovery >= 40% + Input Buffer!)
    const canCancelCurrentAttack = !p.isAttacking || p.attackImpactApplied;
    const dodgeWanted = Boolean(input.dodgeRequested || this.bufferedDodgeTimer > 0);
    if (
      dodgeWanted &&
      !p.isDodging &&
      canCancelCurrentAttack &&
      p.dodgeCharges > 0 &&
      p.postDodgeDelay <= 0
    ) {
      this.bufferedDodgeTimer = 0;
      this.bufferedSkillSlot = null;
      this.bufferedSkillTimer = 0;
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
      this.checkDestructibleRollSmash(p.position.x, p.position.z, p.radius, feedback);
      this.checkStationAutoClose(feedback);

      p.strideBlend = damp(p.strideBlend, 0.25, 10, dt);

      if (p.dodgeElapsed >= this.dodgeProfile.rollDurationSec) {
        p.isDodging = false;
        p.postDodgeDelay = this.dodgeProfile.chainCooldownSec;
      }
      return feedback;
    }

    // 3. ACTIVE SKILL / UNIVERSAL 3-HIT LMB TRIGGER (with ~150ms Input Buffer!)
    const requestedSlot: HotbarSlotId | null =
      input.requestedSkillSlot ??
      (input.attackRequested ? 'LMB' : this.bufferedSkillSlot);
    const effectiveAimPoint = input.aimWorldPoint ?? this.bufferedAimPoint;

    if (requestedSlot && !p.isAttacking && p.attackCooldown <= 0) {
      const bindings = this.inventory.getHotbarBindings();
      const boundSkillId = bindings[requestedSlot];
      const compSkill = boundSkillId ? this.inventory.getComputedActiveSkill(boundSkillId) : null;
      const mainVisual = this.inventory.getEquipped('mainHand')?.def.visualWeaponKind ?? 'none';
      const isHeavySkill = Boolean(
        compSkill &&
          (compSkill.def.pattern === 'qi_nova' ||
            compSkill.def.pattern === 'frost_whirl' ||
            compSkill.def.pattern === 'seven_strikes' ||
            compSkill.totalDamageMultiplier >= 1.35)
      );

      // Fallback to basic LMB strike if LMB is unbound
      if (compSkill) {
        const cdRem = this.getSkillCooldownRemaining(compSkill.def.id);
        if (cdRem <= 0 && p.mana >= compSkill.finalManaCost) {
          p.mana = Math.max(0, p.mana - compSkill.finalManaCost);
          if (compSkill.finalCooldownSec > 0) {
            p.skillCooldowns[compSkill.def.id] = compSkill.finalCooldownSec;
          }
          this.beginSkillSwing(p, sheet, compSkill, effectiveAimPoint);
          this.bufferedSkillSlot = null;
          this.bufferedSkillTimer = 0;
          feedback.swingTriggered = true;
          feedback.swingIsUnarmed = sheet.weapon.isUnarmed;
          feedback.swingWeaponWeight = resolveWeaponImpactWeight(mainVisual, isHeavySkill);
          feedback.swingMode =
            compSkill.def.pattern === 'basic_combo' &&
            (sheet.weapon.attackMode === 'bow_arrow' || sheet.weapon.attackMode === 'arcane_bolt')
              ? sheet.weapon.attackMode
              : 'melee';
        }
      } else if (requestedSlot === 'LMB') {
        this.beginSkillSwing(p, sheet, null, effectiveAimPoint);
        this.bufferedSkillSlot = null;
        this.bufferedSkillTimer = 0;
        feedback.swingTriggered = true;
        feedback.swingIsUnarmed = sheet.weapon.isUnarmed;
        feedback.swingWeaponWeight = resolveWeaponImpactWeight(mainVisual, false);
        feedback.swingMode =
          sheet.weapon.attackMode === 'bow_arrow' || sheet.weapon.attackMode === 'arcane_bolt'
            ? sheet.weapon.attackMode
            : 'melee';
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
    const wantsSprint = Boolean(input.sprint) && manualMoveInput && !p.isAttacking && !input.standStill;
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
    const chillMoveMult = p.ailments.freeze
      ? 0
      : p.ailments.chill
        ? clamp(1 - p.ailments.chill.slowPct / 100, 0.5, 1.0)
        : 1.0;
    const maxSpeed =
      p.baseMoveSpeed * sheet.moveSpeedMultiplier * sprintMult * attackMovePenalty * chillMoveMult;

    let targetVx = wishDir.x * maxSpeed;
    let targetVz = wishDir.z * maxSpeed;

    if (
      p.isAttacking &&
      p.activeSkillPattern === 'dash_palm' &&
      !input.standStill &&
      p.attackElapsed < p.attackDuration * 0.52
    ) {
      targetVx = p.skillDashVel.x;
      targetVz = p.skillDashVel.z;
    } else if (
      p.isAttacking &&
      !hasMoveInput &&
      !input.standStill &&
      p.attackElapsed < p.attackDuration * 0.34
    ) {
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
    } else if (input.standStill && input.aimWorldPoint && !p.isAttacking) {
      const adx = input.aimWorldPoint.x - p.position.x;
      const adz = input.aimWorldPoint.z - p.position.z;
      if (Math.hypot(adx, adz) > 0.1) {
        p.facingAngle = dampAngle(p.facingAngle, Math.atan2(adx, adz), 18.0, dt);
      }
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
    this.activeTelegraphs.length = 0;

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

      // Tick enemy ailments (DoTs, Chill slow, Freeze stop, Shock, Buildup decay)
      const isEnemyMoving = Math.hypot(e.vx, e.vz) > 0.2;
      const eAil = tickAilmentState(e.ailments, dt, isEnemyMoving, e.resistances);
      if (eAil.totalDotDamage > 0) {
        const hpBefore = e.hp;
        e.hp = Math.max(0, e.hp - eAil.totalDotDamage);
        if (eAil.floatingDotPopup) {
          feedback.ailmentTicks.push({
            target: 'enemy',
            worldX: e.x,
            worldZ: e.z,
            damage: eAil.floatingDotPopup.damage,
            ailment: eAil.floatingDotPopup.ailment,
            colorHex: eAil.floatingDotPopup.colorHex,
          });
        }
        if (e.hp <= 0) {
          const dotType: DamageType = eAil.fireDot > 0 ? 'fire' : 'chaos';
          const impact = this.recordEnemyHitImpact(e, {
            angle: e.facingAngle + Math.PI,
            damage: eAil.totalDotDamage,
            hpBefore,
            weaponWeight: 'light',
            damageType: dotType,
            isCrit: false,
            isArrow: false,
            isDot: true,
          });
          this.handleEnemyKilled(e, e.facingAngle + Math.PI, false, feedback, impact);
          continue;
        }
      }

      if (eAil.isFrozen) {
        e.vx = damp(e.vx, 0, 16, dt);
        e.vz = damp(e.vz, 0, 16, dt);
        continue;
      }

      const effDt = dt * eAil.attackSpeedMult;
      const effMoveSpeed = e.moveSpeed * eAil.moveSpeedMult;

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
        if (!e.aggroSoundPlayed) {
          e.aggroSoundPlayed = true;
          feedback.enemyAudioEvents.push({
            kind: 'aggro',
            enemyKind: e.kind,
            x: e.x,
            z: e.z,
          });
        }
      }

      if (!this.enemiesAggressive || p.isDead) {
        e.aiState = 'idle';
        e.vx = damp(e.vx, 0, 12, dt);
        e.vz = damp(e.vz, 0, 12, dt);
        e.gaitPhase += effDt * 2.2;
        continue;
      }

      // === ZOMBIE BRUTE PRE-AGGRO VILLAGE GATE BASHING SCENE ===
      if (e.kind === 'zombie_brute' && e.brutePreAggroGateBash) {
        if ((canSeePlayer && dist <= e.aggroRange) || e.hp < e.maxHp) {
          e.brutePreAggroGateBash = false;
          e.aiState = 'idle';
          e.stateTimer = 0;
          e.attackCooldown = 0.5;
          this.monologues.trigger(
            'TRIGGER_MINIBOSS_SIGHT',
            this.monologues.mapAppearanceToCharacterId(p.appearanceId)
          );
        } else {
          e.facingAngle = Math.PI;
          e.vx = 0;
          e.vz = 0;
          const prevPhase = (e.bruteGateBashPhase ?? 0) % 1.65;
          e.bruteGateBashPhase = (e.bruteGateBashPhase ?? 0) + effDt;
          const curPhase = e.bruteGateBashPhase % 1.65;
          if (prevPhase < 0.72 && curPhase >= 0.72) {
            this.gateShudderTimer = 0.35;
            feedback.gateBashEvent = { x: e.x, z: e.z - 2.6 };
          }
          continue;
        }
      }

      // === RECOVERY PHASE (Zombie_Basic 0.7s pause & Zombie_Brute stuck-club / post-slam recovery) ===
      if (e.aiState === 'recovery') {
        e.vx = damp(e.vx, 0, 14, dt);
        e.vz = damp(e.vz, 0, 14, dt);
        e.stateTimer += effDt;
        if (e.stateTimer >= (e.recoveryDuration ?? 0.6)) {
          e.aiState = 'idle';
          e.stateTimer = 0;
          e.attackCooldown = e.kind === 'zombie_brute' ? 0.55 : 0.45;
        }
        continue;
      }

      if (e.aiState === 'windup') {
        if (e.kind === 'zombie_brute') {
          const bKind = e.bruteAttackKind ?? 'club_swing';
          e.vx = damp(e.vx, 0, 14, dt);
          e.vz = damp(e.vz, 0, 14, dt);
          e.stateTimer += effDt;
          const prog = clamp(e.stateTimer / Math.max(0.05, e.windupDuration), 0, 1);

          if (bKind === 'overhead_smash') {
            const tx = e.telegraphX ?? e.x + Math.sin(e.facingAngle) * 2.4;
            const tz = e.telegraphZ ?? e.z + Math.cos(e.facingAngle) * 2.4;
            e.facingAngle = dampAngle(e.facingAngle, Math.atan2(tx - e.x, tz - e.z), 8.0, effDt);
            this.activeTelegraphs.push({
              id: `tg_${e.id}`,
              ownerId: e.id,
              kind: 'circle',
              x: tx,
              z: tz,
              angle: e.facingAngle,
              radius: 3.0,
              width: 0,
              length: 0,
              progress: prog,
            });
          } else if (bKind === 'line_slam') {
            // Track player until 0.3s before hit, then LOCK rotation so player can dodge sideways!
            if (e.stateTimer < e.windupDuration - 0.3) {
              const nextAng = dampAngle(e.telegraphAngle ?? e.facingAngle, angleToPlayer, 7.2, effDt);
              e.telegraphAngle = nextAng;
              e.facingAngle = nextAng;
            } else {
              e.facingAngle = e.telegraphAngle ?? e.facingAngle;
            }
            this.activeTelegraphs.push({
              id: `tg_${e.id}`,
              ownerId: e.id,
              kind: 'line',
              x: e.x,
              z: e.z,
              angle: e.telegraphAngle ?? e.facingAngle,
              radius: 0,
              width: 2.2,
              length: 9.0,
              progress: prog,
            });
          } else {
            e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 6.5, effDt);
          }

          if (e.stateTimer >= e.windupDuration) {
            e.aiState = 'attack';
            e.stateTimer = 0;
            e.attackImpactApplied = false;
            e.bruteChargeHitPlayer = false;
            e.bruteWallStun = false;
          }
          continue;
        }

        e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 7.5, effDt);
        e.vx = damp(e.vx, 0, 14, dt);
        e.vz = damp(e.vz, 0, 14, dt);
        e.stateTimer += effDt;
        if (e.stateTimer >= e.windupDuration) {
          e.aiState = 'attack';
          e.stateTimer = 0;
          e.attackImpactApplied = false;
        }
        continue;
      }

      if (e.aiState === 'attack') {
        e.stateTimer += effDt;

        // === BRUTE PHYSICAL CHARGE-RUSH ('line_slam') ===
        if (e.kind === 'zombie_brute' && e.bruteAttackKind === 'line_slam') {
          const ang = e.telegraphAngle ?? e.facingAngle;
          e.facingAngle = ang;
          const chargeSpeed = 17.5;
          e.vx = Math.sin(ang) * chargeSpeed;
          e.vz = Math.cos(ang) * chargeSpeed;
          e.x += e.vx * effDt;
          e.z += e.vz * effDt;
          e.gaitPhase += chargeSpeed * 2.2 * effDt;
          this.resolveEnemyCollisions(e);

          if (this.tickCounter % 3 === 0) {
            feedback.bossChargeDustEvent = { x: e.x, z: e.z };
          }

          // Continuous trample collision against Hero along the charge path!
          const curDist = Math.hypot(p.position.x - e.x, p.position.z - e.z);
          if (!e.bruteChargeHitPlayer && !isPlayerInvuln && curDist <= e.radius + p.radius + 0.55) {
            e.bruteChargeHitPlayer = true;
            this.cameraShakeIntensity = 0.44;
            this.applyIncomingEnemyHit(e.name, e.level, 19, ang, sheet, feedback, e.mods);
            // Force brief heavy knockback tumble on direct bull-rush impact if still alive
            if (!p.isDead && p.stunRemainingSec < 1.2) {
              p.stunRemainingSec = Math.max(p.stunRemainingSec, 1.15);
              p.knockdownDurationSec = Math.max(p.knockdownDurationSec, 1.15);
              p.knockdownDirAngle = ang;
              p.velocity.x = Math.sin(ang) * 6.5;
              p.velocity.z = Math.cos(ang) * 6.5;
            }
          }

          // Arena Rim Crash check: slamming into the dense forest wall staggers the Brute!
          const distFromArenaCenter = Math.hypot(
            e.x - ACT1_BOSS_ARENA_CENTER.x,
            e.z - ACT1_BOSS_ARENA_CENTER.z
          );
          const hitArenaWall =
            this.worldMode === 'act1_prologue' &&
            distFromArenaCenter >= ACT1_BOSS_ARENA_RADIUS - 1.35 &&
            e.stateTimer > 0.14;

          if (hitArenaWall || e.stateTimer >= e.attackDuration) {
            const impactX = e.x + Math.sin(ang) * 1.35;
            const impactZ = e.z + Math.cos(ang) * 1.35;
            this.cameraShakeIntensity = hitArenaWall ? 0.52 : 0.44;
            const slamRad = hitArenaWall ? 2.9 : 2.5;
            feedback.bossSlamEvent = {
              x: impactX,
              z: impactZ,
              radius: slamRad,
              heavy: true,
            };
            feedback.corpseImpulses.push({
              x: impactX,
              z: impactZ,
              radius: slamRad + 1.5,
              force: 5.2,
            });
            if (
              !e.bruteChargeHitPlayer &&
              !isPlayerInvuln &&
              Math.hypot(p.position.x - impactX, p.position.z - impactZ) <= 2.45 + p.radius * 0.35
            ) {
              e.bruteChargeHitPlayer = true;
              this.applyIncomingEnemyHit(e.name, e.level, 19, ang, sheet, feedback, e.mods);
            }
            e.vx = 0;
            e.vz = 0;
            e.bruteWallStun = hitArenaWall;
            e.recoveryDuration = hitArenaWall ? 1.65 : 1.1;
            e.aiState = 'recovery';
            e.stateTimer = 0;
          }
          continue;
        }

        const hitFrame =
          e.kind === 'skeleton_archer' ? 0.25 : e.kind === 'zombie_basic' || e.kind === 'zombie_brute' ? 0.2 : 0.35;
        if (!e.attackImpactApplied && e.stateTimer >= e.attackDuration * hitFrame) {
          e.attackImpactApplied = true;
          if (e.kind === 'skeleton_archer') {
            this.fireEnemyArrow(e, angleToPlayer);
            feedback.enemyAudioEvents.push({
              kind: 'bow_shot',
              enemyKind: e.kind,
              x: e.x,
              z: e.z,
            });
          } else if (e.kind === 'zombie_brute') {
            const bKind = e.bruteAttackKind ?? 'club_swing';
            if (bKind === 'overhead_smash') {
              const tx = e.telegraphX ?? e.x + Math.sin(e.facingAngle) * 2.4;
              const tz = e.telegraphZ ?? e.z + Math.cos(e.facingAngle) * 2.4;
              this.cameraShakeIntensity = 0.56;
              feedback.bossSlamEvent = { x: tx, z: tz, radius: 3.2, heavy: true };
              feedback.corpseImpulses.push({ x: tx, z: tz, radius: 4.7, force: 5.4 });
              if (!isPlayerInvuln && Math.hypot(p.position.x - tx, p.position.z - tz) <= 3.0 + p.radius * 0.35) {
                this.applyIncomingEnemyHit(e.name, e.level, 22, e.facingAngle, sheet, feedback, e.mods);
              }
            } else {
              // Heavy wide club sweep — still kicks up dirt & debris!
              const sx = e.x + Math.sin(e.facingAngle) * 2.1;
              const sz = e.z + Math.cos(e.facingAngle) * 2.1;
              this.cameraShakeIntensity = 0.24;
              feedback.bossSlamEvent = { x: sx, z: sz, radius: 1.85, heavy: false };
              feedback.corpseImpulses.push({ x: sx, z: sz, radius: 3.2, force: 3.2 });
              if (
                !isPlayerInvuln &&
                dist <= 3.05 + p.radius &&
                Math.abs(wrapAngle(angleToPlayer - e.facingAngle)) <= 1.25
              ) {
                this.applyIncomingEnemyHit(e.name, e.level, e.damage, e.facingAngle, sheet, feedback, e.mods);
              }
            }
          } else {
            feedback.enemyAudioEvents.push({
              kind: 'swing',
              enemyKind: e.kind,
              x: e.x,
              z: e.z,
            });
            if (dist <= e.attackRange + p.radius + 0.35 && !isPlayerInvuln) {
              this.resolveEnemyStrikeOnPlayer(e, sheet, feedback);
            }
          }
        }
        if (e.stateTimer >= e.attackDuration) {
          if (e.recoveryDuration && e.recoveryDuration > 0) {
            e.aiState = 'recovery';
            e.stateTimer = 0;
          } else {
            e.aiState = 'idle';
            e.stateTimer = 0;
            e.attackCooldown = e.kind === 'skeleton_archer' ? 1.55 : 1.15;
          }
        }
        continue;
      }

      // === UNIVERSAL LEASH CHECK (~25m return to homeX/homeZ) ===
      if (
        e.leashRange &&
        e.homeX !== undefined &&
        e.homeZ !== undefined &&
        (e.returningHome || isEnemyBeyondLeash(e.x, e.z, e.homeX, e.homeZ, e.leashRange))
      ) {
        const hdx = e.homeX - e.x;
        const hdz = e.homeZ - e.z;
        const hDist = Math.hypot(hdx, hdz);
        if (hDist <= 1.4 || (e.returningHome && dist <= e.aggroRange * 0.65 && hDist < e.leashRange * 0.6)) {
          e.returningHome = false;
        } else {
          e.returningHome = true;
          e.aiState = 'chase';
          const dirX = hdx / hDist;
          const dirZ = hdz / hDist;
          e.facingAngle = dampAngle(e.facingAngle, Math.atan2(dirX, dirZ), 6.5, dt);
          e.vx = damp(e.vx, dirX * effMoveSpeed * 1.15, 10, dt);
          e.vz = damp(e.vz, dirZ * effMoveSpeed * 1.15, 10, dt);
          e.x += e.vx * dt;
          e.z += e.vz * dt;
          this.resolveEnemyCollisions(e);
          e.gaitPhase += Math.hypot(e.vx, e.vz) * 4.8 * dt;
          continue;
        }
      }

      // === ZOMBIE BRUTE ATTACK SELECTION & CHASE ===
      if (e.kind === 'zombie_brute') {
        const counter = e.bruteComboCounter ?? 0;
        const wantLine = counter % 3 === 2 && dist <= 7.6;
        const wantSmash = !wantLine && (counter % 3 === 1 || dist > 2.95) && dist <= 5.8;
        const wantSwing = dist <= e.attackRange;

        if (e.attackCooldown <= 0 && (wantLine || wantSmash || wantSwing)) {
          e.aiState = 'windup';
          e.stateTimer = 0;
          e.vx = 0;
          e.vz = 0;
          e.bruteComboCounter = counter + 1;
          if (wantLine) {
            e.bruteAttackKind = 'line_slam';
            e.windupDuration = 1.05;
            e.attackDuration = 0.52;
            e.recoveryDuration = 1.15;
            e.telegraphAngle = angleToPlayer;
            e.facingAngle = angleToPlayer;
            e.bruteChargeHitPlayer = false;
            e.bruteWallStun = false;
            feedback.enemyAudioEvents.push({
              kind: 'brute_roar',
              enemyKind: e.kind,
              x: e.x,
              z: e.z,
            });
          } else if (wantSmash) {
            e.bruteAttackKind = 'overhead_smash';
            e.windupDuration = 1.3;
            e.attackDuration = 0.15;
            e.recoveryDuration = 1.4;
            const clampDist = Math.min(dist, 3.6);
            e.telegraphX = e.x + Math.sin(angleToPlayer) * clampDist;
            e.telegraphZ = e.z + Math.cos(angleToPlayer) * clampDist;
            feedback.enemyAudioEvents.push({
              kind: 'brute_roar',
              enemyKind: e.kind,
              x: e.x,
              z: e.z,
            });
          } else {
            e.bruteAttackKind = 'club_swing';
            e.windupDuration = 0.65;
            e.attackDuration = 0.15;
            e.recoveryDuration = 0.6;
          }
          continue;
        }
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
          e.vx = damp(e.vx, awayX * effMoveSpeed * 0.82, 10, dt);
          e.vz = damp(e.vz, awayZ * effMoveSpeed * 0.82, 10, dt);
          e.x += e.vx * dt;
          e.z += e.vz * dt;
          this.resolveEnemyCollisions(e);
          e.gaitPhase -= Math.hypot(e.vx, e.vz) * 4.4 * dt;
        } else if (dist > e.attackRange * 0.88 && dist <= e.aggroRange) {
          e.aiState = 'chase';
          const { dirX, dirZ } = this.resolveChaseDirection(e, p.position.x, p.position.z, dt);
          const steerAngle = Math.atan2(dirX, dirZ);
          e.facingAngle = dampAngle(e.facingAngle, steerAngle, 7.2, dt);
          e.vx = damp(e.vx, dirX * effMoveSpeed, 10, dt);
          e.vz = damp(e.vz, dirZ * effMoveSpeed, 10, dt);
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
          e.gaitPhase += effDt * 2.0;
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
        e.vx = damp(e.vx, dirX * effMoveSpeed, 11, dt);
        e.vz = damp(e.vz, dirZ * effMoveSpeed, 11, dt);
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
        e.gaitPhase += effDt * 2.2;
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
      ownerMods: e.mods.length > 0 ? [...e.mods] : undefined,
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

      const outOfBounds =
        this.worldMode === 'sandbox'
          ? Math.hypot(proj.x, proj.z) > this.arenaRadius - 0.5
          : this.worldMode === 'village_hub'
            ? proj.x < VILLAGE_HUB_BOUNDS.minX ||
              proj.x > VILLAGE_HUB_BOUNDS.maxX ||
              proj.z < VILLAGE_HUB_BOUNDS.minZ ||
              proj.z > VILLAGE_HUB_BOUNDS.maxZ
            : proj.x < ACT1_BOUNDS.minX ||
              proj.x > ACT1_BOUNDS.maxX ||
              proj.z < ACT1_BOUNDS.minZ ||
              proj.z > ACT1_BOUNDS.maxZ;
      if (proj.lifeSec >= proj.maxLifeSec || outOfBounds) {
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
          feedback,
          proj.ownerMods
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

      const pOutOfBounds =
        this.worldMode === 'sandbox'
          ? Math.hypot(proj.x, proj.z) > this.arenaRadius - 0.5
          : this.worldMode === 'village_hub'
            ? proj.x < VILLAGE_HUB_BOUNDS.minX ||
              proj.x > VILLAGE_HUB_BOUNDS.maxX ||
              proj.z < VILLAGE_HUB_BOUNDS.minZ ||
              proj.z > VILLAGE_HUB_BOUNDS.maxZ
            : proj.x < ACT1_BOUNDS.minX ||
              proj.x > ACT1_BOUNDS.maxX ||
              proj.z < ACT1_BOUNDS.minZ ||
              proj.z > ACT1_BOUNDS.maxZ;
      if (proj.lifeSec >= proj.maxLifeSec || pOutOfBounds) {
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
          const shockMult = e.ailments.shock ? 1 + e.ailments.shock.increasedDmgPct / 100 : 1.0;
          let finalDmg = strike.totalDamage * proj.damageMult * shockMult;
          if (proj.extraLightningPct > 0) {
            finalDmg *= 1 + proj.extraLightningPct / 100;
          }
          const rounded = Math.max(1, Math.round(finalDmg));
          const hpBefore = e.hp;
          e.hp = Math.max(0, e.hp - rounded);
          e.hitFlash = 1.0;
          this.lastHitEnemyId = e.id;
          this.lastHitEnemyTimer = 5.0;

          if (sheet.manaOnHit > 0) {
            p.mana = clamp(p.mana + sheet.manaOnHit, 0, p.maxMana);
          }

          const domType =
            proj.kind === 'arcane_bolt' && strike.dominantType === 'physical'
              ? 'lightning'
              : strike.dominantType;
          const isArrow = proj.kind === 'bow_arrow';
          const projWeight: WeaponImpactWeight = isArrow ? 'light' : 'medium';
          const impact = this.recordEnemyHitImpact(e, {
            angle: proj.angle,
            damage: rounded,
            hpBefore,
            weaponWeight: projWeight,
            damageType: domType,
            isCrit: strike.isCrit,
            isArrow,
            isDot: false,
          });

          let targetKilled = false;
          if (e.hp <= 0) {
            this.handleEnemyKilled(e, proj.angle, strike.isCrit, feedback, impact);
            targetKilled = true;
          } else {
            this.applyAilmentFromPlayerHit(
              e,
              sheet,
              null,
              Math.max(1, finalDmg / (strike.isCrit ? sheet.critMultiplierPct / 100 : 1)),
              rounded,
              strike.isCrit
            );
            if (e.rarity === 'normal') {
              e.aiState = 'hitstun';
              e.stateTimer = 0.16;
              e.vx = Math.sin(proj.angle) * 2.2;
              e.vz = Math.cos(proj.angle) * 2.2;
            }
          }
          const profile = getEnemyPhysicsProfile(e.kind);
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
            weaponWeight: projWeight,
            surfaceKind: profile.surfaceKind,
            overkillRatio: impact.overkillRatio,
            isArrow,
            deathStyle: targetKilled ? e.deathStyle : undefined,
            cameraKickStrength: computeCameraKickStrength(projWeight, strike.isCrit, targetKilled),
          });
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.playerProjectiles.splice(i, 1);
        continue;
      }

      // 1b. Smash breakable Act 1 props (arrows & bolts punch cleanly through crates/urns)
      if (this.worldMode === 'act1_prologue' && this.destructibles.length > 0) {
        for (const prop of this.destructibles) {
          if (prop.broken) continue;
          if (Math.hypot(proj.x - prop.x, proj.z - prop.z) <= prop.radius + proj.radius + 0.16) {
            this.breakDestructibleProp(prop, feedback);
          }
        }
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
          const projWeight: WeaponImpactWeight = proj.kind === 'bow_arrow' ? 'light' : 'medium';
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
            weaponWeight: projWeight,
            surfaceKind: 'wood',
            overkillRatio: 0,
            isArrow: proj.kind === 'bow_arrow',
            cameraKickStrength: computeCameraKickStrength(projWeight, strike.isCrit, false),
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
    this.applyIncomingEnemyHit(e.name, e.level, e.damage, impactAngle, sheet, feedback, e.mods);
  }

  private applyIncomingEnemyHit(
    attackerName: string,
    attackerLevel: number,
    baseDamage: number,
    impactAngle: number,
    sheet: ComputedManualSheet,
    feedback: WorldStepFeedback,
    attackerMods?: readonly EnemyModId[]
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
        esBroken: false,
        impactAngle,
        hpRatioAfter: p.maxHp > 0 ? p.hp / p.maxHp : 1,
        worldX: p.position.x,
        worldZ: p.position.z,
      });
      return;
    }

    const shockTakenMult = p.ailments.shock ? 1 + p.ailments.shock.increasedDmgPct / 100 : 1.0;
    let dmg = baseDamage * this.combatRng.range(0.88, 1.14) * shockTakenMult;
    let blocked = false;
    if (sheet.blockChancePct > 0 && this.combatRng.chance(sheet.blockChancePct / 100)) {
      blocked = true;
      dmg *= 0.42;
    }

    const armorDr = computeArmorMitigationRatio(sheet.armor);
    const finalDmg = Math.max(1, Math.round(dmg * (1 - armorDr)));

    p.timeSinceLastHit = 0;
    const hadEsBefore = p.energyShield > 0;
    let rem = finalDmg;
    if (p.energyShield > 0) {
      const esAbsorb = Math.min(p.energyShield, rem);
      p.energyShield -= esAbsorb;
      rem -= esAbsorb;
    }
    const esBroken = hadEsBefore && p.energyShield <= 0;
    if (rem > 0) {
      p.hp = Math.max(0, p.hp - rem);
    }

    // Apply Elite mod ailments to player when hit lands
    if (!p.isDead && p.hp > 0 && attackerMods && attackerMods.length > 0) {
      for (const mod of attackerMods) {
        const ailment = ENEMY_MOD_META[mod]?.ailment;
        if (!ailment) continue;
        applyHitAilment(p.ailments, {
          ailment,
          baseHitDamage: baseDamage,
          dealtDamage: finalDmg,
          targetMaxHp: p.maxHp,
          targetMaxEs: p.maxEnergyShield,
          targetTier: 'player',
          isCrit: false,
          chancePct: 65,
          statusEfficiencyPct: 0,
          useBuildupOrbs: false,
          rng: this.combatRng,
        });
      }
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
      esBroken,
      impactAngle,
      hpRatioAfter: p.maxHp > 0 ? p.hp / p.maxHp : 0,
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
    if (this.worldMode === 'sandbox') {
      const radial = Math.hypot(e.x, e.z);
      if (radial > this.arenaRadius - e.radius) {
        const s = (this.arenaRadius - e.radius) / radial;
        e.x *= s;
        e.z *= s;
      }
    } else if (this.worldMode === 'village_hub') {
      e.x = clamp(e.x, VILLAGE_HUB_BOUNDS.minX + e.radius + 1.2, VILLAGE_HUB_BOUNDS.maxX - e.radius - 1.2);
      e.z = clamp(e.z, VILLAGE_HUB_BOUNDS.minZ + e.radius + 1.2, VILLAGE_HUB_BOUNDS.maxZ - e.radius - 1.2);
    } else {
      e.x = clamp(e.x, ACT1_BOUNDS.minX + e.radius + 1.5, ACT1_BOUNDS.maxX - e.radius - 1.5);
      e.z = clamp(e.z, ACT1_BOUNDS.minZ + e.radius + 1.5, ACT1_BOUNDS.maxZ - e.radius - 1.5);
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

  private breakDestructibleProp(prop: DestructiblePropState, feedback: WorldStepFeedback): void {
    if (prop.broken) return;
    prop.broken = true;
    feedback.brokenDestructibles.push({
      id: prop.id,
      kind: prop.kind,
      x: prop.x,
      z: prop.z,
    });

    // Lean reward roll: small chance of 1–3 coins or +1 flask charge, never floods loot
    if (this.combatRng.chance(0.26)) {
      const amt = this.combatRng.int(1, 3);
      this.spawnGroundDrop(prop.x, prop.z, { kind: 'gold_coins', amount: amt }, feedback);
    } else if (this.combatRng.chance(0.18)) {
      this.grantFlaskChargesOnKill(1);
    }
  }

  private checkDestructibleRollSmash(
    px: number,
    pz: number,
    pRadius: number,
    feedback: WorldStepFeedback
  ): void {
    if (this.worldMode !== 'act1_prologue' || this.destructibles.length === 0) return;
    for (const prop of this.destructibles) {
      if (prop.broken) continue;
      if (Math.hypot(prop.x - px, prop.z - pz) <= pRadius + prop.radius + 0.22) {
        this.breakDestructibleProp(prop, feedback);
      }
    }
  }

  private checkDestructibleMeleeSmash(
    px: number,
    pz: number,
    facingAngle: number,
    effRange: number,
    isRadialNova: boolean,
    halfArcRad: number,
    feedback: WorldStepFeedback
  ): void {
    if (this.worldMode !== 'act1_prologue' || this.destructibles.length === 0) return;
    for (const prop of this.destructibles) {
      if (prop.broken) continue;
      const dx = prop.x - px;
      const dz = prop.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > effRange + prop.radius + 0.32) continue;
      if (!isRadialNova && dist > 0.35) {
        const angleTo = Math.atan2(dx, dz);
        if (Math.abs(wrapAngle(angleTo - facingAngle)) > halfArcRad + 0.28) continue;
      }
      this.breakDestructibleProp(prop, feedback);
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

    const mainVisual = this.inventory.getEquipped('mainHand')?.def.visualWeaponKind ?? 'none';
    const isHeavySkill = Boolean(isRadialNova || (compSkill && dmgMult >= 1.35));
    const meleeWeight = resolveWeaponImpactWeight(mainVisual, isHeavySkill);

    // Visual 3D Ring Burst for Non-basic skills!
    if (pattern !== 'basic_combo') {
      const burstColor = compSkill?.def.accentHex ?? '#63B3ED';
      const bx = p.position.x + (isRadialNova ? 0 : Math.sin(p.facingAngle) * 1.15);
      const bz = p.position.z + (isRadialNova ? 0 : Math.cos(p.facingAngle) * 1.15);
      feedback.skillBursts.push({
        x: bx,
        z: bz,
        radius: effRange,
        colorHex: burstColor,
      });
      if (isRadialNova || isHeavySkill) {
        feedback.corpseImpulses.push({
          x: bx,
          z: bz,
          radius: effRange + 1.2,
          force: isHeavySkill ? 4.2 : 2.8,
        });
      }
    }

    let totalDealt = 0;
    let anyCrit = false;
    let maxHitstop = 0;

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
        weaponWeight: meleeWeight,
        surfaceKind: 'wood',
        overkillRatio: 0,
        isArrow: false,
        cameraKickStrength: computeCameraKickStrength(meleeWeight, strike.isCrit, false),
      });
      maxHitstop = Math.max(maxHitstop, computeHitstopSec(meleeWeight, strike.isCrit, false));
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
      const shockMult = e.ailments.shock ? 1 + e.ailments.shock.increasedDmgPct / 100 : 1.0;
      let finalDmg = strike.totalDamage * dmgMult * shockMult;
      if (compSkill?.extraLightningPct) {
        finalDmg *= 1 + compSkill.extraLightningPct / 100;
      }
      if (compSkill?.addedFlatHoly) {
        finalDmg += compSkill.addedFlatHoly * 0.8;
      }
      const roundedDmg = Math.max(1, Math.floor(finalDmg));

      const hpBefore = e.hp;
      e.hp = Math.max(0, e.hp - roundedDmg);
      e.hitFlash = 1.0;
      this.lastHitEnemyId = e.id;
      this.lastHitEnemyTimer = 3.5;

      const domType = compSkill?.def.forcedDominantElement ?? strike.dominantType;
      const kbDirX = centerDist > 1e-4 ? dx / centerDist : Math.sin(p.facingAngle);
      const kbDirZ = centerDist > 1e-4 ? dz / centerDist : Math.cos(p.facingAngle);
      const impactAngle = Math.atan2(kbDirX, kbDirZ);
      const impact = this.recordEnemyHitImpact(e, {
        angle: impactAngle,
        damage: roundedDmg,
        hpBefore,
        weaponWeight: meleeWeight,
        damageType: domType,
        isCrit: strike.isCrit,
        isArrow: false,
        isDot: false,
      });

      const isKill = e.hp <= 0;
      if (isKill) {
        this.handleEnemyKilled(e, impactAngle, strike.isCrit, feedback, impact);
      } else {
        const preCritBase = strike.isCrit
          ? finalDmg / Math.max(1.0, sheet.critMultiplierPct / 100)
          : finalDmg;
        this.applyAilmentFromPlayerHit(
          e,
          sheet,
          compSkill,
          Math.max(1, preCritBase),
          roundedDmg,
          strike.isCrit
        );
        if (e.rarity === 'normal') {
          e.aiState = 'hitstun';
          e.stateTimer = 0.2;
          e.vx = kbDirX * 2.6;
          e.vz = kbDirZ * 2.6;
        }
      }

      totalDealt += roundedDmg;
      if (strike.isCrit) anyCrit = true;

      const profile = getEnemyPhysicsProfile(e.kind);
      feedback.hits.push({
        dummyId: e.id,
        targetKind: e.kind,
        isKill,
        impactAngle,
        worldX: e.x,
        worldZ: e.z,
        damage: roundedDmg,
        isCrit: strike.isCrit,
        isUnarmed: sheet.weapon.isUnarmed,
        dominantType: domType,
        colorHex: DAMAGE_TYPE_META[domType].hexColor,
        weaponWeight: meleeWeight,
        surfaceKind: profile.surfaceKind,
        overkillRatio: impact.overkillRatio,
        isArrow: false,
        deathStyle: isKill ? e.deathStyle : undefined,
        cameraKickStrength: computeCameraKickStrength(meleeWeight, strike.isCrit, isKill),
      });
      maxHitstop = Math.max(maxHitstop, computeHitstopSec(meleeWeight, strike.isCrit, isKill));
    }

    this.checkDestructibleMeleeSmash(
      p.position.x,
      p.position.z,
      p.facingAngle,
      effRange,
      isRadialNova,
      halfArcRad,
      feedback
    );

    if (feedback.hits.length > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, maxHitstop);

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
          feedback.corpseImpulses.push({
            x: p.position.x,
            z: p.position.z,
            radius: sheet.skillMods.qiWaveRadius + 0.8,
            force: 3.8,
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
                weaponWeight: 'medium',
                surfaceKind: 'wood',
                overkillRatio: 0,
                isArrow: false,
                cameraKickStrength: computeCameraKickStrength('medium', waveStrike.isCrit, false),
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
              const hpBefore = e.hp;
              e.hp = Math.max(0, e.hp - waveDmg);
              e.hitFlash = 1.0;
              this.lastHitEnemyId = e.id;
              this.lastHitEnemyTimer = 3.5;
              const waveAngle = Math.atan2(e.x - p.position.x, e.z - p.position.z);
              const waveImpact = this.recordEnemyHitImpact(e, {
                angle: waveAngle,
                damage: waveDmg,
                hpBefore,
                weaponWeight: 'medium',
                damageType: 'lightning',
                isCrit: waveStrike.isCrit,
                isArrow: false,
                isDot: false,
              });
              const waveKilled = e.hp <= 0;
              if (waveKilled) {
                this.handleEnemyKilled(e, waveAngle, waveStrike.isCrit, feedback, waveImpact);
              } else {
                this.applyAilmentFromPlayerHit(
                  e,
                  sheet,
                  null,
                  waveDmg,
                  waveDmg,
                  waveStrike.isCrit
                );
                if (e.rarity === 'normal') {
                  e.aiState = 'hitstun';
                  e.stateTimer = 0.22;
                }
              }
              const profile = getEnemyPhysicsProfile(e.kind);
              feedback.hits.push({
                dummyId: e.id,
                targetKind: e.kind,
                isKill: waveKilled,
                impactAngle: waveAngle,
                worldX: e.x,
                worldZ: e.z,
                damage: waveDmg,
                isCrit: waveStrike.isCrit,
                isUnarmed: true,
                dominantType: 'lightning',
                colorHex: DAMAGE_TYPE_META.lightning.hexColor,
                weaponWeight: 'medium',
                surfaceKind: profile.surfaceKind,
                overkillRatio: waveImpact.overkillRatio,
                isArrow: false,
                deathStyle: waveKilled ? e.deathStyle : undefined,
                cameraKickStrength: computeCameraKickStrength('medium', waveStrike.isCrit, waveKilled),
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

      if (this.worldMode === 'sandbox') {
        const maxRadial = this.arenaRadius - p.radius;
        const r = lengthVec2(p.position);
        if (r > maxRadial && r > 1e-5) {
          const scale = maxRadial / r;
          p.position.x *= scale;
          p.position.z *= scale;
        }
      } else if (this.worldMode === 'village_hub') {
        p.position.x = clamp(
          p.position.x,
          VILLAGE_HUB_BOUNDS.minX + p.radius + 1.0,
          VILLAGE_HUB_BOUNDS.maxX - p.radius - 1.0
        );
        p.position.z = clamp(
          p.position.z,
          VILLAGE_HUB_BOUNDS.minZ + p.radius + 1.0,
          VILLAGE_HUB_BOUNDS.maxZ - p.radius - 1.0
        );
      } else {
        p.position.x = clamp(
          p.position.x,
          ACT1_BOUNDS.minX + p.radius + 1.5,
          ACT1_BOUNDS.maxX - p.radius - 1.5
        );
        p.position.z = clamp(
          p.position.z,
          ACT1_BOUNDS.minZ + p.radius + 1.5,
          ACT1_BOUNDS.maxZ - p.radius - 1.5
        );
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

    const interpPos = lerpVec2(p.prevPosition, p.position, k);
    return {
      appearanceId: p.appearanceId,
      position: interpPos,
      groundY: this.getGroundHeightAt(interpPos.x, interpPos.z),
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
