import {
  GameSettings,
  LightingPresetId,
  ShadowQuality,
  createDefaultSettings,
} from '../core/config/settings';
import { DiagnosticLogger } from '../core/logging/logger';
import { AppStateMachine } from '../core/state/appStateMachine';
import { HeadgearStyle, PolygonWorld } from '../core/world/polygonWorld';

export interface UiCallbacks {
  onSettingsUpdated: (next: GameSettings) => void;
  onResetPlayer: () => void;
  onRegenerateSeed: (newSeed: number) => void;
  onQuitGame: () => void;
  onUiSound: (heavy?: boolean) => void;
}

export class GameUiController {
  private readonly root: HTMLElement;
  private settings: GameSettings;

  private mainMenuEl!: HTMLElement;
  private storyModalEl!: HTMLElement;
  private pauseModalEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private polygonHudEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private debugOverlayEl!: HTMLElement;
  private controlsHintEl!: HTMLElement;

  private debugStatsEl!: HTMLElement;
  private debugLogsEl!: HTMLElement;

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

  public bindWorld(world: PolygonWorld): void {
    this.world = world;
    this.refreshInspectorState();
  }

  public syncExternalSettings(next: GameSettings): void {
    this.settings = structuredClone(next);
    this.refreshSettingsControls();
    this.refreshInspectorState();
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
          <button id="btn-menu-play" class="gothic-btn">
            Играть
          </button>
          <button id="btn-menu-polygon" class="gothic-btn polygon-highlight">
            Тест-полигон <span class="btn-badge">DEV LAB</span>
          </button>
          <button id="btn-menu-settings" class="gothic-btn">
            Настройки
          </button>
          <button id="btn-menu-quit" class="gothic-btn danger">
            Выход
          </button>
        </nav>

        <div class="menu-footer">
          Версия 0.1.0 (Prototype M1) &bull; Движок: Simulation Core 60Hz + Valheim&times;D2 Shaders
        </div>
      </section>

      <!-- STORY PREVIEW MODAL ("ИГРАТЬ") -->
      <section id="modal-story" class="modal-backdrop hidden">
        <div class="gothic-panel">
          <h2 class="panel-title">Акт I: Падение с Сервера</h2>
          <p class="panel-desc">
            Сюжетная кампания и выбор аутентичных классов участников Discord-сервера откроются после
            утверждения базового визуала, света и плавности движения на <strong>Тест-полигоне</strong>.
          </p>
          <p class="panel-desc">
            Сейчас вы можете сразу перейти на <strong>Тест-полигон</strong>, побегать базовым странником на
            <strong>WASD</strong>, приблизить камеру колесом мыши и настроить атмосферу.
          </p>
          <div class="panel-actions">
            <button id="btn-story-back" class="small-btn">Назад в меню</button>
            <button id="btn-story-go-polygon" class="small-btn primary">Открыть Тест-полигон</button>
          </div>
        </div>
      </section>

      <!-- TEST POLYGON HUD -->
      <section id="hud-polygon" class="polygon-hud hidden">
        <div class="hud-top-bar">
          <div class="zone-plaque">
            <div class="zone-name">Тест-полигон: Святилище Руин</div>
            <div class="zone-sub">Базовая модель &bull; Проверка визуала Valheim &times; Diablo II и движения WASD</div>
          </div>
          <div class="hud-quick-buttons">
            <button id="btn-hud-inspector" class="small-btn primary">Лаборатория визуала [Tab]</button>
            <button id="btn-hud-debug" class="small-btn">Телеметрия [F3]</button>
            <button id="btn-hud-pause" class="small-btn">Меню [Esc]</button>
          </div>
        </div>

        <!-- VISUAL INSPECTOR DRAWER -->
        <aside id="polygon-inspector" class="inspector-drawer hidden">
          <div class="panel-title" style="font-size: 17px;">Лаборатория Визуала</div>
          <p class="panel-desc" style="margin-bottom: 10px; font-size: 12.5px;">
            Настраивайте освещение, туман, пикселизацию и экипировку модели прямо на ходу.
          </p>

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

          <div class="settings-section-title">Базовая модель героя</div>
          <div class="segmented-group">
            <button data-headgear="hood" class="seg-btn">Капюшон</button>
            <button data-headgear="helm" class="seg-btn">Шлем</button>
            <button data-headgear="bare" class="seg-btn">Без шлема</button>
          </div>

          <div class="setting-row" style="margin-top: 6px;">
            <label>Походный плащ</label>
            <input id="insp-cloak" type="checkbox" checked />
          </div>
          <div class="setting-row">
            <label>Поясной фонарь (Light Radius)</label>
            <input id="insp-lantern" type="checkbox" checked />
          </div>

          <div class="settings-section-title">Камера и Сцена</div>
          <div class="setting-row">
            <label>Угол камеры</label>
            <div class="setting-control">
              <input id="insp-azimuth" type="range" min="-180" max="180" step="5" />
              <span id="insp-azimuth-val" class="setting-val"></span>
            </div>
          </div>

          <div style="display: flex; gap: 8px; margin-top: 12px;">
            <button id="btn-insp-reset-pos" class="small-btn" style="flex: 1;">В центр</button>
            <button id="btn-insp-reseed" class="small-btn" style="flex: 1;">Новый Seed</button>
          </div>
        </aside>

        <!-- DIAGNOSTICS OVERLAY (F3) -->
        <div id="debug-overlay" class="debug-overlay hidden">
          <div id="debug-stats"></div>
          <div id="debug-logs" class="debug-log-list"></div>
        </div>

        <div id="controls-hint" class="controls-hint-bar">
          Движение: <span class="key-cap">W</span><span class="key-cap">A</span><span class="key-cap">S</span><span class="key-cap">D</span>
          &bull; Ускорение: <span class="key-cap">Shift</span>
          &bull; Камера: <span class="key-cap">Колесо мыши</span>
          &bull; Визуал: <span class="key-cap">Tab</span>
          &bull; Пауза: <span class="key-cap">Esc</span>
        </div>
      </section>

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

          <div class="settings-section-title">Интерфейс</div>
          <div class="setting-row">
            <label for="set-hints">Показывать подсказку клавиш внизу</label>
            <input id="set-hints" type="checkbox" />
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
    this.debugOverlayEl = this.q('#debug-overlay');
    this.controlsHintEl = this.q('#controls-hint');
    this.debugStatsEl = this.q('#debug-stats');
    this.debugLogsEl = this.q('#debug-logs');

    this.wireMainMenu();
    this.wirePauseAndStory();
    this.wireSettingsModal();
    this.wirePolygonInspector();
    this.refreshSettingsControls();
    this.refreshInspectorState();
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
      this.stateMachine.transitionTo('MAIN_MENU');
    });

    this.q('#btn-pause-quit').addEventListener('click', () => {
      this.callbacks.onUiSound(true);
      this.callbacks.onQuitGame();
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

    this.q<HTMLInputElement>('#set-hints').addEventListener('change', (e) => {
      this.settings.gameplay.showControlsOverlay = (e.target as HTMLInputElement).checked;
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-headgear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiSound();
        const style = btn.dataset.headgear as HeadgearStyle;
        this.world.setHeadgear(style);
        this.refreshInspectorState();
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

    this.q<HTMLInputElement>('#insp-cloak').addEventListener('change', (e) => {
      this.world.setCloakVisible((e.target as HTMLInputElement).checked);
    });

    this.q<HTMLInputElement>('#insp-lantern').addEventListener('change', (e) => {
      this.world.setLanternVisible((e.target as HTMLInputElement).checked);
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
    this.debugOverlayEl.classList.toggle(
      'hidden',
      state !== 'TEST_POLYGON' || !this.stateMachine.isDebugOverlayOpen()
    );
    this.controlsHintEl.classList.toggle('hidden', !this.settings.gameplay.showControlsOverlay);
  }

  private refreshSettingsControls(): void {
    const d = this.settings.display;
    const a = this.settings.audio;
    const g = this.settings.gameplay;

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

    this.q<HTMLInputElement>('#set-hints').checked = g.showControlsOverlay;
    this.controlsHintEl.classList.toggle('hidden', !g.showControlsOverlay);
  }

  private refreshInspectorState(): void {
    const d = this.settings.display;
    const g = this.settings.gameplay;

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === d.lightingPreset);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-headgear]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.headgear === this.world.player.headgear);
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

    this.q<HTMLInputElement>('#insp-cloak').checked = this.world.player.cloakVisible;
    this.q<HTMLInputElement>('#insp-lantern').checked = this.world.player.lanternVisible;
  }

  public updateDiagnostics(fps: number): void {
    if (!this.stateMachine.isDebugOverlayOpen()) return;
    const p = this.world.player;
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    this.debugStatsEl.innerHTML =
      `<strong>FPS:</strong> ${Math.round(fps)} | <strong>Sim Tick:</strong> ${this.world.getTickCount()} (60 Hz) | <strong>Seed:</strong> ${this.world.seed}<br/>` +
      `<strong>Pos XZ:</strong> (${p.position.x.toFixed(2)}, ${p.position.z.toFixed(2)}) | <strong>Speed:</strong> ${speed.toFixed(2)} m/s | <strong>Steps:</strong> ${p.stepCount}`;

    const recent = this.logger.getTechnicalLogs().slice(-6);
    this.debugLogsEl.innerHTML = recent
      .map((e) => `[${e.level}] ${e.category}:${e.eventId} — ${e.message}`)
      .join('<br/>');
  }
}
