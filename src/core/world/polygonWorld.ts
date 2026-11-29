import {
  ComputedManualSheet,
  DAMAGE_TYPE_META,
  DamageType,
  rollStrikeDamage,
} from '../combat/arpgManualStats';
import { InventorySystem, SpatialItemGrid } from '../inventory/inventorySystem';
import { ItemAudioMaterial } from '../items/itemDefinitions';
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
    classTitle: 'Странник Безднарей',
    heightPctLabel: '100% (Базовый рост)',
    baseAttrsLabel: '10 STR / 10 DEX / 10 INT',
    summary:
      'Классическая базовая кукла тестового полигона с равномерным распределением 30 стартовых характеристик.',
  },
  leva_junior: {
    id: 'leva_junior',
    name: 'Лёва младший',
    classTitle: 'Монах (Первый класс)',
    heightPctLabel: '90% (Компактный и юркий)',
    baseAttrsLabel: '6 STR / 14 DEX / 10 INT',
    summary:
      'Первый именной класс сервера: стартовый профиль Монаха (6/14/10), Пустая Ладонь, Сферы Резонанса Ци, осветлённая причёска, пиксельное лицо и фирменные шорты со Шреками.',
  },
};

export type InteractiveStationKind = 'chest' | 'craft' | 'generator' | 'mirror';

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
  worldX: number;
  worldZ: number;
  damage: number;
  isCrit: boolean;
  isUnarmed: boolean;
  dominantType: DamageType;
  colorHex: string;
}

export interface SkillBurstVisualEvent {
  x: number;
  z: number;
  radius: number;
  colorHex: string;
}

export interface WorldStepFeedback {
  hits: CombatHitFeedback[];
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

  // Sprint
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
  hasCloak: boolean;
  hasBeltLantern: boolean;
  hasShield: boolean;
  mainHandVisual: 'none' | 'sword' | 'quarterstaff';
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

  public readonly dummies: TrainingDummyState[] = [];
  public readonly player: PlayerSimState;

  private readonly fidgetRng: SeededRandom;
  private readonly combatRng: SeededRandom;
  private tickCounter = 0;
  private lastFidgetWasScratch = false;
  private hitstopTimer = 0;
  private pendingStationApproach: InteractiveStationKind | null = null;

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
    }
  }

  public getActiveOpenStation(): InteractiveStationKind | null {
    if (this.chest.isOpen) return 'chest';
    if (this.craftingTable.isOpen) return 'craft';
    if (this.itemGenerator.isOpen) return 'generator';
    if (this.appearanceMirror.isOpen) return 'mirror';
    return null;
  }

  public closeAllStations(): InteractiveStationKind | null {
    const prev = this.getActiveOpenStation();
    this.chest.isOpen = false;
    this.craftingTable.isOpen = false;
    this.itemGenerator.isOpen = false;
    this.appearanceMirror.isOpen = false;
    this.pendingStationApproach = null;
    return prev;
  }

  private openStationImmediate(kind: InteractiveStationKind): void {
    this.closeAllStations();
    if (kind === 'chest') this.chest.isOpen = true;
    else if (kind === 'craft') this.craftingTable.isOpen = true;
    else if (kind === 'generator') this.itemGenerator.isOpen = true;
    else if (kind === 'mirror') this.appearanceMirror.isOpen = true;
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

    const kinds: InteractiveStationKind[] = ['craft', 'generator', 'mirror', 'chest'];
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
  }

  public getSkillCooldownRemaining(skillId: string): number {
    return Math.max(0, this.player.skillCooldowns[skillId] ?? 0);
  }

  public step(input: PlayerInputCommand, dt = PolygonWorld.FIXED_DT): WorldStepFeedback {
    this.tickCounter++;
    const feedback: WorldStepFeedback = {
      hits: [],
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

    return feedback;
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
        worldX: d.x,
        worldZ: d.z,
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
      hasCloak: vis.hasCloak,
      hasBeltLantern: vis.hasBeltLantern,
      hasShield: vis.hasShield,
      mainHandVisual: vis.mainHandVisual,
    };
  }
}
