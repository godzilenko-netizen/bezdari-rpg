import {
  AILMENT_META,
  getActiveAilmentBadges,
  getActiveBuildupOrbs,
} from '../core/combat/ailmentSystem';
import {
  ALL_DAMAGE_TYPES,
  ALL_RESISTANCE_TYPES,
  BaseAttributes,
  DAMAGE_TYPE_META,
} from '../core/combat/arpgManualStats';
import {
  GameSettings,
  KEYBIND_ACTION_LIST,
  KeybindActionId,
  LightingPresetId,
  OverheadBarMode,
  ShadowQuality,
  VISUAL_PRESETS,
  VisualPresetId,
  applyVisualPresetToDisplay,
  commitCustomVisualOverride,
  createDefaultKeybinds,
  createDefaultSettings,
  formatKeyCodeLabel,
  rebindKeyAction,
} from '../core/config/settings';
import {
  CRAFTING_STONES,
  CraftingStoneId,
  GENERATOR_SLOT_PRESETS,
} from '../core/crafting/craftingAndGenerator';
import { ItemInstance, SpatialItemGrid } from '../core/inventory/inventorySystem';
import {
  ArmorBaseArchetypeId,
  EquipmentSlotId,
  ItemAudioMaterial,
  ItemRarity,
} from '../core/items/itemDefinitions';
import { DiagnosticLogger } from '../core/logging/logger';
import { clamp } from '../core/math/vec2';
import { SaveSummaryInfo } from '../core/persistence/saveSystem';
import {
  ALL_HOTBAR_SLOTS,
  ALL_SUPPORT_GEM_IDS,
  HotbarSlotId,
  JEWELLER_ORB_META,
  JewellerOrbKind,
  MAX_SKILL_SOCKETS,
  SKILL_GEM_CIRCLES,
  SUPPORT_GEM_DEFINITIONS,
  SUPPORT_GEM_TIERS,
  SupportGemAttribute,
  SupportGemId,
  canExpandSkillSocketsWithOrb,
} from '../core/skills/activeSkillsAndSockets';
import {
  PassiveNodeTierKind,
  getSkillTreeForClass,
} from '../core/skills/classSkillTree';
import { AppStateMachine } from '../core/state/appStateMachine';
import {
  ACT1_BOSS_ARENA_CENTER,
  ACT1_BRIDGE_CENTER,
  ACT1_FORD_CENTER,
  ACT1_HUB_PORTAL_POS,
  ACT1_RIFT_POS,
  ACT1_SWORD_POS,
  ACT1_VILLAGE_GATE_POS,
} from '../core/world/act1Data';
import {
  ALL_HUB_NPCS,
  GAMBLER_CASINO_SLOTS,
  HUB_NPC_DEFINITIONS,
  HubNpcId,
  STARTER_QUESTS,
  computeGamblerSlotCost,
  computeItemVendorSellGold,
} from '../core/world/hubNpcSystem';
import { VendorShopSystem } from '../core/world/vendorShopSystem';
import {
  VILLAGE_HUB_EXIT_POS,
  VILLAGE_HUB_STASH_POS,
  VILLAGE_HUB_WAYPOINT_POS,
} from '../core/world/villageHubData';
import {
  CHARACTER_APPEARANCES,
  CharacterAppearanceId,
  GroundLootDrop,
  InteractiveStationKind,
  InterpolatedPlayerView,
  PolygonWorld,
} from '../core/world/polygonWorld';
import { CharacterPreviewViewport } from '../render/actors/characterPreviewViewport';
import { ScreenProjection } from '../render/pipeline/worldRenderer';
import {
  CHANGELOG_HISTORY,
  CODEX_CATEGORIES,
  CURRENT_GAME_VERSION,
  CURRENT_VERSION_TITLE,
  CodexChipSpec,
} from './versionCodexData';
import poeCornerLeftUrl from '../assets/hud/poe_corner_left_frame.png';
import poeCornerRightUrl from '../assets/hud/poe_corner_right_frame.png';
import stoneTileUrl from '../assets/hud/hud_dark_stone_tile.png';

const HUD_SVG = {
  menu: `<svg viewBox="0 0 24 24" class="hud-svg-ico"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>`,
  stats: `<svg viewBox="0 0 24 24" class="hud-svg-ico"><circle cx="12" cy="7.5" r="3.6" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M5.5 19.5c.8-3.8 3.3-5.8 6.5-5.8s5.7 2 6.5 5.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" class="hud-svg-ico"><path d="M7 9V7a5 5 0 0 1 10 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 9h14l1 10.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5L5 9Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 13h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  passives: `<svg viewBox="0 0 24 24" class="hud-svg-ico"><circle cx="12" cy="5" r="2.2" fill="currentColor"/><circle cx="6" cy="17.5" r="2.2" fill="currentColor"/><circle cx="18" cy="17.5" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 7.2v2.3M10 13.7l-2.6 2.3M14 13.7l2.6 2.3" stroke="currentColor" stroke-width="1.7"/></svg>`,
  skills: `<svg viewBox="0 0 24 24" class="hud-svg-ico"><path d="M12 3c2.8 3.2 4.8 5.8 4.8 9.2a4.8 4.8 0 1 1-9.6 0c0-1.6.6-3.1 1.6-4.5.3 1.4 1.1 2.2 2 2.4-.5-2.6.2-5 1.2-7.1Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  sockets: `<svg viewBox="0 0 24 24" class="hud-svg-ico"><polygon points="12,3 20,9.5 17,20 7,20 4,9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><polygon points="12,7.5 16,11 14.5,16.5 9.5,16.5 8,11" fill="currentColor" opacity="0.45"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" class="hud-svg-ico"><circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M18.2 5.8l-1.7 1.7M7.5 16.5l-1.7 1.7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
};

function buildFlaskBottleSvg(
  kind: 'life' | 'mana',
  clipId: string,
  tier: 5 | 4 | 3 | 2 | 1 = 5
): string {
  const gradTop = kind === 'life' ? '#df3b2f' : '#3a8bf2';
  const gradMid = kind === 'life' ? '#8f1210' : '#184499';
  const gradBot = kind === 'life' ? '#3d0505' : '#081840';
  const meniscus = kind === 'life' ? '#ff8b7a' : '#8ac8ff';
  const rimStroke = tier <= 2 ? '#e2b86b' : '#b8945c';

  // Visual bottle silhouette scales with Flask Tier (T5 slim vial -> T1 wide ornate vessel)
  const bodyPath =
    tier === 5
      ? 'M18 19 L26 19 L26 28 C31 32 34 39 34 50 C34 62 30 70 22 70 C14 70 10 62 10 50 C10 39 13 32 18 28 Z'
      : tier === 4
        ? 'M17 19 L27 19 L27 27 C33 31 37 38 37 49 C37 62 31.5 70 22 70 C12.5 70 7 62 7 49 C7 38 11 31 17 27 Z'
        : tier === 3
          ? 'M16.5 18.5 L27.5 18.5 L27.5 26 C35 29.5 39 36.5 39 48.5 C39 62.5 33 70.5 22 70.5 C11 70.5 5 62.5 5 48.5 C5 36.5 9 29.5 16.5 26 Z'
          : tier === 2
            ? 'M16 18 L28 18 L29 25 L39 34 L38 59 L29 70.5 L15 70.5 L6 59 L5 34 L15 25 Z'
            : 'M15.5 17.5 L28.5 17.5 L29.5 24.5 C37.5 27.5 40.5 36 40 49 C39.5 63 33 71 22 71 C11 71 4.5 63 4 49 C3.5 36 6.5 27.5 14.5 24.5 Z';

  const ornateBand =
    tier <= 2
      ? `<path d="M9 48 Q22 52 35 48" fill="none" stroke="${rimStroke}" stroke-width="1.6" opacity="0.82"/>`
      : '';

  return `
    <svg viewBox="0 0 44 76" class="flask-bottle-svg" aria-hidden="true">
      <defs>
        <clipPath id="${clipId}">
          <path d="${bodyPath}"/>
        </clipPath>
        <linearGradient id="${clipId}_liq" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${gradTop}"/>
          <stop offset="55%" stop-color="${gradMid}"/>
          <stop offset="100%" stop-color="${gradBot}"/>
        </linearGradient>
      </defs>
      <rect x="17" y="4" width="10" height="8" rx="1.5" fill="#6e4b2c" stroke="#2c1b0e" stroke-width="1.3"/>
      <rect x="14.5" y="12" width="15" height="6" rx="1.5" fill="${rimStroke}" stroke="#24190c" stroke-width="1.3"/>
      <path d="${bodyPath}" fill="#0b0d12" stroke="#8f7552" stroke-width="1.7"/>
      <g clip-path="url(#${clipId})">
        <rect class="flask-svg-liquid" x="3" y="19" width="38" height="52" fill="url(#${clipId}_liq)"/>
        <rect class="flask-svg-meniscus" x="3" y="19" width="38" height="2.6" fill="${meniscus}" opacity="0.84"/>
      </g>
      ${ornateBand}
      <path d="M13.5 35 C11 41 11 54 14.5 62" fill="none" stroke="rgba(255,248,235,0.42)" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M31.5 38 C33.5 44 33.5 54 31 60" fill="none" stroke="rgba(0,0,0,0.48)" stroke-width="2" stroke-linecap="round"/>
      <path d="${bodyPath}" fill="none" stroke="${rimStroke}" stroke-width="1.4" opacity="0.78"/>
    </svg>
  `;
}

/**
 * Generates the Path of Exile 2 style 12-segment glowing azure Energy Shield ring SVG around the HP Orb.
 */
function buildEnergyShieldRingSvg(): string {
  const cx = 80;
  const cy = 80;
  const r = 72.5;
  const segCount = 12;
  const startDeg = 110; // ~7:30 clockwise from 3 o'clock (leaves clean symmetric gap at 6 o'clock spike)
  const totalSweep = 320;
  const stepDeg = totalSweep / segCount;
  const gapDeg = 3.4;

  const polar = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return { x: +(cx + r * Math.cos(rad)).toFixed(2), y: +(cy + r * Math.sin(rad)).toFixed(2) };
  };

  const trackPaths: string[] = [];
  const fillPaths: string[] = [];
  for (let i = 0; i < segCount; i++) {
    const a0 = startDeg + i * stepDeg + gapDeg * 0.5;
    const a1 = startDeg + (i + 1) * stepDeg - gapDeg * 0.5;
    const p0 = polar(a0);
    const p1 = polar(a1);
    const d = `M ${p0.x} ${p0.y} A ${r} ${r} 0 0 1 ${p1.x} ${p1.y}`;
    trackPaths.push(`<path class="es-seg-track" d="${d}"/>`);
    fillPaths.push(
      `<path class="es-seg-fill" data-es-seg="${i}" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="0" d="${d}"/>`
    );
  }

  return `
    <svg id="orb-es-ring-svg" class="orb-es-ring-svg hidden" viewBox="0 0 160 160" aria-hidden="true">
      <defs>
        <linearGradient id="es_arc_grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#d6f4ff"/>
          <stop offset="45%" stop-color="#5cc4ff"/>
          <stop offset="100%" stop-color="#2276e6"/>
        </linearGradient>
      </defs>
      <g class="es-ring-tracks">${trackPaths.join('')}</g>
      <g class="es-ring-fills">${fillPaths.join('')}</g>
    </svg>
  `;
}

export type ActiveBuildWindowId = 'none' | 'passives' | 'active_tree' | 'support_gems' | 'sockets';

export interface UiCallbacks {
  onSettingsUpdated: (next: GameSettings) => void;
  onResetPlayer: () => void;
  onRegenerateSeed: (newSeed: number) => void;
  onQuitGame: () => void;
  onUiSound: (heavy?: boolean) => void;
  onEquipAudio: (material: ItemAudioMaterial, equipping: boolean) => void;
  onStationLabelClicked: (kind: InteractiveStationKind) => void;
  onStationClosedByUi: () => void;
  onHotbarSkillClicked?: (slot: HotbarSlotId) => void;
  onContinueSavedGame?: () => void;
  onStartNewGame?: () => void;
  onOpenClassSelect?: () => void;
  onStartPrologueHero?: (appearanceId: CharacterAppearanceId) => void;
  onStartSandboxPolygon?: () => void;
  onHubNpcClicked?: (npcId: HubNpcId) => void;
  onWaypointClicked?: () => void;
  onPortalTransitionClicked?: (targetMode: 'village_hub' | 'act1_prologue') => void;
  onHubStashClicked?: () => void;
  onVendorPurchased?: () => void;
  onManualSaveGame?: () => void;
  onAutoSaveRequested?: () => void;
  onWeaponSetSwapped?: () => void;
  onGroundLootClicked?: (dropId: string) => void;
}

interface FloatingDamageEntry {
  el: HTMLElement;
  worldX: number;
  worldY: number;
  worldZ: number;
  age: number;
  maxAge: number;
}

interface PaperdollSlotSpec {
  slot: EquipmentSlotId;
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
  cosmetic?: boolean;
}

type ItemSourceRef =
  | { kind: 'bag'; col: number; row: number }
  | { kind: 'chest'; col: number; row: number }
  | { kind: 'equip'; slot: EquipmentSlotId }
  | { kind: 'craft' };

interface ActiveHeldItem {
  item: ItemInstance;
  origin: ItemSourceRef;
  startX: number;
  startY: number;
  movedEnoughForDrag: boolean;
  stickyClickMode: boolean;
}

const CELL_PX = 54;

/**
 * 10 Canonical Combat Slots + 1 Cosmetic Cloak + 2 PoE 2 Flask Slots right below Belt across the 648px x 436px Stone Stage.
 */
const PAPERDOLL_SLOTS: readonly PaperdollSlotSpec[] = [
  { slot: 'mainHand', label: 'Осн. оружие', left: 44, top: 44, width: 108, height: 174 },
  { slot: 'gloves', label: 'Перчатки', left: 44, top: 234, width: 108, height: 108 },
  { slot: 'ring1', label: 'Кольцо 1', left: 174, top: 272, width: 70, height: 70 },

  { slot: 'helm', label: 'Шлем', left: 264, top: 12, width: 120, height: 96 },
  { slot: 'chest', label: 'Нагрудник', left: 264, top: 116, width: 120, height: 144 },
  { slot: 'belt', label: 'Пояс', left: 264, top: 268, width: 120, height: 50 },
  { slot: 'flaskLife', label: 'Флакон [1]', left: 264, top: 326, width: 56, height: 98 },
  { slot: 'flaskMana', label: 'Флакон [2]', left: 328, top: 326, width: 56, height: 98 },

  { slot: 'amulet', label: 'Амулет', left: 404, top: 64, width: 70, height: 70 },
  { slot: 'ring2', label: 'Кольцо 2', left: 404, top: 272, width: 70, height: 70 },

  { slot: 'offHand', label: 'Втор. / Щит', left: 496, top: 44, width: 108, height: 174 },
  { slot: 'boots', label: 'Сапоги', left: 496, top: 234, width: 108, height: 108 },

  {
    slot: 'cosmeticCloak',
    label: 'Накидка',
    left: 404,
    top: 152,
    width: 70,
    height: 102,
    cosmetic: true,
  },
];

export class GameUiController {
  private readonly root: HTMLElement;
  private settings: GameSettings;
  private inventoryOpen = false;
  private statsOpen = false;
  private activeBuildWindow: ActiveBuildWindowId = 'none';
  private selectedPassiveNodeId: string | null = null;
  private selectedActiveSkillId: string | null = null;
  private selectedSupportGemId: SupportGemId = 'sup_heavy_impact';

  // Passive tree pan/zoom state (large constellation board 2000x1400)
  private passivePanX = 0;
  private passivePanY = 0;
  private passiveZoom = 0.92;
  private passiveViewInitialized = false;
  private passiveDragging = false;
  private passiveDragMoved = false;
  private passiveDragStart = { x: 0, y: 0, panX: 0, panY: 0 };

  // Skill drag & drop from [G] onto the hotbar
  private skillDrag: { skillId: string; icon: string } | null = null;
  private popoverSlot: HotbarSlotId | null = null;
  private passiveViewportEl!: HTMLElement;
  private skillGhostEl!: HTMLElement;
  private skillTooltipEl!: HTMLElement;
  private hotbarPopoverEl!: HTMLElement;
  private codexModalOpen = false;
  private altInspectHeld = false;
  private hoveredTooltipItem: { item: ItemInstance; hint: string; x: number; y: number } | null =
    null;

  // Test Item Generator state
  private genSelectedIlvl: number | 'hero' = 'hero';
  private genSelectedRarity: ItemRarity = 'normal';
  private genSelectedArchetype: ArmorBaseArchetypeId | 'auto' = 'auto';
  private genSendToCraftSlot = false;
  private lastCraftFeedback =
    'Поместите предмет в гнездо (перетащите или нажмите ПКМ по вещи в рюкзаке) и выберите камень крафта.';

  private lastRenderedInvVersion = -1;
  private lastOpenStation: InteractiveStationKind | null = null;
  private lastFlaskSig = '';

  private mainMenuEl!: HTMLElement;
  private classSelectEl!: HTMLElement;
  private classSelectPedestalsEl!: HTMLElement;
  private classSelectInfoEl!: HTMLElement;
  private hoveredClassSlot = 0;
  private selectedClassSlot = 0;
  private lastRenderedClassSlotKey = '';
  private storyModalEl!: HTMLElement;
  private codexModalEl!: HTMLElement;
  private codexTabViewEl!: HTMLElement;
  private changelogTabViewEl!: HTMLElement;
  private codexDetailBoxEl!: HTMLElement;
  private pauseModalEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private polygonHudEl!: HTMLElement;
  private zoneNameEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private invGoldReadoutEl!: HTMLElement;
  private monologueBannerEl!: HTMLElement;
  private monologueSpeakerEl!: HTMLElement;
  private monologueTextEl!: HTMLElement;
  private lastMonologueKey = '';
  private tabMapOverlayEl!: HTMLElement;
  private tabMapCanvasEl!: HTMLCanvasElement;
  private tabMapHeld = false;
  private hubNpcDrawerEl!: HTMLElement;
  private hubNpcContentEl!: HTMLElement;
  private lastRenderedNpcKey = '';
  private lastOpenedNpcId: HubNpcId | null = null;
  private vendorActiveTab = 0;
  private vendorViewMode: 'shop' | 'quest' = 'shop';
  private vendorSearchQuery = '';
  private vendorFeedbackMsg = '';
  private lastGamblerReveal: { name: string; rarity: ItemRarity; jackpot: boolean } | null = null;
  private questTrackerEl!: HTMLElement;
  private lastQuestTrackerKey = '';

  // 3 Dedicated Build Windows ([P], [K], [G])
  private passiveTreeWinEl!: HTMLElement;
  private passivePtsBadgeEl!: HTMLElement;
  private passiveBoardEl!: HTMLElement;
  private passiveInspectorEl!: HTMLElement;

  private activeTreeWinEl!: HTMLElement;
  private activePtsBadgeEl!: HTMLElement;
  private activeBoardEl!: HTMLElement;
  private activeInspectorEl!: HTMLElement;

  private supportGemsWinEl!: HTMLElement;
  private supportGemsBadgeEl!: HTMLElement;
  private supportGemsBodyEl!: HTMLElement;
  private selectedSupportAttrTab: SupportGemAttribute = 'str';
  private socketFeedbackMsg = '';

  private skillSocketsWinEl!: HTMLElement;
  private socketsListEl!: HTMLElement;
  private supportPaletteEl!: HTMLElement;

  private statsDrawerEl!: HTMLElement;
  private statsHeroBannerEl!: HTMLElement;
  private statsTablesColEl!: HTMLElement;
  private attrListEl!: HTMLElement;
  private previewViewport: CharacterPreviewViewport | null = null;

  private chestDrawerEl!: HTMLElement;
  private chestGridEl!: HTMLElement;
  private craftDrawerEl!: HTMLElement;
  private craftTargetSlotEl!: HTMLElement;
  private craftFeedbackEl!: HTMLElement;
  private craftLevelLabelEl!: HTMLElement;
  private generatorDrawerEl!: HTMLElement;
  private trashDropZoneEl!: HTMLElement;
  private genBagDeleteListEl!: HTMLElement;
  private mirrorDrawerEl!: HTMLElement;
  private mirrorCardsWrapEl!: HTMLElement;
  private summonDrawerEl!: HTMLElement;
  private summonCountEl!: HTMLElement;
  private summonLevelValEl!: HTMLElement;
  private summonLevelInputEl!: HTMLInputElement;

  private inventoryDrawerEl!: HTMLElement;
  private paperdollStageEl!: HTMLElement;
  private bagGridEl!: HTMLElement;
  private tooltipEl!: HTMLElement;
  private heldGhostEl!: HTMLElement;
  private worldLabelsEl!: HTMLElement;
  private lootLabelsLayerEl!: HTMLElement;
  private heroStatusBarEl!: HTMLElement;
  private continueGameBtnEl!: HTMLButtonElement;
  private wsTab1El!: HTMLButtonElement;
  private wsTab2El!: HTMLButtonElement;
  private badgeAttrEl!: HTMLElement;
  private badgePassiveEl!: HTMLElement;
  private badgeGemsEl!: HTMLElement;
  private enemyBarsLayerEl!: HTMLElement;
  private damageVignetteEl!: HTMLElement;
  private zoneFadeEl!: HTMLElement;
  private damageFlashTimer = 0;
  private zoneFadeTimer = 0;
  private listeningKeybindAction: KeybindActionId | null = null;
  private topEnemyBarEl!: HTMLElement;
  private zoneSubEl!: HTMLElement;
  private deathOverlayEl!: HTMLElement;
  private deathKillerTextEl!: HTMLElement;
  private respawnBtnEl!: HTMLButtonElement;
  private readonly lootLabelEls = new Map<string, HTMLElement>();
  private readonly enemyOverheadEls = new Map<
    string,
    {
      el: HTMLElement;
      buildupEl: HTMLElement;
      nameEl: HTMLElement;
      fillEl: HTMLElement;
      statusEl: HTMLElement;
      lastName: string;
      lastPct: string;
      lastHovered: boolean;
      lastBuildupKey: string;
      lastStatusKey: string;
      lastRarity: string;
    }
  >();
  private lastTopEnemyKey = '';
  private lastHeroStatusKey = '';
  private debugOverlayEl!: HTMLElement;
  private debugStatsEl!: HTMLElement;
  private debugLogsEl!: HTMLElement;

  // Path of Exile Split-Corner HUD refs
  private hpOrbEl!: HTMLElement;
  private hpOrbFillEl!: HTMLElement;
  private hpReadoutEl!: HTMLElement;
  private esRingSvgEl!: SVGSVGElement;
  private esRingSegEls: SVGPathElement[] = [];
  private mpOrbFillEl!: HTMLElement;
  private mpReadoutEl!: HTMLElement;
  private staminaFillEl!: HTMLElement;
  private xpFillEl!: HTMLElement;
  private levelPlaqueEl!: HTMLElement;
  private qiSpheresHudEl!: HTMLElement;
  private dodgePipsContainerEl!: HTMLElement;
  private flaskLifeHudEl!: HTMLElement;
  private flaskManaHudEl!: HTMLElement;
  private lastHudLifeTier = 5;
  private lastHudManaTier = 5;

  private readonly damageFloaters: FloatingDamageEntry[] = [];
  private heldState: ActiveHeldItem | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  constructor(
    container: HTMLElement,
    private readonly stateMachine: AppStateMachine,
    private world: PolygonWorld,
    initialSettings: GameSettings,
    private readonly logger: DiagnosticLogger,
    private readonly callbacks: UiCallbacks
  ) {
    this.root = container;
    this.settings = structuredClone(initialSettings);
    this.applyHudScale();
    this.buildDom();
    this.bindGlobalPointerDrag();
    this.bindSkillDragAndPopoverGlobals();
    this.bindStateEvents();
    this.syncVisibility();
  }

  public isInventoryOpen(): boolean {
    return this.inventoryOpen;
  }

  public isStatsOpen(): boolean {
    return this.statsOpen;
  }

  public getActiveBuildWindow(): ActiveBuildWindowId {
    return this.activeBuildWindow;
  }

  public isAnyBuildWindowOpen(): boolean {
    return this.activeBuildWindow !== 'none';
  }

  public openBuildWindow(kind: ActiveBuildWindowId): void {
    this.activeBuildWindow = kind;
    this.cancelSkillDrag();
    this.closeHotbarPopover();
    this.hideSkillTooltip();
    if (kind !== 'none') {
      this.cancelHeldItem();
      this.hideTooltip();
      this.renderBuildWindowsDom();
    }
    this.syncVisibility();
    if (kind === 'passives' && !this.passiveViewInitialized) {
      this.resetPassiveView();
    }
  }

  public toggleBuildWindow(kind: Exclude<ActiveBuildWindowId, 'none'>): void {
    if (this.activeBuildWindow === kind) {
      this.openBuildWindow('none');
    } else {
      this.openBuildWindow(kind);
    }
  }

  public isCodexModalOpen(): boolean {
    return this.codexModalOpen;
  }

  public setCodexModalOpen(open: boolean): void {
    this.codexModalOpen = open;
    this.syncVisibility();
  }

  public setAltInspectHeld(held: boolean): void {
    if (this.altInspectHeld === held) return;
    this.altInspectHeld = held;
    if (this.hoveredTooltipItem && !this.heldState) {
      this.renderTooltipContent(
        this.hoveredTooltipItem.item,
        this.hoveredTooltipItem.hint,
        this.hoveredTooltipItem.x,
        this.hoveredTooltipItem.y
      );
    }
  }

  public hasActiveHeldItem(): boolean {
    return this.heldState !== null;
  }

  public cancelHeldItem(): void {
    if (!this.heldState) return;
    this.heldState = null;
    this.heldGhostEl.classList.add('hidden');
    this.clearAllFootprintHighlights();
    this.renderInventoryChestAndStats(true);
  }

  public toggleInventory(): boolean {
    this.inventoryOpen = !this.inventoryOpen;
    if (!this.inventoryOpen) {
      this.cancelHeldItem();
      this.hideTooltip();
    }
    this.syncVisibility();
    this.renderInventoryChestAndStats(true);
    return this.inventoryOpen;
  }

  public setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
    if (!open) {
      this.cancelHeldItem();
      this.hideTooltip();
    }
    this.syncVisibility();
    if (open) this.renderInventoryChestAndStats(true);
  }

  public toggleStatsSheet(): boolean {
    this.statsOpen = !this.statsOpen;
    if (this.statsOpen) {
      this.stateMachine.setPolygonInspectorOpen(false);
      this.world.closeAllStations();
      this.ensurePreviewViewport();
      this.renderInventoryChestAndStats(true);
    }
    this.syncVisibility();
    return this.statsOpen;
  }

  public setStatsSheetOpen(open: boolean): void {
    this.statsOpen = open;
    if (open) {
      this.ensurePreviewViewport();
      this.renderInventoryChestAndStats(true);
    }
    this.syncVisibility();
  }

  private ensurePreviewViewport(): void {
    if (this.previewViewport) return;
    const canvas = this.q<HTMLCanvasElement>('#char-preview-canvas');
    this.previewViewport = new CharacterPreviewViewport(canvas);
  }

  public onWorldStationOpened(kind: InteractiveStationKind): void {
    this.stateMachine.setPolygonInspectorOpen(false);
    this.statsOpen = false;
    // Open right-side Inventory automatically alongside Chest, Crafting Table, or Item Generator!
    if (kind === 'chest' || kind === 'craft' || kind === 'generator') {
      this.inventoryOpen = true;
    }
    this.syncVisibility();
    this.renderInventoryChestAndStats(true);
  }

  public bindWorld(world: PolygonWorld): void {
    this.cancelHeldItem();
    this.world = world;
    this.lastRenderedInvVersion = -1;
    this.renderInventoryChestAndStats(true);
    this.refreshInspectorState();
  }

  public syncExternalSettings(next: GameSettings): void {
    this.settings = structuredClone(next);
    this.applyHudScale();
    this.refreshSettingsControls();
    this.refreshInspectorState();
  }

  private applyHudScale(): void {
    document.documentElement.style.setProperty('--hud-scale', String(this.settings.hud.hudScale));
    if (this.zoneSubEl) {
      this.zoneSubEl.classList.toggle('hidden', !this.settings.hud.showControlsHint);
    }
  }

  public spawnFloatingDamage(
    worldX: number,
    worldZ: number,
    damage: number | string,
    isCrit: boolean,
    colorHex: string
  ): void {
    if (!this.settings.hud.showDamageNumbers) return;
    const el = document.createElement('div');
    el.className = `damage-floater${isCrit ? ' crit' : ''}`;
    el.style.color = isCrit ? '#ffe066' : colorHex;
    el.textContent = typeof damage === 'string' ? damage : isCrit ? `${damage}!` : String(damage);
    this.worldLabelsEl.appendChild(el);
    this.damageFloaters.push({
      el,
      worldX: worldX + (Math.random() - 0.5) * 0.25,
      worldY: 1.75,
      worldZ,
      age: 0,
      maxAge: 0.85,
    });
  }

  private buildDom(): void {
    document.documentElement.style.setProperty('--hud-stone-bg', `url("${stoneTileUrl}")`);
    this.root.innerHTML = `
      <!-- MAIN MENU -->
      <section id="screen-main-menu" class="menu-screen">
        <div class="brand-block">
          <div class="brand-eyebrow">Gothic Isekai Action RPG</div>
          <h1 class="brand-title">Bezdari RPG</h1>
          <p class="brand-subtitle">
            Хроники попаданцев с сервера в мир древнего камня, живого тумана и суровых законов стали.
          </p>
        </div>

        <nav class="menu-nav" aria-label="Главное меню">
          <button id="btn-menu-continue" class="gothic-btn polygon-highlight hidden">
            Продолжить
          </button>
          <button id="btn-menu-play" class="gothic-btn polygon-highlight">
            Новая игра
          </button>
          <button id="btn-menu-polygon" class="gothic-btn">
            Тест-полигон <span class="btn-badge">DEV LAB</span>
          </button>
          <button id="btn-menu-settings" class="gothic-btn">Настройки</button>
          <button id="btn-menu-codex" class="gothic-btn">
            О версии и Обновления <span class="btn-badge">v${CURRENT_GAME_VERSION}</span>
          </button>
          <button id="btn-menu-quit" class="gothic-btn danger">Выход</button>
        </nav>

        <div class="menu-footer">
          Версия ${CURRENT_GAME_VERSION}
        </div>
      </section>

      <!-- 3D CLASS SELECTION SCREEN OVERLAY -->
      <section id="screen-class-select" class="class-select-screen hidden">
        <div class="class-select-header">
          <div class="class-select-eyebrow">Пролог &bull; Выброшенные Разломом</div>
          <h2 class="class-select-title">Выберите героя</h2>
        </div>

        <div id="class-select-pedestals" class="class-select-pedestals-ui"></div>

        <div id="class-select-info" class="class-select-info-card"></div>
      </section>

      <!-- 2-TAB VERSION CODEX & CHANGELOG MODAL (UNDER "НАСТРОЙКИ") -->
      <section id="modal-codex" class="modal-backdrop hidden">
        <div class="codex-modal-panel">
          <div class="codex-top-bar">
            <div class="codex-tabs">
              <button id="tab-btn-codex" class="codex-tab-btn active">
                Текущая сборка (${CURRENT_GAME_VERSION})
              </button>
              <button id="tab-btn-changelog" class="codex-tab-btn">
                Логи обновлений
              </button>
            </div>
            <button id="btn-codex-close" class="small-btn primary">Закрыть [Esc]</button>
          </div>

          <div id="view-codex-tab" class="codex-body-split">
            <div id="codex-categories-list" class="codex-categories-scroll"></div>
            <div id="codex-detail-box" class="codex-detail-inspector"></div>
          </div>

          <div id="view-changelog-tab" class="changelog-scroll hidden"></div>
        </div>
      </section>

      <!-- STORY PREVIEW MODAL -->
      <section id="modal-story" class="modal-backdrop hidden">
        <div class="gothic-panel">
          <h2 class="panel-title">Акт I: Падение с Сервера</h2>
          <p class="panel-desc">
            Сюжетная кампания «Акт I: Падение с Сервера» находится в разработке. Для испытания боя и снаряжения откройте Тест-полигон.
          </p>
          <div class="panel-actions">
            <button id="btn-story-back" class="small-btn">Назад в меню</button>
            <button id="btn-story-go-polygon" class="small-btn primary">Открыть Тест-полигон</button>
          </div>
        </div>
      </section>

      <!-- TEST POLYGON & ACT 1 HUD & OVERLAYS -->
      <section id="hud-polygon" class="polygon-hud hidden">
        <div id="world-labels" class="world-labels-layer"></div>
        <div id="loot-labels-layer" class="loot-labels-layer"></div>
        <div id="enemy-bars-layer" class="enemy-bars-layer"></div>
        <div id="top-enemy-bar" class="top-enemy-bar hidden"></div>
        <div id="hero-status-bar" class="hero-status-bar hidden"></div>

        <!-- [TAB] SEMI-TRANSPARENT VECTOR CONTOUR MAP OVERLAY -->
        <div id="act1-tab-map-overlay" class="act1-tab-map-overlay hidden">
          <canvas id="act1-tab-map-canvas" class="act1-tab-map-canvas"></canvas>
        </div>

        <!-- CHARACTER MONOLOGUE SUBTITLE BANNER -->
        <div id="monologue-banner" class="monologue-banner hidden">
          <div class="monologue-portrait">🥋</div>
          <div>
            <div id="monologue-speaker" class="monologue-speaker">Лёва Младший</div>
            <div id="monologue-text" class="monologue-text"></div>
          </div>
        </div>

        <!-- ACTIVE QUESTS TRACKER -->
        <div id="act1-quest-tracker" class="act1-quest-tracker hidden"></div>

        <!-- DAMAGE VIGNETTE & ZONE TRANSITION FADE -->
        <div id="screen-damage-vignette" class="screen-damage-vignette"></div>
        <div id="zone-fade-overlay" class="zone-fade-overlay"></div>

        <!-- HERO DEATH DARKENING OVERLAY -->
        <div id="death-screen-overlay" class="death-screen-overlay hidden">
          <h2 class="death-title">Вы погибли</h2>
          <div id="death-killer-text" class="death-killer-sub"></div>
          <button id="btn-respawn-hero" type="button" class="death-respawn-btn hidden">Возродиться</button>
        </div>

        <div class="hud-top-bar">
          <div class="zone-plaque">
            <div id="hud-zone-name" class="zone-name">Святилище Руин &bull; v${CURRENT_GAME_VERSION}</div>
            <div id="hud-zone-sub" class="zone-sub">
              WASD: Бег &bull; Space: Перекат &bull; Tab: Карта &bull; F: Действие &bull; C: Статы &bull; P: Пассивки &bull; K: Скиллы &bull; G: Сокеты &bull; I: Рюкзак
            </div>
          </div>
          <div class="hud-quick-buttons">
            <button id="btn-hud-stats" class="small-btn primary">Статы [C] <span id="badge-hud-attr" class="hud-unspent-badge hidden"></span></button>
            <button id="btn-hud-passives" class="small-btn primary">Пассивки [P] <span id="badge-hud-passive" class="hud-unspent-badge hidden"></span></button>
            <button id="btn-hud-active-tree" class="small-btn primary">Камни Скиллов [K] <span id="badge-hud-gems" class="hud-unspent-badge hidden"></span></button>
            <button id="btn-hud-sockets" class="small-btn primary">Сокеты [G]</button>
            <button id="btn-hud-bag" class="small-btn">Инвентарь [I]</button>
            <button id="btn-hud-inspector" class="small-btn">Визуал [F2]</button>
            <button id="btn-hud-debug" class="small-btn">Лог [F3]</button>
          </div>
        </div>

        <!-- VISUAL LAB DRAWER -->
        <aside id="polygon-inspector" class="inspector-drawer hidden">
          <div class="panel-title" style="font-size: 16px;">Лаборатория Визуала</div>

          <div class="settings-section-title">Атмосфера и Свет</div>
          <div class="segmented-group">
            <button data-preset="valheim_mist" class="seg-btn">Северный туман</button>
            <button data-preset="diablo_catacombs" class="seg-btn">Катакомбы</button>
            <button data-preset="ember_dusk" class="seg-btn">Багровый закат</button>
          </div>

          <div class="setting-row">
            <label>Густота живого тумана</label>
            <div class="setting-control">
              <input id="insp-fog" type="range" min="0" max="2" step="0.05" />
              <span id="insp-fog-val" class="setting-val"></span>
            </div>
          </div>

          <div class="setting-row">
            <label>Радиус и теплота огня</label>
            <div class="setting-control">
              <input id="insp-torch" type="range" min="0.4" max="1.8" step="0.05" />
              <span id="insp-torch-val" class="setting-val"></span>
            </div>
          </div>

          <div class="setting-row">
            <label>Ретро-пиксель</label>
            <div class="setting-control">
              <input id="insp-pixel" type="range" min="1" max="2.75" step="0.25" />
              <span id="insp-pixel-val" class="setting-val"></span>
            </div>
          </div>

          <div class="setting-row">
            <label>Дизеринг</label>
            <div class="setting-control">
              <input id="insp-dither" type="range" min="0" max="1" step="0.05" />
              <span id="insp-dither-val" class="setting-val"></span>
            </div>
          </div>

          <div class="setting-row">
            <label>Размер нижнего HUD</label>
            <div class="setting-control">
              <input id="insp-hud-scale" type="range" min="0.65" max="1.35" step="0.05" />
              <span id="insp-hud-scale-val" class="setting-val"></span>
            </div>
          </div>

          <div class="settings-section-title">Проверка Эмоций и Экипировки</div>
          <div style="display: flex; gap: 6px; margin-bottom: 6px;">
            <button id="btn-fidget-butt" class="small-btn" style="flex: 1; font-size: 11px;">Почесаться</button>
            <button id="btn-fidget-hand" class="small-btn" style="flex: 1; font-size: 11px;">Осмотреть руку</button>
          </div>
          <button id="btn-quick-equip-all" class="small-btn primary" style="width: 100%; margin-bottom: 6px;">
            Надеть тестовый сет
          </button>

          <div class="settings-section-title">Тест Механик (Лут / Элиты / Уровень)</div>
          <div style="display: flex; gap: 6px; margin-bottom: 6px;">
            <button id="btn-lab-loot-shower" class="small-btn primary" style="flex: 1; font-size: 11px;">💧 Тест лута</button>
            <button id="btn-lab-levelup" class="small-btn primary" style="flex: 1; font-size: 11px;">✨ +1 Уровень</button>
          </div>
          <div style="display: flex; gap: 6px; margin-bottom: 6px;">
            <button id="btn-lab-elite-magic" class="small-btn" style="flex: 1; font-size: 11px; color: #90cdf4; border-color: rgba(66,153,225,0.5);">+ Синий Элит</button>
            <button id="btn-lab-elite-rare" class="small-btn" style="flex: 1; font-size: 11px; color: #ffd166; border-color: rgba(245,158,11,0.55);">+ Жёлтый Элит</button>
          </div>
          <button id="btn-lab-grant-gems" class="small-btn" style="width: 100%; font-size: 11px; margin-bottom: 6px; color: #5eead4; border-color: rgba(45,212,191,0.45);">
            💎 +2 Неогранённых и +3 Камня уровня
          </button>

          <div class="settings-section-title">Камера и Сцена</div>
          <div class="setting-row">
            <label>Угол камеры</label>
            <div class="setting-control">
              <input id="insp-azimuth" type="range" min="-180" max="180" step="5" />
              <span id="insp-azimuth-val" class="setting-val"></span>
            </div>
          </div>

          <div style="display: flex; gap: 8px; margin-top: 10px;">
            <button id="btn-insp-reset-pos" class="small-btn" style="flex: 1;">В центр</button>
            <button id="btn-insp-reseed" class="small-btn" style="flex: 1;">Новый Seed</button>
          </div>
        </aside>

        <!-- ENLARGED CHARACTER STATS SHEET [C] (760px WIDE, 276x380 3D HERO + LEVEL BANNER) -->
        <aside id="poe-char-sheet" class="poe-stats-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">Характеристики Персонажа [C]</span>
            <button id="btn-stats-close" class="small-btn" style="padding: 4px 10px;">✕</button>
          </div>

          <div id="stats-hero-banner" class="stats-hero-banner"></div>

          <div class="stats-layout-grid">
            <div class="preview-pedestal-box">
              <canvas id="char-preview-canvas" width="276" height="380"></canvas>
              <div class="preview-rotate-hint">Зажмите ЛКМ и вращайте на 360°</div>
              <div id="stats-attr-list" class="attr-pill-list"></div>
              <div style="display: flex; gap: 6px; width: 100%; margin-top: 7px;">
                <button id="btn-grant-pts" class="small-btn" style="flex: 1; font-size: 11px; padding: 6px;">+3 Очка</button>
                <button id="btn-respec-pts" class="small-btn" style="flex: 1; font-size: 11px; padding: 6px;">Сброс</button>
              </div>
            </div>

            <div id="stats-tables-col" class="stats-tables-col"></div>
          </div>
        </aside>

        <!-- LEFT INTERACTIVE STORAGE CHEST WINDOW (8x6 SLOTS * 48px, STARTS EMPTY) -->
        <aside id="poe-chest-drawer" class="poe-chest-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">Сундук Хранилища</span>
            <button id="btn-chest-close" class="small-btn" style="padding: 4px 10px;">✕</button>
          </div>
          <div class="bag-grid-label">
            <span>Хранилище</span>
            <span>ПКМ — забрать</span>
          </div>
          <div id="poe-chest-grid" class="spatial-grid poe-chest-grid"></div>
          <div style="margin-top: 10px;">
            <button id="btn-chest-take-all" class="small-btn primary" style="width: 100%;">
              Забрать всё в рюкзак
            </button>
          </div>
        </aside>

        <!-- STATION 1: CRAFTING & PROGRESSION WORKBENCH (INFINITE 6 STONES!) -->
        <aside id="poe-craft-drawer" class="poe-station-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">⚒ Стол Прокачки и Крафта</span>
            <div style="display:flex;gap:6px;">
              <button id="btn-switch-to-gen" class="small-btn primary" style="padding: 4px 10px;">🎲 Генератор рядом</button>
              <button id="btn-craft-close" class="small-btn" style="padding: 4px 10px;">✕</button>
            </div>
          </div>

          <!-- Character Level Progression Bar -->
          <div class="stat-card-block" style="margin-bottom: 10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <div>
                <div class="stat-card-header" style="margin-bottom:2px;border:none;padding:0;">Прокачка Уровня Героя</div>
                <div id="craft-level-label" style="font-size:13.5px;color:#fff0d1;font-weight:700;">Уровень 1</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button data-lvl-delta="1" class="small-btn primary">+1 Ур.</button>
                <button data-lvl-delta="5" class="small-btn">+5 Ур.</button>
                <button data-lvl-delta="10" class="small-btn">+10 Ур.</button>
                <button id="btn-lvl-reset" class="small-btn">Сброс (1 Ур.)</button>
              </div>
            </div>
          </div>

          <div class="bag-grid-label">
            <span>Валютные Камни Крафта: <strong>Бесконечно (&infin;)</strong></span>
            <span>Удерживайте [Alt] на предмете для тиров [T5–T1]</span>
          </div>

          <div class="craft-workbench-split">
            <div class="craft-altar-box">
              <div id="craft-target-slot" class="craft-target-slot"></div>
              <button id="btn-craft-return-bag" class="small-btn" style="margin-top:8px;width:100%;font-size:11px;">
                Вернуть в рюкзак
              </button>
            </div>

            <div id="craft-stones-grid" class="stones-grid"></div>
          </div>

          <div id="craft-feedback" class="craft-feedback-banner"></div>
        </aside>

        <!-- STATION 2: TEST ITEM GENERATOR & DISINTEGRATOR (BESIDE CRAFTING TABLE) -->
        <aside id="poe-generator-drawer" class="poe-station-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">🎲 Кузня и Топка</span>
            <div style="display:flex;gap:6px;">
              <button id="btn-switch-to-craft" class="small-btn primary" style="padding: 4px 10px;">⚒ К Столу Крафта</button>
              <button id="btn-gen-close" class="small-btn" style="padding: 4px 10px;">✕</button>
            </div>
          </div>

          <div class="stat-card-block" style="margin-bottom: 10px;">
            <div class="stat-card-header">1. Параметры предмета</div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;">
              <span style="font-size:12.5px;color:#cbbba2;">Уровень предмета:</span>
              <div id="gen-ilvl-group" class="segmented-group" style="margin:0;flex:1;max-width:430px;">
                <button data-gen-ilvl="hero" class="seg-btn active">= Ур. героя</button>
                <button data-gen-ilvl="8" class="seg-btn">iLvl 8 • T5</button>
                <button data-gen-ilvl="24" class="seg-btn">iLvl 24 • T4</button>
                <button data-gen-ilvl="40" class="seg-btn">iLvl 40 • T3</button>
                <button data-gen-ilvl="56" class="seg-btn">iLvl 56 • T2</button>
                <button data-gen-ilvl="75" class="seg-btn">iLvl 75 • T1</button>
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;">
              <span style="font-size:12.5px;color:#cbbba2;">Редкость:</span>
              <div id="gen-rarity-group" class="segmented-group" style="margin:0;flex:1;max-width:430px;">
                <button data-gen-rarity="normal" class="seg-btn active">Обычный</button>
                <button data-gen-rarity="magic" class="seg-btn" style="color:#8eb4ff;">Магический</button>
                <button data-gen-rarity="rare" class="seg-btn" style="color:#f0cf65;">Редкий</button>
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:12.5px;color:#cbbba2;">Тип защиты брони:</span>
              <div id="gen-arch-group" class="segmented-group" style="margin:0;flex:1;max-width:460px;flex-wrap:wrap;">
                <button data-gen-arch="auto" class="seg-btn active">Авто</button>
                <button data-gen-arch="str_armor" class="seg-btn">Броня</button>
                <button data-gen-arch="dex_evasion" class="seg-btn">Уворот</button>
                <button data-gen-arch="int_es" class="seg-btn">ЭЩ</button>
                <button data-gen-arch="str_dex_hybrid" class="seg-btn">Бр+Ув</button>
                <button data-gen-arch="dex_int_monk" class="seg-btn" style="color:#7dd3fc;">Укл+ЭЩ</button>
                <button data-gen-arch="str_int_hybrid" class="seg-btn">Бр+ЭЩ</button>
              </div>
            </div>

            <label style="display:flex;align-items:center;gap:7px;margin-top:8px;font-size:12px;color:#d6c6ae;cursor:pointer;">
              <input id="chk-gen-to-craft" type="checkbox" />
              Сразу класть в Стол Крафта
            </label>
          </div>

          <div class="stat-card-block">
            <div class="stat-card-header">2. Выковать болванку под конкретный слот</div>
            <div id="gen-slots-grid" class="gen-slots-grid"></div>
          </div>

          <!-- ITEM DISINTEGRATOR / TRASH FURNACE -->
          <div id="trash-drop-zone" class="trash-furnace-zone">
            <div>
              <div style="font-weight:700;font-size:13.5px;color:#ffb4ab;">🔥 Топка Удаления Предметов</div>
              <div style="font-size:11.5px;color:#d6a7a1;">Перетащите сюда любой предмет мышью, чтобы уничтожить его</div>
            </div>
            <button id="btn-clear-all-bag" class="small-btn" style="border-color:#d95c4f;color:#ffb4ab;">
              Очистить рюкзак
            </button>
          </div>

          <div id="gen-bag-delete-list" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:5px;"></div>
        </aside>

        <!-- STATION 3: MIRROR OF INCARNATIONS (WANDERER <-> LEVA JR MONK) -->
        <aside id="poe-mirror-drawer" class="poe-station-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">🪞 Зеркало Воплощений</span>
            <button id="btn-mirror-close" class="small-btn" style="padding: 4px 10px;">✕</button>
          </div>
          <div style="font-size:13px;color:#c9beae;line-height:1.45;">
            Выберите активное воплощение героя для бега, боя и примерки брони на полигоне. Переключение мгновенно меняет 3D-модель, рост, причёску и портрет как в мире, так и в окне характеристик <strong>[C]</strong>.
          </div>
          <div id="mirror-cards-wrap" class="mirror-cards-grid"></div>
          <div style="margin-top:12px;display:flex;gap:8px;">
            <button id="btn-mirror-open-stats" class="small-btn primary" style="flex:1;">
              Открыть Характеристики [C] и покрутить 3D-модель
            </button>
          </div>
        </aside>

        <!-- STATION 4: SUMMONING ALTAR («АЛТАРЬ ПРИЗЫВА [F]») -->
        <aside id="poe-summon-drawer" class="poe-station-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">☠ Алтарь Призыва</span>
            <button id="btn-summon-close" class="small-btn" style="padding: 4px 10px;">✕</button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;padding:8px 10px;background:rgba(18,14,18,0.85);border:1px solid rgba(190,64,74,0.45);border-radius:4px;">
            <span style="font-size:12px;color:#d6c6ae;">Призывайте противников для испытания боя и билдов.</span>
            <span id="summon-active-count" style="font-size:12px;font-weight:700;color:#fc8181;white-space:nowrap;margin-left:8px;">На арене: 0</span>
          </div>

          <div class="setting-row" style="margin-bottom:10px;">
            <label>Уровень монстров</label>
            <div class="setting-control">
              <input id="summon-level-range" type="range" min="1" max="20" step="1" value="1" />
              <span id="summon-level-val" class="setting-val">Ур. 1</span>
            </div>
          </div>

          <div class="settings-section-title">Пещерный Гоблин (Ближний бой)</div>
          <div style="display:flex;gap:8px;margin-bottom:10px;">
            <button id="btn-summon-goblin-1" class="small-btn primary" style="flex:1;">+ 1 Гоблин</button>
            <button id="btn-summon-goblin-3" class="small-btn" style="flex:1;">+ Отряд (3)</button>
          </div>

          <div class="settings-section-title">Скелет-Лучник (Дальний бой • Стрелы)</div>
          <div style="display:flex;gap:8px;margin-bottom:10px;">
            <button id="btn-summon-archer-1" class="small-btn primary" style="flex:1;">+ 1 Лучник</button>
            <button id="btn-summon-archer-3" class="small-btn" style="flex:1;">+ Отряд (3)</button>
          </div>

          <div class="settings-section-title">Боевые Волны и Элитные Враги</div>
          <div style="display:flex;gap:8px;margin-bottom:8px;">
            <button id="btn-summon-elite-magic" class="small-btn" style="flex:1;color:#90cdf4;border-color:rgba(66,153,225,0.55);">+ Синий Элит</button>
            <button id="btn-summon-elite-rare" class="small-btn" style="flex:1;color:#ffd166;border-color:rgba(245,158,11,0.6);">+ Жёлтый Элит</button>
          </div>
          <button id="btn-summon-mixed" class="small-btn primary" style="width:100%;margin-bottom:10px;">
            ⚔ Призвать Смешанный Отряд (2 Гоблина + 2 Лучника)
          </button>

          <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;font-size:13px;color:#e6dac8;cursor:pointer;">
            <input id="chk-summon-aggro" type="checkbox" checked />
            Агрессивный ИИ монстров
          </label>

          <button id="btn-summon-clear" class="small-btn" style="width:100%;border-color:rgba(229,62,62,0.55);color:#feb2b2;">
            Изгнать всех монстров с арены
          </button>
        </aside>

        <!-- VILLAGE HUB NPC VENDOR & QUEST DRAWER -->
        <aside id="hub-npc-drawer" class="poe-station-drawer hub-npc-drawer hidden">
          <div id="hub-npc-content"></div>
        </aside>

        <!-- RIGHT MONUMENTAL CARVED-STONE INVENTORY PANEL [I] (12x5 * 54px = 648px GRID + BOTTOM FLASKS) -->
        <aside id="poe-inventory" class="poe-inventory-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">Инвентарь [I]</span>
            <div style="display:flex;align-items:center;gap:10px;">
              <span id="inv-gold-readout" class="inv-gold-pill" title="Золотые монеты">🪙 Золото: 0</span>
              <button id="btn-inv-close" class="small-btn" style="padding: 4px 10px;">✕</button>
            </div>
          </div>

          <div id="paperdoll-stage" class="paperdoll-stage">
            <div class="weapon-set-tabs">
              <button id="btn-ws-1" type="button" class="ws-tab active" title="Набор оружия I [X]">Оружие I</button>
              <button id="btn-ws-2" type="button" class="ws-tab" title="Набор оружия II [X]">Оружие II [X]</button>
            </div>
            <div class="cosmetic-badge-note">Снаряжение</div>
          </div>

          <div class="bag-grid-label">
            <span>Рюкзак</span>
            <span>[Alt] &bull; ПКМ</span>
          </div>
          <div id="poe-bag-grid" class="spatial-grid poe-bag-grid"></div>
        </aside>

        <!-- DIAGNOSTICS OVERLAY [F3] -->
        <div id="debug-overlay" class="debug-overlay hidden">
          <div id="debug-stats"></div>
          <div id="debug-logs" class="debug-log-list"></div>
        </div>

        <!-- WINDOW 1 [P]: PASSIVE TALENT TREE -->
        <section id="window-passive-tree" class="build-window-backdrop hidden">
          <div class="build-window-panel">
            <div class="build-win-topbar">
              <div class="build-win-switcher">
                <button type="button" data-open-bwin="passives" class="build-switch-pill active">🌿 Древо Пассивок [P]</button>
                <button type="button" data-open-bwin="active_tree" class="build-switch-pill">💎 Камни Умений [K]</button>
                <button type="button" data-open-bwin="support_gems" class="build-switch-pill">💠 Камни Поддержки</button>
                <button type="button" data-open-bwin="sockets" class="build-switch-pill">⚙ Скиллы и Сокеты [G]</button>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span id="passive-pts-badge" class="build-pts-badge">Очки пассивок: 2</span>
                <button id="btn-passive-grant" type="button" class="small-btn">+3 Очка</button>
                <button id="btn-passive-respec" type="button" class="small-btn">Сброс</button>
                <button data-close-bwin="1" type="button" class="small-btn primary">Закрыть [Esc]</button>
              </div>
            </div>

            <div class="build-tree-split">
              <div id="passive-pan-viewport" class="passive-pan-viewport">
                <div id="passive-tree-board" class="passive-world-stage"></div>
                <div class="passive-zoom-controls">
                  <button type="button" id="btn-ptree-zoom-out" class="small-btn">−</button>
                  <button type="button" id="btn-ptree-zoom-in" class="small-btn">+</button>
                  <button type="button" id="btn-ptree-center" class="small-btn">🎯 Центр</button>
                </div>
              </div>
              <div id="passive-node-inspector" class="tree-inspector-card"></div>
            </div>
          </div>
        </section>

        <!-- WINDOW 2 [K]: ACTIVE SKILL GEMS -->
        <section id="window-active-tree" class="build-window-backdrop hidden">
          <div class="build-window-panel">
            <div class="build-win-topbar">
              <div class="build-win-switcher">
                <button type="button" data-open-bwin="passives" class="build-switch-pill">🌿 Древо Пассивок [P]</button>
                <button type="button" data-open-bwin="active_tree" class="build-switch-pill active">💎 Камни Умений [K]</button>
                <button type="button" data-open-bwin="support_gems" class="build-switch-pill">💠 Камни Поддержки</button>
                <button type="button" data-open-bwin="sockets" class="build-switch-pill">⚙ Скиллы и Сокеты [G]</button>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span id="active-pts-badge" class="build-pts-badge">Огранка: 1</span>
                <button id="btn-active-grant" type="button" class="small-btn">+ Камни и Сферы</button>
                <button id="btn-active-respec" type="button" class="small-btn">Сброс</button>
                <button data-close-bwin="1" type="button" class="small-btn primary">Закрыть [Esc]</button>
              </div>
            </div>

            <div class="build-tree-split">
              <div id="active-tree-board" class="tree-canvas-board"></div>
              <div id="active-skill-inspector" class="tree-inspector-card"></div>
            </div>
          </div>
        </section>

        <!-- WINDOW 2B: POE 2 SUPPORT GEMS (STR RED / DEX GREEN / INT BLUE-PURPLE) -->
        <section id="window-support-gems" class="build-window-backdrop hidden">
          <div class="build-window-panel">
            <div class="build-win-topbar">
              <div class="build-win-switcher">
                <button type="button" data-open-bwin="passives" class="build-switch-pill">🌿 Древо Пассивок [P]</button>
                <button type="button" data-open-bwin="active_tree" class="build-switch-pill">💎 Камни Умений [K]</button>
                <button type="button" data-open-bwin="support_gems" class="build-switch-pill active">💠 Камни Поддержки</button>
                <button type="button" data-open-bwin="sockets" class="build-switch-pill">⚙ Скиллы и Сокеты [G]</button>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span id="support-gems-badge" class="build-pts-badge">💠 Заготовки: 1</span>
                <button id="btn-support-grant" type="button" class="small-btn">+ Камни и Сферы</button>
                <button data-close-bwin="1" type="button" class="small-btn primary">Закрыть [Esc]</button>
              </div>
            </div>
            <div id="support-gems-body" style="padding:14px 18px;overflow-y:auto;flex:1;"></div>
          </div>
        </section>

        <!-- WINDOW 3 [G]: POE 2 SKILLS & SUPPORT GEM SOCKETS -->
        <section id="window-skill-sockets" class="skills-floating-panel hidden">
            <div class="build-win-topbar">
              <div class="build-win-switcher">
                <button type="button" data-open-bwin="passives" class="build-switch-pill">🌿 Древо Пассивок [P]</button>
                <button type="button" data-open-bwin="active_tree" class="build-switch-pill">💎 Камни Умений [K]</button>
                <button type="button" data-open-bwin="support_gems" class="build-switch-pill">💠 Камни Поддержки</button>
                <button type="button" data-open-bwin="sockets" class="build-switch-pill active">⚙ Скиллы и Сокеты [G]</button>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span id="sockets-cap-summary" style="font-size:12px;color:#e2d5be;"></span>
                <button data-close-bwin="1" type="button" class="small-btn primary">Закрыть [Esc]</button>
              </div>
            </div>

            <div id="poe2-sockets-list" class="poe2-skills-scroll"></div>

            <div class="support-palette-dock">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-family:Georgia,serif;font-size:13.5px;color:#f5ead6;text-transform:uppercase;letter-spacing:0.08em;">
                  Открытые Камни Поддержки
                </span>
                <span id="selected-sup-hint" style="font-size:12px;color:#ffd57e;font-weight:600;"></span>
              </div>
              <div id="support-gems-palette" class="support-gems-grid"></div>
            </div>
        </section>

        <!-- PATH OF EXILE SPLIT-CORNER GOTHIC HUD (SCULPTED MARBLE CORNERS + CARVED STONE WINGS) -->
        <div class="poe-corner-left">
          <!-- UNIFIED SCULPTED CAESAR + GOTHIC HP ORB RING FRAME + POE 2 SEGMENTED ES ARC -->
          <div class="poe-orb-sculpture left">
            <div id="orb-hp-el" class="vital-orb hp">
              <div id="orb-hp-fill" class="vital-orb-fill">
                <div class="vital-orb-wave"></div>
              </div>
              <div class="vital-orb-bubbles"></div>
              <div class="vital-orb-gloss"></div>
              <div class="vital-orb-rim"></div>
              <div id="orb-hp-text" class="orb-value-inside">130 / 130</div>
            </div>
            <img
              class="poe-sculpture-frame"
              src="${poeCornerLeftUrl}"
              alt=""
              draggable="false"
            />
            ${buildEnergyShieldRingSvg()}
          </div>

          <!-- LEFT CARVED STONE & FORGED BRONZE WING CONSOLE (FLASKS + STAMINA + ENGRAVED MENU) -->
          <div class="poe-wing-console left">
            <div class="poe-wing-top-bar">
              <div id="stamina-track" class="stamina-bar-track" title="Шкала Бега [Shift]">
                <div id="stamina-fill" class="stamina-bar-fill"></div>
              </div>
            </div>

            <div class="poe-wing-body">
              <div class="d2-flask-rack">
                <div id="hud-flask-life" class="poe-flask-slot life-flask" title="Флакон жизни [1]">
                  <span class="flask-charges-pill">4/4</span>
                  ${buildFlaskBottleSvg('life', 'hud_fl_life_clip', 5)}
                  <span class="slot-bind">1</span>
                </div>
                <div id="hud-flask-mana" class="poe-flask-slot mana-flask" title="Флакон маны [2]">
                  <span class="flask-charges-pill">4/4</span>
                  ${buildFlaskBottleSvg('mana', 'hud_fl_mana_clip', 5)}
                  <span class="slot-bind">2</span>
                </div>
              </div>

              <div class="d2-bronze-divider"></div>

              <div class="console-aux-col">
                <div class="console-sys-row">
                  <button id="btn-corner-menu" class="sys-mini-btn" title="Меню [Esc]">${HUD_SVG.menu}<span class="mini-key">Esc</span></button>
                  <button id="btn-corner-stats" class="sys-mini-btn" title="Характеристики [C]">${HUD_SVG.stats}<span class="mini-key">C</span></button>
                  <button id="btn-corner-bag" class="sys-mini-btn" title="Инвентарь [I]">${HUD_SVG.bag}<span class="mini-key">I</span></button>
                </div>
                <div class="console-sys-row">
                  <button id="btn-corner-passives" class="sys-mini-btn" title="Древо Пассивок [P]">${HUD_SVG.passives}<span class="mini-key">P</span></button>
                  <button id="btn-corner-active-tree" class="sys-mini-btn" title="Древо Активных Скиллов [K]">${HUD_SVG.skills}<span class="mini-key">K</span></button>
                  <button id="btn-corner-sockets" class="sys-mini-btn" title="Скиллы и Сокеты [G]">${HUD_SVG.sockets}<span class="mini-key">G</span></button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- BOTTOM-CENTER LEVEL PLAQUE & FULL-SPAN RECESSED XP BAR (OPEN WORLD VIEW IN CENTER!) -->
        <div id="hud-level-plaque" class="poe-level-plaque">УР. 1 &bull; Безымянный Попаданец</div>
        <div class="poe-edge-xp" title="Шкала Опыта Персонажа">
          <div id="xp-bar-fill" class="xp-bar-fill"></div>
          <div class="xp-bar-notches"></div>
        </div>

        <div class="poe-corner-right">
          <!-- RIGHT CARVED STONE & FORGED BRONZE WING CONSOLE (SKILLS + QI + DODGE) -->
          <div class="poe-wing-console right">
            <div class="hud-resource-bars-top">
              <div id="qi-spheres-hud" class="qi-spheres-hud-row hidden" title="Сферы Резонанса Ци"></div>
              <div id="dodge-pips" class="dodge-pips-clean" title="Заряды Переката [Space]"></div>
            </div>

            <div class="skill-rows-stack">
              <div class="skill-row">
                <button id="btn-skill-inspect" class="poe-skill-slot utility-btn" title="Лаборатория Визуала [F2]">${HUD_SVG.gear}</button>
                <div data-hud-slot="LMB" class="poe-skill-slot primary-lmb" title="Слот умения [ЛКМ]">
                  <span class="hud-slot-icon">✊</span>
                  <span class="slot-bind">ЛКМ</span>
                </div>
                <div data-hud-slot="MMB" class="poe-skill-slot" title="Слот умения [СКМ]">
                  <span class="hud-slot-icon"></span>
                  <span class="slot-bind">СКМ</span>
                </div>
                <div data-hud-slot="RMB" class="poe-skill-slot" title="Слот умения [ПКМ]">
                  <span class="hud-slot-icon"></span>
                  <span class="slot-bind">ПКМ</span>
                </div>
              </div>
              <div class="skill-row">
                <div data-hud-slot="KeyQ" class="poe-skill-slot" title="Слот умения [Q]">
                  <span class="hud-slot-icon"></span>
                  <span class="slot-bind">Q</span>
                </div>
                <div data-hud-slot="KeyE" class="poe-skill-slot" title="Слот умения [E]">
                  <span class="hud-slot-icon"></span>
                  <span class="slot-bind">E</span>
                </div>
                <div data-hud-slot="KeyR" class="poe-skill-slot" title="Слот умения [R]">
                  <span class="hud-slot-icon"></span>
                  <span class="slot-bind">R</span>
                </div>
                <div data-hud-slot="KeyT" class="poe-skill-slot" title="Слот умения [T]">
                  <span class="hud-slot-icon"></span>
                  <span class="slot-bind">T</span>
                </div>
                <div data-hud-slot="KeyV" class="poe-skill-slot" title="Слот умения [V]">
                  <span class="hud-slot-icon"></span>
                  <span class="slot-bind">V</span>
                </div>
              </div>
            </div>
          </div>

          <!-- UNIFIED SCULPTED DOTA 2 MARBLE PUDGE + GOTHIC MP ORB RING FRAME -->
          <div class="poe-orb-sculpture right">
            <div class="vital-orb mp">
              <div id="orb-mp-fill" class="vital-orb-fill">
                <div class="vital-orb-wave"></div>
              </div>
              <div class="vital-orb-bubbles"></div>
              <div class="vital-orb-gloss"></div>
              <div class="vital-orb-rim"></div>
              <div id="orb-mp-text" class="orb-value-inside">60 / 60</div>
            </div>
            <img
              class="poe-sculpture-frame"
              src="${poeCornerRightUrl}"
              alt=""
              draggable="false"
            />
          </div>
        </div>
      </section>

      <!-- FLOATING CURSOR ITEM GHOST & POE TOOLTIP -->
      <div id="held-item-ghost" class="held-item-ghost hidden"></div>
      <div id="held-skill-ghost" class="held-skill-ghost hidden"></div>
      <div id="poe-tooltip" class="poe-tooltip hidden"></div>
      <div id="skill-hud-tooltip" class="skill-hud-tooltip hidden"></div>
      <div id="hotbar-slot-popover" class="hotbar-slot-popover hidden"></div>

      <!-- PAUSE MODAL -->
      <section id="modal-pause" class="modal-backdrop hidden">
        <div class="gothic-panel" style="width: min(400px, 90vw);">
          <h2 class="panel-title">Пауза</h2>
          <p class="panel-desc">Версия ${CURRENT_GAME_VERSION} &bull; Тест-полигон приостановлен.</p>
          <div class="menu-nav" style="width: 100%;">
            <button id="btn-pause-resume" class="gothic-btn">Продолжить</button>
            <button id="btn-pause-save" class="gothic-btn polygon-highlight">Сохранить персонажа</button>
            <button id="btn-pause-settings" class="gothic-btn">Настройки</button>
            <button id="btn-pause-codex" class="gothic-btn">О версии (${CURRENT_GAME_VERSION})</button>
            <button id="btn-pause-mainmenu" class="gothic-btn">В главное меню</button>
            <button id="btn-pause-quit" class="gothic-btn danger">Выход на рабочий стол</button>
          </div>
        </div>
      </section>

      <!-- SETTINGS MODAL (3 TABS: ГРАФИКА / ИНТЕРФЕЙС HUD / ЗВУК) -->
      <section id="modal-settings" class="modal-backdrop hidden">
        <div class="gothic-panel">
          <h2 class="panel-title">Настройки</h2>
          <p class="panel-desc">Все параметры сохраняются автоматически.</p>

          <div class="settings-tabs-bar">
            <button type="button" data-set-tab="graphics" class="settings-tab-btn active">Графика</button>
            <button type="button" data-set-tab="hud" class="settings-tab-btn">Интерфейс (HUD)</button>
            <button type="button" data-set-tab="controls" class="settings-tab-btn">Управление</button>
            <button type="button" data-set-tab="audio" class="settings-tab-btn">Звук</button>
          </div>

          <!-- TAB 1: GRAPHICS -->
          <div id="set-tab-graphics">
            <div class="visual-preset-section">
              <div class="visual-preset-label-row">
                <span>Визуальный пресет</span>
              </div>
              <div class="visual-preset-grid">
                <button type="button" data-visual-preset="gothic_canon" class="visual-preset-btn">Мрачный канон</button>
                <button type="button" data-visual-preset="diablo_retro" class="visual-preset-btn">Катакомбы D2</button>
                <button type="button" data-visual-preset="crisp_modern" class="visual-preset-btn">Чёткий</button>
                <button type="button" data-visual-preset="ember_dusk" class="visual-preset-btn">Багровый закат</button>
                <button type="button" data-visual-preset="performance" class="visual-preset-btn">Быстрый FPS</button>
                <button type="button" data-visual-preset="custom" class="visual-preset-btn">Свой</button>
              </div>
              <p id="set-visual-preset-desc" class="visual-preset-desc"></p>
            </div>

            <div class="setting-row">
              <label for="set-fullscreen">Полноэкранный режим [F11]</label>
              <input id="set-fullscreen" type="checkbox" />
            </div>

            <div class="setting-row">
              <label for="set-lighting-preset">Палитра освещения</label>
              <select id="set-lighting-preset">
                <option value="valheim_mist">Холодный туман (Valheim)</option>
                <option value="diablo_catacombs">Мрачные катакомбы (D2)</option>
                <option value="ember_dusk">Багровый закат</option>
              </select>
            </div>

            <div class="setting-row">
              <label for="set-shadows">Качество динамических теней</label>
              <select id="set-shadows">
                <option value="high">Высокое (Мягкие тени)</option>
                <option value="medium">Среднее</option>
                <option value="off">Выключено</option>
              </select>
            </div>

            <div class="setting-row">
              <label for="set-pixel">Крупность пикселя рендера</label>
              <div class="setting-control">
                <input id="set-pixel" type="range" min="1" max="2.75" step="0.25" />
                <span id="set-pixel-val" class="setting-val"></span>
              </div>
            </div>

            <div class="setting-row">
              <label for="set-bloom">Свечение огня и рун</label>
              <div class="setting-control">
                <input id="set-bloom" type="range" min="0" max="1.3" step="0.05" />
                <span id="set-bloom-val" class="setting-val"></span>
              </div>
            </div>

            <div class="setting-row">
              <label for="set-dither">Ретро-дизеринг палитры</label>
              <div class="setting-control">
                <input id="set-dither" type="range" min="0" max="1" step="0.05" />
                <span id="set-dither-val" class="setting-val"></span>
              </div>
            </div>

            <div class="setting-row">
              <label for="set-fog">Густота живого тумана</label>
              <div class="setting-control">
                <input id="set-fog" type="range" min="0" max="2" step="0.05" />
                <span id="set-fog-val" class="setting-val"></span>
              </div>
            </div>

            <div class="setting-row">
              <label for="set-torch">Яркость огня и факелов</label>
              <div class="setting-control">
                <input id="set-torch" type="range" min="0.4" max="1.8" step="0.05" />
                <span id="set-torch-val" class="setting-val"></span>
              </div>
            </div>

            <div class="visual-reset-row">
              <button id="btn-visual-reset" type="button" class="visual-reset-btn">Сбросить визуал в канон</button>
            </div>
          </div>

          <!-- TAB 2: HUD -->
          <div id="set-tab-hud" class="hidden">
            <div class="setting-row">
              <label for="set-hud-scale">Размер нижнего интерфейса (HUD)</label>
              <div class="setting-control">
                <input id="set-hud-scale" type="range" min="0.65" max="1.35" step="0.05" />
                <span id="set-hud-scale-val" class="setting-val"></span>
              </div>
            </div>

            <div class="setting-row">
              <label for="set-hud-top-enemy-bar">Полоска здоровья врага сверху экрана</label>
              <input id="set-hud-top-enemy-bar" type="checkbox" />
            </div>

            <div class="setting-row">
              <label for="set-hud-overhead-mode">Полоски здоровья над врагами</label>
              <select id="set-hud-overhead-mode">
                <option value="always">Всегда</option>
                <option value="damaged">Только у раненых</option>
                <option value="hover">Только при наведении</option>
                <option value="off">Выключено</option>
              </select>
            </div>

            <div class="setting-row">
              <label for="set-hud-hover-hl">Подсветка и кольцо цели при наведении</label>
              <input id="set-hud-hover-hl" type="checkbox" />
            </div>

            <div class="setting-row">
              <label for="set-hud-dmg-nums">Всплывающие цифры урона</label>
              <input id="set-hud-dmg-nums" type="checkbox" />
            </div>

            <div class="setting-row">
              <label for="set-hud-foot-arcs">Дуги мобильности под ногами героя</label>
              <input id="set-hud-foot-arcs" type="checkbox" />
            </div>

            <div class="setting-row">
              <label for="set-hud-controls-hint">Подсказка клавиш вверху экрана</label>
              <input id="set-hud-controls-hint" type="checkbox" />
            </div>
          </div>

          <!-- TAB 3: AUDIO -->
          <div id="set-tab-audio" class="hidden">
            <div class="setting-row">
              <label for="set-mute">Отключить весь звук</label>
              <input id="set-mute" type="checkbox" />
            </div>
            <div class="setting-row">
              <label for="set-master">Общая громкость</label>
              <div class="setting-control">
                <input id="set-master" type="range" min="0" max="1" step="0.05" />
                <span id="set-master-val" class="setting-val"></span>
              </div>
            </div>
            <div class="setting-row">
              <label for="set-sfx">Шаги и эффекты</label>
              <div class="setting-control">
                <input id="set-sfx" type="range" min="0" max="1" step="0.05" />
                <span id="set-sfx-val" class="setting-val"></span>
              </div>
            </div>
          </div>

          <!-- TAB 4: CONTROLS (KEYBIND REMAP + STAND STILL) -->
          <div id="set-tab-controls" class="hidden">
            <p class="keybinds-help">
              Нажмите на клавишу, чтобы переназначить её (<strong>Esc</strong> — отмена).
              <strong>Атака с места</strong> фиксирует героя на точке, чтобы бить или стрелять по курсору, не сдвигаясь.
            </p>
            <div id="set-keybinds-grid" class="keybinds-grid">
              ${KEYBIND_ACTION_LIST.map(
                (act) => `
                <div class="keybind-row" title="${act.hint ?? act.label}">
                  <span>${act.label}</span>
                  <button type="button" class="keybind-btn" data-keybind-action="${act.id}"></button>
                </div>`
              ).join('')}
            </div>
            <div class="visual-reset-row">
              <button id="btn-keybinds-reset" type="button" class="visual-reset-btn">Сбросить управление</button>
            </div>
          </div>

          <div class="panel-actions">
            <button id="btn-settings-defaults" class="small-btn">Сбросить по умолчанию</button>
            <button id="btn-settings-close" class="small-btn primary">Готово</button>
          </div>
        </div>
      </section>
    `;

    this.root.addEventListener('click', () => {
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
    });

    this.mainMenuEl = this.q('#screen-main-menu');
    this.classSelectEl = this.q('#screen-class-select');
    this.classSelectPedestalsEl = this.q('#class-select-pedestals');
    this.classSelectInfoEl = this.q('#class-select-info');
    this.storyModalEl = this.q('#modal-story');
    this.codexModalEl = this.q('#modal-codex');
    this.codexTabViewEl = this.q('#view-codex-tab');
    this.changelogTabViewEl = this.q('#view-changelog-tab');
    this.codexDetailBoxEl = this.q('#codex-detail-box');
    this.pauseModalEl = this.q('#modal-pause');
    this.settingsModalEl = this.q('#modal-settings');
    this.polygonHudEl = this.q('#hud-polygon');
    this.zoneNameEl = this.q('#hud-zone-name');
    this.inspectorEl = this.q('#polygon-inspector');
    this.invGoldReadoutEl = this.q('#inv-gold-readout');
    this.monologueBannerEl = this.q('#monologue-banner');
    this.monologueSpeakerEl = this.q('#monologue-speaker');
    this.monologueTextEl = this.q('#monologue-text');
    this.tabMapOverlayEl = this.q('#act1-tab-map-overlay');
    this.tabMapCanvasEl = this.q<HTMLCanvasElement>('#act1-tab-map-canvas');
    this.hubNpcDrawerEl = this.q('#hub-npc-drawer');
    this.hubNpcContentEl = this.q('#hub-npc-content');
    this.questTrackerEl = this.q('#act1-quest-tracker');
    this.buildClassSelectOverlayDom();

    this.statsDrawerEl = this.q('#poe-char-sheet');
    this.statsHeroBannerEl = this.q('#stats-hero-banner');
    this.statsTablesColEl = this.q('#stats-tables-col');
    this.attrListEl = this.q('#stats-attr-list');

    this.chestDrawerEl = this.q('#poe-chest-drawer');
    this.chestGridEl = this.q('#poe-chest-grid');
    this.craftDrawerEl = this.q('#poe-craft-drawer');
    this.craftTargetSlotEl = this.q('#craft-target-slot');
    this.craftFeedbackEl = this.q('#craft-feedback');
    this.craftLevelLabelEl = this.q('#craft-level-label');
    this.generatorDrawerEl = this.q('#poe-generator-drawer');
    this.trashDropZoneEl = this.q('#trash-drop-zone');
    this.genBagDeleteListEl = this.q('#gen-bag-delete-list');
    this.mirrorDrawerEl = this.q('#poe-mirror-drawer');
    this.mirrorCardsWrapEl = this.q('#mirror-cards-wrap');
    this.summonDrawerEl = this.q('#poe-summon-drawer');
    this.summonCountEl = this.q('#summon-active-count');
    this.summonLevelValEl = this.q('#summon-level-val');
    this.summonLevelInputEl = this.q<HTMLInputElement>('#summon-level-range');

    this.inventoryDrawerEl = this.q('#poe-inventory');
    this.paperdollStageEl = this.q('#paperdoll-stage');
    this.bagGridEl = this.q('#poe-bag-grid');
    this.tooltipEl = this.q('#poe-tooltip');
    this.heldGhostEl = this.q('#held-item-ghost');
    this.worldLabelsEl = this.q('#world-labels');
    this.lootLabelsLayerEl = this.q('#loot-labels-layer');
    this.heroStatusBarEl = this.q('#hero-status-bar');
    this.continueGameBtnEl = this.q<HTMLButtonElement>('#btn-menu-continue');
    this.wsTab1El = this.q<HTMLButtonElement>('#btn-ws-1');
    this.wsTab2El = this.q<HTMLButtonElement>('#btn-ws-2');
    this.badgeAttrEl = this.q('#badge-hud-attr');
    this.badgePassiveEl = this.q('#badge-hud-passive');
    this.badgeGemsEl = this.q('#badge-hud-gems');
    this.enemyBarsLayerEl = this.q('#enemy-bars-layer');

    const switchWeaponSet = (targetSet: 1 | 2): void => {
      if (this.world.inventory.setActiveWeaponSet(targetSet)) {
        this.world.syncVitalsWithEquipment();
        this.callbacks.onWeaponSetSwapped?.();
        this.renderInventoryChestAndStats(true);
      }
    };
    this.wsTab1El.addEventListener('click', () => switchWeaponSet(1));
    this.wsTab2El.addEventListener('click', () => switchWeaponSet(2));
    this.topEnemyBarEl = this.q('#top-enemy-bar');
    this.zoneSubEl = this.q('#hud-zone-sub');
    this.deathOverlayEl = this.q('#death-screen-overlay');
    this.deathKillerTextEl = this.q('#death-killer-text');
    this.damageVignetteEl = this.q('#screen-damage-vignette');
    this.zoneFadeEl = this.q('#zone-fade-overlay');
    this.respawnBtnEl = this.q<HTMLButtonElement>('#btn-respawn-hero');
    this.respawnBtnEl.addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.respawnPlayer();
      this.deathOverlayEl.classList.remove('visible');
      this.deathOverlayEl.classList.add('hidden');
      this.respawnBtnEl.classList.add('hidden');
      this.renderInventoryChestAndStats(true);
    });
    this.debugOverlayEl = this.q('#debug-overlay');
    this.debugStatsEl = this.q('#debug-stats');
    this.debugLogsEl = this.q('#debug-logs');

    this.passiveTreeWinEl = this.q('#window-passive-tree');
    this.passiveViewportEl = this.q('#passive-pan-viewport');
    this.skillGhostEl = this.q('#held-skill-ghost');
    this.skillTooltipEl = this.q('#skill-hud-tooltip');
    this.hotbarPopoverEl = this.q('#hotbar-slot-popover');
    this.passivePtsBadgeEl = this.q('#passive-pts-badge');
    this.passiveBoardEl = this.q('#passive-tree-board');
    this.passiveInspectorEl = this.q('#passive-node-inspector');

    this.activeTreeWinEl = this.q('#window-active-tree');
    this.activePtsBadgeEl = this.q('#active-pts-badge');
    this.activeBoardEl = this.q('#active-tree-board');
    this.activeInspectorEl = this.q('#active-skill-inspector');

    this.supportGemsWinEl = this.q('#window-support-gems');
    this.supportGemsBadgeEl = this.q('#support-gems-badge');
    this.supportGemsBodyEl = this.q('#support-gems-body');
    this.q('#btn-support-grant').addEventListener('click', () => {
      this.world.inventory.grantSandboxSkillGems();
      this.callbacks.onEquipAudio('jewelry', true);
      this.renderBuildWindowsDom();
      this.renderInventoryChestAndStats(true);
    });

    this.skillSocketsWinEl = this.q('#window-skill-sockets');
    this.socketsListEl = this.q('#poe2-sockets-list');
    this.supportPaletteEl = this.q('#support-gems-palette');

    this.hpOrbEl = this.q('#orb-hp-el');
    this.hpOrbFillEl = this.q('#orb-hp-fill');
    this.hpReadoutEl = this.q('#orb-hp-text');
    this.esRingSvgEl = this.root.querySelector<SVGSVGElement>('#orb-es-ring-svg')!;
    this.esRingSegEls = Array.from(
      this.esRingSvgEl.querySelectorAll<SVGPathElement>('[data-es-seg]')
    );
    this.mpOrbFillEl = this.q('#orb-mp-fill');
    this.mpReadoutEl = this.q('#orb-mp-text');
    this.staminaFillEl = this.q('#stamina-fill');
    this.xpFillEl = this.q('#xp-bar-fill');
    this.levelPlaqueEl = this.q('#hud-level-plaque');
    this.qiSpheresHudEl = this.q('#qi-spheres-hud');
    this.dodgePipsContainerEl = this.q('#dodge-pips');
    this.flaskLifeHudEl = this.q('#hud-flask-life');
    this.flaskManaHudEl = this.q('#hud-flask-mana');

    this.wireMainMenuAndCodex();
    this.wirePauseAndStory();
    this.wireSettingsModal();
    this.wirePolygonInspector();
    this.wireInventoryChestAndStatsButtons();
    this.wireCraftingGeneratorAndMirror();
    this.wireBuildWindows();
    this.populateVersionCodexDom();
    this.refreshSettingsControls();
    this.refreshInspectorState();
    this.renderInventoryChestAndStats(true);
  }

  private q<T extends HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`Missing UI element: ${selector}`);
    return el;
  }

  // =========================================================================
  // 2-TAB VERSION CODEX & CHANGELOG MODAL
  // =========================================================================

  private populateVersionCodexDom(): void {
    const catList = this.q('#codex-categories-list');
    let firstChip: CodexChipSpec | null = null;
    let firstAccent = '#d4a45a';

    catList.innerHTML = `<div style="margin-bottom:4px;">
      <div class="brand-eyebrow" style="margin-bottom:3px;">Актуальный срез механик</div>
      <div style="font-family:Georgia,serif;font-size:19px;color:#f5ead6;">${CURRENT_VERSION_TITLE}</div>
      <div style="font-size:12px;color:#9c9284;margin-top:2px;">Наведите курсор на любой цветной элемент ниже, чтобы изучить точную формулу и скрытые нюансы.</div>
    </div>`;

    for (const cat of CODEX_CATEGORIES) {
      const card = document.createElement('div');
      card.className = 'codex-cat-card';
      card.style.borderLeftColor = cat.accentHex;

      const title = document.createElement('div');
      title.className = 'codex-cat-title';
      title.style.color = cat.accentHex;
      title.textContent = cat.title;

      const sum = document.createElement('div');
      sum.className = 'codex-cat-summary';
      sum.textContent = cat.summary;

      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'codex-chips-wrap';

      for (const chip of cat.chips) {
        if (!firstChip) {
          firstChip = chip;
          firstAccent = cat.accentHex;
        }
        const chipEl = document.createElement('button');
        chipEl.type = 'button';
        chipEl.className = 'codex-chip';
        chipEl.style.borderColor = `${cat.accentHex}99`;
        chipEl.textContent = chip.label;

        const activate = () => {
          catList.querySelectorAll('.codex-chip.active').forEach((n) => n.classList.remove('active'));
          chipEl.classList.add('active');
          this.renderCodexChipInspector(chip, cat.accentHex);
        };
        chipEl.addEventListener('mouseenter', activate);
        chipEl.addEventListener('click', () => {
          this.callbacks.onUiSound();
          activate();
        });
        chipsWrap.appendChild(chipEl);
      }

      card.append(title, sum, chipsWrap);
      catList.appendChild(card);
    }

    if (firstChip) {
      const firstDom = catList.querySelector('.codex-chip');
      firstDom?.classList.add('active');
      this.renderCodexChipInspector(firstChip, firstAccent);
    }

    this.changelogTabViewEl.innerHTML = CHANGELOG_HISTORY.map(
      (rel) => `
      <div class="changelog-card">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;">
          <div style="font-family:Georgia,serif;font-size:19px;color:#f5ead6;">
            Версия ${rel.version} &mdash; ${rel.codename}
          </div>
          <span style="font-size:12px;color:#b8a68e;">${rel.date}</span>
        </div>
        ${rel.items
          .map(
            (it) => `
          <div class="changelog-row">
            <span class="changelog-tag" style="background:${it.tagColor};">${it.tag}</span>
            <span>${it.text}</span>
          </div>`
          )
          .join('')}
      </div>`
    ).join('');
  }

  private renderCodexChipInspector(chip: CodexChipSpec, accentHex: string): void {
    this.codexDetailBoxEl.innerHTML = `
      <div class="codex-detail-eyebrow" style="color:${accentHex};">Инспектор механики</div>
      <h3 class="codex-detail-title">${chip.title}</h3>
      ${chip.formula ? `<div class="codex-detail-formula" style="border-left-color:${accentHex};">${chip.formula}</div>` : ''}
      <div class="codex-detail-text">${chip.details}</div>
    `;
  }

  public setSaveSummary(summary: SaveSummaryInfo | null): void {
    if (!summary) {
      this.continueGameBtnEl.classList.add('hidden');
      return;
    }
    this.continueGameBtnEl.innerHTML = `Продолжить <span class="btn-badge">Ур. ${summary.level} • ${summary.classTitle}</span>`;
    this.continueGameBtnEl.classList.remove('hidden');
  }

  public onInventoryMutated(): void {
    this.renderInventoryChestAndStats(true);
    this.lastRenderedNpcKey = '';
    this.renderHubNpcDrawerDom();
    if (this.activeBuildWindow === 'active_tree') {
      this.renderActiveSkillTreeDom();
    } else if (this.activeBuildWindow === 'support_gems') {
      this.renderSupportGemsDom();
    } else if (this.activeBuildWindow === 'sockets') {
      this.renderSkillSocketsDom();
    } else if (this.activeBuildWindow === 'passives') {
      this.renderPassiveTreeDom();
    }
  }

  private wireMainMenuAndCodex(): void {
    this.continueGameBtnEl.addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onContinueSavedGame?.();
    });

    this.q('#btn-menu-play').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      if (this.callbacks.onOpenClassSelect) {
        this.callbacks.onOpenClassSelect();
      } else {
        this.stateMachine.transitionTo('CLASS_SELECT');
      }
    });

    this.q('#btn-menu-polygon').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      if (this.callbacks.onStartSandboxPolygon) {
        this.callbacks.onStartSandboxPolygon();
      } else if (this.callbacks.onStartNewGame) {
        this.callbacks.onStartNewGame();
      } else {
        this.stateMachine.transitionTo('TEST_POLYGON');
      }
    });

    this.q('#btn-menu-settings').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.setSettingsOpen(true);
    });

    this.q('#btn-menu-codex').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.setCodexModalOpen(true);
    });

    this.q('#btn-pause-codex').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.setCodexModalOpen(true);
    });

    this.q('#btn-codex-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.setCodexModalOpen(false);
    });

    const tabCodexBtn = this.q('#tab-btn-codex');
    const tabLogBtn = this.q('#tab-btn-changelog');

    tabCodexBtn.addEventListener('click', () => {
      this.callbacks.onUiSound();
      tabCodexBtn.classList.add('active');
      tabLogBtn.classList.remove('active');
      this.codexTabViewEl.classList.remove('hidden');
      this.changelogTabViewEl.classList.add('hidden');
    });

    tabLogBtn.addEventListener('click', () => {
      this.callbacks.onUiSound();
      tabLogBtn.classList.add('active');
      tabCodexBtn.classList.remove('active');
      this.codexTabViewEl.classList.add('hidden');
      this.changelogTabViewEl.classList.remove('hidden');
    });

    this.q('#btn-menu-quit').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onQuitGame();
    });
  }

  private wirePauseAndStory(): void {
    this.q('#btn-story-back').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.transitionTo('MAIN_MENU');
    });

    this.q('#btn-story-go-polygon').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.stateMachine.transitionTo('TEST_POLYGON');
    });

    this.q('#btn-corner-menu').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.transitionTo('PAUSED');
    });

    const toggleVisLab = () => {
      this.callbacks.onUiSound();
      this.world.closeAllStations();
      if (!this.stateMachine.isPolygonInspectorOpen()) {
        this.statsOpen = false;
      }
      this.stateMachine.togglePolygonInspector();
      this.syncVisibility();
    };
    this.q('#btn-hud-inspector').addEventListener('click', toggleVisLab);
    this.q('#btn-skill-inspect').addEventListener('click', toggleVisLab);

    this.q('#btn-hud-debug').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.toggleDebugOverlay();
      this.syncVisibility();
    });

    this.q('#btn-pause-resume').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.transitionTo('TEST_POLYGON');
    });

    this.q('#btn-pause-save').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onManualSaveGame?.();
    });

    this.q('#btn-pause-settings').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.setSettingsOpen(true);
    });

    this.q('#btn-pause-mainmenu').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onAutoSaveRequested?.();
      this.setInventoryOpen(false);
      this.setStatsSheetOpen(false);
      this.openBuildWindow('none');
      this.world.closeAllStations();
      this.stateMachine.transitionTo('MAIN_MENU');
    });

    this.q('#btn-pause-quit').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onQuitGame();
    });
  }

  private wireInventoryChestAndStatsButtons(): void {
    const toggleBag = () => {
      this.callbacks.onUiSound();
      this.toggleInventory();
    };
    this.q('#btn-corner-bag').addEventListener('click', toggleBag);
    this.q('#btn-hud-bag').addEventListener('click', toggleBag);

    this.q('#btn-corner-stats').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleStatsSheet();
    });

    this.q('#btn-hud-stats').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleStatsSheet();
    });

    // Quick buttons for the 3 Build Windows ([P], [K], [G]) in Top Bar & Enlarged Bottom Console
    const openPassives = () => {
      this.callbacks.onUiSound();
      this.toggleBuildWindow('passives');
    };
    const openActiveTree = () => {
      this.callbacks.onUiSound();
      this.toggleBuildWindow('active_tree');
    };
    const openSockets = () => {
      this.callbacks.onUiSound();
      this.toggleBuildWindow('sockets');
    };
    this.q('#btn-hud-passives').addEventListener('click', openPassives);
    this.q('#btn-corner-passives').addEventListener('click', openPassives);
    this.q('#btn-hud-active-tree').addEventListener('click', openActiveTree);
    this.q('#btn-corner-active-tree').addEventListener('click', openActiveTree);
    this.q('#btn-hud-sockets').addEventListener('click', openSockets);
    this.q('#btn-corner-sockets').addEventListener('click', openSockets);

    // Live interactive bottom HUD Flask slots [1] & [2]
    const wireHudFlask = (el: HTMLElement, slot: 'flaskLife' | 'flaskMana', keyLabel: string) => {
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        const res = this.world.useFlask(slot);
        this.callbacks.onUiSound(res.ok);
      });
      el.addEventListener('mouseenter', (e) => {
        if (this.heldState) return;
        const eq = this.world.inventory.getEquipped(slot);
        if (eq) {
          const hint = `Нажмите [${keyLabel}] или ЛКМ чтобы выпить • Настраивается в Инвентаре [I]`;
          this.hoveredTooltipItem = { item: eq, hint, x: e.clientX, y: e.clientY };
          this.renderTooltipContent(eq, hint, e.clientX, e.clientY);
        }
      });
      el.addEventListener('mousemove', (e) => {
        if (this.heldState || !this.hoveredTooltipItem) return;
        this.hoveredTooltipItem.x = e.clientX;
        this.hoveredTooltipItem.y = e.clientY;
        this.positionTooltip(e.clientX, e.clientY);
      });
      el.addEventListener('mouseleave', () => this.hideTooltip());
    };
    wireHudFlask(this.flaskLifeHudEl, 'flaskLife', '1');
    wireHudFlask(this.flaskManaHudEl, 'flaskMana', '2');

    // Hotbar slot click triggers bound skill (or opens [G] Sockets if unbound!)
    this.root.querySelectorAll<HTMLElement>('[data-hud-slot]').forEach((slotEl) => {
      const slot = slotEl.dataset.hudSlot as HotbarSlotId;
      slotEl.addEventListener('contextmenu', (e) => e.preventDefault());
      slotEl.addEventListener('mouseenter', () => {
        if (this.skillDrag || this.popoverSlot) return;
        this.showSkillTooltip(slot, slotEl);
      });
      slotEl.addEventListener('mouseleave', () => this.hideSkillTooltip());
      slotEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (this.skillDrag) return;
        this.callbacks.onUiSound();
        const boundId = this.world.inventory.getHotbarBindings()[slot];
        if (e.button === 2) {
          e.preventDefault();
          this.openHotbarPopover(slot, slotEl);
          return;
        }
        if (e.button !== 0) return;
        if (this.popoverSlot === slot) {
          this.closeHotbarPopover();
          return;
        }
        if (!boundId && slot !== 'LMB') {
          this.openHotbarPopover(slot, slotEl);
          return;
        }
        this.closeHotbarPopover();
        this.callbacks.onHotbarSkillClicked?.(slot);
      });
    });

    this.q('#btn-stats-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.setStatsSheetOpen(false);
    });

    this.q('#btn-grant-pts').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.inventory.grantSandboxPoint();
      this.renderInventoryChestAndStats(true);
    });

    this.q('#btn-respec-pts').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.inventory.respecAttributes();
      this.world.syncVitalsWithEquipment();
      this.renderInventoryChestAndStats(true);
    });

    this.q('#btn-inv-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.setInventoryOpen(false);
    });

    this.q('#btn-chest-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.cancelHeldItem();
      this.callbacks.onStationClosedByUi();
      this.syncVisibility();
    });

    this.q('#btn-chest-take-all').addEventListener('click', () => {
      const mat = this.world.takeAllFromChest();
      if (mat) {
        this.callbacks.onEquipAudio(mat, true);
      } else {
        this.callbacks.onUiSound();
      }
      this.renderInventoryChestAndStats(true);
    });
  }

  // =========================================================================
  // CRAFTING & PROGRESSION WORKBENCH + GENERATOR + MIRROR WIRING
  // =========================================================================

  private wireCraftingGeneratorAndMirror(): void {
    const closeStation = () => {
      this.callbacks.onUiSound();
      this.cancelHeldItem();
      this.callbacks.onStationClosedByUi();
      this.syncVisibility();
    };
    this.q('#btn-craft-close').addEventListener('click', closeStation);
    this.q('#btn-gen-close').addEventListener('click', closeStation);
    this.q('#btn-mirror-close').addEventListener('click', closeStation);

    // Quick switch between adjacent Crafting Table & Item Generator
    this.q('#btn-switch-to-gen').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.closeAllStations();
      this.world.itemGenerator.isOpen = true;
      this.lastOpenStation = 'generator';
      this.onWorldStationOpened('generator');
    });

    this.q('#btn-switch-to-craft').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.closeAllStations();
      this.world.craftingTable.isOpen = true;
      this.lastOpenStation = 'craft';
      this.onWorldStationOpened('craft');
    });

    // Progression Level-Up Buttons
    this.craftDrawerEl.querySelectorAll<HTMLButtonElement>('[data-lvl-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.lvlDelta);
        this.world.inventory.addLevels(delta);
        this.world.syncVitalsWithEquipment();
        this.callbacks.onUiSound(true);
        this.lastCraftFeedback = `Уровень повышен до ${this.world.inventory.getLevel()}! Начислено +${delta * 3} очков характеристик и авторост ХП/Маны/Меткости.`;
        this.renderInventoryChestAndStats(true);
      });
    });

    this.q('#btn-lvl-reset').addEventListener('click', () => {
      this.world.inventory.setCharacterLevel(1);
      this.world.syncVitalsWithEquipment();
      this.callbacks.onUiSound();
      this.lastCraftFeedback = 'Уровень персонажа сброшен до 1-го (10 STR / 10 DEX / 10 INT + 3 очка).';
      this.renderInventoryChestAndStats(true);
    });

    this.q('#btn-craft-return-bag').addEventListener('click', () => {
      const res = this.world.inventory.returnCraftSlotToBag();
      if (res.ok && res.audioMaterial) {
        this.callbacks.onEquipAudio(res.audioMaterial, false);
        this.renderInventoryChestAndStats(true);
      } else {
        this.callbacks.onUiSound();
      }
    });

    // Populate the 6 Infinite Crafting Stone Buttons
    const stonesGrid = this.q('#craft-stones-grid');
    stonesGrid.innerHTML = CRAFTING_STONES.map(
      (st) => `
      <button type="button" data-stone="${st.id}" class="stone-btn" style="border-left: 3px solid ${st.accentHex};">
        <div class="stone-btn-top">
          <span>${st.icon} ${st.shortName}</span>
          <span class="stone-inf-badge">&infin;</span>
        </div>
        <div class="stone-btn-desc">${st.description}</div>
      </button>`
    ).join('');

    stonesGrid.querySelectorAll<HTMLButtonElement>('[data-stone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stoneId = btn.dataset.stone as CraftingStoneId;
        const res = this.world.inventory.applyStoneToCraftSlot(stoneId);
        this.lastCraftFeedback = res.message;
        if (res.ok) {
          this.callbacks.onEquipAudio('iron', true);
        } else {
          this.callbacks.onUiSound();
        }
        this.renderInventoryChestAndStats(true);
      });
    });

    // Generator controls
    this.q('#gen-ilvl-group')
      .querySelectorAll<HTMLButtonElement>('[data-gen-ilvl]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onUiSound();
          this.q('#gen-ilvl-group')
            .querySelectorAll('.seg-btn')
            .forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const raw = btn.dataset.genIlvl!;
          this.genSelectedIlvl = raw === 'hero' ? 'hero' : Number(raw);
        });
      });

    this.q('#gen-rarity-group')
      .querySelectorAll<HTMLButtonElement>('[data-gen-rarity]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onUiSound();
          this.q('#gen-rarity-group')
            .querySelectorAll('.seg-btn')
            .forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.genSelectedRarity = btn.dataset.genRarity as ItemRarity;
        });
      });

    this.q('#gen-arch-group')
      .querySelectorAll<HTMLButtonElement>('[data-gen-arch]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onUiSound();
          this.q('#gen-arch-group')
            .querySelectorAll('.seg-btn')
            .forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.genSelectedArchetype = btn.dataset.genArch as ArmorBaseArchetypeId | 'auto';
        });
      });

    this.q<HTMLInputElement>('#chk-gen-to-craft').addEventListener('change', (e) => {
      this.genSendToCraftSlot = (e.target as HTMLInputElement).checked;
    });

    const genSlotsGrid = this.q('#gen-slots-grid');
    genSlotsGrid.innerHTML = GENERATOR_SLOT_PRESETS.map(
      (p) => `<button type="button" data-gen-preset="${p.id}" class="gen-slot-btn">${p.buttonLabel}</button>`
    ).join('');

    genSlotsGrid.querySelectorAll<HTMLButtonElement>('[data-gen-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.dataset.genPreset!;
        const targetIlvl =
          this.genSelectedIlvl === 'hero' ? this.world.inventory.getLevel() : this.genSelectedIlvl;
        const explicitArch =
          this.genSelectedArchetype === 'auto' ? undefined : this.genSelectedArchetype;
        const created = this.world.inventory.generateTestItem(
          presetId,
          targetIlvl,
          this.genSelectedRarity,
          this.genSendToCraftSlot,
          explicitArch
        );
        if (created.ok && created.item) {
          this.callbacks.onEquipAudio(created.item.def.audioMaterial, true);
        } else {
          this.callbacks.onUiSound();
        }
        this.renderInventoryChestAndStats(true);
      });
    });

    this.q('#btn-clear-all-bag').addEventListener('click', () => {
      this.world.inventory.clearBackpack();
      this.callbacks.onUiSound(true);
      this.renderInventoryChestAndStats(true);
    });

    this.q('#btn-mirror-open-stats').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.closeAllStations();
      this.statsOpen = true;
      this.ensurePreviewViewport();
      this.syncVisibility();
      this.renderInventoryChestAndStats(true);
    });
  }

  // =========================================================================
  // THREE SEPARATE BUILD WINDOWS: [P] PASSIVES, [K] ACTIVE TREE, [G] SOCKETS
  // =========================================================================

  private wireBuildWindows(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-open-bwin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiSound();
        const target = btn.dataset.openBwin as ActiveBuildWindowId;
        this.openBuildWindow(target);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-close-bwin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiSound();
        this.openBuildWindow('none');
      });
    });

    this.q('#btn-passive-grant').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.inventory.grantSandboxSkillPoints(3);
      this.renderBuildWindowsDom();
    });

    this.q('#btn-passive-respec').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.inventory.respecSkillTree();
      this.world.syncVitalsWithEquipment();
      this.renderInventoryChestAndStats(true);
      this.renderBuildWindowsDom();
    });

    this.q('#btn-active-grant').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.inventory.grantSandboxActiveSkillPoints(3);
      this.renderBuildWindowsDom();
    });

    this.q('#btn-active-respec').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.inventory.respecActiveSkills();
      this.renderBuildWindowsDom();
    });

    // Passive tree pan / zoom
    const vp = this.passiveViewportEl;
    vp.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('.passive-zoom-controls')) return;
      this.passiveDragging = true;
      this.passiveDragMoved = false;
      this.passiveDragStart = {
        x: e.clientX,
        y: e.clientY,
        panX: this.passivePanX,
        panY: this.passivePanY,
      };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.passiveDragging) return;
      const dx = e.clientX - this.passiveDragStart.x;
      const dy = e.clientY - this.passiveDragStart.y;
      if (!this.passiveDragMoved && Math.hypot(dx, dy) > 4) {
        this.passiveDragMoved = true;
        vp.classList.add('panning');
      }
      if (this.passiveDragMoved) {
        this.passivePanX = this.passiveDragStart.panX + dx;
        this.passivePanY = this.passiveDragStart.panY + dy;
        this.applyPassiveTransform();
      }
    });
    window.addEventListener('pointerup', () => {
      if (!this.passiveDragging) return;
      this.passiveDragging = false;
      vp.classList.remove('panning');
      // keep passiveDragMoved true until the click event that follows has been swallowed
      window.setTimeout(() => {
        this.passiveDragMoved = false;
      }, 0);
    });
    vp.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = vp.getBoundingClientRect();
        this.zoomPassiveAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false }
    );
    this.q('#btn-ptree-zoom-in').addEventListener('click', () => {
      const r = vp.getBoundingClientRect();
      this.zoomPassiveAt(1.15, r.width / 2, r.height / 2);
    });
    this.q('#btn-ptree-zoom-out').addEventListener('click', () => {
      const r = vp.getBoundingClientRect();
      this.zoomPassiveAt(1 / 1.15, r.width / 2, r.height / 2);
    });
    this.q('#btn-ptree-center').addEventListener('click', () => {
      this.resetPassiveView();
    });
  }

  private applyPassiveTransform(): void {
    this.passiveBoardEl.style.transform = `translate(${this.passivePanX}px, ${this.passivePanY}px) scale(${this.passiveZoom})`;
  }

  private zoomPassiveAt(factor: number, px: number, py: number): void {
    const next = clamp(this.passiveZoom * factor, 0.55, 1.45);
    const f = next / this.passiveZoom;
    this.passivePanX = px - (px - this.passivePanX) * f;
    this.passivePanY = py - (py - this.passivePanY) * f;
    this.passiveZoom = next;
    this.applyPassiveTransform();
  }

  private resetPassiveView(): void {
    const r = this.passiveViewportEl.getBoundingClientRect();
    const w = r.width || 800;
    const h = r.height || 600;
    this.passiveZoom = 0.78;
    this.passivePanX = w / 2 - 1000 * this.passiveZoom;
    this.passivePanY = h / 2 - 510 * this.passiveZoom;
    this.passiveViewInitialized = true;
    this.applyPassiveTransform();
  }

  // =========================================================================
  // SKILL DRAG & DROP ([G] -> HOTBAR), HOTBAR TOOLTIP, SLOT POPOVER
  // =========================================================================

  public hasActiveSkillDrag(): boolean {
    return this.skillDrag !== null;
  }

  public cancelSkillDrag(): void {
    if (!this.skillDrag) return;
    this.skillDrag = null;
    this.skillGhostEl.classList.add('hidden');
    this.root
      .querySelectorAll('.skill-drop-target')
      .forEach((n) => n.classList.remove('skill-drop-target'));
  }

  public isHotbarPopoverOpen(): boolean {
    return this.popoverSlot !== null;
  }

  public closeHotbarPopover(): void {
    this.popoverSlot = null;
    this.hotbarPopoverEl.classList.add('hidden');
  }

  private startSkillDrag(skillId: string, icon: string, e: PointerEvent): void {
    this.skillDrag = { skillId, icon };
    this.skillGhostEl.textContent = icon;
    this.skillGhostEl.style.left = `${e.clientX}px`;
    this.skillGhostEl.style.top = `${e.clientY}px`;
    this.skillGhostEl.classList.remove('hidden');
    this.root
      .querySelectorAll('[data-hud-slot]')
      .forEach((n) => n.classList.add('skill-drop-target'));
    this.hideSkillTooltip();
    this.closeHotbarPopover();
  }

  private bindSkillDragAndPopoverGlobals(): void {
    window.addEventListener('pointermove', (e) => {
      if (!this.skillDrag) return;
      this.skillGhostEl.style.left = `${e.clientX}px`;
      this.skillGhostEl.style.top = `${e.clientY}px`;
    });
    window.addEventListener('pointerup', (e) => {
      if (!this.skillDrag) return;
      const drag = this.skillDrag;
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const slotEl = under?.closest<HTMLElement>('[data-hud-slot]') ?? null;
      this.cancelSkillDrag();
      if (slotEl) {
        const slot = slotEl.dataset.hudSlot as HotbarSlotId;
        this.world.inventory.bindSkillToHotbar(slot, drag.skillId);
        this.callbacks.onEquipAudio('jewelry', true);
        this.renderBuildWindowsDom();
      }
    });
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (this.popoverSlot === null) return;
        const t = e.target as Element | null;
        if (t?.closest('#hotbar-slot-popover') || t?.closest('[data-hud-slot]')) return;
        this.closeHotbarPopover();
      },
      true
    );
  }

  private hideSkillTooltip(): void {
    this.skillTooltipEl.classList.add('hidden');
  }

  private showSkillTooltip(slot: HotbarSlotId, slotEl: HTMLElement): void {
    const inv = this.world.inventory;
    const skillId = inv.getHotbarBindings()[slot];
    const comp = skillId ? inv.getComputedActiveSkill(skillId) : null;
    if (!comp) {
      this.skillTooltipEl.innerHTML = `<div style="color:#cbb898;">Пустая ячейка. Нажмите, чтобы выбрать скилл, или перетащите его из окна [G].</div>`;
    } else {
      const sheet = inv.computeManualSheet();
      const st = inv.getActiveSkillState(comp.def.id);
      const gems = (st?.sockets ?? [])
        .slice(0, st?.socketCount ?? 0)
        .map((g) => (g ? SUPPORT_GEM_DEFINITIONS[g] : null))
        .map((g) =>
          g
            ? `<div style="color:${g.colorHex};">${g.icon} ${g.shortName} — <span style="color:#b8aa95;">${g.description}</span></div>`
            : `<div style="color:#6c7687;">◦ пустое гнездо</div>`
        )
        .join('');
      this.skillTooltipEl.innerHTML = `
        <div style="font-family:Georgia,serif;font-size:16px;font-weight:700;color:#fff3de;">${comp.def.icon} ${comp.def.name}</div>
        <div style="font-size:11.5px;color:#ffd57e;margin-bottom:6px;">Уровень умения ${comp.rank} / ${comp.def.maxRank}</div>
        <div style="color:#b8aa95;margin-bottom:7px;">${comp.def.summary}</div>
        <div>Урон удара: <strong style="color:#fbd38d;">~${Math.round(sheet.averageHitDamage * comp.totalDamageMultiplier)}</strong> (${Math.round(comp.totalDamageMultiplier * 100)}%)</div>
        <div>Мана: <strong style="color:#90cdf4;">${comp.finalManaCost}</strong> • Перезарядка: <strong>${comp.finalCooldownSec > 0 ? comp.finalCooldownSec.toFixed(1) + 'с' : '—'}</strong> • Радиус: <strong>${comp.effectiveRadius.toFixed(1)}м</strong></div>
        ${gems ? `<div style="margin-top:7px;padding-top:6px;border-top:1px solid rgba(168,130,76,0.35);font-size:11.5px;">${gems}</div>` : ''}
        <div style="margin-top:6px;font-size:10.5px;color:#7e8796;">ЛКМ — применить • ПКМ — сменить / убрать</div>`;
    }
    this.skillTooltipEl.classList.remove('hidden');
    const r = slotEl.getBoundingClientRect();
    const h = this.skillTooltipEl.offsetHeight || 160;
    const left = Math.max(8, Math.min(window.innerWidth - 328, r.right - 320));
    this.skillTooltipEl.style.left = `${left}px`;
    this.skillTooltipEl.style.top = `${Math.max(8, r.top - h - 10)}px`;
  }

  private openHotbarPopover(slot: HotbarSlotId, slotEl: HTMLElement): void {
    const inv = this.world.inventory;
    const classId = inv.getActiveClassId();
    const learned = inv
      .getClassActiveSkillDefs(classId)
      .filter((d) => inv.getActiveSkillRank(d.id, classId) > 0);
    const bound = inv.getHotbarBindings(classId)[slot];
    const label = ALL_HOTBAR_SLOTS.find((s) => s.slot === slot)?.label ?? slot;

    const parts: string[] = [
      `<div class="popover-title">Ячейка [${label}] — ${bound ? 'сменить скилл' : 'выбрать скилл'}</div>`,
    ];
    if (bound) {
      parts.push(
        `<button type="button" data-pop-clear="1" class="popover-item-btn danger">✕ Убрать скилл из ячейки</button>`
      );
    }
    for (const d of learned) {
      parts.push(
        `<button type="button" data-pop-skill="${d.id}" class="popover-item-btn${bound === d.id ? ' current' : ''}">
          <span style="font-size:20px;">${d.icon}</span><span>${d.name}</span>
        </button>`
      );
    }
    if (learned.length === 0) {
      parts.push(`<div style="padding:6px;color:#9ea9ba;font-size:12px;">Нет изученных скиллов — откройте [K].</div>`);
    }
    parts.push(
      `<button type="button" data-pop-sockets="1" class="popover-item-btn">💎 Скиллы и Сокеты [G]</button>`
    );

    this.hotbarPopoverEl.innerHTML = parts.join('');
    this.hotbarPopoverEl.classList.remove('hidden');
    this.popoverSlot = slot;
    this.hideSkillTooltip();

    const r = slotEl.getBoundingClientRect();
    const h = this.hotbarPopoverEl.offsetHeight || 200;
    const w = this.hotbarPopoverEl.offsetWidth || 240;
    this.hotbarPopoverEl.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
    this.hotbarPopoverEl.style.top = `${Math.max(8, r.top - h - 8)}px`;

    this.hotbarPopoverEl.querySelector('[data-pop-clear]')?.addEventListener('click', () => {
      inv.bindSkillToHotbar(slot, null, classId);
      this.callbacks.onEquipAudio('jewelry', false);
      this.closeHotbarPopover();
      this.renderBuildWindowsDom();
    });
    this.hotbarPopoverEl.querySelectorAll<HTMLButtonElement>('[data-pop-skill]').forEach((b) => {
      b.addEventListener('click', () => {
        inv.bindSkillToHotbar(slot, b.dataset.popSkill!, classId);
        this.callbacks.onEquipAudio('jewelry', true);
        this.closeHotbarPopover();
        this.renderBuildWindowsDom();
      });
    });
    this.hotbarPopoverEl.querySelector('[data-pop-sockets]')?.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.closeHotbarPopover();
      this.openBuildWindow('sockets');
    });
  }

  public renderBuildWindowsDom(): void {
    if (this.activeBuildWindow === 'passives') {
      this.renderPassiveTreeDom();
    } else if (this.activeBuildWindow === 'active_tree') {
      this.renderActiveSkillTreeDom();
    } else if (this.activeBuildWindow === 'support_gems') {
      this.renderSupportGemsDom();
    } else if (this.activeBuildWindow === 'sockets') {
      this.renderSkillSocketsDom();
    }
  }

  private renderSupportGemsDom(): void {
    const inv = this.world.inventory;
    const classId = inv.getActiveClassId();
    const uncutSup = inv.getUncutSupportGems();
    const { capacity, used } = inv.getSupportGemCapacitySummary(classId);
    const sheet = inv.computeManualSheet();

    this.supportGemsBadgeEl.textContent = `💠 Заготовки поддержки: ${uncutSup}`;

    const tabs: Array<{ attr: SupportGemAttribute; label: string; color: string; val: number }> = [
      { attr: 'str', label: '🔴 Сила', color: '#f56565', val: sheet.attributes.str },
      { attr: 'dex', label: '🟢 Ловкость', color: '#48bb78', val: sheet.attributes.dex },
      { attr: 'int', label: '🔵 Интеллект', color: '#818cf8', val: sheet.attributes.int },
    ];

    const tabsHtml = tabs
      .map((t) => {
        const active = t.attr === this.selectedSupportAttrTab;
        return `
          <button
            type="button"
            data-sup-attr-tab="${t.attr}"
            class="build-switch-pill${active ? ' active' : ''}"
            style="border-color:${active ? t.color : 'rgba(180,150,100,0.28)'};"
          >
            ${t.label} • ${used[t.attr]}/${capacity[t.attr]}
          </button>
        `;
      })
      .join('');

    const curAttr = this.selectedSupportAttrTab;
    const curTabMeta = tabs.find((t) => t.attr === curAttr)!;
    const gemsForAttr = ALL_SUPPORT_GEM_IDS.map((id) => SUPPORT_GEM_DEFINITIONS[id]).filter(
      (g) => g.attribute === curAttr
    );

    const tiersHtml = SUPPORT_GEM_TIERS.map((tierDef) => {
      const list = gemsForAttr.filter((g) => g.tier === tierDef.tier);
      const cardsHtml = list
        .map((g) => {
          const unlocked = inv.isSupportGemUnlocked(g.id);
          const chk = inv.checkSupportGemCutState(g.id);
          return `
            <div style="background:rgba(16,18,26,0.92);border:1px solid ${unlocked ? g.colorHex : 'rgba(160,140,110,0.24)'};border-left:4px solid ${g.colorHex};border-radius:6px;padding:10px 12px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="color:#fff4df;font-size:13.5px;">${g.icon} ${g.name}</strong>
                  <span style="font-size:11px;color:#90cdf4;">Мана &times;${g.manaCostMultiplier.toFixed(2)}</span>
                </div>
                <div style="font-size:12px;color:#cbbba2;margin-top:4px;line-height:1.35;">${g.description}</div>
                <div style="font-size:11px;color:#8e9aad;margin-top:5px;">
                  Треб.: Ур. ${g.reqLevel}
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;align-items:center;gap:8px;">
                ${
                  unlocked
                    ? `<span style="font-size:11.5px;color:#68d391;font-weight:700;">✓ Открыт</span>
                       <button type="button" data-goto-sockets="${g.id}" class="small-btn primary">В сокеты [G]</button>`
                    : `<button type="button" data-cut-sup="${g.id}" class="small-btn${chk.canCut ? ' primary' : ''}" ${chk.canCut ? '' : 'disabled'} title="${chk.reason ?? ''}">
                         ${chk.canCut ? '💠 Вырезать' : (chk.reason ?? 'Недоступно')}
                       </button>`
                }
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <div style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;border-bottom:1px solid rgba(196,158,92,0.24);padding-bottom:4px;">
            <span style="font-family:Georgia,serif;font-size:14px;color:#f5d58e;letter-spacing:0.04em;">${tierDef.title}</span>
            <span style="font-size:11.5px;color:#9ea9ba;">Ур. ${tierDef.reqLevel}+</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px;">
            ${cardsHtml}
          </div>
        </div>
      `;
    }).join('');

    this.supportGemsBodyEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;padding:10px 12px;background:rgba(20,18,16,0.75);border:1px solid rgba(196,158,92,0.28);border-radius:6px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">${tabsHtml}</div>
        <div style="font-size:12px;color:#d6c7ad;">
          Вместимость: <strong>1 камень за каждые 5 статов</strong> &bull;
          <span style="color:${curTabMeta.color};font-weight:700;">${curTabMeta.label}: ${curTabMeta.val} → ${used[curAttr]}/${capacity[curAttr]}</span>
        </div>
      </div>
      ${tiersHtml}
    `;

    this.supportGemsBodyEl
      .querySelectorAll<HTMLButtonElement>('[data-sup-attr-tab]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedSupportAttrTab = btn.dataset.supAttrTab as SupportGemAttribute;
          this.callbacks.onUiSound();
          this.renderSupportGemsDom();
        });
      });

    this.supportGemsBodyEl
      .querySelectorAll<HTMLButtonElement>('[data-cut-sup]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const gid = btn.dataset.cutSup as SupportGemId;
          const res = inv.cutSupportGem(gid);
          if (res.ok) {
            this.selectedSupportGemId = gid;
            this.callbacks.onEquipAudio('jewelry', true);
            this.renderSupportGemsDom();
            this.renderInventoryChestAndStats(true);
          }
        });
      });

    this.supportGemsBodyEl
      .querySelectorAll<HTMLButtonElement>('[data-goto-sockets]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedSupportGemId = btn.dataset.gotoSockets as SupportGemId;
          this.callbacks.onUiSound();
          this.openBuildWindow('sockets');
        });
      });
  }

  private renderPassiveTreeDom(): void {
    const inv = this.world.inventory;
    const classId = inv.getActiveClassId();
    const tree = getSkillTreeForClass(classId);
    const pts = inv.getAvailableSkillPoints(classId);
    const ranks = inv.getSkillRanks(classId);

    this.passivePtsBadgeEl.textContent = `Очки пассивок: ${pts}`;

    if (
      !this.selectedPassiveNodeId ||
      (this.selectedPassiveNodeId !== '__ascendancy' &&
        !tree.nodes.some((n) => n.id === this.selectedPassiveNodeId))
    ) {
      this.selectedPassiveNodeId = tree.nodes[0]?.id ?? null;
    }

    // SVG connectors on the 2000x1400 stage (percent coords). Class origin sits at (50%, 26%),
    // Ascendancy Sphere tether runs from (50%, 15%) down to the origin.
    const lines: string[] = [
      `<line x1="50" y1="15" x2="50" y2="26" stroke="#7a5f9e" stroke-width="0.35" stroke-dasharray="1.2 0.9" />`,
    ];
    for (const node of tree.nodes) {
      if (node.prerequisites.length === 0) {
        const lit = (ranks[node.id] ?? 0) > 0;
        lines.push(
          `<line x1="50" y1="26" x2="${node.xPct}" y2="${node.yPct}" stroke="${lit ? '#f0c265' : '#4a3d2d'}" stroke-width="${lit ? '0.4' : '0.25'}" stroke-dasharray="${lit ? 'none' : '1.4 1.2'}" />`
        );
      } else {
        for (const reqId of node.prerequisites) {
          const parent = tree.nodes.find((p) => p.id === reqId);
          if (!parent) continue;
          const bothLit = (ranks[parent.id] ?? 0) > 0 && (ranks[node.id] ?? 0) > 0;
          const avail = (ranks[parent.id] ?? 0) > 0;
          lines.push(
            `<line x1="${parent.xPct}" y1="${parent.yPct}" x2="${node.xPct}" y2="${node.yPct}" stroke="${bothLit ? '#ffd57e' : avail ? '#9e7c48' : '#3d352a'}" stroke-width="${bothLit ? '0.45' : '0.28'}" />`
          );
        }
      }
    }

    const nodesHtml = tree.nodes
      .map((node) => {
        const r = ranks[node.id] ?? 0;
        const chk = inv.checkSkillNodeUnlockState(node.id, classId);
        const stateCls =
          r > 0 ? 'state-allocated' : chk.canAllocate ? 'state-available' : 'state-locked';
        const selCls = this.selectedPassiveNodeId === node.id ? ' selected' : '';
        return `
          <button
            type="button"
            data-pnode="${node.id}"
            class="passive-node-btn size-${node.nodeSize} ${stateCls}${selCls}"
            style="left:${node.xPct}%;top:${node.yPct}%;border-color:${r > 0 ? node.branchColor : ''};"
            title="${node.name}"
          >
            <span class="pnode-glyph">${node.icon}</span>
            <span class="pnode-rank-pill">${r}/${node.maxRank}</span>
          </button>`;
      })
      .join('');

    this.passiveBoardEl.innerHTML = `
      <svg class="tree-links-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        ${lines.join('')}
      </svg>
      <div
        data-pnode-asc="1"
        class="ascendancy-sphere-medallion${this.selectedPassiveNodeId === '__ascendancy' ? ' selected' : ''}"
        style="left:50%;top:15%;"
        title="${tree.ascendancyPreviewTitle}"
      >
        <span class="asc-socket" style="top:10px;left:77px;"></span>
        <span class="asc-socket" style="bottom:10px;left:77px;"></span>
        <span class="asc-socket" style="top:77px;left:10px;"></span>
        <span class="asc-socket" style="top:77px;right:10px;"></span>
        <span style="font-size:30px;">🏛</span>
        <span class="asc-title">Сфера Возвышения</span>
        <span style="font-size:10px;">ур. ${tree.ascendancyUnlockLevel}+ • заперто</span>
      </div>
      <div
        style="position:absolute;left:50%;top:26%;width:34px;height:34px;transform:translate(-50%,-50%) rotate(45deg);border:3px solid #8a6d43;background:#12151f;z-index:2;"
        title="Исток класса"
      ></div>
      ${nodesHtml}
    `;
    this.applyPassiveTransform();

    this.passiveBoardEl
      .querySelector<HTMLElement>('[data-pnode-asc]')
      ?.addEventListener('click', () => {
        if (this.passiveDragMoved) return;
        this.selectedPassiveNodeId = '__ascendancy';
        this.callbacks.onUiSound();
        this.renderPassiveTreeDom();
      });

    this.passiveBoardEl.querySelectorAll<HTMLButtonElement>('[data-pnode]').forEach((btn) => {
      const nid = btn.dataset.pnode!;
      btn.addEventListener('mouseenter', () => {
        if (this.passiveDragging) return;
        if (this.selectedPassiveNodeId !== nid) {
          this.selectedPassiveNodeId = nid;
          this.renderPassiveNodeInspector();
          this.passiveBoardEl
            .querySelectorAll('.passive-node-btn')
            .forEach((b) => b.classList.toggle('selected', (b as HTMLElement).dataset.pnode === nid));
        }
      });
      btn.addEventListener('click', () => {
        if (this.passiveDragMoved) return;
        this.selectedPassiveNodeId = nid;
        if (inv.allocateSkillNode(nid, classId)) {
          this.world.syncVitalsWithEquipment();
          this.callbacks.onUiSound(true);
          this.renderInventoryChestAndStats(true);
          this.renderPassiveTreeDom();
        } else {
          this.callbacks.onUiSound();
          this.renderPassiveNodeInspector();
        }
      });
    });

    this.renderPassiveNodeInspector();
  }

  private renderPassiveNodeInspector(): void {
    const inv = this.world.inventory;
    const classId = inv.getActiveClassId();
    const tree = getSkillTreeForClass(classId);

    if (this.selectedPassiveNodeId === '__ascendancy') {
      this.passiveInspectorEl.innerHTML = `
        <div>
          <div style="font-size:10.5px;letter-spacing:0.14em;text-transform:uppercase;color:#b794f4;margin-bottom:5px;">Возвышение класса</div>
          <div style="font-family:Georgia,serif;font-size:18px;font-weight:700;color:#fff3de;margin-bottom:8px;">🏛 Сфера Возвышения</div>
          <div style="font-size:12.5px;color:#b8aa95;line-height:1.5;">
            На ${tree.ascendancyUnlockLevel} уровне откроется выбор Возвышения — особой сферы талантов внутри этого древа.
          </div>
        </div>
        <div style="padding:9px 12px;background:rgba(36,24,48,0.55);border:1px solid #6b4a8a;font-size:12px;color:#d6bcfa;text-align:center;">
          Заперто до ${tree.ascendancyUnlockLevel} уровня
        </div>`;
      return;
    }
    const node = tree.nodes.find((n) => n.id === this.selectedPassiveNodeId) ?? tree.nodes[0];
    if (!node) return;

    const r = inv.getNodeRank(node.id, classId);
    const ranks = inv.getSkillRanks(classId);
    const chk = inv.checkSkillNodeUnlockState(node.id, classId);

    const tierNames: Record<PassiveNodeTierKind, string> = {
      small: 'Малый узел',
      notable: 'Значимый узел',
      keystone: 'Ключевой талант',
    };

    const previewRank = Math.max(1, r);
    const nextRankLines =
      r > 0 && r < node.maxRank ? node.describeAtRank(r + 1, ranks) : null;

    this.passiveInspectorEl.innerHTML = `
      <div>
        <div style="font-size:10.5px;letter-spacing:0.14em;text-transform:uppercase;color:${node.branchColor};margin-bottom:5px;">
          ${tierNames[node.nodeSize]}
        </div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
          <span style="font-size:30px;">${node.icon}</span>
          <div>
            <div style="font-family:Georgia,serif;font-size:18px;font-weight:700;color:#fff3de;">${node.name}</div>
            <div style="font-size:12px;color:#cbbba2;">Ранг: <strong>${r} / ${node.maxRank}</strong> &bull; Треб. ур.: ${node.reqLevel}</div>
          </div>
        </div>
        <div style="font-size:12.5px;color:#b8aa95;line-height:1.48;margin-bottom:12px;">
          ${node.summary}
        </div>
        <div style="padding:10px 12px;background:rgba(12,15,22,0.92);border-left:3px solid ${node.branchColor};margin-bottom:10px;">
          <div style="font-size:11px;color:#9ea9ba;margin-bottom:4px;">${r > 0 ? `Текущий эффект (Ранг ${r}):` : 'Эффект на 1-м ранге:'}</div>
          ${node
            .describeAtRank(previewRank, ranks)
            .map((l) => `<div style="font-size:13px;color:#e8f0ff;line-height:1.45;">&bull; ${l}</div>`)
            .join('')}
        </div>
        ${
          nextRankLines
            ? `<div style="padding:8px 12px;background:rgba(20,26,36,0.75);border-left:2px solid #ffd57e;">
                <div style="font-size:11px;color:#ffd57e;margin-bottom:3px;">Следующий ранг (${r + 1}):</div>
                ${nextRankLines.map((l) => `<div style="font-size:12px;color:#f5ead6;">&bull; ${l}</div>`).join('')}
              </div>`
            : ''
        }
      </div>

      <div style="margin-top:14px;">
        ${
          chk.canAllocate
            ? `<button id="btn-insp-alloc-passive" type="button" class="gothic-btn" style="width:100%;text-align:center;padding:11px;">
                Изучить (+1 ранг)
              </button>`
            : `<div style="padding:9px 12px;background:rgba(48,22,22,0.55);border:1px solid #8a4343;font-size:12px;color:#feb2b2;text-align:center;">
                ${chk.reason ?? 'Недоступно'}
              </div>`
        }
      </div>
    `;

    this.passiveInspectorEl
      .querySelector<HTMLButtonElement>('#btn-insp-alloc-passive')
      ?.addEventListener('click', () => {
        if (inv.allocateSkillNode(node.id, classId)) {
          this.world.syncVitalsWithEquipment();
          this.callbacks.onUiSound(true);
          this.renderInventoryChestAndStats(true);
          this.renderPassiveTreeDom();
        }
      });
  }

  private renderActiveSkillTreeDom(): void {
    const inv = this.world.inventory;
    const classId = inv.getActiveClassId();
    const defs = inv.getClassActiveSkillDefs(classId);
    const heroLvl = inv.getLevel();
    const uncut = inv.getUncutSkillGems();
    const levelGems = inv.getSkillLevelGems();

    const levelGemEntries = Object.entries(levelGems)
      .filter(([, count]) => count > 0)
      .sort((a, b) => Number(a[0]) - Number(b[0]));
    const lvlGemsLabel =
      levelGemEntries.length > 0
        ? levelGemEntries.map(([lvl, cnt]) => `Ур.${lvl}×${cnt}`).join(' ')
        : 'нет';

    this.activePtsBadgeEl.innerHTML = `💎 Неогранённые: <strong style="color:#5eead4;">${uncut}</strong> &bull; ⬆ Камни ур.: <strong style="color:#d8b4fe;">${lvlGemsLabel}</strong>`;

    if (!this.selectedActiveSkillId || !defs.some((d) => d.id === this.selectedActiveSkillId)) {
      this.selectedActiveSkillId = defs[0]?.id ?? null;
    }

      const sectorsHtml = SKILL_GEM_CIRCLES.map((sec) => {
      const sectorUnlocked = heroLvl >= sec.reqLevel;
      const sectorSkills = defs.filter((d) => d.sector === sec.sector);
      const cardsHtml =
        sectorSkills.length > 0
          ? sectorSkills
              .map((def) => {
                const r = inv.getActiveSkillRank(def.id, classId);
                const cutChk = inv.checkSkillGemCutState(def.id, classId);
                const upChk = inv.checkSkillGemUpgradeState(def.id, undefined, classId);
                const stCls =
                  r > 0
                    ? 'state-allocated'
                    : cutChk.canCut
                      ? 'state-available'
                      : 'state-locked';
                const selCls = this.selectedActiveSkillId === def.id ? ' selected' : '';
                const ailBadge = def.ailmentTag
                  ? `<span class="gem-ailment-tag" style="border-color:${AILMENT_META[def.ailmentTag].colorHex};color:${AILMENT_META[def.ailmentTag].colorHex};">${AILMENT_META[def.ailmentTag].shortIcon} ${AILMENT_META[def.ailmentTag].nameRu}</span>`
                  : '';

                let actionBtn = '';
                if (r <= 0 && cutChk.canCut) {
                  actionBtn = `<button type="button" data-cut-askill="${def.id}" class="gem-action-btn cut" title="Вырезать из Неогранённого камня умения">💎 Вырезать</button>`;
                } else if (r > 0 && upChk.canUpgrade && upChk.targetLevel !== null) {
                  actionBtn = `<button type="button" data-up-askill="${def.id}" data-up-lvl="${upChk.targetLevel}" class="gem-action-btn upgrade" title="Повысить Камнем уровня умения">⬆ Ур.${upChk.targetLevel}</button>`;
                }

                return `
                  <div
                    data-askill="${def.id}"
                    class="poe2-gem-card ${stCls}${selCls}"
                    style="border-left:4px solid ${def.accentHex};"
                  >
                    <div class="d2-skill-icon-box">${def.icon}</div>
                    <div style="flex:1;min-width:0;">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span style="font-family:Georgia,serif;font-size:13.5px;font-weight:700;color:#fff2dc;">${def.name}</span>
                        ${ailBadge}
                      </div>
                      <div style="font-size:11.5px;color:#cbbba2;margin-top:3px;">
                        ${
                          r > 0
                            ? `Камень: <strong style="color:#ffd57e;">Ур. ${r}/${def.maxRank}</strong>`
                            : `<span style="color:#94a3b8;">Не вырезано</span>`
                        } &bull; Мана: ${
                          def.baseManaCost <= 0
                            ? 0
                            : Math.round(def.baseManaCost * (1 + (Math.max(1, r) - 1) * 0.05))
                        }
                      </div>
                    </div>
                    ${actionBtn}
                  </div>`;
              })
              .join('')
          : `<div class="poe2-circle-reserved">Ячейка прогрессии зарезервирована под камни умений Круга ${sec.sector} (открывается с ${sec.reqLevel} ур. героя)</div>`;

      return `
        <div class="poe2-gem-sector ${sectorUnlocked ? 'unlocked' : 'locked'}">
          <div class="poe2-sector-head">
            <span class="poe2-sector-title">${sec.title}</span>
            <span class="poe2-sector-sub">${sectorUnlocked ? sec.subtitle : `Закрыто • нужен ${sec.reqLevel} ур. героя`}</span>
          </div>
          <div class="poe2-sector-grid">
            ${cardsHtml}
          </div>
        </div>`;
    }).join('');

    this.activeBoardEl.innerHTML = `<div class="poe2-gem-pool-scroll">${sectorsHtml}</div>`;

    this.activeBoardEl.querySelectorAll<HTMLElement>('[data-askill]').forEach((card) => {
      const sid = card.dataset.askill!;
      card.addEventListener('mouseenter', () => {
        if (this.selectedActiveSkillId !== sid) {
          this.selectedActiveSkillId = sid;
          this.renderActiveSkillInspector();
          this.activeBoardEl
            .querySelectorAll('.poe2-gem-card')
            .forEach((c) => c.classList.toggle('selected', (c as HTMLElement).dataset.askill === sid));
        }
      });
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        this.selectedActiveSkillId = sid;
        this.callbacks.onUiSound();
        this.renderActiveSkillTreeDom();
      });
    });

    this.activeBoardEl.querySelectorAll<HTMLButtonElement>('[data-cut-askill]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sid = btn.dataset.cutAskill!;
        this.selectedActiveSkillId = sid;
        const res = inv.cutSkillGem(sid, classId);
        if (res.ok) {
          this.callbacks.onUiSound(true);
          this.callbacks.onAutoSaveRequested?.();
          this.renderActiveSkillTreeDom();
        }
      });
    });

    this.activeBoardEl.querySelectorAll<HTMLButtonElement>('[data-up-askill]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sid = btn.dataset.upAskill!;
        const targetLvl = Number(btn.dataset.upLvl);
        this.selectedActiveSkillId = sid;
        const res = inv.upgradeSkillWithLevelGem(sid, targetLvl, classId);
        if (res.ok) {
          this.callbacks.onUiSound(true);
          this.callbacks.onAutoSaveRequested?.();
          this.renderActiveSkillTreeDom();
        }
      });
    });

    this.renderActiveSkillInspector();
  }

  private renderActiveSkillInspector(): void {
    const inv = this.world.inventory;
    const classId = inv.getActiveClassId();
    const defs = inv.getClassActiveSkillDefs(classId);
    const def = defs.find((d) => d.id === this.selectedActiveSkillId) ?? defs[0];
    if (!def) return;

    const r = inv.getActiveSkillRank(def.id, classId);
    const st = inv.getActiveSkillState(def.id, classId);
    const cutChk = inv.checkSkillGemCutState(def.id, classId);
    const upChk = inv.checkSkillGemUpgradeState(def.id, undefined, classId);
    const previewRank = Math.max(1, r);
    const dmgPct = Math.round(
      def.baseDamageMultiplier * (1 + ((previewRank - 1) * def.damagePerRankPct) / 100) * 100
    );
    const rankManaCost =
      def.baseManaCost <= 0
        ? 0
        : Math.max(1, Math.round(def.baseManaCost * (1 + (previewRank - 1) * 0.05)));
    const ailInfo = def.ailmentTag
      ? `<div>&bull; Статус: <strong style="color:${AILMENT_META[def.ailmentTag].colorHex};">${AILMENT_META[def.ailmentTag].shortIcon} ${AILMENT_META[def.ailmentTag].nameRu} (${def.ailmentChancePct ?? 50}%)</strong></div>`
      : '';

    let actionHtml = '';
    if (r <= 0) {
      actionHtml = cutChk.canCut
        ? `<button id="btn-insp-cut-gem" type="button" class="gothic-btn" style="width:100%;text-align:center;padding:10px;">
            💎 Вырезать камень (Ур. 1)
          </button>`
        : `<div style="padding:8px 10px;background:rgba(48,22,22,0.55);border:1px solid #8a4343;font-size:12px;color:#feb2b2;text-align:center;">
            ${cutChk.reason ?? 'Недоступно'}
          </div>`;
    } else {
      actionHtml = upChk.canUpgrade && upChk.targetLevel !== null
        ? `<button id="btn-insp-upgrade-gem" type="button" class="gothic-btn" style="width:100%;text-align:center;padding:10px;">
            ⬆ Повысить Камнем уровня до Ур. ${upChk.targetLevel}
          </button>`
        : `<div style="padding:8px 10px;background:rgba(34,28,44,0.65);border:1px solid #6b46c1;font-size:12px;color:#d8b4fe;text-align:center;">
            ${upChk.reason ?? 'Выбивайте Камни уровня выше текущего с врагов'}
          </div>`;
    }

    this.activeInspectorEl.innerHTML = `
      <div>
        <div style="font-size:10.5px;letter-spacing:0.14em;text-transform:uppercase;color:${def.accentHex};margin-bottom:5px;">
          Круг ${def.sector} &bull; Камень умения (PoE 2)
        </div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
          <span style="font-size:32px;">${def.icon}</span>
          <div>
            <div style="font-family:Georgia,serif;font-size:18px;font-weight:700;color:#fff3de;">${def.name}</div>
            <div style="font-size:12px;color:#cbbba2;">
              ${r > 0 ? `Уровень камня: <strong>${r} / ${def.maxRank}</strong> &bull; Гнёзд: <strong>${st?.socketCount ?? 1}</strong>` : `Требуется ${def.reqLevel} ур. героя`}
            </div>
          </div>
        </div>

        <div style="font-size:12.5px;color:#b8aa95;line-height:1.48;margin-bottom:12px;">
          ${def.summary}
        </div>

        <div style="padding:10px 12px;background:rgba(12,15,22,0.92);border-left:3px solid ${def.accentHex};font-size:12.5px;line-height:1.6;">
          <div>&bull; Множитель урона: <strong style="color:#ffd57e;">${dmgPct}%</strong> (+${def.damagePerRankPct}% за ур. камня)</div>
          <div>&bull; Стоимость маны (Ур. ${previewRank}): <strong style="color:#90cdf4;">${rankManaCost} MP</strong></div>
          <div>&bull; Перезарядка: <strong>${def.baseCooldownSec > 0 ? `${def.baseCooldownSec.toFixed(1)} сек.` : 'Мгновенно'}</strong></div>
          <div>&bull; Радиус: <strong>${def.baseRadius.toFixed(1)} м</strong></div>
          ${ailInfo}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px;">
        ${actionHtml}
        ${
          r > 0
            ? `<button id="btn-goto-sockets" type="button" class="small-btn primary" style="width:100%;padding:8px;">
                💎 Настроить гнёзда поддержки в окне [G] &rarr;
              </button>`
            : ''
        }
      </div>
    `;

    this.activeInspectorEl
      .querySelector<HTMLButtonElement>('#btn-insp-cut-gem')
      ?.addEventListener('click', () => {
        if (inv.cutSkillGem(def.id, classId).ok) {
          this.callbacks.onUiSound(true);
          this.callbacks.onAutoSaveRequested?.();
          this.renderActiveSkillTreeDom();
        }
      });

    this.activeInspectorEl
      .querySelector<HTMLButtonElement>('#btn-insp-upgrade-gem')
      ?.addEventListener('click', () => {
        if (inv.upgradeSkillWithLevelGem(def.id, undefined, classId).ok) {
          this.callbacks.onUiSound(true);
          this.callbacks.onAutoSaveRequested?.();
          this.renderActiveSkillTreeDom();
        }
      });

    this.activeInspectorEl
      .querySelector<HTMLButtonElement>('#btn-goto-sockets')
      ?.addEventListener('click', () => {
        this.callbacks.onUiSound();
        this.openBuildWindow('sockets');
      });
  }

  private renderSkillSocketsDom(): void {
    const inv = this.world.inventory;
    const classId = inv.getActiveClassId();
    const defs = inv.getClassActiveSkillDefs(classId);
    const bindings = inv.getHotbarBindings(classId);
    const sheet = inv.computeManualSheet();

    const learnedDefs = defs.filter((d) => inv.getActiveSkillRank(d.id, classId) > 0);

    if (learnedDefs.length === 0) {
      this.socketsListEl.innerHTML = `<div style="padding:24px;text-align:center;color:#9ea9ba;">Нет изученных активных умений. Откройте Древо Скиллов [K]!</div>`;
    } else {
      this.socketsListEl.innerHTML = learnedDefs
        .map((def) => {
          const st = inv.getActiveSkillState(def.id, classId)!;
          const comp = inv.getComputedActiveSkill(def.id, classId)!;
          const estHitDmg = Math.round(sheet.averageHitDamage * comp.totalDamageMultiplier);
          const curSlot =
            (Object.keys(bindings) as HotbarSlotId[]).find((k) => bindings[k] === def.id) ?? null;

          // Build 1..4 linked PoE 2 sockets
          const socketsParts: string[] = [];
          for (let i = 0; i < st.socketCount; i++) {
            if (i > 0) {
              socketsParts.push(`<div class="poe2-socket-link"></div>`);
            }
            const gemId = st.sockets[i];
            const gemDef = gemId ? SUPPORT_GEM_DEFINITIONS[gemId] : null;
            socketsParts.push(`
              <button
                type="button"
                data-sock-skill="${def.id}"
                data-sock-idx="${i}"
                class="poe2-gem-socket${gemDef ? ' filled' : ''}"
                style="${gemDef ? `border-color:${gemDef.colorHex};` : ''}"
                title="${gemDef ? `${gemDef.name} (ПКМ или клик — заменить/вынуть)` : 'Пустое гнездо поддержки (клик — вставить выбранный камень)'}"
              >
                ${gemDef ? gemDef.icon : '<span style="font-size:12px;color:#6c7687;">+</span>'}
              </button>
            `);
          }

          const bindBtns = ALL_HOTBAR_SLOTS.map(
            (hb) => `
              <button
                type="button"
                data-bind-skill="${def.id}"
                data-bind-slot="${hb.slot}"
                class="hb-pill-btn${curSlot === hb.slot ? ' active' : ''}"
              >${hb.label}</button>`
          ).join('');

          const orbButtonsHtml = (['lesser', 'greater', 'perfect'] as JewellerOrbKind[])
            .map((ok) => {
              const meta = JEWELLER_ORB_META[ok];
              const count = inv.getJewellerOrbCount(ok);
              const chk = canExpandSkillSocketsWithOrb(st.socketCount, ok);
              if (!chk.ok && st.socketCount >= meta.targetSockets) return '';
              const enabled = chk.ok && count > 0;
              return `
                <button
                  type="button"
                  data-orb-skill="${def.id}"
                  data-orb-kind="${ok}"
                  class="small-btn${enabled ? ' primary' : ''}"
                  ${enabled ? '' : 'disabled'}
                  style="padding:3px 7px;font-size:11px;"
                  title="${meta.name}: до ${meta.targetSockets} гнёзд"
                >${meta.icon} →${meta.targetSockets} [${count}]</button>
              `;
            })
            .filter(Boolean)
            .join('');

          return `
            <div class="poe2-skill-row" style="border-left-color:${def.accentHex};">
              <div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <div class="d2-skill-icon-box skill-drag-handle" data-drag-skill="${def.id}" data-drag-icon="${def.icon}" style="border-color:${def.accentHex};">${def.icon}</div>
                  <div>
                    <div style="font-family:Georgia,serif;font-size:16px;font-weight:700;color:#fff3de;">
                      ${def.name} <span style="font-size:12px;color:#ffd57e;">Ур. ${comp.rank}</span>
                    </div>
                    <div style="font-size:12px;color:#b8aa95;margin-top:2px;">
                      Урон: <strong style="color:#fbd38d;">~${estHitDmg}</strong> &bull; Мана: <strong style="color:#90cdf4;">${comp.finalManaCost}</strong> &bull; КД: <strong>${comp.finalCooldownSec > 0 ? `${comp.finalCooldownSec.toFixed(1)}с` : '0с'}</strong>
                    </div>
                  </div>
                </div>
                <div class="hotbar-bind-pills">
                  <span style="font-size:11px;color:#8e8577;align-self:center;margin-right:3px;">Слот:</span>
                  ${bindBtns}
                </div>
              </div>

              <div style="display:flex;align-items:center;gap:12px;justify-content:center;">
                <div class="poe2-sockets-chain">${socketsParts.join('')}</div>
              </div>

              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
                <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
                  <span style="font-size:11.5px;color:#ffd57e;font-weight:700;">Гнёзда: ${st.socketCount}/${MAX_SKILL_SOCKETS}</span>
                  ${orbButtonsHtml}
                </div>
                <span style="font-size:11px;color:#9ea9ba;">Радиус: ${comp.effectiveRadius.toFixed(1)}м &bull; Скор.: &times;${comp.speedMultiplier.toFixed(2)}</span>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // Wire socket clicks, hotbar bind pills, and Jeweller's Orb expansion buttons
    this.socketsListEl.querySelectorAll<HTMLElement>('[data-drag-skill]').forEach((h) => {
      h.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        this.startSkillDrag(h.dataset.dragSkill!, h.dataset.dragIcon ?? '✦', e);
      });
    });
    this.socketsListEl
      .querySelectorAll<HTMLButtonElement>('[data-sock-skill]')
      .forEach((sockBtn) => {
        const skillId = sockBtn.dataset.sockSkill!;
        const idx = Number(sockBtn.dataset.sockIdx);
        sockBtn.addEventListener('click', () => {
          const cur = inv.getActiveSkillState(skillId, classId)?.sockets[idx] ?? null;
          const nextGem = cur === this.selectedSupportGemId ? null : this.selectedSupportGemId;
          const res = inv.socketSupportGem(skillId, idx, nextGem, classId);
          this.socketFeedbackMsg = res.ok ? '' : (res.reason ?? 'Нельзя вставить');
          this.callbacks.onEquipAudio('jewelry', res.ok && nextGem !== null);
          this.renderSkillSocketsDom();
        });
        sockBtn.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          inv.socketSupportGem(skillId, idx, null, classId);
          this.socketFeedbackMsg = '';
          this.callbacks.onEquipAudio('jewelry', false);
          this.renderSkillSocketsDom();
        });
      });

    this.socketsListEl
      .querySelectorAll<HTMLButtonElement>('[data-bind-skill]')
      .forEach((bindBtn) => {
        bindBtn.addEventListener('click', () => {
          const skillId = bindBtn.dataset.bindSkill!;
          const slot = bindBtn.dataset.bindSlot as HotbarSlotId;
          const curBound = inv.getHotbarBindings(classId)[slot];
          inv.bindSkillToHotbar(slot, curBound === skillId ? null : skillId, classId);
          this.callbacks.onUiSound();
          this.renderSkillSocketsDom();
        });
      });

    this.socketsListEl
      .querySelectorAll<HTMLButtonElement>('[data-orb-skill]')
      .forEach((orbBtn) => {
        orbBtn.addEventListener('click', () => {
          const skillId = orbBtn.dataset.orbSkill!;
          const orbKind = orbBtn.dataset.orbKind as JewellerOrbKind;
          const res = inv.expandSkillSocketsWithOrb(skillId, orbKind, classId);
          this.socketFeedbackMsg = res.ok ? '' : (res.reason ?? '');
          this.callbacks.onEquipAudio('jewelry', res.ok);
          this.renderSkillSocketsDom();
          this.renderInventoryChestAndStats(true);
        });
      });

    // Render attribute capacity summary & bottom unlocked Support Gems palette
    const { capacity, used } = inv.getSupportGemCapacitySummary(classId);
    const capEl = this.root.querySelector('#sockets-cap-summary');
    if (capEl) {
      capEl.innerHTML = `<span style="color:#f56565;">🔴 ${used.str}/${capacity.str}</span> &bull; <span style="color:#48bb78;">🟢 ${used.dex}/${capacity.dex}</span> &bull; <span style="color:#818cf8;">🔵 ${used.int}/${capacity.int}</span>`;
    }

    const unlockedList = inv.getUnlockedSupportGems();
    if (unlockedList.length > 0 && !inv.isSupportGemUnlocked(this.selectedSupportGemId)) {
      this.selectedSupportGemId = unlockedList[0]!;
    }
    const activeSup = SUPPORT_GEM_DEFINITIONS[this.selectedSupportGemId];
    this.q('#selected-sup-hint').textContent = this.socketFeedbackMsg
      ? `⚠ ${this.socketFeedbackMsg}`
      : `${activeSup.icon} ${activeSup.shortName} • Мана ×${activeSup.manaCostMultiplier.toFixed(2)}`;

    this.supportPaletteEl.innerHTML = unlockedList.map((gid) => {
      const g = SUPPORT_GEM_DEFINITIONS[gid];
      const isSel = gid === this.selectedSupportGemId;
      return `
        <button
          type="button"
          data-pick-sup="${gid}"
          class="sup-gem-card${isSel ? ' active' : ''}"
          style="border-top: 3px solid ${g.colorHex};"
        >
          <div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:12px;">
            <span>${g.icon} ${g.shortName}</span>
            <span style="font-size:10.5px;color:#90cdf4;">&times;${g.manaCostMultiplier.toFixed(2)}</span>
          </div>
          <div style="font-size:10.5px;color:#b8aa95;margin-top:4px;line-height:1.3;">${g.description}</div>
        </button>
      `;
    }).join('');

    this.supportPaletteEl
      .querySelectorAll<HTMLButtonElement>('[data-pick-sup]')
      .forEach((cardBtn) => {
        cardBtn.addEventListener('click', () => {
          this.selectedSupportGemId = cardBtn.dataset.pickSup as SupportGemId;
          this.callbacks.onUiSound();
          this.renderSkillSocketsDom();
        });
      });
  }

  // =========================================================================
  // POINTER DRAG + MULTI-CELL (W x H) HIGHLIGHT + CRAFT SLOT + TRASH FURNACE
  // =========================================================================

  private bindGlobalPointerDrag(): void {
    window.addEventListener('pointermove', (e) => {
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (!this.heldState) return;

      const dist = Math.hypot(
        e.clientX - this.heldState.startX,
        e.clientY - this.heldState.startY
      );
      if (dist > 5) {
        this.heldState.movedEnoughForDrag = true;
      }

      this.updateHeldGhostAndFootprints(e.clientX, e.clientY);
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.heldState || e.button !== 0) return;

      if (!this.heldState.movedEnoughForDrag && !this.heldState.stickyClickMode) {
        this.heldState.stickyClickMode = true;
        this.updateHeldGhostAndFootprints(e.clientX, e.clientY);
        return;
      }

      this.commitDropAtScreenPos(e.clientX, e.clientY);
    });
  }

  private startPointerHold(item: ItemInstance, origin: ItemSourceRef, e: PointerEvent): void {
    this.hideTooltip();
    this.heldState = {
      item,
      origin,
      startX: e.clientX,
      startY: e.clientY,
      movedEnoughForDrag: false,
      stickyClickMode: false,
    };

    this.heldGhostEl.style.width = `${item.def.gridWidth * CELL_PX}px`;
    this.heldGhostEl.style.height = `${item.def.gridHeight * CELL_PX}px`;
    this.heldGhostEl.innerHTML = `<div class="eq-item-glyph">${item.def.iconGlyph}</div>`;
    this.heldGhostEl.classList.remove('hidden');

    this.callbacks.onUiSound();
    this.renderInventoryChestAndStats(true);
    this.updateHeldGhostAndFootprints(e.clientX, e.clientY);
  }

  private isPointInsideVisibleElement(el: HTMLElement, x: number, y: number): boolean {
    if (el.offsetParent === null) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  private computeGridAnchorFromPointer(
    gridEl: HTMLElement,
    grid: SpatialItemGrid,
    itemW: number,
    itemH: number,
    clientX: number,
    clientY: number
  ): { col: number; row: number } | null {
    if (gridEl.offsetParent === null) return null;
    const rect = gridEl.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }

    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    const rawCol = Math.round(relX / CELL_PX - itemW / 2);
    const rawRow = Math.round(relY / CELL_PX - itemH / 2);
    return {
      col: clamp(rawCol, 0, Math.max(0, grid.cols - itemW)),
      row: clamp(rawRow, 0, Math.max(0, grid.rows - itemH)),
    };
  }

  private clearAllFootprintHighlights(): void {
    this.root
      .querySelectorAll('.footprint-valid, .footprint-invalid')
      .forEach((el) => el.classList.remove('footprint-valid', 'footprint-invalid'));
    this.root
      .querySelectorAll('.slot-valid-target, .slot-invalid-target')
      .forEach((el) => el.classList.remove('slot-valid-target', 'slot-invalid-target'));
  }

  private highlightFootprintOnGrid(
    gridEl: HTMLElement,
    grid: SpatialItemGrid,
    anchorCol: number,
    anchorRow: number,
    item: ItemInstance
  ): void {
    const check = grid.inspectFootprint(
      anchorCol,
      anchorRow,
      item.def.gridWidth,
      item.def.gridHeight,
      item.instanceId,
      true
    );
    const cls = check.valid ? 'footprint-valid' : 'footprint-invalid';

    for (let r = anchorRow; r < anchorRow + item.def.gridHeight; r++) {
      for (let c = anchorCol; c < anchorCol + item.def.gridWidth; c++) {
        if (c >= 0 && c < grid.cols && r >= 0 && r < grid.rows) {
          const idx = r * grid.cols + c;
          const cellEl = gridEl.children[idx];
          if (cellEl) {
            cellEl.classList.add(cls);
          }
        }
      }
    }
  }

  public updateHeldGhostAndFootprints(clientX: number, clientY: number): void {
    if (!this.heldState) return;
    this.heldGhostEl.style.left = `${clientX}px`;
    this.heldGhostEl.style.top = `${clientY}px`;
    this.clearAllFootprintHighlights();

    const { item } = this.heldState;

    // 1. Trash / Disintegrator Drop Zone
    if (
      this.world.itemGenerator.isOpen &&
      this.isPointInsideVisibleElement(this.trashDropZoneEl, clientX, clientY)
    ) {
      this.trashDropZoneEl.classList.add('slot-valid-target');
      return;
    }

    // 2. Crafting Altar Target Slot
    if (
      this.world.craftingTable.isOpen &&
      this.isPointInsideVisibleElement(this.craftTargetSlotEl, clientX, clientY)
    ) {
      this.craftTargetSlotEl.classList.add('slot-valid-target');
      return;
    }

    // 3. Backpack Grid
    const bagAnchor = this.computeGridAnchorFromPointer(
      this.bagGridEl,
      this.world.inventory.bag,
      item.def.gridWidth,
      item.def.gridHeight,
      clientX,
      clientY
    );
    if (bagAnchor) {
      this.highlightFootprintOnGrid(
        this.bagGridEl,
        this.world.inventory.bag,
        bagAnchor.col,
        bagAnchor.row,
        item
      );
      return;
    }

    // 4. Chest Grid
    if (this.world.chest.isOpen) {
      const chestAnchor = this.computeGridAnchorFromPointer(
        this.chestGridEl,
        this.world.chest.grid,
        item.def.gridWidth,
        item.def.gridHeight,
        clientX,
        clientY
      );
      if (chestAnchor) {
        this.highlightFootprintOnGrid(
          this.chestGridEl,
          this.world.chest.grid,
          chestAnchor.col,
          chestAnchor.row,
          item
        );
        return;
      }
    }

    // 5. Paperdoll Equipment Slot
    const hitSlotEl = this.findEquipSlotAtPointer(clientX, clientY);
    if (hitSlotEl) {
      const targetSlot = hitSlotEl.dataset.slot as EquipmentSlotId;
      hitSlotEl.classList.add(
        this.world.inventory.isCompatibleSlot(item.def, targetSlot)
          ? 'slot-valid-target'
          : 'slot-invalid-target'
      );
    }
  }

  private findEquipSlotAtPointer(clientX: number, clientY: number): HTMLElement | null {
    if (this.inventoryDrawerEl.offsetParent === null) return null;
    const slots = Array.from(this.inventoryDrawerEl.querySelectorAll<HTMLElement>('.eq-slot'));
    for (const s of slots) {
      const rect = s.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return s;
      }
    }
    return null;
  }

  private removeItemFromOrigin(origin: ItemSourceRef, instanceId: string): void {
    if (origin.kind === 'bag') {
      this.world.inventory.bag.remove(instanceId);
    } else if (origin.kind === 'chest') {
      this.world.chest.grid.remove(instanceId);
    } else if (origin.kind === 'craft') {
      if (this.world.inventory.getCraftSlotItem()?.instanceId === instanceId) {
        this.world.inventory.setCraftSlotItem(null);
      }
    } else {
      this.world.inventory.removeEquipped(origin.slot);
    }
  }

  private restoreItemToOrigin(origin: ItemSourceRef, item: ItemInstance): void {
    if (origin.kind === 'bag') {
      if (!this.world.inventory.bag.putAt(item, origin.col, origin.row)) {
        this.world.inventory.bag.putFirstFree(item);
      }
    } else if (origin.kind === 'chest') {
      if (!this.world.chest.grid.putAt(item, origin.col, origin.row)) {
        this.world.chest.grid.putFirstFree(item);
      }
    } else if (origin.kind === 'craft') {
      if (!this.world.inventory.getCraftSlotItem()) {
        this.world.inventory.setCraftSlotItem(item);
      } else {
        this.world.inventory.bag.putFirstFree(item);
      }
    } else {
      this.world.inventory.equipItemInstance(item, origin.slot);
    }
    this.world.inventory.bumpVersion();
  }

  private commitDropAtScreenPos(clientX: number, clientY: number): void {
    if (!this.heldState) return;
    const held = this.heldState;
    const { item, origin } = held;

    // 1. Dropped onto Trash Furnace -> Permanently destroy item!
    if (
      this.world.itemGenerator.isOpen &&
      this.isPointInsideVisibleElement(this.trashDropZoneEl, clientX, clientY)
    ) {
      this.removeItemFromOrigin(origin, item.instanceId);
      this.world.inventory.bumpVersion();
      this.world.syncVitalsWithEquipment();
      this.callbacks.onUiSound(true);
      this.finishHold();
      return;
    }

    // 2. Dropped onto Crafting Altar Slot
    if (
      this.world.craftingTable.isOpen &&
      this.isPointInsideVisibleElement(this.craftTargetSlotEl, clientX, clientY)
    ) {
      this.removeItemFromOrigin(origin, item.instanceId);
      const prevCraft = this.world.inventory.setCraftSlotItem(item);
      this.world.syncVitalsWithEquipment();
      this.callbacks.onEquipAudio(item.def.audioMaterial, true);

      if (prevCraft && prevCraft.instanceId !== item.instanceId) {
        this.heldState = {
          item: prevCraft,
          origin: { kind: 'bag', col: 0, row: 0 },
          startX: clientX,
          startY: clientY,
          movedEnoughForDrag: false,
          stickyClickMode: true,
        };
        this.heldGhostEl.style.width = `${prevCraft.def.gridWidth * CELL_PX}px`;
        this.heldGhostEl.style.height = `${prevCraft.def.gridHeight * CELL_PX}px`;
        this.heldGhostEl.innerHTML = `<div class="eq-item-glyph">${prevCraft.def.iconGlyph}</div>`;
        this.renderInventoryChestAndStats(true);
        this.updateHeldGhostAndFootprints(clientX, clientY);
        return;
      }
      this.finishHold();
      return;
    }

    // 3. Dropped onto Backpack Grid
    const bagAnchor = this.computeGridAnchorFromPointer(
      this.bagGridEl,
      this.world.inventory.bag,
      item.def.gridWidth,
      item.def.gridHeight,
      clientX,
      clientY
    );
    if (bagAnchor) {
      this.executeDropIntoGrid(this.world.inventory.bag, 'bag', bagAnchor.col, bagAnchor.row, held);
      return;
    }

    // 4. Dropped onto Chest Grid
    if (this.world.chest.isOpen) {
      const chestAnchor = this.computeGridAnchorFromPointer(
        this.chestGridEl,
        this.world.chest.grid,
        item.def.gridWidth,
        item.def.gridHeight,
        clientX,
        clientY
      );
      if (chestAnchor) {
        this.executeDropIntoGrid(
          this.world.chest.grid,
          'chest',
          chestAnchor.col,
          chestAnchor.row,
          held
        );
        return;
      }
    }

    // 5. Dropped onto Paperdoll Slot
    const hitSlotEl = this.findEquipSlotAtPointer(clientX, clientY);
    if (hitSlotEl) {
      const targetSlot = hitSlotEl.dataset.slot as EquipmentSlotId;
      if (this.world.inventory.isCompatibleSlot(item.def, targetSlot)) {
        this.removeItemFromOrigin(origin, item.instanceId);
        const eqRes = this.world.inventory.equipItemInstance(item, targetSlot);
        if (eqRes.ok) {
          this.world.syncVitalsWithEquipment();
          this.callbacks.onEquipAudio(item.def.audioMaterial, true);
          if (eqRes.swappedOut) {
            this.heldState = {
              item: eqRes.swappedOut,
              origin: { kind: 'bag', col: 0, row: 0 },
              startX: clientX,
              startY: clientY,
              movedEnoughForDrag: false,
              stickyClickMode: true,
            };
            this.heldGhostEl.style.width = `${eqRes.swappedOut.def.gridWidth * CELL_PX}px`;
            this.heldGhostEl.style.height = `${eqRes.swappedOut.def.gridHeight * CELL_PX}px`;
            this.heldGhostEl.innerHTML = `<div class="eq-item-glyph">${eqRes.swappedOut.def.iconGlyph}</div>`;
            this.renderInventoryChestAndStats(true);
            this.updateHeldGhostAndFootprints(clientX, clientY);
            return;
          }
          this.finishHold();
          return;
        }
        this.restoreItemToOrigin(origin, item);
      }
      this.finishHold();
      return;
    }

    this.finishHold();
  }

  private executeDropIntoGrid(
    targetGrid: SpatialItemGrid,
    targetKind: 'bag' | 'chest',
    col: number,
    row: number,
    held: ActiveHeldItem
  ): void {
    const { item, origin } = held;
    this.removeItemFromOrigin(origin, item.instanceId);
    const res = targetGrid.placeOrSwap(item, col, row);

    if (!res.ok) {
      this.restoreItemToOrigin(origin, item);
      this.finishHold();
      return;
    }

    this.world.inventory.bumpVersion();
    this.world.syncVitalsWithEquipment();
    this.callbacks.onEquipAudio(item.def.audioMaterial, false);

    if (res.swappedOut) {
      this.heldState = {
        item: res.swappedOut,
        origin: { kind: targetKind, col, row },
        startX: this.lastPointerX,
        startY: this.lastPointerY,
        movedEnoughForDrag: false,
        stickyClickMode: true,
      };
      this.heldGhostEl.style.width = `${res.swappedOut.def.gridWidth * CELL_PX}px`;
      this.heldGhostEl.style.height = `${res.swappedOut.def.gridHeight * CELL_PX}px`;
      this.heldGhostEl.innerHTML = `<div class="eq-item-glyph">${res.swappedOut.def.iconGlyph}</div>`;
      this.renderInventoryChestAndStats(true);
      this.updateHeldGhostAndFootprints(this.lastPointerX, this.lastPointerY);
      return;
    }

    this.finishHold();
  }

  private finishHold(): void {
    this.heldState = null;
    this.heldGhostEl.classList.add('hidden');
    this.clearAllFootprintHighlights();
    this.renderInventoryChestAndStats(true);
  }

  // =========================================================================
  // RENDERING ALL PANELS: INVENTORY [I], STATS [C], CRAFT, GENERATOR & MIRROR
  // =========================================================================

  public renderInventoryChestAndStats(force = false): void {
    const ver = this.world.inventory.getVersion();
    if (!force && ver === this.lastRenderedInvVersion) return;
    this.lastRenderedInvVersion = ver;

    const inv = this.world.inventory;
    const heldId = this.heldState?.item.instanceId ?? null;
    if (this.invGoldReadoutEl) {
      this.invGoldReadoutEl.textContent = `🪙 Золото: ${inv.getGold()}`;
    }

    // 1. Paperdoll Slots (10 Combat + 1 Cosmetic + 2 Flasks directly under Belt!)
    const flaskHud = this.world.getFlaskHudState();
    this.paperdollStageEl.querySelectorAll('.eq-slot').forEach((n) => n.remove());
    for (const spec of PAPERDOLL_SLOTS) {
      const equipped = inv.getEquipped(spec.slot);
      const isHeld = equipped && equipped.instanceId === heldId;
      const isFlaskSlot = spec.slot === 'flaskLife' || spec.slot === 'flaskMana';
      const flaskKind: 'life' | 'mana' = spec.slot === 'flaskLife' ? 'life' : 'mana';
      const flaskKey = spec.slot === 'flaskLife' ? '1' : '2';

      const isOffHand2HLocked =
        spec.slot === 'offHand' && !equipped && inv.isOffHandLockedByTwoHanded();
      const slotEl = document.createElement('div');
      slotEl.className = `eq-slot${spec.cosmetic ? ' cosmetic-slot' : ''}${isFlaskSlot ? ` paperdoll-flask-slot ${flaskKind}` : ''}${isOffHand2HLocked ? ' locked-2h-slot' : ''}${equipped && !isHeld ? ' filled' : ''}`;
      slotEl.dataset.slot = spec.slot;
      slotEl.style.left = `${spec.left}px`;
      slotEl.style.top = `${spec.top}px`;
      slotEl.style.width = `${spec.width}px`;
      slotEl.style.height = `${spec.height}px`;

      if (equipped && !isHeld) {
        if (isFlaskSlot && equipped.def.flask) {
          const fHud = flaskKind === 'life' ? flaskHud.life : flaskHud.mana;
          const frac = fHud.maxCharges > 0 ? clamp(fHud.charges / fHud.maxCharges, 0, 1) : 0;
          const liqH = +(52 * frac).toFixed(1);
          const liqY = +(71 - liqH).toFixed(1);
          slotEl.innerHTML = `
            <span class="pd-flask-charges">${fHud.charges}/${fHud.maxCharges}</span>
            ${buildFlaskBottleSvg(flaskKind, `pd_fl_${flaskKind}_clip`, equipped.def.flask.tier)}
            <span class="pd-flask-bind">${flaskKey}</span>
          `;
          const svgLiq = slotEl.querySelector<SVGRectElement>('.flask-svg-liquid');
          const svgMen = slotEl.querySelector<SVGRectElement>('.flask-svg-meniscus');
          if (svgLiq) {
            svgLiq.setAttribute('y', String(liqY));
            svgLiq.setAttribute('height', String(liqH));
          }
          if (svgMen) {
            svgMen.setAttribute('y', String(liqY));
            svgMen.style.opacity = frac > 0.02 ? '0.84' : '0';
          }
          this.attachTooltipHandlers(
            slotEl,
            equipped,
            `ЛКМ — переместить | ПКМ — снять | [${flaskKey}] — выпить`
          );
        } else {
          slotEl.innerHTML = `
            <div class="eq-item-glyph">${equipped.def.iconGlyph}</div>
            <div class="eq-item-short">${equipped.def.name.split(' ')[0]}</div>
          `;
          this.attachTooltipHandlers(slotEl, equipped, 'ЛКМ — переместить | ПКМ — снять');
        }

        slotEl.addEventListener('pointerdown', (e) => {
          if (this.heldState) return;
          if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
            e.preventDefault();
            const res = inv.unequipSlotToBag(spec.slot);
            if (res.ok && res.audioMaterial) {
              this.world.syncVitalsWithEquipment();
              this.callbacks.onEquipAudio(res.audioMaterial, false);
              this.hideTooltip();
              this.renderInventoryChestAndStats(true);
            }
            return;
          }
          if (e.button === 0) {
            e.preventDefault();
            this.startPointerHold(equipped, { kind: 'equip', slot: spec.slot }, e);
          }
        });
        slotEl.addEventListener('contextmenu', (e) => e.preventDefault());
      } else {
        const emptyText = isOffHand2HLocked
          ? 'Занято (2H)'
          : spec.slot === 'offHand' && inv.getEquipped('mainHand')?.def.allowsQuiverOffHand
            ? 'Колчан'
            : spec.label;
        slotEl.innerHTML = isFlaskSlot
          ? `<span class="eq-slot-placeholder">${spec.label}</span><span class="pd-flask-bind">${flaskKey}</span>`
          : `<span class="eq-slot-placeholder">${emptyText}</span>`;
      }

      this.paperdollStageEl.appendChild(slotEl);
    }

    // 2. Grids
    this.populateGridDom(this.bagGridEl, inv.bag, 'bag', heldId);
    this.populateGridDom(this.chestGridEl, this.world.chest.grid, 'chest', heldId);

    // 3. Character Stats Window [C]
    this.renderCharacterSheetDom();

    // 4. Crafting Altar, Generator Delete List & Mirror Cards
    this.renderCraftingWorkbenchDom(heldId);
    this.renderGeneratorDeleteListDom();
    this.renderMirrorCardsDom();
    if (this.activeBuildWindow !== 'none') {
      this.renderBuildWindowsDom();
    }
  }

  private renderCraftingWorkbenchDom(heldId: string | null): void {
    const inv = this.world.inventory;
    const sheet = inv.computeManualSheet();
    this.craftLevelLabelEl.innerHTML = `Уровень <strong>${sheet.level}</strong> &bull; Свободных очков статов: <span style="color:#ffd07b;">${sheet.unallocatedPoints}</span>`;
    this.craftFeedbackEl.textContent = this.lastCraftFeedback;

    const craftItem = inv.getCraftSlotItem();
    const isHeld = craftItem && craftItem.instanceId === heldId;
    this.craftTargetSlotEl.className = `craft-target-slot${craftItem && !isHeld ? ' filled' : ''}`;

    if (craftItem && !isHeld) {
      const rarColors: Record<ItemRarity, string> = {
        normal: '#e8dfd1',
        magic: '#8eb4ff',
        rare: '#f0cf65',
        unique: '#dd6b20',
      };
      this.craftTargetSlotEl.innerHTML = `
        <div style="font-size:34px;">${craftItem.def.iconGlyph}</div>
        <div style="font-size:11.5px;font-weight:700;color:${rarColors[craftItem.def.rarity]};margin-top:4px;line-height:1.2;">
          ${craftItem.def.name}
        </div>
        <div style="font-size:10.5px;color:#9ea9ba;margin-top:3px;">
          iLvl ${craftItem.def.itemLevel} &bull; Свойств: ${craftItem.def.affixes.filter((a) => a.kind !== 'implicit').length}
        </div>
      `;
      this.attachTooltipHandlers(
        this.craftTargetSlotEl,
        craftItem,
        'ЛКМ — взять | ПКМ — вернуть в рюкзак | [Alt] — тиры'
      );

      this.craftTargetSlotEl.onpointerdown = (e) => {
        if (this.heldState) return;
        if (e.button === 2) {
          e.preventDefault();
          const res = inv.returnCraftSlotToBag();
          if (res.ok && res.audioMaterial) {
            this.callbacks.onEquipAudio(res.audioMaterial, false);
            this.hideTooltip();
            this.renderInventoryChestAndStats(true);
          }
          return;
        }
        if (e.button === 0) {
          e.preventDefault();
          this.startPointerHold(craftItem, { kind: 'craft' }, e);
        }
      };
      this.craftTargetSlotEl.oncontextmenu = (e) => e.preventDefault();
    } else {
      this.craftTargetSlotEl.onpointerdown = null;
      this.craftTargetSlotEl.innerHTML = `
        <div style="font-size:24px;opacity:0.45;">⚒</div>
        <div style="font-size:11px;color:#98a6bd;margin-top:4px;">Положите предмет сюда (ЛКМ / ПКМ из рюкзака)</div>
      `;
    }
  }

  private renderGeneratorDeleteListDom(): void {
    const items = this.world.inventory.getBagPlacements();
    if (items.length === 0) {
      this.genBagDeleteListEl.innerHTML = `<span style="font-size:11.5px;color:#8e8679;">Рюкзак пуст — нажмите на любой слот выше, чтобы сгенерировать предмет для тестов.</span>`;
      return;
    }

    this.genBagDeleteListEl.innerHTML = items
      .map(
        (p) => `
      <button type="button" data-del-item="${p.item.instanceId}" class="small-btn" style="font-size:11px;padding:4px 8px;border-color:#7a3e3a;" title="Удалить этот предмет">
        🗑 ${p.item.def.iconGlyph} ${p.item.def.name.slice(0, 18)}
      </button>`
      )
      .join('');

    this.genBagDeleteListEl.querySelectorAll<HTMLButtonElement>('[data-del-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delItem!;
        if (this.world.inventory.deleteItemById(id, this.world.chest.grid)) {
          this.callbacks.onUiSound();
          this.renderInventoryChestAndStats(true);
        }
      });
    });
  }

  private renderMirrorCardsDom(): void {
    const cur = this.world.player.appearanceId;
    const ids: CharacterAppearanceId[] = ['wanderer', 'leva_junior'];

    this.mirrorCardsWrapEl.innerHTML = ids
      .map((id) => {
        const meta = CHARACTER_APPEARANCES[id];
        const active = cur === id;
        return `
        <div data-pick-appearance="${id}" class="mirror-char-card${active ? ' active' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-family:Georgia,serif;font-size:16px;font-weight:700;color:#fff2dc;">${meta.name}</span>
            <span style="font-size:11px;padding:2px 7px;background:${active ? '#2b6cb0' : '#232734'};color:#e6f4ff;border-radius:2px;">
              ${active ? 'АКТИВЕН' : 'ВЫБРАТЬ'}
            </span>
          </div>
          <div style="font-size:12.5px;color:#ffd07b;font-weight:600;">${meta.classTitle} &bull; Рост: ${meta.heightPctLabel}</div>
          <div style="font-size:12px;color:#ada394;line-height:1.4;">${meta.summary}</div>
        </div>`;
      })
      .join('');

    this.mirrorCardsWrapEl
      .querySelectorAll<HTMLElement>('[data-pick-appearance]')
      .forEach((card) => {
        card.addEventListener('click', () => {
          const picked = card.dataset.pickAppearance as CharacterAppearanceId;
          this.world.setAppearance(picked);
          this.callbacks.onUiSound(true);
          this.renderInventoryChestAndStats(true);
        });
      });
  }

  private renderCharacterSheetDom(): void {
    const sheet = this.world.inventory.computeManualSheet();
    const p = this.world.player;
    const appMeta = CHARACTER_APPEARANCES[p.appearanceId];
    const pts = sheet.unallocatedPoints;

    // Prominent Character Name, Class & Level Banner inside [C]!
    this.statsHeroBannerEl.innerHTML = `
      <div>
        <div style="font-family:Georgia,serif;font-size:18px;font-weight:700;color:#fff3de;">
          ${appMeta.name} &mdash; <span style="color:#ffd07b;">${appMeta.classTitle}</span>
        </div>
        <div style="font-size:12px;color:#b8aa96;margin-top:2px;">
          Опыт: ${Math.round(p.xpRatio * 100)}%
        </div>
      </div>
      <div class="stats-level-pill">УРОВЕНЬ ${sheet.level}</div>
    `;

    const attrSpecs: Array<{ key: keyof BaseAttributes; name: string; hex: string }> = [
      { key: 'str', name: 'Сила', hex: '#E53E3E' },
      { key: 'dex', name: 'Ловкость', hex: '#38A169' },
      { key: 'int', name: 'Интеллект', hex: '#3182CE' },
    ];

    this.attrListEl.innerHTML =
      `<div style="font-size:12px;color:#cbbba2;text-align:center;margin-bottom:3px;">
        Свободные очки: <strong style="color:#ffd07b;">${pts}</strong>
      </div>` +
      attrSpecs
        .map(
          (a) => `
        <div class="attr-row" style="border-left:3px solid ${a.hex};">
          <span style="color:${a.hex};">${a.name}</span>
          <div style="display:flex;align-items:center;gap:7px;">
            <span>${sheet.attributes[a.key]}</span>
            ${pts > 0 ? `<button data-alloc="${a.key}" class="attr-plus-btn">+</button>` : ''}
          </div>
        </div>`
        )
        .join('');

    this.attrListEl.querySelectorAll<HTMLButtonElement>('[data-alloc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.alloc as keyof BaseAttributes;
        if (this.world.inventory.allocateAttribute(key)) {
          this.world.syncVitalsWithEquipment();
          this.callbacks.onUiSound();
          this.renderInventoryChestAndStats(true);
        }
      });
    });

    const resHtml = ALL_RESISTANCE_TYPES.map((rKey) => {
      const meta = DAMAGE_TYPE_META[rKey];
      const rVal = sheet.resistances[rKey];
      return `
        <div class="stat-kv-row">
          <span style="color:${meta.hexColor};">${meta.icon} ${meta.label}</span>
          <span class="stat-kv-val" style="color:${meta.hexColor};">${rVal.current}% <span style="color:#7f8a99;font-size:11.5px;">(${rVal.cap}%)</span></span>
        </div>`;
    }).join('');

    const dmgHtml = ALL_DAMAGE_TYPES.map((dKey) => {
      const meta = DAMAGE_TYPE_META[dKey];
      const rng = sheet.channelRanges[dKey];
      const rangeText =
        rng.average <= 0
          ? '0'
          : Math.round(rng.min) === Math.round(rng.max)
            ? `${Math.floor(rng.min)} (фикс.)`
            : `${Math.floor(rng.min)}–${Math.floor(rng.max)}`;
      return `
        <div class="stat-kv-row">
          <span style="color:${meta.hexColor};">${meta.icon} ${meta.label}</span>
          <span class="stat-kv-val" style="color:${rng.average > 0 ? meta.hexColor : '#5e6673'};">${rangeText}</span>
        </div>`;
    }).join('');

    this.statsTablesColEl.innerHTML = `
      <div class="stat-card-block">
        <div class="stat-card-header">Ресурсы и Восстановление</div>
        <div class="stat-kv-row">
          <span>Здоровье</span>
          <span class="stat-kv-val">${Math.floor(p.hp)} / ${sheet.maxHp} <span style="color:#68d391;font-size:11.5px;">+${sheet.hpRegenPerSec.toFixed(1)}/с</span></span>
        </div>
        <div class="stat-kv-row">
          <span style="color:#63b3ed;">Энергетический щит</span>
          <span class="stat-kv-val" style="color:#63b3ed;">${Math.floor(p.energyShield)} / ${sheet.maxEnergyShield}</span>
        </div>
        <div class="stat-kv-row">
          <span>Мана</span>
          <span class="stat-kv-val">${Math.floor(p.mana)} / ${sheet.maxMana} <span style="color:#63b3ed;font-size:11.5px;">+${sheet.manaRegenPerSec.toFixed(2)}/с</span></span>
        </div>
      </div>

      <div class="stat-card-block">
        <div class="stat-card-header">Защита и Мобильность</div>
        <div class="stat-kv-row">
          <span style="color:#A0AEC0;">🛡 Броня</span>
          <span class="stat-kv-val">${sheet.armor} &rarr; <span style="color:#ffd07b;">${sheet.physDamageReductionPct.toFixed(1)}%</span></span>
        </div>
        <div class="stat-kv-row">
          <span style="color:#68d391;">🍃 Уворот</span>
          <span class="stat-kv-val">${sheet.evasion} &rarr; <span style="color:#68d391;">${sheet.estimatedEvadeChancePct.toFixed(1)}%</span></span>
        </div>
        <div class="stat-kv-row">
          <span>Блок щитом / Порог контроля</span>
          <span class="stat-kv-val">${sheet.blockChancePct}% / ${Math.floor(sheet.controlThreshold)}</span>
        </div>
        <div class="stat-kv-row">
          <span>Скорость бега / Откат переката</span>
          <span class="stat-kv-val">${sheet.moveSpeedBonusPct >= 0 ? '+' : ''}${sheet.moveSpeedBonusPct}% / ${sheet.dodgeCooldownSec.toFixed(2)}с</span>
        </div>
      </div>

      <div class="stat-card-block">
        <div class="stat-card-header">Сопротивления</div>
        <div class="res-grid">${resHtml}</div>
      </div>

      <div class="stat-card-block">
        <div class="stat-card-header">Атака &bull; DPS ${sheet.estimatedDps.toFixed(1)}</div>
        <div class="stat-kv-row">
          <span>Меткость / Скорость атаки</span>
          <span class="stat-kv-val">${sheet.accuracy} / ${sheet.attackSpeed.toFixed(2)} уд./с</span>
        </div>
        <div class="stat-kv-row" style="margin-bottom:4px;">
          <span>Шанс крита / Множитель крита</span>
          <span class="stat-kv-val">${sheet.critChancePct.toFixed(1)}% / ${sheet.critMultiplierPct}%</span>
        </div>
        <div class="res-grid">${dmgHtml}</div>
      </div>
    `;
  }

  private populateGridDom(
    gridEl: HTMLElement,
    grid: SpatialItemGrid,
    sourceKind: 'bag' | 'chest',
    heldId: string | null
  ): void {
    gridEl.innerHTML = '';
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const cell = document.createElement('div');
        cell.className = 'bag-cell';
        gridEl.appendChild(cell);
      }
    }

    for (const placement of grid.getPlacements()) {
      const { item, col, row } = placement;
      const card = document.createElement('div');
      card.className = `bag-item-card rarity-${item.def.rarity}${item.instanceId === heldId ? ' being-held' : ''}`;
      card.dataset.defId = item.defId;
      card.style.left = `${col * CELL_PX}px`;
      card.style.top = `${row * CELL_PX}px`;
      card.style.width = `${item.def.gridWidth * CELL_PX}px`;
      card.style.height = `${item.def.gridHeight * CELL_PX}px`;
      card.innerHTML = `<div class="eq-item-glyph">${item.def.iconGlyph}</div>`;

      const sellGold = computeItemVendorSellGold(item.def);
      const hint =
        sourceKind === 'chest'
          ? 'Перетащите ЛКМ | ПКМ — забрать в рюкзак'
          : this.world.activeHubNpc !== null
            ? `ПКМ — продать за 🪙 ${sellGold} золота | ЛКМ — переместить`
            : this.world.craftingTable.isOpen
              ? 'Перетащите ЛКМ | ПКМ — в Стол Крафта | Ctrl+ЛКМ — надеть'
              : 'Перетащите ЛКМ | ПКМ — надеть | [Alt] — тиры';
      this.attachTooltipHandlers(card, item, hint);

      card.addEventListener('pointerdown', (e) => {
        if (this.heldState) return;

        if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
          e.preventDefault();
          e.stopPropagation();
          if (sourceKind === 'chest') {
            const res = this.world.inventory.transferGridToGrid(
              this.world.chest.grid,
              this.world.inventory.bag,
              item.instanceId
            );
            if (res.ok && res.audioMaterial) {
              this.callbacks.onEquipAudio(res.audioMaterial, false);
              this.hideTooltip();
              this.renderInventoryChestAndStats(true);
            }
          } else if (this.world.activeHubNpc !== null && e.button === 2 && !e.ctrlKey) {
            const res = this.world.inventory.sellBagItemForGold(item.instanceId);
            if (res.ok) {
              this.callbacks.onEquipAudio('jewelry', true);
              this.hideTooltip();
              this.vendorFeedbackMsg = `Продано: +${res.goldEarned ?? 0} 🪙 золота`;
              this.lastRenderedNpcKey = '';
              this.renderInventoryChestAndStats(true);
              this.renderHubNpcDrawerDom();
              this.callbacks.onAutoSaveRequested?.();
            }
          } else if (item.def.skillGem && e.button === 2 && !e.ctrlKey) {
            this.callbacks.onUiSound(true);
            this.hideTooltip();
            if (item.def.skillGem.kind === 'uncut_support') {
              this.openBuildWindow('support_gems');
            } else if (item.def.skillGem.kind === 'jeweller_orb') {
              this.openBuildWindow('sockets');
            } else {
              this.openBuildWindow('active_tree');
            }
          } else if (this.world.craftingTable.isOpen && e.button === 2 && !e.ctrlKey) {
            // Right-clicking a bag item while Crafting Table is open sends it directly into the Crafting Altar!
            const res = this.world.inventory.moveBagToCraftSlot(item.instanceId);
            if (res.ok && res.audioMaterial) {
              this.callbacks.onEquipAudio(res.audioMaterial, true);
              this.hideTooltip();
              this.renderInventoryChestAndStats(true);
            }
          } else if (e.ctrlKey && this.world.chest.isOpen) {
            const res = this.world.inventory.transferGridToGrid(
              this.world.inventory.bag,
              this.world.chest.grid,
              item.instanceId
            );
            if (res.ok && res.audioMaterial) {
              this.callbacks.onEquipAudio(res.audioMaterial, false);
              this.hideTooltip();
              this.renderInventoryChestAndStats(true);
            }
          } else {
            const res = this.world.inventory.equipFromBag(item.instanceId);
            if (res.ok && res.audioMaterial) {
              this.world.syncVitalsWithEquipment();
              this.callbacks.onEquipAudio(res.audioMaterial, true);
              this.hideTooltip();
              this.renderInventoryChestAndStats(true);
            }
          }
          return;
        }

        if (e.button === 0) {
          e.preventDefault();
          e.stopPropagation();
          this.startPointerHold(item, { kind: sourceKind, col, row }, e);
        }
      });

      card.addEventListener('contextmenu', (e) => e.preventDefault());
      gridEl.appendChild(card);
    }
  }

  private attachTooltipHandlers(el: HTMLElement, item: ItemInstance, actionHint: string): void {
    el.addEventListener('mouseenter', (e) => {
      if (this.heldState) return;
      this.hoveredTooltipItem = { item, hint: actionHint, x: e.clientX, y: e.clientY };
      this.renderTooltipContent(item, actionHint, e.clientX, e.clientY);
    });

    el.addEventListener('mousemove', (e) => {
      if (this.heldState) return;
      if (this.hoveredTooltipItem) {
        this.hoveredTooltipItem.x = e.clientX;
        this.hoveredTooltipItem.y = e.clientY;
      }
      this.positionTooltip(e.clientX, e.clientY);
    });

    el.addEventListener('mouseleave', () => {
      this.hideTooltip();
    });
  }

  private renderTooltipContent(
    item: ItemInstance,
    actionHint: string,
    clientX: number,
    clientY: number
  ): void {
    const d = item.def;
    const sheet = this.world.inventory.computeManualSheet();

    const reqParts: string[] = [`iLvl ${d.itemLevel}`];
    if (d.reqStr) {
      const ok = sheet.attributes.str >= d.reqStr;
      reqParts.push(`<span style="color:${ok ? '#e8dfd1' : '#E53E3E'};">${d.reqStr} STR</span>`);
    }
    if (d.reqDex) {
      const ok = sheet.attributes.dex >= d.reqDex;
      reqParts.push(`<span style="color:${ok ? '#e8dfd1' : '#E53E3E'};">${d.reqDex} DEX</span>`);
    }
    if (d.reqInt) {
      const ok = sheet.attributes.int >= d.reqInt;
      reqParts.push(`<span style="color:${ok ? '#e8dfd1' : '#E53E3E'};">${d.reqInt} INT</span>`);
    }

    // Explicit Path of Exile Local Base Defense Numbers (visible even on 0-affix White armor!)
    const defLines: string[] = [];
    if (d.defenseHeader) {
      const dh = d.defenseHeader;
      if (dh.effectiveBlockChancePct !== undefined && dh.effectiveBlockChancePct > 0) {
        const aug = dh.effectiveBlockChancePct > (dh.baseBlockChancePct ?? 0);
        defLines.push(
          `<div>Шанс блока: <span class="tt-def-num${aug ? ' augmented' : ''}">${dh.effectiveBlockChancePct}%</span></div>`
        );
      }
      if (dh.effectiveArmor !== undefined && dh.effectiveArmor > 0) {
        const aug = dh.effectiveArmor > (dh.baseArmor ?? 0);
        defLines.push(
          `<div>Броня: <span class="tt-def-num${aug ? ' augmented' : ''}">${dh.effectiveArmor}</span></div>`
        );
      }
      if (dh.effectiveEvasion !== undefined && dh.effectiveEvasion > 0) {
        const aug = dh.effectiveEvasion > (dh.baseEvasion ?? 0);
        defLines.push(
          `<div>Уклонение: <span class="tt-def-num${aug ? ' augmented' : ''}">${dh.effectiveEvasion}</span></div>`
        );
      }
      if (dh.effectiveEnergyShield !== undefined && dh.effectiveEnergyShield > 0) {
        const aug = dh.effectiveEnergyShield > (dh.baseEnergyShield ?? 0);
        defLines.push(
          `<div>Энергетический щит: <span class="tt-def-num${aug ? ' augmented' : ''}">${dh.effectiveEnergyShield}</span></div>`
        );
      }
    }
    const defHeaderHtml =
      defLines.length > 0 ? `<div class="tt-defense-block">${defLines.join('')}</div>` : '';

    const wpnHeader = d.weapon
      ? `<div class="tt-req">Базовый урон: <strong>${d.weapon.baseDamage}</strong> &bull; Крит: <strong>${d.weapon.baseCritChancePct}%</strong> &bull; Скор.: <strong>${d.weapon.baseAttackSpeed.toFixed(2)}</strong></div>`
      : '';

    const flaskHeader = d.flask
      ? `<div class="tt-defense-block"><div style="color:${d.flask.kind === 'life' ? '#fc8181' : '#76b5ff'};">Восстанавливает <strong>${d.flask.recoverAmount}</strong> ${d.flask.kind === 'life' ? 'Здоровья' : 'Маны'} за <strong>${d.flask.durationSec.toFixed(1)}с</strong></div><div>Заряды: <strong>${d.flask.maxCharges}</strong> (расход ${d.flask.chargeCost} за глоток)</div></div>`
      : '';

    const affixesHtml = d.affixes
      .map((af) => {
        const kindLabel =
          af.kind === 'implicit' ? 'Встроенное' : af.kind === 'prefix' ? 'Префикс' : 'Суффикс';
        const altLine = this.altInspectHeld
          ? `<span class="tt-tier-meta">[${kindLabel} &bull; T${af.tier} &bull; Диапазон: ${af.rangeLabel}]</span>`
          : '';
        return `<div class="tt-stat${af.kind === 'implicit' ? ' implicit' : ''}">${af.label}${altLine}</div>`;
      })
      .join('');

    this.tooltipEl.innerHTML = `
      <div class="tt-header rarity-${d.rarity}">
        <div class="tt-name">${d.name}</div>
        <div class="tt-type">${d.typeLine} (${d.gridWidth}&times;${d.gridHeight})</div>
      </div>
      <div class="tt-body">
        ${defHeaderHtml}
        ${flaskHeader}
        <div class="tt-req">Требования: ${reqParts.join(' &bull; ')}</div>
        ${wpnHeader}
        ${affixesHtml}
        <div class="tt-flavor">&laquo;${d.flavorText}&raquo;</div>
        <div class="tt-hint">${actionHint}</div>
      </div>
    `;
    this.tooltipEl.classList.remove('hidden');
    this.positionTooltip(clientX, clientY);
  }

  private positionTooltip(clientX: number, clientY: number): void {
    const w = 320;
    const h = this.tooltipEl.offsetHeight || 210;
    const left =
      clientX > window.innerWidth * 0.55
        ? Math.max(10, clientX - w - 16)
        : Math.min(window.innerWidth - w - 12, clientX + 18);
    const top = Math.max(10, Math.min(window.innerHeight - h - 12, clientY - 24));
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private hideTooltip(): void {
    this.hoveredTooltipItem = null;
    this.tooltipEl.classList.add('hidden');
  }

  private wireSettingsModal(): void {
    const emit = () => {
      this.applyHudScale();
      this.refreshSettingsControls();
      this.refreshInspectorState();
      this.callbacks.onSettingsUpdated(structuredClone(this.settings));
    };

    // 4-tab switching (Графика / Интерфейс HUD / Управление / Звук)
    const tabBtns = Array.from(this.settingsModalEl.querySelectorAll<HTMLButtonElement>('[data-set-tab]'));
    const tabViews: Record<string, HTMLElement> = {
      graphics: this.q('#set-tab-graphics'),
      hud: this.q('#set-tab-hud'),
      controls: this.q('#set-tab-controls'),
      audio: this.q('#set-tab-audio'),
    };
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiSound();
        this.listeningKeybindAction = null;
        const tab = btn.dataset.setTab!;
        tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
        for (const [k, el] of Object.entries(tabViews)) {
          el.classList.toggle('hidden', k !== tab);
        }
        this.refreshSettingsControls();
      });
    });

    this.settingsModalEl.querySelectorAll<HTMLButtonElement>('[data-keybind-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiSound();
        const act = btn.dataset.keybindAction as KeybindActionId;
        this.listeningKeybindAction = this.listeningKeybindAction === act ? null : act;
        this.refreshSettingsControls();
      });
    });

    this.q('#btn-keybinds-reset').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.listeningKeybindAction = null;
      this.settings.keybinds = createDefaultKeybinds();
      emit();
    });

    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.listeningKeybindAction) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          this.listeningKeybindAction = null;
          this.refreshSettingsControls();
          return;
        }
        if (e.code === 'F11' || e.code === 'F12') return;
        rebindKeyAction(this.settings.keybinds, this.listeningKeybindAction, e.code);
        this.listeningKeybindAction = null;
        this.callbacks.onUiSound(true);
        emit();
      },
      { capture: true }
    );

    this.settingsModalEl.querySelectorAll<HTMLButtonElement>('[data-visual-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiSound();
        const presetId = btn.dataset.visualPreset as VisualPresetId;
        applyVisualPresetToDisplay(this.settings.display, presetId);
        this.logger.recordGameEvent('LIGHTING_PRESET_APPLIED', `Visual preset switched to ${presetId}`, {
          presetId,
        });
        emit();
      });
    });

    this.q<HTMLInputElement>('#set-fullscreen').addEventListener('change', (e) => {
      this.settings.display.fullscreen = (e.target as HTMLInputElement).checked;
      emit();
    });

    this.q<HTMLSelectElement>('#set-lighting-preset').addEventListener('change', (e) => {
      this.settings.display.lightingPreset = (e.target as HTMLSelectElement).value as LightingPresetId;
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLSelectElement>('#set-shadows').addEventListener('change', (e) => {
      this.settings.display.shadows = (e.target as HTMLSelectElement).value as ShadowQuality;
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#set-pixel').addEventListener('input', (e) => {
      this.settings.display.pixelStep = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#set-bloom').addEventListener('input', (e) => {
      this.settings.display.bloomIntensity = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#set-dither').addEventListener('input', (e) => {
      this.settings.display.retroDither = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#set-fog').addEventListener('input', (e) => {
      this.settings.display.fogDensity = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#set-torch').addEventListener('input', (e) => {
      this.settings.display.torchIntensity = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q('#btn-visual-reset').addEventListener('click', () => {
      this.callbacks.onUiSound();
      applyVisualPresetToDisplay(this.settings.display, 'gothic_canon');
      emit();
    });

    // HUD Settings Tab controls
    const setHudScaleVal = (val: number) => {
      this.settings.hud.hudScale = val;
      this.settings.display.hudScale = val;
      emit();
    };
    this.q<HTMLInputElement>('#set-hud-scale').addEventListener('input', (e) => {
      setHudScaleVal(Number((e.target as HTMLInputElement).value));
    });
    this.q<HTMLInputElement>('#insp-hud-scale').addEventListener('input', (e) => {
      setHudScaleVal(Number((e.target as HTMLInputElement).value));
    });
    this.q<HTMLInputElement>('#set-hud-top-enemy-bar').addEventListener('change', (e) => {
      this.settings.hud.topEnemyBar = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.q<HTMLSelectElement>('#set-hud-overhead-mode').addEventListener('change', (e) => {
      this.settings.hud.overheadEnemyBars = (e.target as HTMLSelectElement).value as OverheadBarMode;
      emit();
    });
    this.q<HTMLInputElement>('#set-hud-hover-hl').addEventListener('change', (e) => {
      this.settings.hud.enemyHoverHighlight = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.q<HTMLInputElement>('#set-hud-dmg-nums').addEventListener('change', (e) => {
      this.settings.hud.showDamageNumbers = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.q<HTMLInputElement>('#set-hud-foot-arcs').addEventListener('change', (e) => {
      this.settings.hud.showFootArcs = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.q<HTMLInputElement>('#set-hud-controls-hint').addEventListener('change', (e) => {
      this.settings.hud.showControlsHint = (e.target as HTMLInputElement).checked;
      this.settings.gameplay.showControlsOverlay = this.settings.hud.showControlsHint;
      emit();
    });

    this.q<HTMLInputElement>('#set-mute').addEventListener('change', (e) => {
      this.settings.audio.muted = (e.target as HTMLInputElement).checked;
      emit();
    });

    this.q<HTMLInputElement>('#set-master').addEventListener('input', (e) => {
      this.settings.audio.masterVolume = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q<HTMLInputElement>('#set-sfx').addEventListener('input', (e) => {
      this.settings.audio.sfxVolume = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q('#btn-settings-defaults').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.settings = createDefaultSettings();
      emit();
    });

    this.q('#btn-settings-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.listeningKeybindAction = null;
      this.stateMachine.setSettingsOpen(false);
    });
  }

  public isListeningForKeybind(): boolean {
    return this.listeningKeybindAction !== null;
  }

  private wirePolygonInspector(): void {
    const emit = () => {
      this.refreshSettingsControls();
      this.refreshInspectorState();
      this.callbacks.onSettingsUpdated(structuredClone(this.settings));
    };

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiSound();
        const preset = btn.dataset.preset as LightingPresetId;
        this.settings.display.lightingPreset = preset;
        commitCustomVisualOverride(this.settings.display);
        this.logger.recordGameEvent('LIGHTING_PRESET_APPLIED', `Preset switched to ${preset}`, {
          preset,
        });
        emit();
      });
    });

    this.q<HTMLInputElement>('#insp-fog').addEventListener('input', (e) => {
      this.settings.display.fogDensity = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#insp-torch').addEventListener('input', (e) => {
      this.settings.display.torchIntensity = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#insp-pixel').addEventListener('input', (e) => {
      this.settings.display.pixelStep = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#insp-dither').addEventListener('input', (e) => {
      this.settings.display.retroDither = Number((e.target as HTMLInputElement).value);
      commitCustomVisualOverride(this.settings.display);
      emit();
    });

    this.q<HTMLInputElement>('#insp-azimuth').addEventListener('input', (e) => {
      this.settings.gameplay.cameraAzimuthDeg = Number((e.target as HTMLInputElement).value);
      emit();
    });

    const getSummonLevel = (): number => Math.max(1, Number(this.summonLevelInputEl.value) || 1);
    const refreshSummonCount = (): void => {
      const alive = this.world.enemies.filter((e) => e.aiState !== 'dead').length;
      this.summonCountEl.textContent = `На арене: ${alive}`;
    };

    this.summonLevelInputEl.addEventListener('input', () => {
      this.summonLevelValEl.textContent = `Ур. ${getSummonLevel()}`;
    });

    this.q('#btn-summon-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.closeAllStations();
      this.syncVisibility();
    });

    this.q('#btn-summon-goblin-1').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnGoblin(getSummonLevel());
      refreshSummonCount();
    });

    this.q('#btn-summon-goblin-3').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnGoblinPack(3, getSummonLevel());
      refreshSummonCount();
    });

    this.q('#btn-summon-archer-1').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnSkeletonArcher(getSummonLevel());
      refreshSummonCount();
    });

    this.q('#btn-summon-archer-3').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnSkeletonArcherPack(3, getSummonLevel());
      refreshSummonCount();
    });

    this.q('#btn-summon-elite-magic').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnEliteEnemy('goblin', getSummonLevel(), 'magic');
      refreshSummonCount();
    });

    this.q('#btn-summon-elite-rare').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnEliteEnemy('goblin', getSummonLevel(), 'rare');
      refreshSummonCount();
    });

    this.q('#btn-summon-mixed').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnMixedSquad(getSummonLevel());
      refreshSummonCount();
    });

    this.q('#btn-summon-clear').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.clearEnemies();
      refreshSummonCount();
    });

    this.q<HTMLInputElement>('#chk-summon-aggro').addEventListener('change', (e) => {
      this.world.setEnemiesAggressive((e.target as HTMLInputElement).checked);
    });

    this.q('#btn-fidget-butt').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.triggerFidgetManual('scratch_butt');
    });

    this.q('#btn-fidget-hand').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.world.triggerFidgetManual('inspect_hand');
    });

    this.q('#btn-quick-equip-all').addEventListener('click', () => {
      this.world.inventory.equipStarterSetWithoutDuplicates(this.world.chest.grid);
      this.world.syncVitalsWithEquipment();
      this.callbacks.onEquipAudio('iron', true);
      this.renderInventoryChestAndStats(true);
    });

    this.q('#btn-lab-loot-shower').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnTestLootShower();
    });

    this.q('#btn-lab-levelup').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.grantSandboxLevelUp();
      this.renderInventoryChestAndStats(true);
    });

    this.q('#btn-lab-elite-magic').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnEliteEnemy('goblin', this.world.inventory.getLevel(), 'magic');
    });

    this.q('#btn-lab-elite-rare').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.spawnEliteEnemy('goblin', this.world.inventory.getLevel(), 'rare');
    });

    this.q('#btn-lab-grant-gems').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.world.inventory.grantSandboxSkillGems();
      this.onInventoryMutated();
    });

    this.q('#btn-insp-reset-pos').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onResetPlayer();
    });

    this.q('#btn-insp-reseed').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      const nextSeed = Math.floor(Math.random() * 900000) + 100000;
      this.callbacks.onRegenerateSeed(nextSeed);
    });
  }

  public triggerScreenDamageFlash(kind: 'hit' | 'heavy' | 'es_break'): void {
    this.damageVignetteEl.classList.remove('flash-hit', 'flash-heavy', 'flash-es-break');
    if (kind === 'es_break') {
      this.damageVignetteEl.classList.add('flash-es-break');
      this.damageFlashTimer = 0.36;
    } else if (kind === 'heavy') {
      this.damageVignetteEl.classList.add('flash-heavy');
      this.damageFlashTimer = 0.34;
    } else {
      this.damageVignetteEl.classList.add('flash-hit');
      this.damageFlashTimer = 0.22;
    }
  }

  public triggerZoneFade(): void {
    this.zoneFadeEl.classList.add('active');
    this.zoneFadeTimer = 0.14;
  }

  public updateLiveHudAndProjections(
    dt: number,
    playerView: InterpolatedPlayerView,
    hoveredEnemyId: string | null,
    projectFn: (wx: number, wy: number, wz: number) => ScreenProjection
  ): void {
    if (this.stateMachine.getState() !== 'TEST_POLYGON') return;

    const p = this.world.player;
    const sheet = this.world.inventory.computeManualSheet();
    const appMeta = CHARACTER_APPEARANCES[p.appearanceId];

    const curOpenStation = this.world.getActiveOpenStation();
    if (curOpenStation !== this.lastOpenStation) {
      this.lastOpenStation = curOpenStation;
      if (curOpenStation) {
        this.onWorldStationOpened(curOpenStation);
      } else {
        this.cancelHeldItem();
        this.syncVisibility();
      }
    }

    // 1. Vitals, Energy Shield & Bottom-Center Character Level Plaque!
    const hpPct = p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 100;
    const mpPct = p.maxMana > 0 ? Math.round((p.mana / p.maxMana) * 100) : 100;
    const stamPct = p.maxStamina > 0 ? Math.round((p.stamina / p.maxStamina) * 100) : 100;

    this.hpOrbFillEl.style.height = `${hpPct}%`;
    if (p.maxEnergyShield > 0) {
      this.hpReadoutEl.innerHTML = `<div class="orb-hp-main">${Math.floor(p.hp)} / ${p.maxHp}</div><div class="orb-es-sub">ЭЩ ${Math.floor(p.energyShield)} / ${p.maxEnergyShield}</div>`;
    } else {
      this.hpReadoutEl.textContent = `${Math.floor(p.hp)} / ${p.maxHp}`;
    }
    this.hpOrbEl.classList.toggle('has-es', p.energyShield > 0.5);
    this.hpOrbEl.classList.toggle('low-hp', hpPct > 0 && hpPct <= 30);

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      if (this.damageFlashTimer <= 0) {
        this.damageVignetteEl.classList.remove('flash-hit', 'flash-heavy', 'flash-es-break');
      }
    }
    this.damageVignetteEl.classList.toggle('low-hp-pulse', !p.isDead && hpPct > 0 && hpPct <= 28);

    if (this.zoneFadeTimer > 0) {
      this.zoneFadeTimer = Math.max(0, this.zoneFadeTimer - dt);
      if (this.zoneFadeTimer <= 0) {
        this.zoneFadeEl.classList.remove('active');
      }
    }

    // 1z. Path of Exile 2 Segmented Glowing Blue Energy Shield Ring around the HP Orb!
    if (p.maxEnergyShield > 0) {
      this.esRingSvgEl.classList.remove('hidden');
      const esFrac = clamp(p.energyShield / p.maxEnergyShield, 0, 1);
      const totalSegs = this.esRingSegEls.length;
      this.esRingSvgEl.classList.toggle('es-depleted', esFrac <= 0.005);
      for (let i = 0; i < totalSegs; i++) {
        const segEl = this.esRingSegEls[i]!;
        const segFill = clamp(esFrac * totalSegs - i, 0, 1);
        segEl.style.strokeDashoffset = String(+(100 * (1 - segFill)).toFixed(1));
        segEl.style.opacity = segFill > 0.01 ? '1' : '0';
      }
    } else {
      this.esRingSvgEl.classList.add('hidden');
    }

    this.mpOrbFillEl.style.height = `${mpPct}%`;
    this.mpReadoutEl.textContent = `${Math.floor(p.mana)} / ${p.maxMana}`;
    this.staminaFillEl.style.width = `${stamPct}%`;
    this.xpFillEl.style.width = `${Math.round(p.xpRatio * 100)}%`;
    this.levelPlaqueEl.innerHTML = `УР. ${sheet.level} &bull; ${appMeta.name}`;

    // Sync Weapon Set I / II active tab indicator
    const activeSet = this.world.inventory.getActiveWeaponSet();
    this.wsTab1El.classList.toggle('active', activeSet === 1);
    this.wsTab2El.classList.toggle('active', activeSet === 2);

    // Sync HUD +N Unspent Badges ([C] Attrs, [P] Passives, [K] Skill Gems)
    const unspentAttrs = this.world.inventory.getUnallocatedAttrPoints();
    this.badgeAttrEl.textContent = `+${unspentAttrs}`;
    this.badgeAttrEl.classList.toggle('hidden', unspentAttrs <= 0);

    const unspentPassives = this.world.inventory.getAvailableSkillPoints();
    this.badgePassiveEl.textContent = `+${unspentPassives}`;
    this.badgePassiveEl.classList.toggle('hidden', unspentPassives <= 0);

    const availableGems =
      this.world.inventory.getUncutSkillGems() + this.world.inventory.getTotalSkillLevelGems();
    this.badgeGemsEl.textContent = `${availableGems}`;
    this.badgeGemsEl.classList.toggle('hidden', availableGems <= 0);

    // Sync Hero Active Status Ailments Bar
    const heroBadges = getActiveAilmentBadges(p.ailments);
    const heroStatusKey = heroBadges
      .map((b) => `${b.type}:${b.stacks}:${b.remainingSec.toFixed(1)}`)
      .join('|');
    if (heroStatusKey !== this.lastHeroStatusKey) {
      this.lastHeroStatusKey = heroStatusKey;
      if (heroBadges.length === 0) {
        this.heroStatusBarEl.classList.add('hidden');
        this.heroStatusBarEl.innerHTML = '';
      } else {
        this.heroStatusBarEl.classList.remove('hidden');
        this.heroStatusBarEl.innerHTML = heroBadges
          .map(
            (b) => `
            <div class="status-badge-pill" style="border-color:${b.colorHex};" title="${b.label}">
              <span class="status-badge-ico">${b.icon}</span>
              ${b.stacks > 1 ? `<span class="status-badge-stack">×${b.stacks}</span>` : ''}
              <span class="status-badge-time">${b.remainingSec.toFixed(1)}с</span>
            </div>`
          )
          .join('');
      }
    }

    // 1a. Live Interactive Flasks [1] & [2] Sync (including Tier bottle silhouette updates!)
    const flaskHud = this.world.getFlaskHudState();
    const syncFlaskHudEl = (
      el: HTMLElement,
      kind: 'life' | 'mana',
      clipId: string,
      st: typeof flaskHud.life,
      prevTier: number
    ): number => {
      let nextTier = prevTier;
      if (st.equipped && st.tier !== prevTier) {
        const oldSvg = el.querySelector('.flask-bottle-svg');
        if (oldSvg) {
          oldSvg.outerHTML = buildFlaskBottleSvg(kind, clipId, st.tier);
        }
        nextTier = st.tier;
      }
      el.classList.toggle('empty', !st.equipped);
      el.classList.toggle('depleted', st.equipped && st.charges <= 0);
      el.classList.toggle('drinking', st.activeRatio > 0.01);
      el.title = st.equipped
        ? `${st.name} (${st.sizeLabel}, T${st.tier}) — +${st.recoverAmount} за ${st.durationSec.toFixed(1)}с [${kind === 'life' ? '1' : '2'}]`
        : `Пустой слот флакона [${kind === 'life' ? '1' : '2'}]`;
      const svgLiq = el.querySelector<SVGRectElement>('.flask-svg-liquid');
      const svgMen = el.querySelector<SVGRectElement>('.flask-svg-meniscus');
      const pillEl = el.querySelector<HTMLElement>('.flask-charges-pill');
      const frac =
        st.equipped && st.maxCharges > 0 ? clamp(st.charges / st.maxCharges, 0, 1) : 0;
      const liqH = +(52 * frac).toFixed(1);
      const liqY = +(71 - liqH).toFixed(1);
      if (svgLiq) {
        svgLiq.setAttribute('y', String(liqY));
        svgLiq.setAttribute('height', String(liqH));
      }
      if (svgMen) {
        svgMen.setAttribute('y', String(liqY));
        svgMen.style.opacity = frac > 0.02 ? '0.84' : '0';
      }
      if (pillEl) {
        pillEl.textContent = st.equipped ? `${st.charges}/${st.maxCharges}` : '—';
      }
      return nextTier;
    };
    this.lastHudLifeTier = syncFlaskHudEl(
      this.flaskLifeHudEl,
      'life',
      'hud_fl_life_clip',
      flaskHud.life,
      this.lastHudLifeTier
    );
    this.lastHudManaTier = syncFlaskHudEl(
      this.flaskManaHudEl,
      'mana',
      'hud_fl_mana_clip',
      flaskHud.mana,
      this.lastHudManaTier
    );
    const flaskSig = `${flaskHud.life.charges}/${flaskHud.life.maxCharges}/${flaskHud.life.tier}|${flaskHud.mana.charges}/${flaskHud.mana.maxCharges}/${flaskHud.mana.tier}`;
    if (this.inventoryOpen && flaskSig !== this.lastFlaskSig) {
      this.lastFlaskSig = flaskSig;
      this.renderInventoryChestAndStats(true);
    }

    // 1b. Qi Resonance Spheres Bar & Live PoE 2 Hotbar Slots!
    if (p.maxQiCharges > 0) {
      this.qiSpheresHudEl.classList.remove('hidden');
      const pips = Array.from({ length: p.maxQiCharges })
        .map((_, idx) => `<span class="qi-orb-pip${idx < p.qiCharges ? ' lit' : ''}"></span>`)
        .join('');
      this.qiSpheresHudEl.innerHTML = `<span>💠 Ци</span>${pips}`;
    } else {
      this.qiSpheresHudEl.classList.add('hidden');
    }

    const inv = this.world.inventory;
    const bindings = inv.getHotbarBindings();
    this.root.querySelectorAll<HTMLElement>('[data-hud-slot]').forEach((slotEl) => {
      const slot = slotEl.dataset.hudSlot as HotbarSlotId;
      const skillId = bindings[slot];
      const comp = skillId ? inv.getComputedActiveSkill(skillId) : null;
      const iconSpan = slotEl.querySelector<HTMLElement>('.hud-slot-icon');

      let manaPill = slotEl.querySelector<HTMLElement>('.slot-mana-pill');
      let cdOverlay = slotEl.querySelector<HTMLElement>('.slot-cd-overlay');

      if (comp) {
        slotEl.classList.add('has-skill');
        if (iconSpan) iconSpan.textContent = comp.def.icon;
        slotEl.title = `${comp.def.name} (Ур. ${comp.rank}) — Мана: ${comp.finalManaCost}`;

        if (comp.finalManaCost > 0) {
          if (!manaPill) {
            manaPill = document.createElement('span');
            manaPill.className = 'slot-mana-pill';
            slotEl.appendChild(manaPill);
          }
          manaPill.textContent = String(comp.finalManaCost);
        } else if (manaPill) {
          manaPill.remove();
        }

        const cdRem = p.skillCooldowns[comp.def.id] ?? 0;
        if (cdRem > 0.05) {
          if (!cdOverlay) {
            cdOverlay = document.createElement('div');
            cdOverlay.className = 'slot-cd-overlay';
            slotEl.appendChild(cdOverlay);
          }
          cdOverlay.textContent = `${cdRem.toFixed(1)}с`;
        } else if (cdOverlay) {
          cdOverlay.remove();
        }

        slotEl.classList.toggle('no-mana', p.mana + 0.01 < comp.finalManaCost);
      } else {
        slotEl.classList.remove('has-skill', 'no-mana');
        if (manaPill) manaPill.remove();
        if (cdOverlay) cdOverlay.remove();
        if (slot === 'LMB') {
          if (iconSpan) iconSpan.textContent = sheet.weapon.isUnarmed ? '✊' : '🗡';
          slotEl.title = 'Базовая 3-ударная серия [ЛКМ]';
        } else {
          if (iconSpan) iconSpan.textContent = '';
          slotEl.title = 'Пустой слот (клик — открыть Скиллы и Сокеты [G])';
        }
      }
    });

    // 2. Clean 2-Pip Dodge Bar
    const maxC = this.world.dodgeProfile.maxCharges;
    if (this.dodgePipsContainerEl.children.length !== maxC) {
      this.dodgePipsContainerEl.innerHTML = Array.from({ length: maxC })
        .map(() => `<div class="dodge-pip"><div class="dodge-pip-fill"></div></div>`)
        .join('');
    }
    for (let i = 0; i < maxC; i++) {
      const pip = this.dodgePipsContainerEl.children[i] as HTMLElement;
      const fill = pip.firstElementChild as HTMLElement;
      if (i < p.dodgeCharges) {
        pip.classList.remove('recharging');
        fill.style.width = '100%';
      } else if (i === p.dodgeCharges) {
        pip.classList.add('recharging');
        fill.style.width = `${Math.round(p.dodgeRechargeProgress * 100)}%`;
      } else {
        pip.classList.add('recharging');
        fill.style.width = '0%';
      }
    }

    if (this.inventoryOpen || curOpenStation !== null || this.statsOpen) {
      this.renderInventoryChestAndStats(false);
    }

    if (this.statsOpen && this.previewViewport) {
      this.previewViewport.render(playerView, dt);
    }

    // 3. World Labels (Sanctuary Stations in Sandbox OR Act 1 Forest Portals OR Separate Village Hub!)
    const isAct1 = this.world.worldMode === 'act1_prologue';
    const isVillageHub = this.world.worldMode === 'village_hub';
    const isCampaign = isAct1 || isVillageHub;
    this.polygonHudEl.classList.toggle('intro-cinematic-hide', isAct1 && this.world.isInputLockedByIntro());

    const px = playerView.position.x;
    const pz = playerView.position.z;
    const distRift = Math.hypot(px - ACT1_RIFT_POS.x, pz - ACT1_RIFT_POS.z);
    const distArena = Math.hypot(px - ACT1_BOSS_ARENA_CENTER.x, pz - ACT1_BOSS_ARENA_CENTER.z);
    const targetZoneTitle = isVillageHub
      ? 'Лагерь у частокола • Хаб'
      : !isAct1
        ? `Святилище Руин • v${CURRENT_GAME_VERSION}`
        : distRift < 14
          ? 'Выжженная прогалина • Ур. 1'
          : distArena < 18
            ? 'Волчья просека (Арена) • Ур. 1'
            : 'Пепельный тракт • Ур. 1';
    if (this.zoneNameEl && this.zoneNameEl.textContent !== targetZoneTitle) {
      this.zoneNameEl.textContent = targetZoneTitle;
    }

    this.updateMonologueBannerDom();
    this.updateQuestTrackerDom();
    this.renderHubNpcDrawerDom();
    if (this.tabMapHeld) {
      this.renderTabOverlayMap(playerView);
    }

    const stationSpecs: Array<{
      kind: InteractiveStationKind;
      x: number;
      y: number;
      z: number;
      text: string;
    }> = isCampaign
      ? []
      : [
          {
            kind: 'craft',
            x: this.world.craftingTable.x,
            y: 1.72,
            z: this.world.craftingTable.z,
            text: this.world.craftingTable.label,
          },
          {
            kind: 'generator',
            x: this.world.itemGenerator.x,
            y: 1.85,
            z: this.world.itemGenerator.z,
            text: this.world.itemGenerator.label,
          },
          {
            kind: 'mirror',
            x: this.world.appearanceMirror.x,
            y: 2.48,
            z: this.world.appearanceMirror.z,
            text:
              p.appearanceId === 'leva_junior'
                ? '🪞 Зеркало: Лёва младший [F]'
                : '🪞 Зеркало: Лёва младший / Облик [F]',
          },
          {
            kind: 'summon',
            x: this.world.summoningAltar.x,
            y: 2.18,
            z: this.world.summoningAltar.z,
            text: this.world.summoningAltar.label,
          },
          {
            kind: 'chest',
            x: this.world.chest.x,
            y: 1.18,
            z: this.world.chest.z,
            text:
              this.world.chest.grid.getPlacements().length > 0
                ? `📦 Сундук (${this.world.chest.grid.getPlacements().length}) [F]`
                : '📦 Сундук [F]',
          },
        ];

    if (isCampaign) {
      this.worldLabelsEl
        .querySelectorAll<HTMLElement>('[data-station-craft],[data-station-generator],[data-station-mirror],[data-station-summon],[data-station-chest]')
        .forEach((n) => n.remove());
      this.updateAct1WorldLabels(playerView, projectFn);
    } else {
      this.worldLabelsEl.querySelectorAll<HTMLElement>('[data-act1-label]').forEach((n) => n.remove());
    }

    for (const st of stationSpecs) {
      const attrName = `data-station-${st.kind}`;
      let labelEl = this.worldLabelsEl.querySelector<HTMLElement>(`[${attrName}]`);
      const isThisOpen = this.world.isStationOpen(st.kind);

      if (!isThisOpen) {
        if (!labelEl) {
          labelEl = document.createElement('div');
          labelEl.setAttribute(attrName, '1');
          if (st.kind === 'chest') labelEl.dataset.chestLabel = '1';
          labelEl.className = 'loot-label';
          this.worldLabelsEl.appendChild(labelEl);
          labelEl.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            this.callbacks.onStationLabelClicked(st.kind);
          });
        }
        labelEl.textContent = st.text;
        const proj = projectFn(st.x, st.y, st.z);
        labelEl.style.left = `${proj.x}px`;
        labelEl.style.top = `${proj.y}px`;
        labelEl.classList.toggle('hidden', !proj.visible);
      } else if (labelEl) {
        labelEl.remove();
      }
    }

    // 4. Floating Damage Numbers
    for (let i = this.damageFloaters.length - 1; i >= 0; i--) {
      const f = this.damageFloaters[i]!;
      f.age += dt;
      if (f.age >= f.maxAge) {
        f.el.remove();
        this.damageFloaters.splice(i, 1);
        continue;
      }
      f.worldY += dt * 1.15;
      const proj = projectFn(f.worldX, f.worldY, f.worldZ);
      f.el.style.left = `${proj.x}px`;
      f.el.style.top = `${proj.y}px`;
      f.el.style.opacity = String(1 - Math.pow(f.age / f.maxAge, 1.6));
    }

    // 5. Ground Loot PoE 2 Labels + Enemy Top Target Bar & Overhead Bars (with Elite Buildup Orbs!)
    this.updateGroundLootLabels(projectFn);
    this.updateEnemyBarsHud(hoveredEnemyId, projectFn);

    // 6. Hero Death Darkening Screen & Respawn Button
    if (playerView.isDead) {
      if (this.deathOverlayEl.classList.contains('hidden')) {
        this.deathOverlayEl.classList.remove('hidden');
        this.deathKillerTextEl.textContent = p.killedByName
          ? `Вас сразил: ${p.killedByName}`
          : 'Вы пали в бою';
      }
      this.deathOverlayEl.classList.toggle('visible', playerView.deathTimer >= 0.12);
      this.respawnBtnEl.classList.toggle('hidden', playerView.deathTimer < 0.72);
    } else if (!this.deathOverlayEl.classList.contains('hidden')) {
      this.deathOverlayEl.classList.remove('visible');
      this.deathOverlayEl.classList.add('hidden');
      this.respawnBtnEl.classList.add('hidden');
    }
  }

  private updateGroundLootLabels(
    projectFn: (wx: number, wy: number, wz: number) => ScreenProjection
  ): void {
    const activeIds = new Set<string>();
    const placed: Array<{ drop: GroundLootDrop; x: number; y: number; w: number }> = [];

    for (const drop of this.world.groundLoot) {
      const proj = projectFn(drop.x, drop.y + 0.56, drop.z);
      if (!proj.visible) continue;
      if (proj.x < -120 || proj.x > window.innerWidth + 120 || proj.y < -60 || proj.y > window.innerHeight + 60) {
        continue;
      }
      activeIds.add(drop.id);
      const estW = Math.min(260, Math.max(96, drop.label.length * 7.6 + 24));
      placed.push({ drop, x: proj.x, y: proj.y, w: estW });
    }

    // Non-overlapping vertical stack resolver (bottom-to-top push)
    placed.sort((a, b) => b.y - a.y);
    const ROW_H = 25;
    for (let i = 0; i < placed.length; i++) {
      const cur = placed[i]!;
      for (let j = 0; j < i; j++) {
        const prev = placed[j]!;
        const xOverlap = Math.abs(cur.x - prev.x) < (cur.w + prev.w) * 0.48;
        const yOverlap = Math.abs(cur.y - prev.y) < ROW_H;
        if (xOverlap && yOverlap) {
          cur.y = prev.y - ROW_H;
        }
      }
    }

    for (const entry of placed) {
      const { drop } = entry;
      let el = this.lootLabelEls.get(drop.id);
      if (!el) {
        const btn = document.createElement('button');
        btn.type = 'button';
        el = btn;
        const rarityCls =
          drop.kind === 'gold_coins'
            ? 'loot-pill-gold'
            : drop.kind === 'uncut_skill_gem'
              ? 'loot-pill-uncut-gem'
              : drop.kind === 'skill_level_gem'
                ? 'loot-pill-level-gem'
                : `loot-pill-${drop.rarity}`;
        el.className = `loot-label ${rarityCls}`;
        const glyph =
          drop.kind === 'gold_coins'
            ? '🪙 '
            : drop.kind === 'uncut_skill_gem'
              ? '💎 '
              : drop.kind === 'skill_level_gem'
                ? '⬆ '
                : '';
        el.textContent = `${glyph}${drop.label}`;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          this.hideTooltip();
          this.callbacks.onGroundLootClicked?.(drop.id);
        });
        el.addEventListener('pointerenter', (e) => {
          if (drop.item) {
            this.renderTooltipContent(drop.item, 'ЛКМ — подобрать предмет', e.clientX, e.clientY);
          } else if (drop.kind === 'gold_coins') {
            this.tooltipEl.classList.remove('hidden');
            this.tooltipEl.innerHTML = `
              <div class="tt-header rarity-rare">
                <div class="tt-name">🪙 ${drop.label}</div>
                <div class="tt-type">Валюта торговли</div>
              </div>
              <div class="tt-body" style="padding:10px;font-size:12px;color:#d6cbb8;">
                Подбирается автоматически при приближении или кликом ЛКМ. Используется у торговцев в лагере.
              </div>`;
            this.positionTooltip(e.clientX, e.clientY);
          } else {
            this.tooltipEl.classList.remove('hidden');
            this.tooltipEl.innerHTML = `
              <div class="tt-header rarity-${drop.rarity}">
                <div class="tt-name">${drop.label}</div>
                <div class="tt-type">${drop.kind === 'uncut_skill_gem' ? 'Неогранённый камень умения (PoE 2)' : 'Камень повышения уровня умения'}</div>
              </div>
              <div class="tt-body" style="padding:10px;font-size:12px;color:#d6cbb8;">
                ${
                  drop.kind === 'uncut_skill_gem'
                    ? 'Используйте в окне [K], чтобы вырезать новое активное умение из открытого сектора уровня.'
                    : `Используйте в окне [K], чтобы повысить уровень изученного камня умения до Ур. ${drop.gemLevel}.`
                }
              </div>`;
            this.positionTooltip(e.clientX, e.clientY);
          }
        });
        el.addEventListener('pointermove', (e) => {
          this.positionTooltip(e.clientX, e.clientY);
        });
        el.addEventListener('pointerleave', () => {
          this.hideTooltip();
        });

        this.lootLabelsLayerEl.appendChild(el);
        this.lootLabelEls.set(drop.id, el);
      }
      el.style.transform = `translate3d(${Math.round(entry.x)}px, ${Math.round(entry.y)}px, 0) translate(-50%, -100%)`;
    }

    for (const [id, el] of this.lootLabelEls.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.lootLabelEls.delete(id);
      }
    }
  }

  private renderBuildupOrbsHtml(orbs: ReturnType<typeof getActiveBuildupOrbs>): string {
    if (orbs.length === 0) return '';
    return orbs
      .map(
        (o) => `
        <div
          class="buildup-orb-ring"
          style="--orb-col:${o.colorHex};--pct:${o.pct.toFixed(1)};"
          title="${AILMENT_META[o.type].nameRu}: ${Math.round(o.pct)}%"
        >
          <span class="buildup-orb-inner">${o.icon}</span>
        </div>`
      )
      .join('');
  }

  private renderAilmentBadgesHtml(badges: ReturnType<typeof getActiveAilmentBadges>): string {
    if (badges.length === 0) return '';
    return badges
      .map(
        (b) => `
        <span class="enemy-status-pill" style="border-color:${b.colorHex};" title="${b.label}">
          <span>${b.icon}</span>${b.stacks > 1 ? `<b>×${b.stacks}</b>` : ''}<em>${b.remainingSec.toFixed(1)}с</em>
        </span>`
      )
      .join('');
  }

  private updateEnemyBarsHud(
    hoveredEnemyId: string | null,
    projectFn: (wx: number, wy: number, wz: number) => ScreenProjection
  ): void {
    const hud = this.settings.hud;

    // 5a. Top-Center Enemy Nameplate (memoized + Elite Buildup Orbs + Active Statuses!)
    const focusId = hoveredEnemyId ?? this.world.lastHitEnemyId;
    const focusEnemy = focusId ? this.world.getEnemyById(focusId) : null;
    if (hud.topEnemyBar && focusEnemy && focusEnemy.aiState !== 'dead') {
      const hpCeil = Math.ceil(focusEnemy.hp);
      const focusOrbs = focusEnemy.rarity !== 'normal' ? getActiveBuildupOrbs(focusEnemy.ailments) : [];
      const focusBadges = getActiveAilmentBadges(focusEnemy.ailments);
      const orbKey = focusOrbs.map((o) => `${o.type}:${Math.round(o.pct)}`).join(',');
      const badKey = focusBadges.map((b) => `${b.type}:${b.stacks}:${b.remainingSec.toFixed(1)}`).join(',');
      const topKey = `${focusEnemy.id}|${hpCeil}|${focusEnemy.maxHp}|${focusEnemy.rarity}|${orbKey}|${badKey}`;
      if (this.lastTopEnemyKey !== topKey) {
        this.lastTopEnemyKey = topKey;
        const pct = Math.max(0, Math.min(100, (focusEnemy.hp / Math.max(1, focusEnemy.maxHp)) * 100));
        this.topEnemyBarEl.className = `top-enemy-bar rarity-${focusEnemy.rarity}`;
        this.topEnemyBarEl.innerHTML = `
          <div class="top-enemy-header">
            <span class="top-enemy-name">${focusEnemy.name}</span>
            <span class="top-enemy-lvl">Ур. ${focusEnemy.level}</span>
          </div>
          <div class="top-enemy-hp-track">
            <div class="top-enemy-hp-fill" style="width:${pct.toFixed(1)}%;"></div>
            <div class="top-enemy-hp-text">${hpCeil} / ${focusEnemy.maxHp}</div>
          </div>
          <div class="top-enemy-sub">${focusEnemy.subtitle}</div>
          ${
            focusOrbs.length > 0 || focusBadges.length > 0
              ? `<div class="top-enemy-statuses">
                  ${this.renderBuildupOrbsHtml(focusOrbs)}
                  ${this.renderAilmentBadgesHtml(focusBadges)}
                </div>`
              : ''
          }
        `;
      }
      this.topEnemyBarEl.classList.remove('hidden');
    } else if (this.lastTopEnemyKey !== '') {
      this.lastTopEnemyKey = '';
      this.topEnemyBarEl.classList.add('hidden');
    } else {
      this.topEnemyBarEl.classList.add('hidden');
    }

    // 5b. Floating Overhead HP Bars + Elite/Boss Circular Filling Buildup Orbs + Active Status Icons!
    const activeIds = new Set<string>();
    for (const enemy of this.world.enemies) {
      if (enemy.aiState === 'dead') continue;
      const isHovered = enemy.id === hoveredEnemyId;
      const isElite = enemy.rarity !== 'normal';
      const orbs = isElite ? getActiveBuildupOrbs(enemy.ailments) : [];
      const badges = getActiveAilmentBadges(enemy.ailments);
      const shouldShow =
        isElite ||
        badges.length > 0 ||
        hud.overheadEnemyBars === 'always' ||
        (hud.overheadEnemyBars === 'damaged' && (enemy.hp < enemy.maxHp || isHovered)) ||
        (hud.overheadEnemyBars === 'hover' && isHovered);

      if (!shouldShow) continue;

      const baseBarY = enemy.kind === 'skeleton_archer' ? 1.88 : 1.52;
      const barY = baseBarY * enemy.scale;
      const proj = projectFn(enemy.x, barY, enemy.z);
      if (!proj.visible) continue;

      activeIds.add(enemy.id);
      let rec = this.enemyOverheadEls.get(enemy.id);
      if (!rec) {
        const el = document.createElement('div');
        el.className = `enemy-overhead-bar rarity-${enemy.rarity}`;
        el.innerHTML = `
          <div class="enemy-buildup-orbs"></div>
          <div class="enemy-overhead-name"></div>
          <div class="enemy-overhead-track"><div class="enemy-overhead-fill"></div></div>
          <div class="enemy-status-icons"></div>
        `;
        this.enemyBarsLayerEl.appendChild(el);
        rec = {
          el,
          buildupEl: el.children[0] as HTMLElement,
          nameEl: el.children[1] as HTMLElement,
          fillEl: (el.children[2] as HTMLElement).firstElementChild as HTMLElement,
          statusEl: el.children[3] as HTMLElement,
          lastName: '',
          lastPct: '',
          lastHovered: false,
          lastBuildupKey: '',
          lastStatusKey: '',
          lastRarity: enemy.rarity,
        };
        this.enemyOverheadEls.set(enemy.id, rec);
      }

      rec.el.style.transform = `translate3d(${Math.round(proj.x)}px, ${Math.round(proj.y)}px, 0) translate(-50%, -100%)`;

      if (rec.lastHovered !== isHovered) {
        rec.lastHovered = isHovered;
        rec.el.classList.toggle('hovered', isHovered);
      }
      const nextName = isHovered || isElite ? `${enemy.name} (${enemy.level})` : '';
      if (rec.lastName !== nextName) {
        rec.lastName = nextName;
        rec.nameEl.textContent = nextName;
      }
      const nextPct = `${Math.max(0, Math.min(100, (enemy.hp / Math.max(1, enemy.maxHp)) * 100)).toFixed(1)}%`;
      if (rec.lastPct !== nextPct) {
        rec.lastPct = nextPct;
        rec.fillEl.style.width = nextPct;
      }

      // Circular Filling Buildup Orbs directly above Elite & Boss enemies!
      const bKey = orbs.map((o) => `${o.type}:${Math.round(o.pct)}`).join(',');
      if (rec.lastBuildupKey !== bKey) {
        rec.lastBuildupKey = bKey;
        rec.buildupEl.innerHTML = this.renderBuildupOrbsHtml(orbs);
      }

      // Active Status Icons + Countdown Timers underneath HP bar
      const sKey = badges.map((b) => `${b.type}:${b.stacks}:${b.remainingSec.toFixed(1)}`).join(',');
      if (rec.lastStatusKey !== sKey) {
        rec.lastStatusKey = sKey;
        rec.statusEl.innerHTML = this.renderAilmentBadgesHtml(badges);
      }
    }

    for (const [id, rec] of this.enemyOverheadEls.entries()) {
      if (!activeIds.has(id)) {
        rec.el.remove();
        this.enemyOverheadEls.delete(id);
      }
    }
  }

  private bindStateEvents(): void {
    this.stateMachine.onStateChange(() => this.syncVisibility());
    this.stateMachine.onSettingsToggle(() => this.syncVisibility());
  }

  public syncVisibility(): void {
    const state = this.stateMachine.getState();
    const settingsOpen = this.stateMachine.isSettingsOpen();
    const openSt = this.world.getActiveOpenStation();

    this.mainMenuEl.classList.toggle('hidden', state !== 'MAIN_MENU');
    this.classSelectEl.classList.toggle('hidden', state !== 'CLASS_SELECT');
    this.storyModalEl.classList.toggle('hidden', state !== 'STORY_PREVIEW');
    this.codexModalEl.classList.toggle('hidden', !this.codexModalOpen);
    this.polygonHudEl.classList.toggle('hidden', state !== 'TEST_POLYGON' && state !== 'PAUSED');
    this.pauseModalEl.classList.toggle(
      'hidden',
      state !== 'PAUSED' || settingsOpen || this.codexModalOpen
    );
    this.settingsModalEl.classList.toggle('hidden', !settingsOpen);

    const isAct1 = this.world.worldMode === 'act1_prologue';
    this.q('#btn-hud-inspector').classList.toggle('hidden', isAct1);
    this.q('#btn-skill-inspect').classList.toggle('hidden', isAct1);
    this.q('#btn-passive-grant').classList.toggle('hidden', isAct1);
    this.q('#btn-active-grant').classList.toggle('hidden', isAct1);
    this.q('#btn-support-grant').classList.toggle('hidden', isAct1);

    this.hubNpcDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || this.world.activeHubNpc === null
    );
    this.tabMapOverlayEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || !this.tabMapHeld
    );

    this.statsDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || !this.statsOpen
    );
    this.chestDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || openSt !== 'chest'
    );
    this.craftDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || openSt !== 'craft'
    );
    this.generatorDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || openSt !== 'generator'
    );
    this.mirrorDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || openSt !== 'mirror'
    );
    this.summonDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || openSt !== 'summon'
    );
    if (openSt === 'summon') {
      const alive = this.world.enemies.filter((e) => e.aiState !== 'dead').length;
      this.summonCountEl.textContent = `На арене: ${alive}`;
    }
    this.inspectorEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' ||
        !this.stateMachine.isPolygonInspectorOpen() ||
        openSt !== null ||
        this.statsOpen
    );
    this.inventoryDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || !this.inventoryOpen
    );
    this.debugOverlayEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || !this.stateMachine.isDebugOverlayOpen()
    );

    // 4 Dedicated Build Windows ([P] Passives, [K] Active Gems, Support Gems, [G] Sockets)
    this.passiveTreeWinEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || this.activeBuildWindow !== 'passives'
    );
    this.activeTreeWinEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || this.activeBuildWindow !== 'active_tree'
    );
    this.supportGemsWinEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || this.activeBuildWindow !== 'support_gems'
    );
    this.skillSocketsWinEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || this.activeBuildWindow !== 'sockets'
    );
  }

  private refreshSettingsControls(): void {
    const d = this.settings.display;
    const h = this.settings.hud;
    const a = this.settings.audio;

    this.settingsModalEl.querySelectorAll<HTMLButtonElement>('[data-visual-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.visualPreset === d.visualPreset);
    });
    this.q('#set-visual-preset-desc').textContent =
      d.visualPreset === 'custom'
        ? 'Свои настройки: любой ползунок автоматически сохраняется в этот профиль.'
        : VISUAL_PRESETS[d.visualPreset].description;

    this.q<HTMLInputElement>('#set-fullscreen').checked = d.fullscreen;
    this.q<HTMLSelectElement>('#set-lighting-preset').value = d.lightingPreset;
    this.q<HTMLSelectElement>('#set-shadows').value = d.shadows;
    this.q<HTMLInputElement>('#set-pixel').value = String(d.pixelStep);
    this.q('#set-pixel-val').textContent = `${d.pixelStep.toFixed(2)}x`;
    this.q<HTMLInputElement>('#set-bloom').value = String(d.bloomIntensity);
    this.q('#set-bloom-val').textContent = `${Math.round(d.bloomIntensity * 100)}%`;
    this.q<HTMLInputElement>('#set-dither').value = String(d.retroDither);
    this.q('#set-dither-val').textContent = `${Math.round(d.retroDither * 100)}%`;
    this.q<HTMLInputElement>('#set-fog').value = String(d.fogDensity);
    this.q('#set-fog-val').textContent = `${Math.round(d.fogDensity * 100)}%`;
    this.q<HTMLInputElement>('#set-torch').value = String(d.torchIntensity);
    this.q('#set-torch-val').textContent = `${Math.round(d.torchIntensity * 100)}%`;

    this.q<HTMLInputElement>('#set-hud-scale').value = String(h.hudScale);
    this.q('#set-hud-scale-val').textContent = `${Math.round(h.hudScale * 100)}%`;
    this.q<HTMLInputElement>('#set-hud-top-enemy-bar').checked = h.topEnemyBar;
    this.q<HTMLSelectElement>('#set-hud-overhead-mode').value = h.overheadEnemyBars;
    this.q<HTMLInputElement>('#set-hud-hover-hl').checked = h.enemyHoverHighlight;
    this.q<HTMLInputElement>('#set-hud-dmg-nums').checked = h.showDamageNumbers;
    this.q<HTMLInputElement>('#set-hud-foot-arcs').checked = h.showFootArcs;
    this.q<HTMLInputElement>('#set-hud-controls-hint').checked = h.showControlsHint;
    this.zoneSubEl?.classList.toggle('hidden', !h.showControlsHint);

    this.q<HTMLInputElement>('#set-mute').checked = a.muted;
    this.q<HTMLInputElement>('#set-master').value = String(a.masterVolume);
    this.q('#set-master-val').textContent = `${Math.round(a.masterVolume * 100)}%`;
    this.q<HTMLInputElement>('#set-sfx').value = String(a.sfxVolume);
    this.q('#set-sfx-val').textContent = `${Math.round(a.sfxVolume * 100)}%`;

    const kb = this.settings.keybinds;
    this.settingsModalEl.querySelectorAll<HTMLButtonElement>('[data-keybind-action]').forEach((btn) => {
      const act = btn.dataset.keybindAction as KeybindActionId;
      const isListening = this.listeningKeybindAction === act;
      btn.classList.toggle('listening', isListening);
      btn.textContent = isListening ? 'Нажмите...' : formatKeyCodeLabel(kb[act]);
    });

    if (this.zoneSubEl) {
      const moveTxt = `${formatKeyCodeLabel(kb.moveUp)}${formatKeyCodeLabel(kb.moveLeft)}${formatKeyCodeLabel(kb.moveDown)}${formatKeyCodeLabel(kb.moveRight)}`;
      this.zoneSubEl.textContent = `${moveTxt}: Бег • ${formatKeyCodeLabel(kb.dodge)}: Перекат • ${formatKeyCodeLabel(kb.standStill)}: С места • ${formatKeyCodeLabel(kb.map)}: Карта • ${formatKeyCodeLabel(kb.interact)}: Действие • ${formatKeyCodeLabel(kb.stats)}: Статы • ${formatKeyCodeLabel(kb.passives)}: Пассивки • ${formatKeyCodeLabel(kb.skills)}: Скиллы • ${formatKeyCodeLabel(kb.inventory)}: Рюкзак`;
    }
  }

  private refreshInspectorState(): void {
    const d = this.settings.display;
    const h = this.settings.hud;
    const g = this.settings.gameplay;

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === d.lightingPreset);
    });

    this.q<HTMLInputElement>('#insp-fog').value = String(d.fogDensity);
    this.q('#insp-fog-val').textContent = `${Math.round(d.fogDensity * 100)}%`;
    this.q<HTMLInputElement>('#insp-torch').value = String(d.torchIntensity);
    this.q('#insp-torch-val').textContent = `${Math.round(d.torchIntensity * 100)}%`;
    this.q<HTMLInputElement>('#insp-pixel').value = String(d.pixelStep);
    this.q('#insp-pixel-val').textContent = `${d.pixelStep.toFixed(2)}x`;
    this.q<HTMLInputElement>('#insp-dither').value = String(d.retroDither);
    this.q('#insp-dither-val').textContent = `${Math.round(d.retroDither * 100)}%`;
    this.q<HTMLInputElement>('#insp-hud-scale').value = String(h.hudScale);
    this.q('#insp-hud-scale-val').textContent = `${Math.round(h.hudScale * 100)}%`;
    this.q<HTMLInputElement>('#insp-azimuth').value = String(g.cameraAzimuthDeg);
    this.q('#insp-azimuth-val').textContent = `${Math.round(g.cameraAzimuthDeg)}°`;
    this.q<HTMLInputElement>('#chk-summon-aggro').checked = this.world.enemiesAggressive;
  }

  public updateDiagnostics(fps: number): void {
    if (!this.stateMachine.isDebugOverlayOpen()) return;
    const p = this.world.player;
    const sheet = this.world.inventory.computeManualSheet();
    this.debugStatsEl.innerHTML =
      `<strong>v${CURRENT_GAME_VERSION}</strong> | <strong>Lvl ${sheet.level} (${p.appearanceId})</strong> | <strong>FPS:</strong> ${Math.round(fps)} | <strong>Stamina:</strong> ${Math.round(p.stamina)}/${p.maxStamina}<br/>` +
      `<strong>Armor DR:</strong> ${sheet.physDamageReductionPct.toFixed(1)}% | <strong>Evade:</strong> ${sheet.estimatedEvadeChancePct.toFixed(1)}% | <strong>Bag:</strong> ${this.world.inventory.getBagPlacements().length}`;

    const recent = this.logger.getTechnicalLogs().slice(-5);
    this.debugLogsEl.innerHTML = recent
      .map((e) => `[${e.level}] ${e.category}:${e.eventId} — ${e.message}`)
      .join('<br/>');
  }

  // =========================================================================
  // 3D CLASS SELECTION OVERLAY, [TAB] MAP, MONOLOGUES & VILLAGE HUB NPCS
  // =========================================================================

  private buildClassSelectOverlayDom(): void {
    this.classSelectPedestalsEl.innerHTML = '';
    for (let i = 0; i < 6; i++) {
      const card = document.createElement('div');
      card.className = `pedestal-hit-card ${i === 0 ? 'active-hero selected' : 'locked-hero'}`;
      card.dataset.classSlot = String(i);
      card.innerHTML = `<span class="pedestal-slot-tag">${
        i === 0 ? 'Лёва Младший • Монах' : 'В разработке'
      }</span>`;
      card.addEventListener('pointerenter', () => {
        this.setHoveredClassSlot(i);
      });
      card.addEventListener('click', () => {
        if (i === 0) {
          this.selectedClassSlot = 0;
          this.callbacks.onUiSound(true);
          this.renderClassSelectInfoCard();
        } else {
          this.callbacks.onUiSound(false);
        }
      });
      card.addEventListener('dblclick', () => {
        if (i === 0) {
          this.callbacks.onUiSound(true);
          this.callbacks.onStartPrologueHero?.('leva_junior');
        }
      });
      this.classSelectPedestalsEl.appendChild(card);
    }
    this.renderClassSelectInfoCard();
  }

  public setHoveredClassSlot(slotIndex: number): void {
    const next = slotIndex >= 0 ? slotIndex : this.selectedClassSlot;
    if (this.hoveredClassSlot === next) return;
    this.hoveredClassSlot = next;
    this.classSelectPedestalsEl
      .querySelectorAll<HTMLElement>('.pedestal-hit-card')
      .forEach((el, idx) => {
        el.classList.toggle('selected', idx === this.selectedClassSlot || idx === next);
      });
    this.renderClassSelectInfoCard();
  }

  public getHoveredClassSlot(): number {
    return this.hoveredClassSlot;
  }

  private renderClassSelectInfoCard(): void {
    const slot = this.hoveredClassSlot >= 0 ? this.hoveredClassSlot : 0;
    const key = `${slot}|${this.selectedClassSlot}`;
    if (this.lastRenderedClassSlotKey === key) return;
    this.lastRenderedClassSlotKey = key;

    if (slot === 0) {
      this.classSelectInfoEl.innerHTML = `
        <div class="class-info-top">
          <span class="class-info-name">Лёва Младший</span>
          <span class="class-info-role">Монах &bull; Ловкость / Интеллект</span>
        </div>
        <div class="class-info-desc">
          Невозмутимый и слегка наивный парень с сервера, выброшенный пространственным разломом в ночной лес. Быстрые серии ударов, перекаты и энергия Ци.
        </div>
        <div class="class-info-stats">
          <span class="class-stat-chip" style="color:#fca5a5;">Сила: 6</span>
          <span class="class-stat-chip" style="color:#86efac;">Ловкость: 14</span>
          <span class="class-stat-chip" style="color:#93c5fd;">Интеллект: 10 (ЭЩ 10)</span>
          <span class="class-stat-chip" style="color:#fde68a;">Уровень 1 &bull; Чистый старт</span>
        </div>
        <div class="class-select-actions">
          <button id="btn-class-back" type="button" class="small-btn">Назад [Esc]</button>
          <button id="btn-class-start" type="button" class="gothic-btn polygon-highlight" style="width:auto;padding:10px 28px;">
            Начать игру
          </button>
        </div>
      `;
      this.classSelectInfoEl.querySelector('#btn-class-start')?.addEventListener('click', () => {
        this.callbacks.onUiSound(true);
        this.callbacks.onStartPrologueHero?.('leva_junior');
      });
    } else {
      this.classSelectInfoEl.innerHTML = `
        <div class="class-info-top">
          <span class="class-info-name" style="color:#94a3b8;">Неизвестный силуэт #${slot + 1}</span>
          <span class="class-info-role" style="color:#64748b;">В разработке</span>
        </div>
        <div class="class-info-desc">
          Этот герой ещё скрыт за пеленой Разлома и появится в следующих главах. Выберите Лёву Младшего на первом пьедестале.
        </div>
        <div class="class-select-actions">
          <button id="btn-class-back" type="button" class="small-btn">Назад [Esc]</button>
          <button id="btn-class-focus-leva" type="button" class="small-btn primary">Выбрать Лёву Младшего</button>
        </div>
      `;
      this.classSelectInfoEl.querySelector('#btn-class-focus-leva')?.addEventListener('click', () => {
        this.callbacks.onUiSound();
        this.selectedClassSlot = 0;
        this.setHoveredClassSlot(0);
      });
    }

    this.classSelectInfoEl.querySelector('#btn-class-back')?.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.transitionTo('MAIN_MENU');
    });
  }

  public updateClassSelectProjections(
    projectPedestalFn: (slotIdx: number) => ScreenProjection
  ): void {
    if (this.stateMachine.getState() !== 'CLASS_SELECT') return;
    const cards = this.classSelectPedestalsEl.querySelectorAll<HTMLElement>('.pedestal-hit-card');
    cards.forEach((card, idx) => {
      const proj = projectPedestalFn(idx);
      card.style.left = `${Math.round(proj.x)}px`;
      card.style.top = `${Math.round(proj.y)}px`;
      card.classList.toggle('hidden', !proj.visible);
    });
  }

  public setTabMapHeld(held: boolean): void {
    if (this.tabMapHeld === held) return;
    this.tabMapHeld = held;
    this.syncVisibility();
  }

  public isTabMapHeld(): boolean {
    return this.tabMapHeld;
  }

  private renderTabOverlayMap(playerView: InterpolatedPlayerView): void {
    const canvas = this.tabMapCanvasEl;
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const px = playerView.position.x;
    const pz = playerView.position.z;
    const azRad = (this.settings.gameplay.cameraAzimuthDeg * Math.PI) / 180;
    const sinA = Math.sin(azRad);
    const cosA = Math.cos(azRad);
    const pxPerMeter = Math.min(w, h) / 118;
    const isoScaleY = 0.74;

    const toScreen = (wx: number, wz: number): { x: number; y: number } => {
      const dx = wx - px;
      const dz = wz - pz;
      return {
        x: cx + (dx * cosA - dz * sinA) * pxPerMeter,
        y: cy + (dx * sinA + dz * cosA) * pxPerMeter * isoScaleY,
      };
    };

    if (this.world.worldMode === 'act1_prologue' && this.world.act1Layout) {
      const fow = this.world.fogOfWar;
      const contours = this.world.act1Layout.mapContours;

      // 1. Subtle explored ground tint dots for Fog-of-War clarity
      const cellW = (fow.maxX - fow.minX) / fow.cols;
      const cellH = (fow.maxZ - fow.minZ) / fow.rows;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.055)';
      for (let r = 0; r < fow.rows; r += 2) {
        const wz = fow.minZ + (r + 0.5) * cellH;
        for (let c = 0; c < fow.cols; c += 2) {
          if (fow.cells[r * fow.cols + c] === 1) {
            const wx = fow.minX + (c + 0.5) * cellW;
            const s = toScreen(wx, wz);
            ctx.fillRect(s.x - 3, s.y - 2, 6, 4);
          }
        }
      }

      // 2. Vector Contour Polylines clipped by Fog of War (including River & Bridge!)
      for (const line of contours) {
        ctx.strokeStyle =
          line.kind === 'river'
            ? 'rgba(56, 189, 248, 0.55)'
            : line.kind === 'bridge'
              ? 'rgba(246, 173, 85, 0.92)'
              : line.kind === 'village_wall'
                ? 'rgba(251, 211, 141, 0.78)'
                : line.kind === 'road'
                  ? 'rgba(203, 213, 225, 0.62)'
                  : line.kind === 'ruins'
                    ? 'rgba(148, 163, 184, 0.68)'
                    : 'rgba(148, 163, 184, 0.5)';
        ctx.lineWidth =
          line.kind === 'river'
            ? 5.5
            : line.kind === 'bridge'
              ? 3.2
              : line.kind === 'village_wall'
                ? 2.4
                : line.kind === 'road'
                  ? 1.7
                  : 1.8;
        if (line.kind === 'road') ctx.setLineDash([5, 5]);
        else ctx.setLineDash([]);

        const pts = line.points;
        const totalSegs = line.closed ? pts.length : pts.length - 1;
        ctx.beginPath();
        let penDown = false;
        for (let i = 0; i < totalSegs; i++) {
          const a = pts[i]!;
          const b = pts[(i + 1) % pts.length]!;
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          if (
            fow.isExploredWorld(a.x, a.z) ||
            fow.isExploredWorld(b.x, b.z) ||
            fow.isExploredWorld(mx, mz)
          ) {
            const sa = toScreen(a.x, a.z);
            const sb = toScreen(b.x, b.z);
            if (!penDown) {
              ctx.moveTo(sa.x, sa.y);
              penDown = true;
            }
            ctx.lineTo(sb.x, sb.y);
          } else {
            penDown = false;
          }
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // 3. Explored Landmarks: Rift, Sword, Bridge, Ford, Boss Arena & Northern Hub Gate
      const drawBadge = (wx: number, wz: number, color: string, label: string, r = 4.5) => {
        if (!fow.isExploredWorld(wx, wz)) return;
        const s = toScreen(wx, wz);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 11px Georgia, serif';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
        ctx.textAlign = 'center';
        ctx.fillText(label, s.x, s.y - 8);
      };

      drawBadge(ACT1_RIFT_POS.x, ACT1_RIFT_POS.z, '#a78bfa', 'Разлом');
      if (!this.world.prologueSwordPickedUp) {
        drawBadge(ACT1_SWORD_POS.x, ACT1_SWORD_POS.z, '#fde68a', 'Меч');
      }
      drawBadge(ACT1_BRIDGE_CENTER.x, ACT1_BRIDGE_CENTER.z, '#f6ad55', 'Мост', 4.5);
      drawBadge(ACT1_FORD_CENTER.x, ACT1_FORD_CENTER.z, '#38bdf8', 'Брод', 4.0);
      drawBadge(ACT1_BOSS_ARENA_CENTER.x, ACT1_BOSS_ARENA_CENTER.z, '#fc8181', 'Волчья просека', 4.5);
      drawBadge(
        ACT1_VILLAGE_GATE_POS.x,
        ACT1_VILLAGE_GATE_POS.z,
        this.world.villageGateOpen ? '#68d391' : '#f97316',
        this.world.villageGateOpen ? 'Вход в Лагерь' : 'Врата лагеря',
        5.5
      );
    } else if (this.world.worldMode === 'village_hub' && this.world.villageHubLayout) {
      // Dedicated Independent Village Hub Contours (always fully revealed!)
      for (const line of this.world.villageHubLayout.mapContours) {
        ctx.strokeStyle =
          line.kind === 'village_wall'
            ? 'rgba(251, 211, 141, 0.82)'
            : 'rgba(203, 213, 225, 0.62)';
        ctx.lineWidth = line.kind === 'village_wall' ? 2.6 : 1.8;
        ctx.setLineDash(line.kind === 'road' ? [5, 5] : []);
        ctx.beginPath();
        for (let i = 0; i < line.points.length; i++) {
          const s = toScreen(line.points[i]!.x, line.points[i]!.z);
          if (i === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const drawHubBadge = (wx: number, wz: number, color: string, label: string, r = 5) => {
        const s = toScreen(wx, wz);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 11.5px Georgia, serif';
        ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
        ctx.textAlign = 'center';
        ctx.fillText(label, s.x, s.y - 9);
      };
      drawHubBadge(VILLAGE_HUB_WAYPOINT_POS.x, VILLAGE_HUB_WAYPOINT_POS.z, '#38bdf8', 'Обелиск', 5.5);
      drawHubBadge(VILLAGE_HUB_STASH_POS.x, VILLAGE_HUB_STASH_POS.z, '#fde68a', 'Сундук', 4.5);
      drawHubBadge(VILLAGE_HUB_EXIT_POS.x, VILLAGE_HUB_EXIT_POS.z, '#68d391', 'На Пепельный тракт', 5.5);
      for (const npc of ALL_HUB_NPCS) {
        drawHubBadge(npc.x, npc.z, npc.accentHex, npc.name, 5);
      }
    } else {
      // Sandbox Sanctuary ring contour
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const s = toScreen(Math.cos(a) * this.world.arenaRadius, Math.sin(a) * this.world.arenaRadius);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      }
      ctx.stroke();
    }

    // 4. Crisp Directional Hero Arrow at Center
    const fx = Math.sin(playerView.facingAngle);
    const fz = Math.cos(playerView.facingAngle);
    const dirX = fx * cosA - fz * sinA;
    const dirY = (fx * sinA + fz * cosA) * isoScaleY;
    const dirAng = Math.atan2(dirY, dirX);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(dirAng);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -5.5);
    ctx.lineTo(-3.2, 0);
    ctx.lineTo(-6, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private updateMonologueBannerDom(): void {
    const active = this.world.monologues.getActive();
    if (!active || this.world.activeHubNpc !== null) {
      if (this.lastMonologueKey !== '') {
        this.lastMonologueKey = '';
        this.monologueBannerEl.classList.add('hidden');
      }
      return;
    }
    const key = `${active.characterId}|${active.entry.triggerId}`;
    if (this.lastMonologueKey !== key) {
      this.lastMonologueKey = key;
      this.monologueSpeakerEl.textContent = `${active.entry.speakerName} • ${active.entry.speakerTitle}`;
      this.monologueTextEl.textContent = active.entry.text;
      this.monologueBannerEl.classList.remove('hidden');
    }
  }

  private updateQuestTrackerDom(): void {
    const isCampaign =
      this.world.worldMode === 'act1_prologue' || this.world.worldMode === 'village_hub';
    if (!isCampaign || this.world.acceptedQuests.size === 0) {
      if (this.lastQuestTrackerKey !== '') {
        this.lastQuestTrackerKey = '';
        this.questTrackerEl.classList.add('hidden');
      }
      return;
    }
    const accepted = Array.from(this.world.acceptedQuests);
    const completed = Array.from(this.world.completedQuests);
    const key = `${accepted.join(',')}|${completed.join(',')}`;
    if (this.lastQuestTrackerKey === key) return;
    this.lastQuestTrackerKey = key;

    const rows = accepted
      .map((qid) => {
        const q = STARTER_QUESTS[qid];
        const done = this.world.completedQuests.has(qid);
        return `<div class="quest-tracker-item${done ? ' done' : ''}">
          <strong>${done ? '✓' : '◆'} ${q.title}</strong><br/>
          <span style="font-size:11px;color:#94a3b8;">${q.objectiveSummary}</span>
        </div>`;
      })
      .join('');
    this.questTrackerEl.innerHTML = `<div class="quest-tracker-hdr">Задания лагеря</div>${rows}`;
    this.questTrackerEl.classList.remove('hidden');
  }

  public renderHubNpcDrawerDom(): void {
    const npcId = this.world.activeHubNpc;
    if (!npcId) {
      if (this.lastRenderedNpcKey !== '') {
        this.lastRenderedNpcKey = '';
        this.lastOpenedNpcId = null;
        this.vendorFeedbackMsg = '';
        this.lastGamblerReveal = null;
        this.syncVisibility();
      }
      return;
    }

    if (this.lastOpenedNpcId !== npcId) {
      this.hideTooltip();
      this.lastOpenedNpcId = npcId;
      this.vendorActiveTab = 0;
      this.vendorViewMode = 'shop';
      this.vendorSearchQuery = '';
      this.vendorFeedbackMsg = '';
      this.lastGamblerReveal = null;
    }

    if (!this.inventoryOpen) {
      this.inventoryOpen = true;
      this.syncVisibility();
      this.renderInventoryChestAndStats(true);
    } else if (this.hubNpcDrawerEl.classList.contains('hidden')) {
      this.syncVisibility();
    }

    const npc = HUB_NPC_DEFINITIONS[npcId];
    const quest = STARTER_QUESTS[npc.questId];
    const gold = this.world.inventory.getGold();
    const heroLvl = this.world.inventory.getLevel();
    const sheet = this.world.inventory.computeManualSheet();
    this.world.vendorShop.ensureStockForHeroLevel(heroLvl, this.world.seed);
    const stockLvl = this.world.vendorShop.getStockHeroLevel();
    const questAccepted = this.world.acceptedQuests.has(npc.questId);
    const questDone = this.world.completedQuests.has(npc.questId);
    const tabCount = this.world.vendorShop.getTabCount(npcId);
    if (this.vendorActiveTab >= tabCount) this.vendorActiveTab = 0;

    const gridSig =
      npc.shopMode === 'poe2_tabs' && (npcId === 'blacksmith' || npcId === 'herbalist')
        ? this.world.vendorShop
            .getTabGrid(npcId, this.vendorActiveTab)
            .getPlacements()
            .map((p) => p.item.instanceId)
            .join(',')
        : 'casino';

    const key = `${npcId}|${gold}|${heroLvl}|${stockLvl}|${this.vendorActiveTab}|${this.vendorViewMode}|${this.vendorSearchQuery}|${questAccepted ? 1 : 0}|${questDone ? 1 : 0}|${this.vendorFeedbackMsg}|${gridSig}`;
    if (this.lastRenderedNpcKey === key) return;
    this.lastRenderedNpcKey = key;

    const VENDOR_CELL_PX = 42;
    const isPoe2Grid = npc.shopMode === 'poe2_tabs' && (npcId === 'blacksmith' || npcId === 'herbalist');

    // Header + Mode Toggle (Trade / Quest)
    const headerHtml = `
      <div class="inv-header" style="margin-bottom:8px;">
        <div>
          <div class="inv-title" style="color:${npc.accentHex};">${npc.icon} ${npc.name}</div>
          <div style="font-size:11px;color:#94a3b8;">${npc.roleTitle} &bull; ${isPoe2Grid ? `Ассортимент Ур. ${stockLvl} (обновится на Ур. ${heroLvl + 1})` : `Ставки по Ур. ${heroLvl}`}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="inv-gold-pill">🪙 ${gold}</span>
          <button id="btn-close-npc" type="button" class="small-btn" style="padding:4px 9px;">✕</button>
        </div>
      </div>

      <div class="poe2-vendor-mode-bar">
        <button id="btn-vendor-mode-shop" type="button" class="poe2-mode-btn${this.vendorViewMode === 'shop' ? ' active' : ''}">
          ${isPoe2Grid ? 'Покупка и Продажа' : '🎲 Тайный Торг (Казино)'}
        </button>
        <button id="btn-vendor-mode-quest" type="button" class="poe2-mode-btn${this.vendorViewMode === 'quest' ? ' active' : ''}">
          📜 Задание${questDone ? ' ✓' : !questAccepted ? ' !' : ''}
        </button>
        <span style="margin-left:auto;font-size:10.5px;color:#94a3b8;">ПКМ в рюкзаке — продать</span>
      </div>
    `;

    let bodyHtml = '';
    if (this.vendorViewMode === 'quest') {
      bodyHtml = `
        <div class="npc-greeting-box" style="border-left-color:${npc.accentHex};">
          ${npc.greeting}
        </div>
        <div class="npc-quest-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <strong style="color:#86efac;font-size:14px;">📜 ${quest.title}</strong>
            <span style="font-size:12px;color:#fde68a;">Награда: 🪙 ${quest.rewardGold}</span>
          </div>
          <div style="font-size:12.5px;color:#cbd5e1;line-height:1.45;margin-bottom:10px;">
            ${quest.introDialogue}
          </div>
          ${
            questDone
              ? `<div style="font-size:12.5px;font-weight:700;color:#68d391;">✓ Задание выполнено</div>`
              : questAccepted
                ? `<div style="font-size:12.5px;color:#fbd38d;">В процессе: ${quest.objectiveSummary}</div>`
                : `<button id="btn-accept-npc-quest" type="button" class="small-btn primary">Принять задание</button>`
          }
        </div>
      `;
    } else if (isPoe2Grid) {
      const tabLabels = npc.tabLabels ?? ['1', '2', '3'];
      const tabsHtml = tabLabels
        .map(
          (lbl, idx) =>
            `<button type="button" data-vendor-tab="${idx}" class="poe2-vendor-tab${idx === this.vendorActiveTab ? ' active' : ''}">-${lbl}-</button>`
        )
        .join('');

      bodyHtml = `
        <div class="poe2-vendor-tabs-strip">${tabsHtml}</div>
        ${
          this.vendorFeedbackMsg
            ? `<div class="poe2-vendor-feedback">${this.vendorFeedbackMsg}</div>`
            : ''
        }
        <div
          id="poe2-vendor-grid"
          class="poe2-vendor-grid"
          style="width:${VendorShopSystem.GRID_COLS * VENDOR_CELL_PX}px;height:${VendorShopSystem.GRID_ROWS * VENDOR_CELL_PX}px;background-size:${VENDOR_CELL_PX}px ${VENDOR_CELL_PX}px;"
        ></div>
        <div class="poe2-vendor-search-row">
          <span style="color:#94a3b8;font-size:13px;">🔍</span>
          <input
            id="poe2-vendor-search"
            type="text"
            class="poe2-vendor-search-input"
            placeholder="Поиск по названию или свойству..."
            value="${this.vendorSearchQuery.replace(/"/g, '&quot;')}"
          />
          ${
            this.vendorSearchQuery
              ? `<button id="btn-vendor-clear-search" type="button" class="small-btn" style="padding:2px 7px;font-size:11px;">✕</button>`
              : ''
          }
        </div>
      `;
    } else {
      // Gambler Voron: Pure Casino UI (18 slot cards!)
      const revealHtml = this.lastGamblerReveal
        ? `<div class="gambler-reveal-banner rarity-${this.lastGamblerReveal.rarity}">
            ${this.lastGamblerReveal.jackpot ? '★ ДЖЕКПОТ! ' : 'Выпало: '}<strong>${this.lastGamblerReveal.name}</strong> (добавлено в рюкзак [I])
          </div>`
        : this.vendorFeedbackMsg
          ? `<div class="poe2-vendor-feedback">${this.vendorFeedbackMsg}</div>`
          : '';

      const cardsHtml = GAMBLER_CASINO_SLOTS.map((slot) => {
        const cost = computeGamblerSlotCost(slot, heroLvl);
        const canAfford = gold >= cost;
        return `
          <button
            type="button"
            data-gamble-slot="${slot.id}"
            class="gambler-slot-card${canAfford ? '' : ' unaffordable'}"
            ${canAfford ? '' : 'disabled'}
            title="Случайная вещь: Магическая / Редкая / Джекпот (+2 iLvl)"
          >
            <span class="gambler-card-q">?</span>
            <span class="gambler-card-ico">${slot.icon}</span>
            <span class="gambler-card-name">${slot.label}</span>
            <span class="gambler-card-price">🪙 ${cost}</span>
          </button>
        `;
      }).join('');

      bodyHtml = `
        <div class="npc-greeting-box" style="border-left-color:${npc.accentHex};margin-bottom:8px;">
          ${npc.greeting}
        </div>
        ${revealHtml}
        <div class="gambler-casino-grid">${cardsHtml}</div>
      `;
    }

    this.hubNpcContentEl.innerHTML = `${headerHtml}${bodyHtml}`;

    // Wire Header & Mode Buttons
    this.hubNpcContentEl.querySelector('#btn-close-npc')?.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.hideTooltip();
      this.world.closeHubNpcModal();
      this.syncVisibility();
    });

    this.hubNpcContentEl.querySelector('#btn-vendor-mode-shop')?.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.vendorViewMode = 'shop';
      this.lastRenderedNpcKey = '';
      this.renderHubNpcDrawerDom();
    });

    this.hubNpcContentEl.querySelector('#btn-vendor-mode-quest')?.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.vendorViewMode = 'quest';
      this.lastRenderedNpcKey = '';
      this.renderHubNpcDrawerDom();
    });

    this.hubNpcContentEl.querySelector('#btn-accept-npc-quest')?.addEventListener('click', () => {
      if (this.world.acceptStarterQuest(quest.id)) {
        this.callbacks.onUiSound(true);
        this.vendorFeedbackMsg = `Принято задание «${quest.title}»`;
        this.lastRenderedNpcKey = '';
        this.renderHubNpcDrawerDom();
        this.updateQuestTrackerDom();
        this.callbacks.onAutoSaveRequested?.();
      }
    });

    // Populate PoE 2 Spatial Vendor Grid DOM
    if (this.vendorViewMode === 'shop' && isPoe2Grid && (npcId === 'blacksmith' || npcId === 'herbalist')) {
      this.hubNpcContentEl
        .querySelectorAll<HTMLButtonElement>('[data-vendor-tab]')
        .forEach((btn) => {
          btn.addEventListener('click', () => {
            this.callbacks.onUiSound();
            this.vendorActiveTab = Number(btn.dataset.vendorTab) || 0;
            this.vendorFeedbackMsg = '';
            this.lastRenderedNpcKey = '';
            this.renderHubNpcDrawerDom();
          });
        });

      const searchInput = this.hubNpcContentEl.querySelector<HTMLInputElement>('#poe2-vendor-search');
      if (searchInput) {
        searchInput.addEventListener('input', () => {
          this.vendorSearchQuery = searchInput.value;
          const q = this.vendorSearchQuery.trim().toLowerCase();
          this.hubNpcContentEl
            .querySelectorAll<HTMLElement>('.poe2-vendor-item')
            .forEach((el) => {
              const hay = el.dataset.searchText ?? '';
              el.classList.toggle('search-match', q.length > 0 && hay.includes(q));
              el.classList.toggle('search-dimmed', q.length > 0 && !hay.includes(q));
            });
        });
      }
      this.hubNpcContentEl.querySelector('#btn-vendor-clear-search')?.addEventListener('click', () => {
        this.vendorSearchQuery = '';
        this.lastRenderedNpcKey = '';
        this.renderHubNpcDrawerDom();
      });

      const gridEl = this.hubNpcContentEl.querySelector<HTMLElement>('#poe2-vendor-grid');
      if (gridEl) {
        const grid = this.world.vendorShop.getTabGrid(npcId, this.vendorActiveTab);
        const q = this.vendorSearchQuery.trim().toLowerCase();
        for (const pl of grid.getPlacements()) {
          const item = pl.item;
          const d = item.def;
          const price = this.world.vendorShop.getItemPrice(item.instanceId);
          const meetsReq =
            (!d.reqStr || sheet.attributes.str >= d.reqStr) &&
            (!d.reqDex || sheet.attributes.dex >= d.reqDex) &&
            (!d.reqInt || sheet.attributes.int >= d.reqInt);
          const canAfford = gold >= price;

          const el = document.createElement('div');
          const searchHay = `${d.name} ${d.typeLine} ${d.affixes.map((a) => a.label).join(' ')}`.toLowerCase();
          const isMatch = q.length > 0 && searchHay.includes(q);
          const isDim = q.length > 0 && !isMatch;

          el.className = `poe2-vendor-item rarity-${d.rarity} ${meetsReq ? 'vendor-slot-usable' : 'vendor-slot-unmet'}${canAfford ? '' : ' unaffordable'}${isMatch ? ' search-match' : ''}${isDim ? ' search-dimmed' : ''}`;
          el.dataset.vendorItemId = item.instanceId;
          el.dataset.searchText = searchHay;
          el.style.left = `${pl.col * VENDOR_CELL_PX + 2}px`;
          el.style.top = `${pl.row * VENDOR_CELL_PX + 2}px`;
          el.style.width = `${d.gridWidth * VENDOR_CELL_PX - 4}px`;
          el.style.height = `${d.gridHeight * VENDOR_CELL_PX - 4}px`;
          el.innerHTML = `
            <span class="vendor-item-glyph">${d.iconGlyph}</span>
            <span class="vendor-item-price">🪙${price}</span>
          `;

          this.attachTooltipHandlers(
            el,
            item,
            `🪙 Цена: ${price} золота • ЛКМ — купить${meetsReq ? '' : ' (не хватает статов)'}`
          );

          el.addEventListener('click', (ev) => {
            ev.preventDefault();
            const res = this.world.buyVendorGridItem(npcId, this.vendorActiveTab, item.instanceId);
            this.vendorFeedbackMsg = res.message;
            if (res.ok) {
              this.hideTooltip();
              this.callbacks.onEquipAudio(d.audioMaterial, true);
              this.callbacks.onVendorPurchased?.();
              this.renderInventoryChestAndStats(true);
            } else {
              this.callbacks.onUiSound(false);
            }
            this.lastRenderedNpcKey = '';
            this.renderHubNpcDrawerDom();
          });

          gridEl.appendChild(el);
        }
      }
    }

    // Wire Gambler Casino Buttons
    if (this.vendorViewMode === 'shop' && !isPoe2Grid) {
      this.hubNpcContentEl
        .querySelectorAll<HTMLButtonElement>('[data-gamble-slot]')
        .forEach((btn) => {
          btn.addEventListener('click', () => {
            const slotId = btn.dataset.gambleSlot!;
            const res = this.world.buyGamblerCasinoSlot(slotId);
            this.vendorFeedbackMsg = res.message;
            if (res.ok && res.item) {
              this.lastGamblerReveal = {
                name: res.item.def.name,
                rarity: res.item.def.rarity,
                jackpot: Boolean(res.jackpot),
              };
              this.callbacks.onEquipAudio('jewelry', true);
              this.callbacks.onVendorPurchased?.();
              this.renderInventoryChestAndStats(true);
              this.updateQuestTrackerDom();
            } else {
              this.lastGamblerReveal = null;
              this.callbacks.onUiSound(false);
            }
            this.lastRenderedNpcKey = '';
            this.renderHubNpcDrawerDom();
          });
        });
    }
  }

  private updateAct1WorldLabels(
    playerView: InterpolatedPlayerView,
    projectFn: (wx: number, wy: number, wz: number) => ScreenProjection
  ): void {
    const px = playerView.position.x;
    const pz = playerView.position.z;

    const specs: Array<{
      id: string;
      x: number;
      y: number;
      z: number;
      text: string;
      onClick: () => void;
      hide: boolean;
    }> =
      this.world.worldMode === 'village_hub'
        ? [
            {
              id: 'hub_waypoint',
              x: VILLAGE_HUB_WAYPOINT_POS.x,
              y: 3.55,
              z: VILLAGE_HUB_WAYPOINT_POS.z,
              text: this.world.waypointActivated
                ? '🔷 Обелиск странствий ✓'
                : '🔷 Обелиск странствий [F]',
              onClick: () => this.callbacks.onWaypointClicked?.(),
              hide: Math.hypot(VILLAGE_HUB_WAYPOINT_POS.x - px, VILLAGE_HUB_WAYPOINT_POS.z - pz) > 26,
            },
            {
              id: 'hub_stash',
              x: VILLAGE_HUB_STASH_POS.x,
              y: 1.35,
              z: VILLAGE_HUB_STASH_POS.z,
              text:
                this.world.chest.grid.getPlacements().length > 0
                  ? `📦 Сундук (${this.world.chest.grid.getPlacements().length}) [F]`
                  : '📦 Сундук [F]',
              onClick: () => this.callbacks.onHubStashClicked?.(),
              hide:
                this.world.chest.isOpen ||
                Math.hypot(VILLAGE_HUB_STASH_POS.x - px, VILLAGE_HUB_STASH_POS.z - pz) > 22,
            },
            {
              id: 'hub_exit_act1',
              x: VILLAGE_HUB_EXIT_POS.x,
              y: 2.8,
              z: VILLAGE_HUB_EXIT_POS.z,
              text: '🚪 На Пепельный тракт [F]',
              onClick: () => this.callbacks.onPortalTransitionClicked?.('act1_prologue'),
              hide: Math.hypot(VILLAGE_HUB_EXIT_POS.x - px, VILLAGE_HUB_EXIT_POS.z - pz) > 26,
            },
            ...ALL_HUB_NPCS.map((npc) => ({
              id: `npc_${npc.id}`,
              x: npc.x,
              y: 2.35,
              z: npc.z,
              text: `${npc.icon} ${npc.name} [F]`,
              onClick: () => this.callbacks.onHubNpcClicked?.(npc.id),
              hide:
                this.world.activeHubNpc === npc.id ||
                Math.hypot(npc.x - px, npc.z - pz) > 26,
            })),
          ]
        : [
            {
              id: 'act1_enter_hub',
              x: ACT1_HUB_PORTAL_POS.x,
              y: 2.8,
              z: ACT1_HUB_PORTAL_POS.z,
              text: '🚪 Войти в Лагерь у частокола [F]',
              onClick: () => this.callbacks.onPortalTransitionClicked?.('village_hub'),
              hide:
                !this.world.villageGateOpen ||
                Math.hypot(ACT1_HUB_PORTAL_POS.x - px, ACT1_HUB_PORTAL_POS.z - pz) > 24,
            },
          ];

    const validIds = new Set(specs.filter((s) => !s.hide).map((s) => s.id));
    this.worldLabelsEl.querySelectorAll<HTMLElement>('[data-act1-label]').forEach((el) => {
      if (!validIds.has(el.dataset.act1Label ?? '')) {
        el.remove();
      }
    });

    for (const sp of specs) {
      if (sp.hide) continue;
      let el = this.worldLabelsEl.querySelector<HTMLElement>(`[data-act1-label="${sp.id}"]`);
      if (!el) {
        el = document.createElement('div');
        el.dataset.act1Label = sp.id;
        el.className = 'loot-label';
        this.worldLabelsEl.appendChild(el);
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          sp.onClick();
        });
      }
      el.textContent = sp.text;
      const proj = projectFn(sp.x, sp.y, sp.z);
      el.style.left = `${proj.x}px`;
      el.style.top = `${proj.y}px`;
      el.classList.toggle('hidden', !proj.visible);
    }
  }
}
