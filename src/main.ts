import { GameSettings } from './core/config/settings';
import { globalLogger } from './core/logging/logger';
import { Vec2, clamp, distanceVec2 } from './core/math/vec2';
import { AppStateMachine } from './core/state/appStateMachine';
import { PolygonWorld } from './core/world/polygonWorld';
import { DesktopBridge } from './platform/desktopBridge';
import { ProceduralSoundscape } from './render/audio/soundscape';
import { WorldRenderer } from './render/pipeline/worldRenderer';
import { GameUiController } from './ui/gameUi';
import './ui/styles.css';

const MOVEMENT_KEY_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
]);

class BezdariGameApplication {
  private readonly bridge = new DesktopBridge();
  private readonly stateMachine = new AppStateMachine(globalLogger);
  private world: PolygonWorld;
  private settings!: GameSettings;
  private renderer!: WorldRenderer;
  private soundscape!: ProceduralSoundscape;
  private ui!: GameUiController;

  private readonly keysDown = new Set<string>();
  private pointerScreen = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  private lmbHeld = false;
  private lmbQueuedPulse = false;
  private dodgeQueuedPulse = false;

  private simAccumulator = 0;
  private lastFrameTime = performance.now();
  private smoothedFps = 60;
  private diagTimer = 0;

  constructor() {
    this.world = new PolygonWorld(4042026, globalLogger);
  }

  public async boot(): Promise<void> {
    globalLogger.recordGameEvent('SESSION_START', 'Bezdari RPG v0.0.1 booting', {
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
          this.clearAllInput();
          this.world.resetPlayerPosition();
        },
        onRegenerateSeed: (newSeed) => {
          this.clearAllInput();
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
        onEquipAudio: (material, equipping) => {
          this.soundscape.unlockAndStart();
          this.soundscape.playEquipMaterial(material, equipping);
        },
        onChestLabelClicked: () => {
          this.soundscape.unlockAndStart();
          const res = this.world.requestInteractChest();
          if (res === 'opened') {
            this.soundscape.playChestOpen();
            this.ui.onWorldChestOpened();
          } else if (res === 'closed') {
            this.soundscape.playEquipMaterial('wood', false);
            this.ui.syncVisibility();
          }
        },
        onChestClosedByUi: () => {
          if (this.world.closeChest()) {
            this.soundscape.playEquipMaterial('wood', false);
          }
        },
      }
    );

    if (this.settings.display.fullscreen) {
      void this.bridge.setFullscreen(true);
    }

    this.bindInputListeners();
    globalLogger.info('Bootstrap', 'BOOT_READY', 'Bezdari RPG v0.0.1 initialized successfully');

    this.lastFrameTime = performance.now();
    requestAnimationFrame(this.frameLoop);
  }

  private clearAllInput(): void {
    this.keysDown.clear();
    this.lmbHeld = false;
    this.lmbQueuedPulse = false;
    this.dodgeQueuedPulse = false;
    this.ui?.setAltInspectHeld(false);
  }

  private isInteractiveUiEvent(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        '.poe-inventory-drawer, .poe-chest-drawer, .poe-stats-drawer, .inspector-drawer, .poe-corner-left, .poe-corner-right, .poe-edge-xp, .hud-quick-buttons, .loot-label, .modal-backdrop, .menu-screen, .debug-overlay'
      )
    );
  }

  private bindInputListeners(): void {
    window.addEventListener('pointermove', (e) => {
      this.pointerScreen.x = e.clientX;
      this.pointerScreen.y = e.clientY;
    });

    window.addEventListener('pointerdown', (e) => {
      this.soundscape.unlockAndStart();
      this.pointerScreen.x = e.clientX;
      this.pointerScreen.y = e.clientY;

      if (this.stateMachine.getState() !== 'TEST_POLYGON') return;
      if (this.stateMachine.isSettingsOpen() || this.ui.isCodexModalOpen()) return;
      if (this.ui.hasActiveHeldItem()) return;
      if (this.isInteractiveUiEvent(e.target)) return;

      if (e.button === 0) {
        const groundHit = this.renderer.screenToGroundXZ(e.clientX, e.clientY);
        if (
          groundHit &&
          distanceVec2(groundHit, { x: this.world.chest.x, z: this.world.chest.z }) < 1.15
        ) {
          const res = this.world.requestInteractChest();
          if (res === 'opened') {
            this.soundscape.playChestOpen();
            this.ui.onWorldChestOpened();
          } else if (res === 'closed') {
            this.soundscape.playEquipMaterial('wood', false);
            this.ui.syncVisibility();
          }
          return;
        }

        this.lmbHeld = true;
        this.lmbQueuedPulse = true;
      }
    });

    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.button === 0) {
          this.lmbHeld = false;
        }
      },
      { capture: true }
    );

    window.addEventListener('pointercancel', () => {
      this.lmbHeld = false;
    });

    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.lmbHeld = false;
    });

    window.addEventListener(
      'keydown',
      (e) => {
        this.soundscape.unlockAndStart();

        // Alt key enables live [T5-T1] Tier & Roll Range inspection on hovered item tooltips!
        if (e.key === 'Alt') {
          e.preventDefault();
          this.ui.setAltInspectHeld(true);
          return;
        }

        if (e.metaKey) {
          this.clearAllInput();
          return;
        }

        if (e.code === 'Escape') {
          e.preventDefault();
          if (this.ui.isCodexModalOpen()) {
            this.ui.setCodexModalOpen(false);
            return;
          }
          if (this.ui.hasActiveHeldItem()) {
            this.ui.cancelHeldItem();
            return;
          }
          if (this.world.chest.isOpen) {
            this.world.closeChest();
            this.soundscape.playEquipMaterial('wood', false);
            this.ui.syncVisibility();
            return;
          }
          if (this.ui.isStatsOpen() || this.ui.isInventoryOpen()) {
            this.ui.setStatsSheetOpen(false);
            this.ui.setInventoryOpen(false);
            return;
          }
          this.clearAllInput();
          this.stateMachine.handleEscapeKey();
          return;
        }

        if (
          this.stateMachine.getState() === 'TEST_POLYGON' &&
          !this.stateMachine.isSettingsOpen() &&
          !this.ui.isCodexModalOpen()
        ) {
          if (e.code === 'KeyI' && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleInventory();
            return;
          }

          if (e.code === 'KeyC' && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleStatsSheet();
            return;
          }

          if (e.code === 'Space' && !e.repeat) {
            e.preventDefault();
            this.dodgeQueuedPulse = true;
            return;
          }

          if ((e.code === 'KeyF' || e.code === 'KeyE') && !e.repeat) {
            e.preventDefault();
            const res = this.world.requestInteractChest();
            if (res === 'opened') {
              this.soundscape.playChestOpen();
              this.ui.onWorldChestOpened();
            } else if (res === 'closed') {
              this.soundscape.playEquipMaterial('wood', false);
              this.ui.syncVisibility();
            }
            return;
          }

          if (e.code === 'Tab' && !e.repeat) {
            e.preventDefault();
            if (this.world.chest.isOpen) this.world.closeChest();
            this.ui.setStatsSheetOpen(false);
            this.stateMachine.togglePolygonInspector();
            this.ui.syncVisibility();
            return;
          }

          if (e.code === 'F3' && !e.repeat) {
            e.preventDefault();
            this.stateMachine.toggleDebugOverlay();
            this.ui.syncVisibility();
            this.ui.updateDiagnostics(this.smoothedFps);
            return;
          }
        }

        if (e.code === 'F11') {
          e.preventDefault();
          this.settings.display.fullscreen = !this.settings.display.fullscreen;
          void this.bridge.setFullscreen(this.settings.display.fullscreen);
          this.ui.syncExternalSettings(this.settings);
          void this.bridge.saveSettings(this.settings);
          return;
        }

        if (MOVEMENT_KEY_CODES.has(e.code)) {
          this.keysDown.add(e.code);
        }
      },
      { capture: true }
    );

    window.addEventListener(
      'keyup',
      (e) => {
        if (e.key === 'Alt') {
          this.ui.setAltInspectHeld(false);
        }
        this.keysDown.delete(e.code);
        if (e.key === 'Shift') {
          this.keysDown.delete('ShiftLeft');
          this.keysDown.delete('ShiftRight');
        }
      },
      { capture: true }
    );

    window.addEventListener('blur', () => this.clearAllInput());
    window.addEventListener('focus', () => this.clearAllInput());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearAllInput();
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (
          this.stateMachine.getState() !== 'TEST_POLYGON' ||
          this.stateMachine.isSettingsOpen() ||
          this.ui.isCodexModalOpen()
        ) {
          return;
        }
        if (
          e.target instanceof Element &&
          e.target.closest(
            '.inspector-drawer, .poe-inventory-drawer, .poe-chest-drawer, .poe-stats-drawer, .debug-overlay, .gothic-panel, .codex-modal-panel'
          )
        ) {
          return;
        }
        this.settings.gameplay.cameraZoom = clamp(
          this.settings.gameplay.cameraZoom + Math.sign(e.deltaY) * 0.95,
          6.2,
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
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) {
      if (this.keysDown.size > 0) this.clearAllInput();
      return { right: 0, forward: 0, sprint: false };
    }

    const w = this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0;
    const s = this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0;
    const d = this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0;
    const a = this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0;
    const sprint = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');

    return { right: d - a, forward: w - s, sprint };
  }

  private readonly frameLoop = (now: number): void => {
    const rawDt = Math.min(0.1, Math.max(0.0005, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.smoothedFps = this.smoothedFps * 0.92 + (1 / rawDt) * 0.08;

    const screen = this.stateMachine.getState();
    const simActive =
      screen === 'TEST_POLYGON' &&
      !this.stateMachine.isSettingsOpen() &&
      !this.ui.isCodexModalOpen();

    if (simActive) {
      this.simAccumulator += rawDt;
      const fixedDt = PolygonWorld.FIXED_DT;
      const axes = this.readMovementAxes();
      const azimuthRad = (this.settings.gameplay.cameraAzimuthDeg * Math.PI) / 180;
      const aimWorld: Vec2 | undefined =
        this.renderer.screenToGroundXZ(this.pointerScreen.x, this.pointerScreen.y) ?? undefined;

      let safetySteps = 0;
      while (this.simAccumulator >= fixedDt && safetySteps < 6) {
        const stepOut = this.world.step(
          {
            moveRight: axes.right,
            moveForward: axes.forward,
            sprint: axes.sprint,
            cameraAzimuthRad: azimuthRad,
            aimWorldPoint: aimWorld,
            attackRequested: this.lmbHeld || this.lmbQueuedPulse,
            dodgeRequested: this.dodgeQueuedPulse,
          },
          fixedDt
        );

        this.lmbQueuedPulse = false;
        this.dodgeQueuedPulse = false;

        if (stepOut.chestStateChanged === 'opened') {
          this.soundscape.playChestOpen();
          this.ui.onWorldChestOpened();
        } else if (stepOut.chestStateChanged === 'closed') {
          this.soundscape.playEquipMaterial('wood', false);
          this.ui.syncVisibility();
        }

        if (stepOut.dodgeTriggered) {
          this.soundscape.playDodgeRoll();
          this.renderer.environment.spawnFootstepDust(
            this.world.player.position,
            this.world.player.facingAngle,
            0,
            true
          );
        }
        if (stepOut.swingTriggered) {
          this.soundscape.playSwingWhoosh(stepOut.swingIsUnarmed);
        }
        for (const hit of stepOut.hits) {
          this.soundscape.playDummyImpact(hit.isCrit, hit.isUnarmed);
          this.renderer.environment.spawnDummyHitSplinters(hit.worldX, hit.worldZ, hit.isCrit);
          this.ui.spawnFloatingDamage(
            hit.worldX,
            hit.worldZ,
            hit.damage,
            hit.isCrit,
            hit.colorHex
          );
        }

        this.simAccumulator -= fixedDt;
        safetySteps++;
      }
    } else {
      this.simAccumulator = 0;
      this.lmbQueuedPulse = false;
      this.dodgeQueuedPulse = false;
    }

    const alpha = simActive ? this.simAccumulator / PolygonWorld.FIXED_DT : 1;
    const playerView = this.world.getInterpolatedPlayer(alpha);
    const isMenuDiorama = screen === 'MAIN_MENU' || screen === 'STORY_PREVIEW';

    this.renderer.renderFrame(playerView, rawDt, isMenuDiorama, (stepIdx, isBarefoot) => {
      this.soundscape.playFootstep(stepIdx, isBarefoot);
    });

    this.ui.updateLiveHudAndProjections(rawDt, playerView, (wx, wy, wz) =>
      this.renderer.projectWorldToScreen(wx, wy, wz)
    );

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
