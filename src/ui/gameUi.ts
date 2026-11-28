import {
  ALL_DAMAGE_TYPES,
  ALL_RESISTANCE_TYPES,
  BaseAttributes,
  DAMAGE_TYPE_META,
} from '../core/combat/arpgManualStats';
import {
  GameSettings,
  LightingPresetId,
  ShadowQuality,
  createDefaultSettings,
} from '../core/config/settings';
import {
  CRAFTING_STONES,
  CraftingStoneId,
  GENERATOR_SLOT_PRESETS,
} from '../core/crafting/craftingAndGenerator';
import { ItemInstance, SpatialItemGrid } from '../core/inventory/inventorySystem';
import {
  EquipmentSlotId,
  ItemAudioMaterial,
  ItemRarity,
} from '../core/items/itemDefinitions';
import { DiagnosticLogger } from '../core/logging/logger';
import { clamp } from '../core/math/vec2';
import { AppStateMachine } from '../core/state/appStateMachine';
import {
  CHARACTER_APPEARANCES,
  CharacterAppearanceId,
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

export interface UiCallbacks {
  onSettingsUpdated: (next: GameSettings) => void;
  onResetPlayer: () => void;
  onRegenerateSeed: (newSeed: number) => void;
  onQuitGame: () => void;
  onUiSound: (heavy?: boolean) => void;
  onEquipAudio: (material: ItemAudioMaterial, equipping: boolean) => void;
  onStationLabelClicked: (kind: InteractiveStationKind) => void;
  onStationClosedByUi: () => void;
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

const CELL_PX = 48;

/**
 * 10 Canonical Combat Slots + 1 Cosmetic Cloak Slot scaled across the 576px x 368px PoE 2 Stage.
 */
const PAPERDOLL_SLOTS: readonly PaperdollSlotSpec[] = [
  { slot: 'mainHand', label: 'Осн. оружие', left: 36, top: 48, width: 96, height: 148 },
  { slot: 'gloves', label: 'Перчатки', left: 36, top: 212, width: 96, height: 96 },
  { slot: 'ring1', label: 'Кольцо 1', left: 154, top: 244, width: 62, height: 62 },

  { slot: 'helm', label: 'Шлем', left: 234, top: 14, width: 108, height: 92 },
  { slot: 'chest', label: 'Нагрудник', left: 234, top: 116, width: 108, height: 142 },
  { slot: 'belt', label: 'Пояс', left: 234, top: 268, width: 108, height: 52 },

  { slot: 'amulet', label: 'Амулет', left: 360, top: 62, width: 62, height: 62 },
  { slot: 'ring2', label: 'Кольцо 2', left: 360, top: 244, width: 62, height: 62 },

  { slot: 'offHand', label: 'Втор. / Щит', left: 444, top: 48, width: 96, height: 148 },
  { slot: 'boots', label: 'Сапоги', left: 444, top: 212, width: 96, height: 96 },

  {
    slot: 'cosmeticCloak',
    label: 'Накидка',
    left: 360,
    top: 138,
    width: 62,
    height: 88,
    cosmetic: true,
  },
];

export class GameUiController {
  private readonly root: HTMLElement;
  private settings: GameSettings;
  private inventoryOpen = false;
  private statsOpen = false;
  private codexModalOpen = false;
  private altInspectHeld = false;
  private hoveredTooltipItem: { item: ItemInstance; hint: string; x: number; y: number } | null =
    null;

  // Test Item Generator state
  private genSelectedIlvl: number | 'hero' = 'hero';
  private genSelectedRarity: ItemRarity = 'normal';
  private genSendToCraftSlot = false;
  private lastCraftFeedback =
    'Бесконечный запас (∞) всех 6 камней Мануала активен. Перетащите предмет в гнездо или нажмите ПКМ по вещи в рюкзаке.';

  private lastRenderedInvVersion = -1;
  private lastOpenStation: InteractiveStationKind | null = null;

  private mainMenuEl!: HTMLElement;
  private storyModalEl!: HTMLElement;
  private codexModalEl!: HTMLElement;
  private codexTabViewEl!: HTMLElement;
  private changelogTabViewEl!: HTMLElement;
  private codexDetailBoxEl!: HTMLElement;
  private pauseModalEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private polygonHudEl!: HTMLElement;
  private inspectorEl!: HTMLElement;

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

  private inventoryDrawerEl!: HTMLElement;
  private paperdollStageEl!: HTMLElement;
  private bagGridEl!: HTMLElement;
  private tooltipEl!: HTMLElement;
  private heldGhostEl!: HTMLElement;
  private worldLabelsEl!: HTMLElement;
  private debugOverlayEl!: HTMLElement;
  private debugStatsEl!: HTMLElement;
  private debugLogsEl!: HTMLElement;

  // PoE 2 Split Corner HUD + Bottom-Center Level Plaque refs
  private hpOrbEl!: HTMLElement;
  private hpOrbFillEl!: HTMLElement;
  private hpReadoutEl!: HTMLElement;
  private mpOrbFillEl!: HTMLElement;
  private mpReadoutEl!: HTMLElement;
  private staminaFillEl!: HTMLElement;
  private xpFillEl!: HTMLElement;
  private levelPlaqueEl!: HTMLElement;
  private lmbSlotGlyphEl!: HTMLElement;
  private dodgePipsContainerEl!: HTMLElement;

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
    this.buildDom();
    this.bindGlobalPointerDrag();
    this.bindStateEvents();
    this.syncVisibility();
  }

  public isInventoryOpen(): boolean {
    return this.inventoryOpen;
  }

  public isStatsOpen(): boolean {
    return this.statsOpen;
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
    this.refreshSettingsControls();
    this.refreshInspectorState();
  }

  public spawnFloatingDamage(
    worldX: number,
    worldZ: number,
    damage: number,
    isCrit: boolean,
    colorHex: string
  ): void {
    const el = document.createElement('div');
    el.className = `damage-floater${isCrit ? ' crit' : ''}`;
    el.style.color = isCrit ? '#ffe066' : colorHex;
    el.textContent = isCrit ? `${damage}!` : String(damage);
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
          <button id="btn-menu-play" class="gothic-btn">Играть</button>
          <button id="btn-menu-polygon" class="gothic-btn polygon-highlight">
            Тест-полигон <span class="btn-badge">DEV LAB</span>
          </button>
          <button id="btn-menu-settings" class="gothic-btn">Настройки</button>
          <button id="btn-menu-codex" class="gothic-btn">
            О версии и Обновления <span class="btn-badge">v${CURRENT_GAME_VERSION}</span>
          </button>
          <button id="btn-menu-quit" class="gothic-btn danger">Выход</button>
        </nav>

        <div class="menu-footer">
          Версия ${CURRENT_GAME_VERSION} &bull; Мануал Боевой Системы + Крафт (∞) + Лёва младший
        </div>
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
            Сюжетная кампания опирается на интегрированный Мануал боевой системы версии ${CURRENT_GAME_VERSION}.
          </p>
          <div class="panel-actions">
            <button id="btn-story-back" class="small-btn">Назад в меню</button>
            <button id="btn-story-go-polygon" class="small-btn primary">Открыть Тест-полигон</button>
          </div>
        </div>
      </section>

      <!-- TEST POLYGON HUD & OVERLAYS -->
      <section id="hud-polygon" class="polygon-hud hidden">
        <div id="world-labels" class="world-labels-layer"></div>

        <div class="hud-top-bar">
          <div class="zone-plaque">
            <div class="zone-name">Святилище Руин &bull; v${CURRENT_GAME_VERSION}</div>
            <div class="zone-sub">
              WASD: Бег &bull; Shift: Спринт &bull; Space: Перекат &bull; F: Стол/Зеркало &bull; C: Статы &bull; I: Инвентарь &bull; Alt: Тиры
            </div>
          </div>
          <div class="hud-quick-buttons">
            <button id="btn-hud-stats" class="small-btn primary">Статы [C]</button>
            <button id="btn-hud-inspector" class="small-btn">Визуал [Tab]</button>
            <button id="btn-hud-debug" class="small-btn">Лог [F3]</button>
          </div>
        </div>

        <!-- VISUAL LAB DRAWER -->
        <aside id="polygon-inspector" class="inspector-drawer hidden">
          <div class="panel-title" style="font-size: 16px;">Лаборатория Визуала</div>

          <div class="settings-section-title">Атмосфера и Свет</div>
          <div class="segmented-group">
            <button data-preset="valheim_mist" class="seg-btn">Туман Valheim</button>
            <button data-preset="diablo_catacombs" class="seg-btn">Мрак Diablo II</button>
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
            <label>Дизеринг D2</label>
            <div class="setting-control">
              <input id="insp-dither" type="range" min="0" max="1" step="0.05" />
              <span id="insp-dither-val" class="setting-val"></span>
            </div>
          </div>

          <div class="settings-section-title">Проверка Эмоций и Экипировки</div>
          <div style="display: flex; gap: 6px; margin-bottom: 6px;">
            <button id="btn-fidget-butt" class="small-btn" style="flex: 1; font-size: 11px;">Почесаться</button>
            <button id="btn-fidget-hand" class="small-btn" style="flex: 1; font-size: 11px;">Осмотреть руку</button>
          </div>
          <button id="btn-quick-equip-all" class="small-btn primary" style="width: 100%; margin-bottom: 6px;">
            Надеть тестовый сет (без дюпа)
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
            <span>Пустое хранилище (8 &times; 6)</span>
            <span>Перетащите / ПКМ</span>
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
                <div class="stat-card-header" style="margin-bottom:2px;border:none;padding:0;">Прокачка Уровня Героя (Раздел 1 Мануала)</div>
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
            <span class="inv-title">🎲 Генератор и Топка Шмоток [ТЕСТ]</span>
            <div style="display:flex;gap:6px;">
              <button id="btn-switch-to-craft" class="small-btn primary" style="padding: 4px 10px;">⚒ К Столу Крафта</button>
              <button id="btn-gen-close" class="small-btn" style="padding: 4px 10px;">✕</button>
            </div>
          </div>

          <div class="stat-card-block" style="margin-bottom: 10px;">
            <div class="stat-card-header">1. Параметры создаваемого предмета (Для тестов крафта и статов)</div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;">
              <span style="font-size:12.5px;color:#cbbba2;">Уровень предмета (iLvl / Тир):</span>
              <div id="gen-ilvl-group" class="segmented-group" style="margin:0;flex:1;max-width:430px;">
                <button data-gen-ilvl="hero" class="seg-btn active">= Ур. героя</button>
                <button data-gen-ilvl="8" class="seg-btn">iLvl 8 (T5)</button>
                <button data-gen-ilvl="24" class="seg-btn">iLvl 24 (T4)</button>
                <button data-gen-ilvl="40" class="seg-btn">iLvl 40 (T3)</button>
                <button data-gen-ilvl="56" class="seg-btn">iLvl 56 (T2)</button>
                <button data-gen-ilvl="75" class="seg-btn">iLvl 75 (T1)</button>
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:12.5px;color:#cbbba2;">Начальная редкость:</span>
              <div id="gen-rarity-group" class="segmented-group" style="margin:0;flex:1;max-width:430px;">
                <button data-gen-rarity="normal" class="seg-btn active">Обычный (Белый)</button>
                <button data-gen-rarity="magic" class="seg-btn" style="color:#8eb4ff;">Магический (Синий)</button>
                <button data-gen-rarity="rare" class="seg-btn" style="color:#f0cf65;">Редкий (Жёлтый)</button>
              </div>
            </div>

            <label style="display:flex;align-items:center;gap:7px;margin-top:8px;font-size:12px;color:#d6c6ae;cursor:pointer;">
              <input id="chk-gen-to-craft" type="checkbox" />
              Сразу класть созданный предмет в гнездо Стола Крафта (если свободно)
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

        <!-- RIGHT MONUMENTAL POE 2 INVENTORY PANEL [I] (12x5 * 48px = 576px GRID) -->
        <aside id="poe-inventory" class="poe-inventory-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">Инвентарь и Экипировка [I]</span>
            <button id="btn-inv-close" class="small-btn" style="padding: 4px 10px;">✕</button>
          </div>

          <div id="paperdoll-stage" class="paperdoll-stage">
            <div class="weapon-set-tabs">
              <span class="ws-tab">Оружие I</span>
              <span class="ws-tab locked">Оружие II</span>
            </div>
            <div class="cosmetic-badge-note">10 слотов + внешность</div>
          </div>

          <div class="bag-grid-label">
            <span>Рюкзак (12 &times; 5)</span>
            <span>[Alt] — тиры роллов &bull; ПКМ — надеть / в станок</span>
          </div>
          <div id="poe-bag-grid" class="spatial-grid poe-bag-grid"></div>
        </aside>

        <!-- DIAGNOSTICS OVERLAY [F3] -->
        <div id="debug-overlay" class="debug-overlay hidden">
          <div id="debug-stats"></div>
          <div id="debug-logs" class="debug-log-list"></div>
        </div>

        <!-- SPLIT CORNER HUD (POE 2 STYLE) + BOTTOM-CENTER CHARACTER LEVEL PLAQUE -->
        <div class="poe-corner-left">
          <div class="corner-orb-shell">
            <div id="orb-hp-text" class="orb-value-tag">130 / 130</div>
            <div id="orb-hp-el" class="vital-orb hp">
              <div id="orb-hp-fill" class="vital-orb-fill"></div>
              <div class="vital-orb-gloss"></div>
            </div>
          </div>

          <div class="left-flask-console">
            <div id="stamina-track" class="stamina-bar-track" title="Шкала Бега [Shift]">
              <div id="stamina-fill" class="stamina-bar-fill"></div>
            </div>

            <div class="flask-console-body">
              <div class="flask-slots-pair">
                <div class="poe-flask-slot" title="Фляга Жизни [1]">
                  <span class="slot-bind">1</span>
                  <div class="flask-glass life"></div>
                </div>
                <div class="poe-flask-slot" title="Фляга Маны [2]">
                  <span class="slot-bind">2</span>
                  <div class="flask-glass mana"></div>
                </div>
              </div>

              <div class="console-aux-col">
                <div class="console-sys-row">
                  <button id="btn-corner-menu" class="sys-mini-btn" title="Меню [Esc]">☰</button>
                  <button id="btn-corner-stats" class="sys-mini-btn" title="Характеристики [C]">👤</button>
                  <button id="btn-corner-bag" class="sys-mini-btn" title="Инвентарь [I]">🎒</button>
                </div>
                <div class="charm-slots-row">
                  <div class="charm-socket" title="Оберег">◇</div>
                  <div class="charm-socket" title="Оберег">◇</div>
                  <div class="charm-socket" title="Оберег">◇</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div id="hud-level-plaque" class="poe-level-plaque">УР. 1 &bull; Безымянный Попаданец</div>
        <div class="poe-edge-xp" title="Шкала Опыта Персонажа">
          <div id="xp-bar-fill" class="xp-bar-fill"></div>
          <div class="xp-bar-notches"></div>
        </div>

        <div class="poe-corner-right">
          <div class="right-skill-console">
            <div id="dodge-pips" class="dodge-pips-clean" title="Заряды Переката [Space]"></div>

            <div class="skill-rows-stack">
              <div class="skill-row">
                <button id="btn-skill-inspect" class="poe-skill-slot utility-btn" title="Визуал [Tab]">⚙</button>
                <div class="poe-skill-slot primary-lmb" title="Базовая атака [ЛКМ]">
                  <span id="lmb-skill-glyph">✊</span>
                  <span class="slot-bind">ЛКМ</span>
                </div>
                <div class="poe-skill-slot"><span class="slot-bind">СКМ</span></div>
                <div class="poe-skill-slot"><span class="slot-bind">ПКМ</span></div>
              </div>
              <div class="skill-row">
                <div class="poe-skill-slot"><span class="slot-bind">Q</span></div>
                <div class="poe-skill-slot"><span class="slot-bind">E</span></div>
                <div class="poe-skill-slot"><span class="slot-bind">R</span></div>
                <div class="poe-skill-slot"><span class="slot-bind">T</span></div>
                <div class="poe-skill-slot"><span class="slot-bind">V</span></div>
              </div>
            </div>
          </div>

          <div class="corner-orb-shell">
            <div id="orb-mp-text" class="orb-value-tag">60 / 60</div>
            <div class="vital-orb mp">
              <div id="orb-mp-fill" class="vital-orb-fill"></div>
              <div class="vital-orb-gloss"></div>
            </div>
          </div>
        </div>
      </section>

      <!-- FLOATING CURSOR ITEM GHOST & POE TOOLTIP -->
      <div id="held-item-ghost" class="held-item-ghost hidden"></div>
      <div id="poe-tooltip" class="poe-tooltip hidden"></div>

      <!-- PAUSE MODAL -->
      <section id="modal-pause" class="modal-backdrop hidden">
        <div class="gothic-panel" style="width: min(400px, 90vw);">
          <h2 class="panel-title">Пауза</h2>
          <p class="panel-desc">Версия ${CURRENT_GAME_VERSION} &bull; Тест-полигон приостановлен.</p>
          <div class="menu-nav" style="width: 100%;">
            <button id="btn-pause-resume" class="gothic-btn">Продолжить</button>
            <button id="btn-pause-settings" class="gothic-btn">Настройки</button>
            <button id="btn-pause-codex" class="gothic-btn">О версии (${CURRENT_GAME_VERSION})</button>
            <button id="btn-pause-mainmenu" class="gothic-btn">В главное меню</button>
            <button id="btn-pause-quit" class="gothic-btn danger">Выход на рабочий стол</button>
          </div>
        </div>
      </section>

      <!-- SETTINGS MODAL -->
      <section id="modal-settings" class="modal-backdrop hidden">
        <div class="gothic-panel">
          <h2 class="panel-title">Настройки</h2>
          <p class="panel-desc">Параметры экрана, интерактивного тумана и звука сохраняются автоматически.</p>

          <div class="settings-section-title">Экран и Графика</div>
          <div class="setting-row">
            <label for="set-fullscreen">Полноэкранный режим [F11]</label>
            <input id="set-fullscreen" type="checkbox" />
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
            <label for="set-bloom">Свечение огня и рун (Bloom)</label>
            <div class="setting-control">
              <input id="set-bloom" type="range" min="0" max="1.3" step="0.05" />
              <span id="set-bloom-val" class="setting-val"></span>
            </div>
          </div>

          <div class="setting-row">
            <label for="set-dither">Ретро-дизеринг палитры (Diablo II)</label>
            <div class="setting-control">
              <input id="set-dither" type="range" min="0" max="1" step="0.05" />
              <span id="set-dither-val" class="setting-val"></span>
            </div>
          </div>

          <div class="settings-section-title">Звук</div>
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
    this.storyModalEl = this.q('#modal-story');
    this.codexModalEl = this.q('#modal-codex');
    this.codexTabViewEl = this.q('#view-codex-tab');
    this.changelogTabViewEl = this.q('#view-changelog-tab');
    this.codexDetailBoxEl = this.q('#codex-detail-box');
    this.pauseModalEl = this.q('#modal-pause');
    this.settingsModalEl = this.q('#modal-settings');
    this.polygonHudEl = this.q('#hud-polygon');
    this.inspectorEl = this.q('#polygon-inspector');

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

    this.inventoryDrawerEl = this.q('#poe-inventory');
    this.paperdollStageEl = this.q('#paperdoll-stage');
    this.bagGridEl = this.q('#poe-bag-grid');
    this.tooltipEl = this.q('#poe-tooltip');
    this.heldGhostEl = this.q('#held-item-ghost');
    this.worldLabelsEl = this.q('#world-labels');
    this.debugOverlayEl = this.q('#debug-overlay');
    this.debugStatsEl = this.q('#debug-stats');
    this.debugLogsEl = this.q('#debug-logs');

    this.hpOrbEl = this.q('#orb-hp-el');
    this.hpOrbFillEl = this.q('#orb-hp-fill');
    this.hpReadoutEl = this.q('#orb-hp-text');
    this.mpOrbFillEl = this.q('#orb-mp-fill');
    this.mpReadoutEl = this.q('#orb-mp-text');
    this.staminaFillEl = this.q('#stamina-fill');
    this.xpFillEl = this.q('#xp-bar-fill');
    this.levelPlaqueEl = this.q('#hud-level-plaque');
    this.lmbSlotGlyphEl = this.q('#lmb-skill-glyph');
    this.dodgePipsContainerEl = this.q('#dodge-pips');

    this.wireMainMenuAndCodex();
    this.wirePauseAndStory();
    this.wireSettingsModal();
    this.wirePolygonInspector();
    this.wireInventoryChestAndStatsButtons();
    this.wireCraftingGeneratorAndMirror();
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

  private wireMainMenuAndCodex(): void {
    this.q('#btn-menu-play').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.stateMachine.transitionTo('STORY_PREVIEW');
    });

    this.q('#btn-menu-polygon').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.stateMachine.transitionTo('TEST_POLYGON');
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

    this.q('#btn-pause-settings').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.setSettingsOpen(true);
    });

    this.q('#btn-pause-mainmenu').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.setInventoryOpen(false);
      this.setStatsSheetOpen(false);
      this.world.closeAllStations();
      this.stateMachine.transitionTo('MAIN_MENU');
    });

    this.q('#btn-pause-quit').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onQuitGame();
    });
  }

  private wireInventoryChestAndStatsButtons(): void {
    this.q('#btn-corner-bag').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleInventory();
    });

    this.q('#btn-corner-stats').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleStatsSheet();
    });

    this.q('#btn-hud-stats').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleStatsSheet();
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

    this.q<HTMLInputElement>('#chk-gen-to-craft').addEventListener('change', (e) => {
      this.genSendToCraftSlot = (e.target as HTMLInputElement).checked;
    });

    const genSlotsGrid = this.q('#gen-slots-grid');
    genSlotsGrid.innerHTML = GENERATOR_SLOT_PRESETS.map(
      (p) => `<button type="button" data-gen-slot="${p.slot}" class="gen-slot-btn">${p.buttonLabel}</button>`
    ).join('');

    genSlotsGrid.querySelectorAll<HTMLButtonElement>('[data-gen-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.dataset.genSlot as EquipmentSlotId;
        const targetIlvl =
          this.genSelectedIlvl === 'hero' ? this.world.inventory.getLevel() : this.genSelectedIlvl;
        const created = this.world.inventory.generateTestItem(
          slot,
          targetIlvl,
          this.genSelectedRarity,
          this.genSendToCraftSlot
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
    if (this.paperdollStageEl.offsetParent === null) return null;
    const slots = Array.from(this.paperdollStageEl.querySelectorAll<HTMLElement>('.eq-slot'));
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

    // 1. Paperdoll Slots (10 Combat + 1 Cosmetic)
    this.paperdollStageEl.querySelectorAll('.eq-slot').forEach((n) => n.remove());
    for (const spec of PAPERDOLL_SLOTS) {
      const equipped = inv.getEquipped(spec.slot);
      const isHeld = equipped && equipped.instanceId === heldId;
      const slotEl = document.createElement('div');
      slotEl.className = `eq-slot${spec.cosmetic ? ' cosmetic-slot' : ''}${equipped && !isHeld ? ' filled' : ''}`;
      slotEl.dataset.slot = spec.slot;
      slotEl.style.left = `${spec.left}px`;
      slotEl.style.top = `${spec.top}px`;
      slotEl.style.width = `${spec.width}px`;
      slotEl.style.height = `${spec.height}px`;

      if (equipped && !isHeld) {
        slotEl.innerHTML = `
          <div class="eq-item-glyph">${equipped.def.iconGlyph}</div>
          <div class="eq-item-short">${equipped.def.name.split(' ')[0]}</div>
        `;
        this.attachTooltipHandlers(slotEl, equipped, 'ЛКМ — переместить | ПКМ — снять');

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
        slotEl.innerHTML = `<span class="eq-slot-placeholder">${spec.label}</span>`;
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
          Антропометрия: ${appMeta.heightPctLabel} &bull; Опыт: ${Math.round(p.xpRatio * 100)}%
        </div>
      </div>
      <div class="stats-level-pill">УРОВЕНЬ ${sheet.level}</div>
    `;

    const attrSpecs: Array<{ key: keyof BaseAttributes; name: string; hex: string }> = [
      { key: 'str', name: 'Сила (STR)', hex: '#E53E3E' },
      { key: 'dex', name: 'Ловкость (DEX)', hex: '#38A169' },
      { key: 'int', name: 'Интеллект (INT)', hex: '#3182CE' },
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
        <div class="stat-card-header">Ресурсы и Восстановление (Ур. ${sheet.level})</div>
        <div class="stat-kv-row">
          <span>Здоровье (HP)</span>
          <span class="stat-kv-val">${Math.floor(p.hp)} / ${sheet.maxHp} <span style="color:#68d391;font-size:11.5px;">(+${sheet.hpRegenPerSec.toFixed(1)}/с)</span></span>
        </div>
        <div class="stat-kv-row">
          <span style="color:#63b3ed;">Энергетический щит</span>
          <span class="stat-kv-val" style="color:#63b3ed;">${Math.floor(p.energyShield)} / ${sheet.maxEnergyShield}</span>
        </div>
        <div class="stat-kv-row">
          <span>Мана (MP)</span>
          <span class="stat-kv-val">${Math.floor(p.mana)} / ${sheet.maxMana} <span style="color:#63b3ed;font-size:11.5px;">(+${sheet.manaRegenPerSec.toFixed(2)}/с, +${sheet.manaOnHit} за удар)</span></span>
        </div>
      </div>

      <div class="stat-card-block">
        <div class="stat-card-header">Защита и Мобильность (Формулы PoE)</div>
        <div class="stat-kv-row">
          <span style="color:#A0AEC0;">🛡 Броня (Срез физ. урона)</span>
          <span class="stat-kv-val">${sheet.armor} &rarr; <span style="color:#ffd07b;">${sheet.physDamageReductionPct.toFixed(1)}%</span></span>
        </div>
        <div class="stat-kv-row">
          <span style="color:#68d391;">🍃 Уворот (Шанс уклонения)</span>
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
        <div class="stat-card-header">5 Сопротивлений (Базовый кап 75%)</div>
        <div class="res-grid">${resHtml}</div>
      </div>

      <div class="stat-card-block">
        <div class="stat-card-header">Атака (DPS: ${sheet.estimatedDps.toFixed(1)}) и 6 Типов Урона</div>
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

      const hint =
        sourceKind === 'chest'
          ? 'Перетащите ЛКМ | ПКМ — забрать в рюкзак'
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

    const wpnHeader = d.weapon
      ? `<div class="tt-req">Базовый урон: <strong>${d.weapon.baseDamage}</strong> &bull; Крит: <strong>${d.weapon.baseCritChancePct}%</strong> &bull; Скор.: <strong>${d.weapon.baseAttackSpeed.toFixed(2)}</strong></div>`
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
      this.refreshSettingsControls();
      this.refreshInspectorState();
      this.callbacks.onSettingsUpdated(structuredClone(this.settings));
    };

    this.q<HTMLInputElement>('#set-fullscreen').addEventListener('change', (e) => {
      this.settings.display.fullscreen = (e.target as HTMLInputElement).checked;
      emit();
    });

    this.q<HTMLSelectElement>('#set-shadows').addEventListener('change', (e) => {
      this.settings.display.shadows = (e.target as HTMLSelectElement).value as ShadowQuality;
      emit();
    });

    this.q<HTMLInputElement>('#set-pixel').addEventListener('input', (e) => {
      this.settings.display.pixelStep = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q<HTMLInputElement>('#set-bloom').addEventListener('input', (e) => {
      this.settings.display.bloomIntensity = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q<HTMLInputElement>('#set-dither').addEventListener('input', (e) => {
      this.settings.display.retroDither = Number((e.target as HTMLInputElement).value);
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
      this.stateMachine.setSettingsOpen(false);
    });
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
        this.logger.recordGameEvent('LIGHTING_PRESET_APPLIED', `Preset switched to ${preset}`, {
          preset,
        });
        emit();
      });
    });

    this.q<HTMLInputElement>('#insp-fog').addEventListener('input', (e) => {
      this.settings.display.fogDensity = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q<HTMLInputElement>('#insp-torch').addEventListener('input', (e) => {
      this.settings.display.torchIntensity = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q<HTMLInputElement>('#insp-pixel').addEventListener('input', (e) => {
      this.settings.display.pixelStep = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q<HTMLInputElement>('#insp-dither').addEventListener('input', (e) => {
      this.settings.display.retroDither = Number((e.target as HTMLInputElement).value);
      emit();
    });

    this.q<HTMLInputElement>('#insp-azimuth').addEventListener('input', (e) => {
      this.settings.gameplay.cameraAzimuthDeg = Number((e.target as HTMLInputElement).value);
      emit();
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

  public updateLiveHudAndProjections(
    dt: number,
    playerView: InterpolatedPlayerView,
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
    const esTag = p.maxEnergyShield > 0 ? ` | ЭЩ ${Math.floor(p.energyShield)}` : '';
    this.hpReadoutEl.textContent = `${Math.floor(p.hp)} / ${p.maxHp}${esTag}`;
    this.hpOrbEl.classList.toggle('has-es', p.energyShield > 0.5);

    this.mpOrbFillEl.style.height = `${mpPct}%`;
    this.mpReadoutEl.textContent = `${Math.floor(p.mana)} / ${p.maxMana}`;
    this.staminaFillEl.style.width = `${stamPct}%`;
    this.xpFillEl.style.width = `${Math.round(p.xpRatio * 100)}%`;
    this.levelPlaqueEl.innerHTML = `УР. ${sheet.level} &bull; ${appMeta.name}`;
    this.lmbSlotGlyphEl.textContent = sheet.weapon.isUnarmed ? '✊' : '🗡';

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

    // 3. World Labels for All 4 Sanctuary Interactive Stations!
    const stationSpecs: Array<{
      kind: InteractiveStationKind;
      x: number;
      y: number;
      z: number;
      text: string;
    }> = [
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
    this.storyModalEl.classList.toggle('hidden', state !== 'STORY_PREVIEW');
    this.codexModalEl.classList.toggle('hidden', !this.codexModalOpen);
    this.polygonHudEl.classList.toggle('hidden', state !== 'TEST_POLYGON' && state !== 'PAUSED');
    this.pauseModalEl.classList.toggle(
      'hidden',
      state !== 'PAUSED' || settingsOpen || this.codexModalOpen
    );
    this.settingsModalEl.classList.toggle('hidden', !settingsOpen);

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
  }

  private refreshSettingsControls(): void {
    const d = this.settings.display;
    const a = this.settings.audio;

    this.q<HTMLInputElement>('#set-fullscreen').checked = d.fullscreen;
    this.q<HTMLSelectElement>('#set-shadows').value = d.shadows;
    this.q<HTMLInputElement>('#set-pixel').value = String(d.pixelStep);
    this.q('#set-pixel-val').textContent = `${d.pixelStep.toFixed(2)}x`;
    this.q<HTMLInputElement>('#set-bloom').value = String(d.bloomIntensity);
    this.q('#set-bloom-val').textContent = `${Math.round(d.bloomIntensity * 100)}%`;
    this.q<HTMLInputElement>('#set-dither').value = String(d.retroDither);
    this.q('#set-dither-val').textContent = `${Math.round(d.retroDither * 100)}%`;

    this.q<HTMLInputElement>('#set-mute').checked = a.muted;
    this.q<HTMLInputElement>('#set-master').value = String(a.masterVolume);
    this.q('#set-master-val').textContent = `${Math.round(a.masterVolume * 100)}%`;
    this.q<HTMLInputElement>('#set-sfx').value = String(a.sfxVolume);
    this.q('#set-sfx-val').textContent = `${Math.round(a.sfxVolume * 100)}%`;
  }

  private refreshInspectorState(): void {
    const d = this.settings.display;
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
    this.q<HTMLInputElement>('#insp-azimuth').value = String(g.cameraAzimuthDeg);
    this.q('#insp-azimuth-val').textContent = `${Math.round(g.cameraAzimuthDeg)}°`;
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
}
