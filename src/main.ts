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
    globalLogger.recordGameEvent('SESSION_START', 'Bezdari RPG M2 booting', {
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
        onEquipAudio: (material, equipping) => {
          this.soundscape.unlockAndStart();
          this.soundscape.playEquipMaterial(material, equipping);
        },
        onOpenChestClicked: () => {
          this.soundscape.unlockAndStart();
          if (this.world.openStarterChest(true)) {
            this.soundscape.playChestOpen();
          }
        },
        onLootDropClicked: (dropId) => {
          this.soundscape.unlockAndStart();
          const mat = this.world.pickupGroundDrop(dropId, true);
          if (mat) {
            this.soundscape.playEquipMaterial(mat, true);
            this.ui.renderInventoryContents(true);
          }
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

  private isInteractiveUiEvent(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        '.poe-inventory-drawer, .inspector-drawer, .poe-bottom-dock, .hud-quick-buttons, .loot-label, .modal-backdrop, .menu-screen, .debug-overlay'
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
      if (this.stateMachine.isSettingsOpen()) return;
      if (this.isInteractiveUiEvent(e.target)) return;

      if (e.button === 0) {
        // Check if player clicked directly on the closed 3D chest mesh area
        const groundHit = this.renderer.screenToGroundXZ(e.clientX, e.clientY);
        if (
          groundHit &&
          !this.world.chest.isOpen &&
          distanceVec2(groundHit, { x: this.world.chest.x, z: this.world.chest.z }) < 1.15 &&
          distanceVec2(this.world.player.position, { x: this.world.chest.x, z: this.world.chest.z }) < 3.5
        ) {
          if (this.world.openStarterChest(true)) {
            this.soundscape.playChestOpen();
          }
          return;
        }

        this.lmbHeld = true;
        this.lmbQueuedPulse = true;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) {
        this.lmbHeld = false;
      }
    });

    window.addEventListener('keydown', (e) => {
      this.soundscape.unlockAndStart();

      if (e.code === 'Escape') {
        e.preventDefault();
        if (this.ui.isInventoryOpen()) {
          this.ui.setInventoryOpen(false);
          return;
        }
        this.stateMachine.handleEscapeKey();
        this.keysDown.clear();
        this.lmbHeld = false;
        return;
      }

      if (this.stateMachine.getState() === 'TEST_POLYGON' && !this.stateMachine.isSettingsOpen()) {
        if (e.code === 'KeyI' && !e.repeat) {
          e.preventDefault();
          this.soundscape.playUiClick();
          this.ui.toggleInventory();
          return;
        }

        if (e.code === 'Space' && !e.repeat) {
          e.preventDefault();
          this.dodgeQueuedPulse = true;
          return;
        }

        if ((e.code === 'KeyF' || e.code === 'KeyE') && !e.repeat) {
          e.preventDefault();
          if (!this.world.chest.isOpen && this.world.openStarterChest(false)) {
            this.soundscape.playChestOpen();
            return;
          }
          const pickedMat = this.world.pickupNearestDrop();
          if (pickedMat) {
            this.soundscape.playEquipMaterial(pickedMat, true);
            this.ui.renderInventoryContents(true);
          }
          return;
        }

        if (e.code === 'Tab' && !e.repeat) {
          e.preventDefault();
          this.stateMachine.togglePolygonInspector();
          this.ui.syncVisibility();
          return;
        }

        if (e.code === 'F3' && !e.repeat) {
          e.preventDefault();
          this.stateMachine.toggleDebugOverlay();
          this.ui.syncVisibility();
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

      this.keysDown.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.lmbHeld = false;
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
        if (
          e.target instanceof Element &&
          e.target.closest('.inspector-drawer, .poe-inventory-drawer, .debug-overlay, .gothic-panel')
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
    const simActive = screen === 'TEST_POLYGON' && !this.stateMachine.isSettingsOpen();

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
          this.ui.spawnFloatingDamage(hit.worldX, hit.worldZ, hit.damage, hit.isCrit);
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

    this.ui.updateLiveHudAndProjections(rawDt, (wx, wy, wz) =>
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
