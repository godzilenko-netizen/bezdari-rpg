import { GameSettings } from './core/config/settings';
import { globalLogger } from './core/logging/logger';
import { clamp } from './core/math/vec2';
import { AppStateMachine } from './core/state/appStateMachine';
import { PolygonWorld } from './core/world/polygonWorld';
import { DesktopBridge } from './platform/desktopBridge';
import { ProceduralSoundscape } from './render/audio/soundscape';
import { WorldRenderer } from './render/pipeline/worldRenderer';
import { GameUiController } from './ui/gameUi';
import './ui/styles.css';

class BezdariGameApplication {
  private readonly bridge = new DesktopBridge();
  private readonly stateMachine = new AppStateMachine(globalLogger);
  private world: PolygonWorld;
  private settings!: GameSettings;
  private renderer!: WorldRenderer;
  private soundscape!: ProceduralSoundscape;
  private ui!: GameUiController;

  private readonly keysDown = new Set<string>();
  private simAccumulator = 0;
  private lastFrameTime = performance.now();
  private smoothedFps = 60;
  private diagTimer = 0;

  constructor() {
    this.world = new PolygonWorld(4042026, globalLogger);
  }

  public async boot(): Promise<void> {
    globalLogger.recordGameEvent('SESSION_START', 'Bezdari RPG booting', {
      nativeExe: this.bridge.isNativeExe,
    });

    this.settings = await this.bridge.loadSettings();
    this.soundscape = new ProceduralSoundscape(this.settings.audio);

    const renderContainer = document.getElementById('render-root');
    const uiContainer = document.getElementById('ui-root');
    if (!renderContainer || !uiContainer) {
      throw new Error('Fatal: Missing root mount containers in index.html');
    }

    this.renderer = new WorldRenderer(renderContainer, this.world, this.settings);

    this.ui = new GameUiController(
      uiContainer,
      this.stateMachine,
      this.world,
      this.settings,
      globalLogger,
      {
        onSettingsUpdated: (next) => {
          const fullscreenChanged = next.display.fullscreen !== this.settings.display.fullscreen;
          this.settings = next;
          this.renderer.applySettings(this.settings);
          this.soundscape.applySettings(this.settings.audio);
          void this.bridge.saveSettings(this.settings);
          if (fullscreenChanged) {
            void this.bridge.setFullscreen(this.settings.display.fullscreen);
          }
          globalLogger.recordGameEvent('SETTINGS_CHANGED', 'Settings updated by user');
        },
        onResetPlayer: () => {
          this.world.resetPlayerPosition();
        },
        onRegenerateSeed: (newSeed) => {
          this.world = new PolygonWorld(newSeed, globalLogger);
          this.renderer.rebuildForWorld(this.world);
          this.ui.bindWorld(this.world);
        },
        onQuitGame: () => {
          void this.bridge.quitApplication();
        },
        onUiSound: (heavy) => {
          this.soundscape.unlockAndStart();
          this.soundscape.playUiClick(heavy);
        },
      }
    );

    if (this.settings.display.fullscreen) {
      void this.bridge.setFullscreen(true);
    }

    this.bindInputListeners();
    globalLogger.info('Bootstrap', 'BOOT_READY', 'Bezdari RPG initialized successfully');

    this.lastFrameTime = performance.now();
    requestAnimationFrame(this.frameLoop);
  }

  private bindInputListeners(): void {
    window.addEventListener('pointerdown', () => {
      this.soundscape.unlockAndStart();
    });

    window.addEventListener('keydown', (e) => {
      this.soundscape.unlockAndStart();

      if (e.code === 'Escape') {
        e.preventDefault();
        this.stateMachine.handleEscapeKey();
        this.keysDown.clear();
        return;
      }

      if (e.code === 'Tab' && this.stateMachine.getState() === 'TEST_POLYGON') {
        e.preventDefault();
        this.stateMachine.togglePolygonInspector();
        this.ui.syncVisibility();
        return;
      }

      if (e.code === 'F3' && this.stateMachine.getState() === 'TEST_POLYGON') {
        e.preventDefault();
        this.stateMachine.toggleDebugOverlay();
        this.ui.syncVisibility();
        return;
      }

      if (e.code === 'F11') {
        e.preventDefault();
        this.settings.display.fullscreen = !this.settings.display.fullscreen;
        void this.bridge.setFullscreen(this.settings.display.fullscreen);
        this.ui.syncExternalSettings(this.settings);
        void this.bridge.saveSettings(this.settings);
        return;
      }

      this.keysDown.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (
          this.stateMachine.getState() !== 'TEST_POLYGON' ||
          this.stateMachine.isSettingsOpen()
        ) {
          return;
        }
        // Do not hijack scroll inside scrollable UI panels
        if (
          e.target instanceof Element &&
          e.target.closest('.inspector-drawer, .debug-overlay, .gothic-panel')
        ) {
          return;
        }
        this.settings.gameplay.cameraZoom = clamp(
          this.settings.gameplay.cameraZoom + Math.sign(e.deltaY) * 0.95,
          6.5,
          21.5
        );
        this.renderer.applySettings(this.settings);
        void this.bridge.saveSettings(this.settings);
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      this.renderer.handleResize();
    });
  }

  private readMovementAxes(): { right: number; forward: number; sprint: boolean } {
    const w = this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0;
    const s = this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0;
    const d = this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0;
    const a = this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0;
    const sprint = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');

    return {
      right: d - a,
      forward: w - s,
      sprint,
    };
  }

  private readonly frameLoop = (now: number): void => {
    const rawDt = Math.min(0.1, Math.max(0.0005, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.smoothedFps = this.smoothedFps * 0.92 + (1 / rawDt) * 0.08;

    const screen = this.stateMachine.getState();
    const simActive = screen === 'TEST_POLYGON' && !this.stateMachine.isSettingsOpen();

    if (simActive) {
      this.simAccumulator += rawDt;
      const fixedDt = PolygonWorld.FIXED_DT;
      const axes = this.readMovementAxes();
      const azimuthRad = (this.settings.gameplay.cameraAzimuthDeg * Math.PI) / 180;

      let safetySteps = 0;
      while (this.simAccumulator >= fixedDt && safetySteps < 6) {
        this.world.step(
          {
            moveRight: axes.right,
            moveForward: axes.forward,
            sprint: axes.sprint,
            cameraAzimuthRad: azimuthRad,
          },
          fixedDt
        );
        this.simAccumulator -= fixedDt;
        safetySteps++;
      }
    } else {
      this.simAccumulator = 0;
    }

    const alpha = simActive ? this.simAccumulator / PolygonWorld.FIXED_DT : 1;
    const playerView = this.world.getInterpolatedPlayer(alpha);
    const isMenuDiorama = screen === 'MAIN_MENU' || screen === 'STORY_PREVIEW';

    this.renderer.renderFrame(playerView, rawDt, isMenuDiorama, (stepIdx) => {
      this.soundscape.playStoneFootstep(stepIdx);
    });

    this.diagTimer += rawDt;
    if (this.diagTimer >= 0.2) {
      this.diagTimer = 0;
      this.ui.updateDiagnostics(this.smoothedFps);
    }

    requestAnimationFrame(this.frameLoop);
  };
}

const app = new BezdariGameApplication();
void app.boot().catch((err) => {
  globalLogger.fatal('Bootstrap', 'BOOT_CRASH', 'Unhandled error during startup', {
    error: String(err),
  });
});
