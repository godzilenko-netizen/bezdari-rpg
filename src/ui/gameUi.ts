import {
  GameSettings,
  LightingPresetId,
  ShadowQuality,
  createDefaultSettings,
} from '../core/config/settings';
import {
  ItemInstance,
  SpatialItemGrid,
} from '../core/inventory/inventorySystem';
import {
  EquipmentSlotId,
  ItemAudioMaterial,
  STARTER_CHEST_LOOT_IDS,
} from '../core/items/itemDefinitions';
import { DiagnosticLogger } from '../core/logging/logger';
import { clamp } from '../core/math/vec2';
import { AppStateMachine } from '../core/state/appStateMachine';
import { PolygonWorld } from '../core/world/polygonWorld';
import { ScreenProjection } from '../render/pipeline/worldRenderer';

export interface UiCallbacks {
  onSettingsUpdated: (next: GameSettings) => void;
  onResetPlayer: () => void;
  onRegenerateSeed: (newSeed: number) => void;
  onQuitGame: () => void;
  onUiSound: (heavy?: boolean) => void;
  onEquipAudio: (material: ItemAudioMaterial, equipping: boolean) => void;
  onChestLabelClicked: () => void;
  onChestClosedByUi: () => void;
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
}

type ItemSourceRef =
  | { kind: 'bag'; col: number; row: number }
  | { kind: 'chest'; col: number; row: number }
  | { kind: 'equip'; slot: EquipmentSlotId };

interface ActiveHeldItem {
  item: ItemInstance;
  origin: ItemSourceRef;
  startX: number;
  startY: number;
  movedEnoughForDrag: boolean;
  stickyClickMode: boolean;
}

const CELL_PX = 34;

const PAPERDOLL_SLOTS: readonly PaperdollSlotSpec[] = [
  { slot: 'mainHand', label: 'Оружие I', left: 26, top: 42, width: 68, height: 108 },
  { slot: 'gloves', label: 'Перчатки', left: 26, top: 162, width: 68, height: 66 },
  { slot: 'ringLeft', label: 'Кольцо', left: 108, top: 184, width: 44, height: 44 },

  { slot: 'helm', label: 'Шлем', left: 168, top: 12, width: 70, height: 66 },
  { slot: 'chest', label: 'Броня', left: 164, top: 86, width: 78, height: 100 },
  { slot: 'belt', label: 'Пояс', left: 164, top: 194, width: 78, height: 40 },

  { slot: 'amulet', label: 'Амулет', left: 254, top: 48, width: 44, height: 44 },
  { slot: 'ringRight', label: 'Кольцо', left: 254, top: 184, width: 44, height: 44 },

  { slot: 'cloak', label: 'Накидка', left: 314, top: 24, width: 68, height: 92 },
  { slot: 'offHand', label: 'Лев. рука', left: 314, top: 124, width: 68, height: 66 },
  { slot: 'boots', label: 'Сапоги', left: 314, top: 198, width: 68, height: 66 },
];

export class GameUiController {
  private readonly root: HTMLElement;
  private settings: GameSettings;
  private inventoryOpen = false;
  private lastRenderedInvVersion = -1;
  private lastChestOpenState = false;

  private mainMenuEl!: HTMLElement;
  private storyModalEl!: HTMLElement;
  private pauseModalEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private polygonHudEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private chestDrawerEl!: HTMLElement;
  private chestGridEl!: HTMLElement;
  private inventoryDrawerEl!: HTMLElement;
  private paperdollStageEl!: HTMLElement;
  private bagGridEl!: HTMLElement;
  private invStatsStripEl!: HTMLElement;
  private tooltipEl!: HTMLElement;
  private heldGhostEl!: HTMLElement;
  private worldLabelsEl!: HTMLElement;
  private debugOverlayEl!: HTMLElement;
  private debugStatsEl!: HTMLElement;
  private debugLogsEl!: HTMLElement;

  // PoE 2 Split Corner HUD refs
  private hpOrbFillEl!: HTMLElement;
  private hpReadoutEl!: HTMLElement;
  private mpOrbFillEl!: HTMLElement;
  private mpReadoutEl!: HTMLElement;
  private staminaTrackEl!: HTMLElement;
  private staminaFillEl!: HTMLElement;
  private xpFillEl!: HTMLElement;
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

  public hasActiveHeldItem(): boolean {
    return this.heldState !== null;
  }

  public cancelHeldItem(): void {
    if (!this.heldState) return;
    this.heldState = null;
    this.heldGhostEl.classList.add('hidden');
    this.clearAllFootprintHighlights();
    this.renderInventoryAndChest(true);
  }

  public toggleInventory(): boolean {
    this.inventoryOpen = !this.inventoryOpen;
    if (!this.inventoryOpen) {
      this.cancelHeldItem();
      this.hideTooltip();
    }
    this.syncVisibility();
    this.renderInventoryAndChest(true);
    return this.inventoryOpen;
  }

  public setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
    if (!open) {
      this.cancelHeldItem();
      this.hideTooltip();
    }
    this.syncVisibility();
    if (open) this.renderInventoryAndChest(true);
  }

  public onWorldChestOpened(): void {
    // Opening the chest automatically opens Player Inventory on the right (PoE Stash UX!)
    if (this.stateMachine.isPolygonInspectorOpen()) {
      this.stateMachine.setPolygonInspectorOpen(false);
    }
    this.inventoryOpen = true;
    this.syncVisibility();
    this.renderInventoryAndChest(true);
  }

  public bindWorld(world: PolygonWorld): void {
    this.cancelHeldItem();
    this.world = world;
    this.lastRenderedInvVersion = -1;
    this.renderInventoryAndChest(true);
    this.refreshInspectorState();
  }

  public syncExternalSettings(next: GameSettings): void {
    this.settings = structuredClone(next);
    this.refreshSettingsControls();
    this.refreshInspectorState();
  }

  public spawnFloatingDamage(worldX: number, worldZ: number, damage: number, isCrit: boolean): void {
    const el = document.createElement('div');
    el.className = `damage-floater${isCrit ? ' crit' : ''}`;
    el.textContent = isCrit ? `${damage}!` : String(damage);
    this.worldLabelsEl.appendChild(el);
    this.damageFloaters.push({
      el,
      worldX: worldX + (Math.random() - 0.5) * 0.25,
      worldY: 1.75,
      worldZ,
      age: 0,
      maxAge: 0.82,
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
            Хроники попаданцев с сервера в мир древнего камня, холодного тумана и угасающих костров.
          </p>
        </div>

        <nav class="menu-nav" aria-label="Главное меню">
          <button id="btn-menu-play" class="gothic-btn">Играть</button>
          <button id="btn-menu-polygon" class="gothic-btn polygon-highlight">
            Тест-полигон <span class="btn-badge">DEV LAB</span>
          </button>
          <button id="btn-menu-settings" class="gothic-btn">Настройки</button>
          <button id="btn-menu-quit" class="gothic-btn danger">Выход</button>
        </nav>

        <div class="menu-footer">
          Версия 0.2.1 &bull; Разведённый HUD PoE 2, Сундук со слотами, Стамина спринта и Боёвка
        </div>
      </section>

      <!-- STORY PREVIEW MODAL -->
      <section id="modal-story" class="modal-backdrop hidden">
        <div class="gothic-panel">
          <h2 class="panel-title">Акт I: Падение с Сервера</h2>
          <p class="panel-desc">
            Сюжетная кампания и уникальные классы участников Discord-сервера строятся поверх текущего
            боевого и ролевого ядра.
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
            <div class="zone-name">Святилище Руин</div>
            <div class="zone-sub">
              WASD: Шаг &bull; Shift: Спринт &bull; ЛКМ: Удар &bull; Space: Перекат &bull; F: Сундук &bull; I: Инвентарь
            </div>
          </div>
          <div class="hud-quick-buttons">
            <button id="btn-hud-inspector" class="small-btn">Визуал [Tab]</button>
            <button id="btn-hud-debug" class="small-btn">Лог [F3]</button>
          </div>
        </div>

        <!-- VISUAL LAB DRAWER (LEFT SIDE) -->
        <aside id="polygon-inspector" class="inspector-drawer hidden">
          <div class="panel-title" style="font-size: 16px;">Лаборатория Визуала</div>

          <div class="settings-section-title">Атмосфера и Свет</div>
          <div class="segmented-group">
            <button data-preset="valheim_mist" class="seg-btn">Туман Valheim</button>
            <button data-preset="diablo_catacombs" class="seg-btn">Мрак Diablo II</button>
            <button data-preset="ember_dusk" class="seg-btn">Багровый закат</button>
          </div>

          <div class="setting-row">
            <label>Густота тумана</label>
            <div class="setting-control">
              <input id="insp-fog" type="range" min="0" max="2" step="0.05" />
              <span id="insp-fog-val" class="setting-val"></span>
            </div>
          </div>

          <div class="setting-row">
            <label>Теплота факелов</label>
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
            Надеть полный сет сразу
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

        <!-- LEFT INTERACTIVE SUPPLY CHEST WINDOW (8x6 SLOTS) -->
        <aside id="poe-chest-drawer" class="poe-chest-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">Сундук Безднаря</span>
            <button id="btn-chest-close" class="small-btn" style="padding: 3px 9px;">✕</button>
          </div>
          <div class="bag-grid-label">
            <span>Ячейки (8 &times; 6)</span>
            <span>Перетащите или ПКМ</span>
          </div>
          <div id="poe-chest-grid" class="spatial-grid poe-chest-grid"></div>
          <div style="margin-top: 10px; display: flex; justify-content: space-between; gap: 8px;">
            <button id="btn-chest-take-all" class="small-btn primary" style="width: 100%;">
              Забрать всё в рюкзак
            </button>
          </div>
        </aside>

        <!-- RIGHT PATH OF EXILE 2 INVENTORY PANEL [I] -->
        <aside id="poe-inventory" class="poe-inventory-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">Инвентарь</span>
            <button id="btn-inv-close" class="small-btn" style="padding: 3px 9px;">✕</button>
          </div>

          <div id="inv-stats-strip" class="inv-stats-strip"></div>

          <div id="paperdoll-stage" class="paperdoll-stage">
            <div class="weapon-set-tabs">
              <span class="ws-tab">I</span>
              <span class="ws-tab locked">II</span>
            </div>
          </div>

          <div class="bag-grid-label">
            <span>Рюкзак (12 &times; 5)</span>
            <span>Перетащите / ПКМ</span>
          </div>
          <div id="poe-bag-grid" class="spatial-grid poe-bag-grid"></div>
        </aside>

        <!-- DIAGNOSTICS OVERLAY [F3] -->
        <div id="debug-overlay" class="debug-overlay hidden">
          <div id="debug-stats"></div>
          <div id="debug-logs" class="debug-log-list"></div>
        </div>

        <!-- ===============================================================
             PATH OF EXILE 2 SPLIT CORNER HUD
             =============================================================== -->

        <!-- 1. BOTTOM-LEFT: LIFE ORB + FLASKS + SPRINT STAMINA BAR -->
        <div class="poe-corner-left">
          <div class="corner-orb-shell">
            <div id="orb-hp-text" class="orb-value-tag">100 / 100</div>
            <div class="vital-orb hp">
              <div id="orb-hp-fill" class="vital-orb-fill"></div>
              <div class="vital-orb-gloss"></div>
            </div>
          </div>

          <div class="left-flask-console">
            <div id="stamina-track" class="stamina-bar-track" title="Выносливость спринта [Shift]">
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
                  <button id="btn-corner-bag" class="sys-mini-btn" title="Инвентарь [I]">🎒</button>
                </div>
                <div class="charm-slots-row">
                  <div class="charm-socket" title="Оберег">◇</div>
                  <div class="charm-socket" title="Оберег">◇</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. SLENDER BOTTOM-EDGE XP BAR -->
        <div class="poe-edge-xp" title="Опыт персонажа (Уровень 1)">
          <div id="xp-bar-fill" class="xp-bar-fill"></div>
          <div class="xp-bar-notches"></div>
        </div>

        <!-- 3. BOTTOM-RIGHT: 2-ROW SKILL CONSOLE + CLEAN 2-PIP DODGE BAR + MANA ORB -->
        <div class="poe-corner-right">
          <div class="right-skill-console">
            <div id="dodge-pips" class="dodge-pips-clean" title="Заряды переката [Пробел]"></div>

            <div class="skill-rows-stack">
              <div class="skill-row">
                <button id="btn-skill-inspect" class="poe-skill-slot utility-btn" title="Лаборатория визуала [Tab]">⚙</button>
                <div class="poe-skill-slot primary-lmb" title="Основная атака [ЛКМ]">
                  <span id="lmb-skill-glyph">✊</span>
                  <span class="slot-bind">ЛКМ</span>
                </div>
                <div class="poe-skill-slot" title="Слот СКМ"><span class="slot-bind">СКМ</span></div>
                <div class="poe-skill-slot" title="Слот ПКМ"><span class="slot-bind">ПКМ</span></div>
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
            <div id="orb-mp-text" class="orb-value-tag">50 / 50</div>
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
          <p class="panel-desc">Тест-полигон приостановлен.</p>
          <div class="menu-nav" style="width: 100%;">
            <button id="btn-pause-resume" class="gothic-btn">Продолжить</button>
            <button id="btn-pause-settings" class="gothic-btn">Настройки</button>
            <button id="btn-pause-mainmenu" class="gothic-btn">В главное меню</button>
            <button id="btn-pause-quit" class="gothic-btn danger">Выход на рабочий стол</button>
          </div>
        </div>
      </section>

      <!-- SETTINGS MODAL -->
      <section id="modal-settings" class="modal-backdrop hidden">
        <div class="gothic-panel">
          <h2 class="panel-title">Настройки</h2>
          <p class="panel-desc">Параметры экрана, ретро-рендера Valheim &times; D2 и звука сохраняются автоматически.</p>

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

    // Prevent Spacebar from accidentally triggering focused HUD buttons!
    this.root.addEventListener('click', () => {
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
    });

    this.mainMenuEl = this.q('#screen-main-menu');
    this.storyModalEl = this.q('#modal-story');
    this.pauseModalEl = this.q('#modal-pause');
    this.settingsModalEl = this.q('#modal-settings');
    this.polygonHudEl = this.q('#hud-polygon');
    this.inspectorEl = this.q('#polygon-inspector');
    this.chestDrawerEl = this.q('#poe-chest-drawer');
    this.chestGridEl = this.q('#poe-chest-grid');
    this.inventoryDrawerEl = this.q('#poe-inventory');
    this.paperdollStageEl = this.q('#paperdoll-stage');
    this.bagGridEl = this.q('#poe-bag-grid');
    this.invStatsStripEl = this.q('#inv-stats-strip');
    this.tooltipEl = this.q('#poe-tooltip');
    this.heldGhostEl = this.q('#held-item-ghost');
    this.worldLabelsEl = this.q('#world-labels');
    this.debugOverlayEl = this.q('#debug-overlay');
    this.debugStatsEl = this.q('#debug-stats');
    this.debugLogsEl = this.q('#debug-logs');

    this.hpOrbFillEl = this.q('#orb-hp-fill');
    this.hpReadoutEl = this.q('#orb-hp-text');
    this.mpOrbFillEl = this.q('#orb-mp-fill');
    this.mpReadoutEl = this.q('#orb-mp-text');
    this.staminaTrackEl = this.q('#stamina-track');
    this.staminaFillEl = this.q('#stamina-fill');
    this.xpFillEl = this.q('#xp-bar-fill');
    this.lmbSlotGlyphEl = this.q('#lmb-skill-glyph');
    this.dodgePipsContainerEl = this.q('#dodge-pips');

    this.wireMainMenu();
    this.wirePauseAndStory();
    this.wireSettingsModal();
    this.wirePolygonInspector();
    this.wireInventoryAndChestButtons();
    this.refreshSettingsControls();
    this.refreshInspectorState();
    this.renderInventoryAndChest(true);
  }

  private q<T extends HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`Missing UI element: ${selector}`);
    return el;
  }

  private wireMainMenu(): void {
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

    this.q('#btn-hud-inspector').addEventListener('click', () => {
      this.callbacks.onUiSound();
      if (this.world.chest.isOpen) {
        this.world.closeChest();
      }
      this.stateMachine.togglePolygonInspector();
      this.syncVisibility();
    });

    this.q('#btn-skill-inspect').addEventListener('click', () => {
      this.callbacks.onUiSound();
      if (this.world.chest.isOpen) {
        this.world.closeChest();
      }
      this.stateMachine.togglePolygonInspector();
      this.syncVisibility();
    });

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
      this.world.closeChest();
      this.stateMachine.transitionTo('MAIN_MENU');
    });

    this.q('#btn-pause-quit').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onQuitGame();
    });
  }

  private wireInventoryAndChestButtons(): void {
    this.q('#btn-corner-bag').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleInventory();
    });

    this.q('#btn-inv-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.setInventoryOpen(false);
    });

    this.q('#btn-chest-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.cancelHeldItem();
      this.callbacks.onChestClosedByUi();
      this.syncVisibility();
    });

    this.q('#btn-chest-take-all').addEventListener('click', () => {
      const mat = this.world.takeAllFromChest();
      if (mat) {
        this.callbacks.onEquipAudio(mat, true);
      } else {
        this.callbacks.onUiSound();
      }
      this.renderInventoryAndChest(true);
    });
  }

  // =========================================================================
  // POINTER-DRIVEN ITEM DRAG / PICKUP + MULTI-CELL (W x H) FOOTPRINT HIGHLIGHT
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
        // Short click lifts item into sticky PoE cursor-hold mode so user can move mouse & click destination!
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
    this.renderInventoryAndChest(true);
    this.updateHeldGhostAndFootprints(e.clientX, e.clientY);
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

    // 1. Check Backpack 12x5 footprint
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

    // 2. Check Chest 8x6 footprint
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

    // 3. Check Paperdoll Equipment Slot under pointer
    const hitSlotEl = this.findEquipSlotAtPointer(clientX, clientY);
    if (hitSlotEl) {
      const targetSlot = hitSlotEl.dataset.slot as EquipmentSlotId;
      hitSlotEl.classList.add(
        targetSlot === item.def.slot ? 'slot-valid-target' : 'slot-invalid-target'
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
    } else {
      this.world.inventory.equipItemInstance(item, origin.slot);
    }
    this.world.inventory.bumpVersion();
  }

  private commitDropAtScreenPos(clientX: number, clientY: number): void {
    if (!this.heldState) return;
    const held = this.heldState;
    const { item, origin } = held;

    // 1. Dropped onto Backpack Grid?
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

    // 2. Dropped onto Chest Grid?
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

    // 3. Dropped onto Paperdoll Equipment Slot?
    const hitSlotEl = this.findEquipSlotAtPointer(clientX, clientY);
    if (hitSlotEl) {
      const targetSlot = hitSlotEl.dataset.slot as EquipmentSlotId;
      if (targetSlot === item.def.slot) {
        this.removeItemFromOrigin(origin, item.instanceId);
        const eqRes = this.world.inventory.equipItemInstance(item, targetSlot);
        if (eqRes.ok) {
          this.world.syncVitalsWithEquipment();
          this.callbacks.onEquipAudio(item.def.audioMaterial, true);
          if (eqRes.swappedOut) {
            // Keep swapped-out item on cursor just like PoE 2!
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
            this.renderInventoryAndChest(true);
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

    // Clicked outside grids -> cancel back to origin safely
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
      // PoE 2 cursor swap: lifted item stays on cursor!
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
      this.renderInventoryAndChest(true);
      this.updateHeldGhostAndFootprints(this.lastPointerX, this.lastPointerY);
      return;
    }

    this.finishHold();
  }

  private finishHold(): void {
    this.heldState = null;
    this.heldGhostEl.classList.add('hidden');
    this.clearAllFootprintHighlights();
    this.renderInventoryAndChest(true);
  }

  // =========================================================================
  // RENDERING CHEST (8x6) + INVENTORY (12x5) + PAPERDOLL
  // =========================================================================

  public renderInventoryAndChest(force = false): void {
    const ver = this.world.inventory.getVersion();
    if (!force && ver === this.lastRenderedInvVersion) return;
    this.lastRenderedInvVersion = ver;

    const inv = this.world.inventory;
    const stats = inv.computeCharacterStats();
    const heldId = this.heldState?.item.instanceId ?? null;

    // 1. Stats Strip
    this.invStatsStripEl.innerHTML = `
      <div>Урон ЛКМ<span class="inv-stat-val">${stats.weapon.minDamage}–${stats.weapon.maxDamage}</span></div>
      <div>Броня<span class="inv-stat-val">${stats.armor}</span></div>
      <div>Здоровье<span class="inv-stat-val">${stats.maxHp}</span></div>
      <div>Бег<span class="inv-stat-val">${Math.round(stats.moveSpeedMultiplier * 100)}%</span></div>
    `;

    // 2. Paperdoll Slots
    this.paperdollStageEl.querySelectorAll('.eq-slot').forEach((n) => n.remove());
    for (const spec of PAPERDOLL_SLOTS) {
      const equipped = inv.getEquipped(spec.slot);
      const isHeld = equipped && equipped.instanceId === heldId;
      const slotEl = document.createElement('div');
      slotEl.className = `eq-slot${equipped && !isHeld ? ' filled' : ''}`;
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
        this.attachTooltipHandlers(slotEl, equipped, 'Перетащите ЛКМ | ПКМ — снять');

        slotEl.addEventListener('pointerdown', (e) => {
          if (this.heldState) return;
          if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
            e.preventDefault();
            const res = inv.unequipSlotToBag(spec.slot);
            if (res.ok && res.audioMaterial) {
              this.world.syncVitalsWithEquipment();
              this.callbacks.onEquipAudio(res.audioMaterial, false);
              this.hideTooltip();
              this.renderInventoryAndChest(true);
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

    // 3. Render Backpack Grid (12x5) & Chest Grid (8x6)
    this.populateGridDom(this.bagGridEl, inv.bag, 'bag', heldId);
    this.populateGridDom(this.chestGridEl, this.world.chest.grid, 'chest', heldId);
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
          : 'Перетащите ЛКМ | ПКМ — надеть на героя';
      this.attachTooltipHandlers(card, item, hint);

      card.addEventListener('pointerdown', (e) => {
        if (this.heldState) return;

        // Right-Click or Ctrl+Click: Fast Transfer / Fast Equip!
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
              this.renderInventoryAndChest(true);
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
              this.renderInventoryAndChest(true);
            }
          } else {
            const res = this.world.inventory.equipFromBag(item.instanceId);
            if (res.ok && res.audioMaterial) {
              this.world.syncVitalsWithEquipment();
              this.callbacks.onEquipAudio(res.audioMaterial, true);
              this.hideTooltip();
              this.renderInventoryAndChest(true);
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
      const d = item.def;
      this.tooltipEl.innerHTML = `
        <div class="tt-header rarity-${d.rarity}">
          <div class="tt-name">${d.name}</div>
          <div class="tt-type">${d.typeLine} (${d.gridWidth}&times;${d.gridHeight})</div>
        </div>
        <div class="tt-body">
          ${d.statLines.map((s) => `<div class="tt-stat">${s}</div>`).join('')}
          <div class="tt-flavor">&laquo;${d.flavorText}&raquo;</div>
          <div class="tt-hint">${actionHint}</div>
        </div>
      `;
      this.tooltipEl.classList.remove('hidden');
      this.positionTooltip(e.clientX, e.clientY);
    });

    el.addEventListener('mousemove', (e) => {
      if (this.heldState) return;
      this.positionTooltip(e.clientX, e.clientY);
    });

    el.addEventListener('mouseleave', () => {
      this.hideTooltip();
    });
  }

  private positionTooltip(clientX: number, clientY: number): void {
    const w = 292;
    const h = this.tooltipEl.offsetHeight || 190;
    const left =
      clientX > window.innerWidth * 0.55
        ? Math.max(10, clientX - w - 16)
        : Math.min(window.innerWidth - w - 12, clientX + 18);
    const top = Math.max(10, Math.min(window.innerHeight - h - 12, clientY - 24));
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private hideTooltip(): void {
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
        this.logger.recordGameEvent('LIGHTING_PRESET_APPLIED', `Preset switched to ${preset}`, { preset });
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
      for (const defId of STARTER_CHEST_LOOT_IDS) {
        const added = this.world.inventory.addItemByDefId(defId);
        if (added.ok && added.item) {
          this.world.inventory.equipFromBag(added.item.instanceId);
        }
      }
      this.world.syncVitalsWithEquipment();
      this.callbacks.onEquipAudio('iron', true);
      this.renderInventoryAndChest(true);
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
    projectFn: (wx: number, wy: number, wz: number) => ScreenProjection
  ): void {
    if (this.stateMachine.getState() !== 'TEST_POLYGON') return;

    const p = this.world.player;
    const stats = this.world.inventory.computeCharacterStats();

    // Sync Chest UI visibility when chest auto-opens or auto-closes on walking away
    if (this.world.chest.isOpen !== this.lastChestOpenState) {
      this.lastChestOpenState = this.world.chest.isOpen;
      if (this.world.chest.isOpen) {
        this.onWorldChestOpened();
      } else {
        this.cancelHeldItem();
        this.syncVisibility();
      }
    }

    // 1. HP, Mana, Stamina & XP
    const hpPct = p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 100;
    const mpPct = p.maxMana > 0 ? Math.round((p.mana / p.maxMana) * 100) : 100;
    const stamPct = p.maxStamina > 0 ? Math.round((p.stamina / p.maxStamina) * 100) : 100;

    this.hpOrbFillEl.style.height = `${hpPct}%`;
    this.hpReadoutEl.textContent = `${p.hp} / ${p.maxHp}`;
    this.mpOrbFillEl.style.height = `${mpPct}%`;
    this.mpReadoutEl.textContent = `${p.mana} / ${p.maxMana}`;

    this.staminaFillEl.style.width = `${stamPct}%`;
    this.staminaTrackEl.classList.toggle('exhausted', p.staminaExhausted);

    this.xpFillEl.style.width = `${Math.round(p.xpRatio * 100)}%`;
    this.lmbSlotGlyphEl.textContent = stats.isUnarmed ? '✊' : '🗡';

    // 2. Clean 2-Pip Dodge Bar (no text)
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

    if (this.inventoryOpen || this.world.chest.isOpen) {
      this.renderInventoryAndChest(false);
    }

    // 3. World Chest Interactive Label (hidden while chest window is open)
    let chestBtn = this.worldLabelsEl.querySelector<HTMLElement>('[data-chest-label]');
    if (!this.world.chest.isOpen) {
      if (!chestBtn) {
        chestBtn = document.createElement('div');
        chestBtn.dataset.chestLabel = '1';
        chestBtn.className = 'loot-label';
        this.worldLabelsEl.appendChild(chestBtn);
        chestBtn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          this.callbacks.onChestLabelClicked();
        });
      }
      const count = this.world.chest.grid.getPlacements().length;
      chestBtn.textContent =
        count > 0 ? `📦 Сундук Безднаря (${count}) [F]` : '📦 Сундук Безднаря [F]';
      const cProj = projectFn(this.world.chest.x, 1.18, this.world.chest.z);
      chestBtn.style.left = `${cProj.x}px`;
      chestBtn.style.top = `${cProj.y}px`;
      chestBtn.classList.toggle('hidden', !cProj.visible);
    } else if (chestBtn) {
      chestBtn.remove();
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

    this.mainMenuEl.classList.toggle('hidden', state !== 'MAIN_MENU');
    this.storyModalEl.classList.toggle('hidden', state !== 'STORY_PREVIEW');
    this.polygonHudEl.classList.toggle('hidden', state !== 'TEST_POLYGON' && state !== 'PAUSED');
    this.pauseModalEl.classList.toggle('hidden', state !== 'PAUSED' || settingsOpen);
    this.settingsModalEl.classList.toggle('hidden', !settingsOpen);

    this.chestDrawerEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || !this.world.chest.isOpen
    );
    this.inspectorEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' ||
        !this.stateMachine.isPolygonInspectorOpen() ||
        this.world.chest.isOpen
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
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    this.debugStatsEl.innerHTML =
      `<strong>FPS:</strong> ${Math.round(fps)} | <strong>Stamina:</strong> ${Math.round(p.stamina)}/${p.maxStamina}${p.staminaExhausted ? ' (EXHAUSTED)' : ''} | <strong>Dodge:</strong> ${p.dodgeCharges}/${this.world.dodgeProfile.maxCharges}<br/>` +
      `<strong>Pos XZ:</strong> (${p.position.x.toFixed(2)}, ${p.position.z.toFixed(2)}) | <strong>Speed:</strong> ${speed.toFixed(2)} m/s | <strong>Chest Open:</strong> ${this.world.chest.isOpen}`;

    const recent = this.logger.getTechnicalLogs().slice(-5);
    this.debugLogsEl.innerHTML = recent
      .map((e) => `[${e.level}] ${e.category}:${e.eventId} — ${e.message}`)
      .join('<br/>');
  }
}
