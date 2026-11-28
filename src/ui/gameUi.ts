import {
  GameSettings,
  LightingPresetId,
  ShadowQuality,
  createDefaultSettings,
} from '../core/config/settings';
import { InventorySystem, ItemInstance } from '../core/inventory/inventorySystem';
import {
  EquipmentSlotId,
  ItemAudioMaterial,
  STARTER_CHEST_LOOT_IDS,
} from '../core/items/itemDefinitions';
import { DiagnosticLogger } from '../core/logging/logger';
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
  onOpenChestClicked: () => void;
  onLootDropClicked: (dropId: string) => void;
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

const PAPERDOLL_SLOTS: readonly PaperdollSlotSpec[] = [
  { slot: 'mainHand', label: 'Оружие I', left: 26, top: 44, width: 68, height: 112 },
  { slot: 'gloves', label: 'Перчатки', left: 26, top: 168, width: 68, height: 68 },
  { slot: 'ringLeft', label: 'Кольцо', left: 108, top: 192, width: 44, height: 44 },

  { slot: 'helm', label: 'Шлем', left: 168, top: 14, width: 70, height: 68 },
  { slot: 'chest', label: 'Броня', left: 164, top: 90, width: 78, height: 104 },
  { slot: 'belt', label: 'Пояс', left: 164, top: 202, width: 78, height: 40 },

  { slot: 'amulet', label: 'Амулет', left: 254, top: 52, width: 44, height: 44 },
  { slot: 'ringRight', label: 'Кольцо', left: 254, top: 192, width: 44, height: 44 },

  { slot: 'cloak', label: 'Накидка', left: 314, top: 26, width: 68, height: 96 },
  { slot: 'offHand', label: 'Лев. рука', left: 314, top: 130, width: 68, height: 68 },
  { slot: 'boots', label: 'Сапоги', left: 314, top: 206, width: 68, height: 68 },
];

export class GameUiController {
  private readonly root: HTMLElement;
  private settings: GameSettings;
  private inventoryOpen = false;
  private lastRenderedInvVersion = -1;

  private mainMenuEl!: HTMLElement;
  private storyModalEl!: HTMLElement;
  private pauseModalEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private polygonHudEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private inventoryDrawerEl!: HTMLElement;
  private paperdollStageEl!: HTMLElement;
  private bagGridEl!: HTMLElement;
  private invStatsStripEl!: HTMLElement;
  private tooltipEl!: HTMLElement;
  private worldLabelsEl!: HTMLElement;
  private debugOverlayEl!: HTMLElement;
  private debugStatsEl!: HTMLElement;
  private debugLogsEl!: HTMLElement;

  // PoE 2 Bottom HUD refs
  private hpOrbFillEl!: HTMLElement;
  private hpReadoutEl!: HTMLElement;
  private mpOrbFillEl!: HTMLElement;
  private mpReadoutEl!: HTMLElement;
  private xpFillEl!: HTMLElement;
  private lmbSlotGlyphEl!: HTMLElement;
  private dodgePipsContainerEl!: HTMLElement;

  private readonly damageFloaters: FloatingDamageEntry[] = [];
  private draggedPayload:
    | { from: 'bag'; instanceId: string }
    | { from: 'equip'; slot: EquipmentSlotId }
    | null = null;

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
    this.bindStateEvents();
    this.syncVisibility();
  }

  public isInventoryOpen(): boolean {
    return this.inventoryOpen;
  }

  public toggleInventory(): boolean {
    this.inventoryOpen = !this.inventoryOpen;
    this.hideTooltip();
    this.syncVisibility();
    this.renderInventoryContents(true);
    return this.inventoryOpen;
  }

  public setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
    if (!open) this.hideTooltip();
    this.syncVisibility();
    if (open) this.renderInventoryContents(true);
  }

  public bindWorld(world: PolygonWorld): void {
    this.world = world;
    this.lastRenderedInvVersion = -1;
    this.renderInventoryContents(true);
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
          Версия 0.2.0 (Milestone 2) &bull; Инвентарь PoE 2, Боёвка ЛКМ, Сундук и 2-зарядный Перекат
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
          <p class="panel-desc">
            Загляните на <strong>Тест-полигон</strong>: откройте стартовый сундук, примерьте снаряжение в
            инвентаре <strong>[I]</strong>, протестируйте деревянный меч на <strong>ЛКМ</strong> и двойной перекат на <strong>Пробел</strong>!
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
            <div class="zone-name">Тест-полигон: Святилище Руин</div>
            <div class="zone-sub">
              WASD: Бег &bull; ЛКМ: Удар &bull; Space: Перекат &bull; F: Сундук/Лут &bull; I: Инвентарь
            </div>
          </div>
          <div class="hud-quick-buttons">
            <button id="btn-hud-inventory" class="small-btn primary">Инвентарь [I]</button>
            <button id="btn-hud-inspector" class="small-btn">Визуал [Tab]</button>
            <button id="btn-hud-debug" class="small-btn">Лог [F3]</button>
            <button id="btn-hud-pause" class="small-btn">Меню [Esc]</button>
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

          <div class="settings-section-title">Проверка Idle-анимаций и Шмота</div>
          <div style="display: flex; gap: 6px; margin-bottom: 6px;">
            <button id="btn-fidget-butt" class="small-btn" style="flex: 1; font-size: 11px;">Почесаться</button>
            <button id="btn-fidget-hand" class="small-btn" style="flex: 1; font-size: 11px;">Осмотреть руку</button>
          </div>
          <button id="btn-quick-equip-all" class="small-btn primary" style="width: 100%; margin-bottom: 6px;">
            Выдать и надеть весь сет сразу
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

        <!-- PATH OF EXILE 2 RIGHT-SIDE INVENTORY PANEL [I] -->
        <aside id="poe-inventory" class="poe-inventory-drawer hidden">
          <div class="inv-header">
            <span class="inv-title">Инвентарь Попаданца</span>
            <button id="btn-inv-close" class="small-btn" style="padding: 4px 10px;">✕</button>
          </div>

          <div id="inv-stats-strip" class="inv-stats-strip"></div>

          <div id="paperdoll-stage" class="paperdoll-stage">
            <div class="weapon-set-tabs">
              <span class="ws-tab">Набор I</span>
              <span class="ws-tab locked">Набор II</span>
            </div>
          </div>

          <div class="bag-grid-label">
            <span>Рюкзак (12 &times; 5)</span>
            <span>Клик / ПКМ — надеть или снять</span>
          </div>
          <div id="poe-bag-grid" class="poe-bag-grid"></div>
        </aside>

        <!-- DIAGNOSTICS OVERLAY [F3] -->
        <div id="debug-overlay" class="debug-overlay hidden">
          <div id="debug-stats"></div>
          <div id="debug-logs" class="debug-log-list"></div>
        </div>

        <!-- PATH OF EXILE 2 BOTTOM GOTHIC HUD DOCK -->
        <div class="poe-bottom-dock">
          <div class="vital-orb-wrap">
            <div id="orb-hp-text" class="vital-readout">100 / 100</div>
            <div class="vital-orb hp">
              <div id="orb-hp-fill" class="vital-orb-fill"></div>
              <div class="vital-orb-gloss"></div>
            </div>
          </div>

          <div class="dock-center">
            <div class="dodge-Roll-strip">
              <span class="dodge-caption">Перекат [Space]</span>
              <div id="dodge-pips" class="dodge-pips"></div>
            </div>

            <div class="dock-slots-row">
              <div class="flask-group">
                <div class="flask-slot life" title="Фляга Жизни"><span class="slot-bind">1</span>🧪</div>
                <div class="flask-slot mana" title="Фляга Маны"><span class="slot-bind">2</span>🧪</div>
              </div>

              <div class="skill-group">
                <div class="skill-slot active-lmb" title="Основная атака (ЛКМ)">
                  <span class="slot-bind">ЛКМ</span>
                  <span id="lmb-skill-glyph">✊</span>
                </div>
                <div class="skill-slot" title="Вторичное умение (ПКМ)"><span class="slot-bind">ПКМ</span>·</div>
                <div class="skill-slot" title="Умение Q"><span class="slot-bind">Q</span>·</div>
                <div class="skill-slot" title="Умение E"><span class="slot-bind">E</span>·</div>
                <div class="skill-slot" title="Умение R"><span class="slot-bind">R</span>·</div>
                <div id="btn-dock-bag" class="skill-slot bag-btn" title="Инвентарь [I]">
                  <span class="slot-bind">I</span>🎒
                </div>
              </div>
            </div>

            <div class="xp-bar-wrap">
              <span class="xp-level-tag">Ур. 1</span>
              <div class="xp-bar-track">
                <div id="xp-bar-fill" class="xp-bar-fill"></div>
                <div class="xp-bar-notches"></div>
              </div>
            </div>
          </div>

          <div class="vital-orb-wrap">
            <div id="orb-mp-text" class="vital-readout">50 / 50</div>
            <div class="vital-orb mp">
              <div id="orb-mp-fill" class="vital-orb-fill"></div>
              <div class="vital-orb-gloss"></div>
            </div>
          </div>
        </div>
      </section>

      <!-- FLOATING POE ITEM TOOLTIP -->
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

    this.mainMenuEl = this.q('#screen-main-menu');
    this.storyModalEl = this.q('#modal-story');
    this.pauseModalEl = this.q('#modal-pause');
    this.settingsModalEl = this.q('#modal-settings');
    this.polygonHudEl = this.q('#hud-polygon');
    this.inspectorEl = this.q('#polygon-inspector');
    this.inventoryDrawerEl = this.q('#poe-inventory');
    this.paperdollStageEl = this.q('#paperdoll-stage');
    this.bagGridEl = this.q('#poe-bag-grid');
    this.invStatsStripEl = this.q('#inv-stats-strip');
    this.tooltipEl = this.q('#poe-tooltip');
    this.worldLabelsEl = this.q('#world-labels');
    this.debugOverlayEl = this.q('#debug-overlay');
    this.debugStatsEl = this.q('#debug-stats');
    this.debugLogsEl = this.q('#debug-logs');

    this.hpOrbFillEl = this.q('#orb-hp-fill');
    this.hpReadoutEl = this.q('#orb-hp-text');
    this.mpOrbFillEl = this.q('#orb-mp-fill');
    this.mpReadoutEl = this.q('#orb-mp-text');
    this.xpFillEl = this.q('#xp-bar-fill');
    this.lmbSlotGlyphEl = this.q('#lmb-skill-glyph');
    this.dodgePipsContainerEl = this.q('#dodge-pips');

    this.wireMainMenu();
    this.wirePauseAndStory();
    this.wireSettingsModal();
    this.wirePolygonInspector();
    this.wireInventoryButtons();
    this.refreshSettingsControls();
    this.refreshInspectorState();
    this.renderInventoryContents(true);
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

    this.q('#btn-hud-pause').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.stateMachine.transitionTo('PAUSED');
    });

    this.q('#btn-hud-inspector').addEventListener('click', () => {
      this.callbacks.onUiSound();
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
      this.stateMachine.transitionTo('MAIN_MENU');
    });

    this.q('#btn-pause-quit').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onQuitGame();
    });
  }

  private wireInventoryButtons(): void {
    this.q('#btn-hud-inventory').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleInventory();
    });

    this.q('#btn-dock-bag').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.toggleInventory();
    });

    this.q('#btn-inv-close').addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.setInventoryOpen(false);
    });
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
      this.renderInventoryContents(true);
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

  public renderInventoryContents(force = false): void {
    const ver = this.world.inventory.getVersion();
    if (!force && ver === this.lastRenderedInvVersion) return;
    this.lastRenderedInvVersion = ver;

    const inv = this.world.inventory;
    const stats = inv.computeCharacterStats();

    // 1. Live Character Stats Strip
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
      const slotEl = document.createElement('div');
      slotEl.className = `eq-slot${equipped ? ' filled' : ''}`;
      slotEl.dataset.slot = spec.slot;
      slotEl.style.left = `${spec.left}px`;
      slotEl.style.top = `${spec.top}px`;
      slotEl.style.width = `${spec.width}px`;
      slotEl.style.height = `${spec.height}px`;

      if (equipped) {
        slotEl.draggable = true;
        slotEl.innerHTML = `
          <div class="eq-item-glyph">${equipped.def.iconGlyph}</div>
          <div class="eq-item-short">${equipped.def.name.split(' ')[0]}</div>
        `;
        this.attachTooltipHandlers(slotEl, equipped, 'Клик / ПКМ — снять в рюкзак');

        const handleUnequip = (e: MouseEvent) => {
          e.preventDefault();
          const res = inv.unequipSlotToBag(spec.slot);
          if (res.ok && res.audioMaterial) {
            this.world.syncVitalsWithEquipment();
            this.callbacks.onEquipAudio(res.audioMaterial, false);
            this.hideTooltip();
            this.renderInventoryContents(true);
          }
        };
        slotEl.addEventListener('click', handleUnequip);
        slotEl.addEventListener('contextmenu', handleUnequip);
        slotEl.addEventListener('dragstart', () => {
          this.draggedPayload = { from: 'equip', slot: spec.slot };
          this.hideTooltip();
        });
      } else {
        slotEl.innerHTML = `<span class="eq-slot-placeholder">${spec.label}</span>`;
      }

      slotEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        slotEl.classList.add('drag-over');
      });
      slotEl.addEventListener('dragleave', () => slotEl.classList.remove('drag-over'));
      slotEl.addEventListener('drop', (e) => {
        e.preventDefault();
        slotEl.classList.remove('drag-over');
        if (this.draggedPayload?.from === 'bag') {
          const res = inv.equipFromBag(this.draggedPayload.instanceId, spec.slot);
          if (res.ok && res.audioMaterial) {
            this.world.syncVitalsWithEquipment();
            this.callbacks.onEquipAudio(res.audioMaterial, true);
            this.renderInventoryContents(true);
          }
        }
        this.draggedPayload = null;
      });

      this.paperdollStageEl.appendChild(slotEl);
    }

    // 3. 12x5 Grid Cells + Placed Items
    this.bagGridEl.innerHTML = '';
    for (let r = 0; r < InventorySystem.ROWS; r++) {
      for (let c = 0; c < InventorySystem.COLS; c++) {
        const cell = document.createElement('div');
        cell.className = 'bag-cell';
        cell.addEventListener('dragover', (e) => {
          e.preventDefault();
          cell.classList.add('drag-over');
        });
        cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
        cell.addEventListener('drop', (e) => {
          e.preventDefault();
          cell.classList.remove('drag-over');
          if (!this.draggedPayload) return;
          if (this.draggedPayload.from === 'bag') {
            if (inv.moveBagItem(this.draggedPayload.instanceId, c, r)) {
              this.callbacks.onUiSound();
              this.renderInventoryContents(true);
            }
          } else if (this.draggedPayload.from === 'equip') {
            const res = inv.unequipSlotToBag(this.draggedPayload.slot, c, r);
            if (res.ok && res.audioMaterial) {
              this.world.syncVitalsWithEquipment();
              this.callbacks.onEquipAudio(res.audioMaterial, false);
              this.renderInventoryContents(true);
            }
          }
          this.draggedPayload = null;
        });
        this.bagGridEl.appendChild(cell);
      }
    }

    for (const placement of inv.getBagPlacements()) {
      const { item, col, row } = placement;
      const card = document.createElement('div');
      card.className = `bag-item-card rarity-${item.def.rarity}`;
      card.draggable = true;
      card.style.left = `${col * 34}px`;
      card.style.top = `${row * 34}px`;
      card.style.width = `${item.def.gridWidth * 34}px`;
      card.style.height = `${item.def.gridHeight * 34}px`;
      card.innerHTML = `<div class="eq-item-glyph">${item.def.iconGlyph}</div>`;

      this.attachTooltipHandlers(card, item, 'Клик / ПКМ — надеть на персонажа');

      const equipHandler = (e: MouseEvent) => {
        e.preventDefault();
        const res = inv.equipFromBag(item.instanceId);
        if (res.ok && res.audioMaterial) {
          this.world.syncVitalsWithEquipment();
          this.callbacks.onEquipAudio(res.audioMaterial, true);
          this.hideTooltip();
          this.renderInventoryContents(true);
        }
      };
      card.addEventListener('click', equipHandler);
      card.addEventListener('contextmenu', equipHandler);
      card.addEventListener('dragstart', () => {
        this.draggedPayload = { from: 'bag', instanceId: item.instanceId };
        this.hideTooltip();
      });

      this.bagGridEl.appendChild(card);
    }
  }

  private attachTooltipHandlers(el: HTMLElement, item: ItemInstance, actionHint: string): void {
    el.addEventListener('mouseenter', (e) => {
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
      this.positionTooltip(e.clientX, e.clientY);
    });

    el.addEventListener('mouseleave', () => {
      this.hideTooltip();
    });
  }

  private positionTooltip(clientX: number, clientY: number): void {
    const w = 292;
    const h = this.tooltipEl.offsetHeight || 190;
    const left = Math.max(10, Math.min(window.innerWidth - w - 12, clientX - w - 16));
    const top = Math.max(10, Math.min(window.innerHeight - h - 12, clientY - 24));
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl.classList.add('hidden');
  }

  /**
   * Per-frame update of PoE 2 Bottom HUD Orbs, Dodge Pips, LMB Skill Icon,
   * World Chest/Loot Labels, and Floating Damage Numbers.
   */
  public updateLiveHudAndProjections(
    dt: number,
    projectFn: (wx: number, wy: number, wz: number) => ScreenProjection
  ): void {
    if (this.stateMachine.getState() !== 'TEST_POLYGON') return;

    const p = this.world.player;
    const stats = this.world.inventory.computeCharacterStats();

    // 1. HP & Mana Orbs + XP Bar + LMB Icon
    const hpPct = p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 100;
    const mpPct = p.maxMana > 0 ? Math.round((p.mana / p.maxMana) * 100) : 100;
    this.hpOrbFillEl.style.height = `${hpPct}%`;
    this.hpReadoutEl.textContent = `${p.hp} / ${p.maxHp}`;
    this.mpOrbFillEl.style.height = `${mpPct}%`;
    this.mpReadoutEl.textContent = `${p.mana} / ${p.maxMana}`;
    this.xpFillEl.style.width = `${Math.round(p.xpRatio * 100)}%`;
    this.lmbSlotGlyphEl.textContent = stats.isUnarmed ? '✊' : '🗡';

    // 2. 2-Charge Mini Dodge Roll Bar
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

    if (this.inventoryOpen) {
      this.renderInventoryContents(false);
    }

    // 3. Reconcile World Chest Plaque & Ground Loot Nameplates
    this.syncWorldInteractiveLabels(projectFn);

    // 4. Animate Floating Damage Numbers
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

  private syncWorldInteractiveLabels(
    projectFn: (wx: number, wy: number, wz: number) => ScreenProjection
  ): void {
    // Chest Plaque
    let chestBtn = this.worldLabelsEl.querySelector<HTMLElement>('[data-chest-label]');
    if (!this.world.chest.isOpen) {
      if (!chestBtn) {
        chestBtn = document.createElement('div');
        chestBtn.dataset.chestLabel = '1';
        chestBtn.className = 'loot-label chest-label';
        chestBtn.textContent = '📦 Сундук Безднаря [Клик / F]';
        chestBtn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          this.callbacks.onOpenChestClicked();
        });
        this.worldLabelsEl.appendChild(chestBtn);
      }
      const cProj = projectFn(this.world.chest.x, 1.18, this.world.chest.z);
      chestBtn.style.left = `${cProj.x}px`;
      chestBtn.style.top = `${cProj.y}px`;
      chestBtn.classList.toggle('hidden', !cProj.visible);
    } else if (chestBtn) {
      chestBtn.remove();
    }

    // Ground Loot Nameplates
    const activeDropIds = new Set(this.world.groundDrops.map((d) => d.dropId));
    this.worldLabelsEl.querySelectorAll<HTMLElement>('[data-drop-id]').forEach((el) => {
      if (!activeDropIds.has(el.dataset.dropId!)) {
        el.remove();
      }
    });

    this.world.groundDrops.forEach((drop, idx) => {
      let labelEl = this.worldLabelsEl.querySelector<HTMLElement>(
        `[data-drop-id="${drop.dropId}"]`
      );
      if (!labelEl) {
        labelEl = document.createElement('div');
        labelEl.dataset.dropId = drop.dropId;
        labelEl.className = `loot-label rarity-${drop.rarity}`;
        labelEl.textContent = drop.name;
        labelEl.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          this.callbacks.onLootDropClicked(drop.dropId);
        });
        this.worldLabelsEl.appendChild(labelEl);
      }

      const k = drop.spawnAnim;
      const wx = drop.startX + (drop.x - drop.startX) * k;
      const wz = drop.startZ + (drop.z - drop.startZ) * k;
      const proj = projectFn(wx, 0.45 + (idx % 3) * 0.28, wz);
      labelEl.style.left = `${proj.x}px`;
      labelEl.style.top = `${proj.y}px`;
      labelEl.classList.toggle('hidden', !proj.visible);
    });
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

    this.inspectorEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || !this.stateMachine.isPolygonInspectorOpen()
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
      `<strong>FPS:</strong> ${Math.round(fps)} | <strong>Tick:</strong> ${this.world.getTickCount()} | <strong>Dodge:</strong> ${p.dodgeCharges}/${this.world.dodgeProfile.maxCharges} | <strong>Fidget:</strong> ${p.activeFidget}<br/>` +
      `<strong>Pos XZ:</strong> (${p.position.x.toFixed(2)}, ${p.position.z.toFixed(2)}) | <strong>Speed:</strong> ${speed.toFixed(2)} m/s | <strong>Bag Items:</strong> ${this.world.inventory.getBagPlacements().length}`;

    const recent = this.logger.getTechnicalLogs().slice(-5);
    this.debugLogsEl.innerHTML = recent
      .map((e) => `[${e.level}] ${e.category}:${e.eventId} — ${e.message}`)
      .join('<br/>');
  }
}
