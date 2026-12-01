import { GameSettings } from './core/config/settings';
import { globalLogger } from './core/logging/logger';
import { Vec2, clamp } from './core/math/vec2';
import { HotbarSlotId } from './core/skills/activeSkillsAndSockets';
import { AppStateMachine } from './core/state/appStateMachine';
import { InteractiveStationKind, PolygonWorld } from './core/world/polygonWorld';
import { DesktopBridge } from './platform/desktopBridge';
import { ProceduralSoundscape } from './render/audio/soundscape';
import { mountAssetInspectionStudio } from './render/debug/assetInspectionStudio';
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
  private rmbHeld = false;
  private lmbQueuedPulse = false;
  private queuedSkillSlot: HotbarSlotId | undefined = undefined;
  private dodgeQueuedPulse = false;

  private simAccumulator = 0;
  private lastFrameTime = performance.now();
  private smoothedFps = 60;
  private diagTimer = 0;

  constructor() {
    this.world = new PolygonWorld(4042026, globalLogger);
  }

  private playStationSound(kind: InteractiveStationKind, opened: boolean): void {
    if (kind === 'chest') {
      if (opened) this.soundscape.playChestOpen();
      else this.soundscape.playEquipMaterial('wood', false);
    } else if (kind === 'craft') {
      this.soundscape.playEquipMaterial('iron', opened);
    } else if (kind === 'generator') {
      this.soundscape.playEquipMaterial('lantern_chain', opened);
    } else {
      this.soundscape.playEquipMaterial('jewelry', opened);
    }
  }

  private handleStationInteraction(kind: InteractiveStationKind): void {
    this.soundscape.unlockAndStart();
    const res = this.world.requestInteractStation(kind);
    if (res === 'opened') {
      this.playStationSound(kind, true);
      this.ui.onWorldStationOpened(kind);
    } else if (res === 'closed') {
      this.playStationSound(kind, false);
      this.ui.syncVisibility();
    }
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

    if (new URLSearchParams(window.location.search).get('studio') === '1') {
      mountAssetInspectionStudio(renderContainer, uiContainer);
      return;
    }

    this.renderer = new WorldRenderer(renderContainer, this.world, this.settings);
    void this.world.initNavigation();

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
          void this.world.initNavigation();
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
        onStationLabelClicked: (kind) => {
          this.handleStationInteraction(kind);
        },
        onStationClosedByUi: () => {
          const closed = this.world.closeAllStations();
          if (closed) {
            this.playStationSound(closed, false);
          }
        },
        onHotbarSkillClicked: (slot) => {
          this.soundscape.unlockAndStart();
          if (slot === 'LMB') {
            this.lmbQueuedPulse = true;
          } else {
            this.queuedSkillSlot = slot;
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
    this.rmbHeld = false;
    this.lmbQueuedPulse = false;
    this.queuedSkillSlot = undefined;
    this.dodgeQueuedPulse = false;
    this.ui?.setAltInspectHeld(false);
  }

  private isInteractiveUiEvent(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        '.poe-inventory-drawer, .poe-chest-drawer, .poe-station-drawer, .poe-stats-drawer, .build-window-backdrop, .skills-floating-panel, .hotbar-slot-popover, .inspector-drawer, .poe-corner-left, .poe-corner-right, .poe-edge-xp, .poe-level-plaque, .hud-quick-buttons, .loot-label, .modal-backdrop, .menu-screen, .debug-overlay'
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
      if (this.ui.isAnyBuildWindowOpen()) return;
      if (this.ui.hasActiveHeldItem()) return;
      if (this.isInteractiveUiEvent(e.target)) return;

      if (e.button === 0) {
        const groundHit = this.renderer.screenToGroundXZ(e.clientX, e.clientY);
        if (groundHit) {
          const clickedStation = this.world.findClickedStationAtWorldPoint(groundHit);
          if (clickedStation) {
            this.handleStationInteraction(clickedStation);
            return;
          }
        }

        this.lmbHeld = true;
        this.lmbQueuedPulse = true;
      } else if (e.button === 2) {
        this.rmbHeld = true;
        this.queuedSkillSlot = 'RMB';
      } else if (e.button === 1) {
        e.preventDefault();
        this.queuedSkillSlot = 'MMB';
      }
    });

    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.button === 0) {
          this.lmbHeld = false;
        } else if (e.button === 2) {
          this.rmbHeld = false;
        }
      },
      { capture: true }
    );

    window.addEventListener('pointercancel', () => {
      this.lmbHeld = false;
      this.rmbHeld = false;
    });

    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.lmbHeld = false;
    });

    window.addEventListener(
      'keydown',
      (e) => {
        this.soundscape.unlockAndStart();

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
          if (this.ui.hasActiveSkillDrag()) {
            this.ui.cancelSkillDrag();
            return;
          }
          if (this.ui.isHotbarPopoverOpen()) {
            this.ui.closeHotbarPopover();
            return;
          }
          if (this.ui.hasActiveHeldItem()) {
            this.ui.cancelHeldItem();
            return;
          }
          if (this.ui.isAnyBuildWindowOpen()) {
            this.soundscape.playUiClick();
            this.ui.openBuildWindow('none');
            return;
          }
          const activeStation = this.world.closeAllStations();
          if (activeStation) {
            this.playStationSound(activeStation, false);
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
          if (e.code === 'Digit1' && !e.repeat) {
            e.preventDefault();
            const res = this.world.useFlask('flaskLife');
            if (res.ok) this.soundscape.playUiClick(true);
            return;
          }

          if (e.code === 'Digit2' && !e.repeat) {
            e.preventDefault();
            const res = this.world.useFlask('flaskMana');
            if (res.ok) this.soundscape.playUiClick(true);
            return;
          }

          if (e.code === 'KeyP' && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleBuildWindow('passives');
            return;
          }

          if (e.code === 'KeyK' && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleBuildWindow('active_tree');
            return;
          }

          if (e.code === 'KeyG' && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleBuildWindow('sockets');
            return;
          }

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

          // Active combat skill hotkeys (Q, E when bound, R, T, V)
          if (
            !this.ui.isAnyBuildWindowOpen() &&
            (e.code === 'KeyQ' ||
              e.code === 'KeyR' ||
              e.code === 'KeyT' ||
              e.code === 'KeyV') &&
            !e.repeat
          ) {
            e.preventDefault();
            this.queuedSkillSlot = e.code as HotbarSlotId;
            return;
          }

          if (e.code === 'KeyE' && !e.repeat) {
            e.preventDefault();
            if (!this.ui.isAnyBuildWindowOpen() && this.world.inventory.getHotbarBindings().KeyE) {
              this.queuedSkillSlot = 'KeyE';
              return;
            }
            const nearest = this.world.requestInteractNearestStation();
            if (nearest.result === 'opened') {
              this.playStationSound(nearest.kind, true);
              this.ui.onWorldStationOpened(nearest.kind);
            } else if (nearest.result === 'closed') {
              this.playStationSound(nearest.kind, false);
              this.ui.syncVisibility();
            }
            return;
          }

          if (e.code === 'KeyF' && !e.repeat) {
            e.preventDefault();
            const nearest = this.world.requestInteractNearestStation();
            if (nearest.result === 'opened') {
              this.playStationSound(nearest.kind, true);
              this.ui.onWorldStationOpened(nearest.kind);
            } else if (nearest.result === 'closed') {
              this.playStationSound(nearest.kind, false);
              this.ui.syncVisibility();
            }
            return;
          }

          if (e.code === 'Tab' && !e.repeat) {
            e.preventDefault();
            this.world.closeAllStations();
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
            '.inspector-drawer, .poe-inventory-drawer, .poe-chest-drawer, .poe-station-drawer, .poe-stats-drawer, .build-window-backdrop, .skills-floating-panel, .hotbar-slot-popover, .debug-overlay, .gothic-panel, .codex-modal-panel'
          )
        ) {
          return;
        }
        this.settings.gameplay.cameraZoom = clamp(
          this.settings.gameplay.cameraZoom + Math.sign(e.deltaY) * 0.95,
          5.6,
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
        const slotReq = this.queuedSkillSlot ?? (this.rmbHeld ? 'RMB' : undefined);
        const stepOut = this.world.step(
          {
            moveRight: axes.right,
            moveForward: axes.forward,
            sprint: axes.sprint,
            cameraAzimuthRad: azimuthRad,
            aimWorldPoint: aimWorld,
            attackRequested: this.lmbHeld || this.lmbQueuedPulse,
            requestedSkillSlot: slotReq,
            dodgeRequested: this.dodgeQueuedPulse,
          },
          fixedDt
        );

        this.lmbQueuedPulse = false;
        this.queuedSkillSlot = undefined;
        this.dodgeQueuedPulse = false;

        if (stepOut.stationOpened) {
          this.playStationSound(stepOut.stationOpened, true);
          this.ui.onWorldStationOpened(stepOut.stationOpened);
        } else if (stepOut.stationClosed) {
          this.playStationSound(stepOut.stationClosed, false);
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
        for (const burst of stepOut.skillBursts) {
          this.soundscape.playSkillBurst();
          this.renderer.environment.spawnSkillBurstEffect(
            burst.x,
            burst.z,
            burst.radius,
            burst.colorHex
          );
        }
        for (const hit of stepOut.hits) {
          this.soundscape.playDummyImpact(hit.isCrit, hit.isUnarmed);
          if (hit.targetKind === 'goblin') {
            this.renderer.environment.spawnBloodImpact(
              hit.worldX,
              hit.worldZ,
              hit.impactAngle,
              hit.isCrit,
              hit.isKill
            );
            this.renderer.addHeroBloodSplatter(hit.isKill);
          } else if (hit.targetKind === 'skeleton_archer') {
            this.renderer.environment.spawnBoneShatter(
              hit.worldX,
              hit.worldZ,
              hit.impactAngle,
              hit.isCrit,
              hit.isKill
            );
          } else {
            this.renderer.environment.spawnDummyHitSplinters(hit.worldX, hit.worldZ, hit.isCrit);
          }
          this.ui.spawnFloatingDamage(
            hit.worldX,
            hit.worldZ,
            hit.damage,
            hit.isCrit,
            hit.colorHex
          );
        }
        for (const ph of stepOut.playerHitsTaken) {
          if (ph.evaded) {
            this.ui.spawnFloatingDamage(ph.worldX, ph.worldZ, 'Уворот', false, '#68d391');
          } else if (ph.blocked) {
            this.soundscape.playEquipMaterial('iron', true);
            this.ui.spawnFloatingDamage(ph.worldX, ph.worldZ, `Блок (${ph.damage})`, false, '#90cdf4');
          } else {
            this.soundscape.playDummyImpact(ph.knockedDown || ph.killedPlayer, true);
            this.ui.spawnFloatingDamage(ph.worldX, ph.worldZ, `-${ph.damage}`, false, '#fc8181');
            if (ph.knockedDown) {
              this.renderer.environment.spawnFootstepDust(
                this.world.player.position,
                this.world.player.facingAngle,
                0,
                true
              );
              this.ui.spawnFloatingDamage(
                ph.worldX,
                ph.worldZ,
                'СБИТ С НОГ! (4с)',
                true,
                '#ff9b42'
              );
            }
            if (ph.killedPlayer) {
              this.clearAllInput();
            }
          }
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

    const hoveredEnemyId =
      simActive && !this.ui.isAnyBuildWindowOpen()
        ? this.renderer.pickHoveredEnemy(this.pointerScreen.x, this.pointerScreen.y)
        : null;
    document.body.style.cursor = hoveredEnemyId ? 'crosshair' : '';

    this.renderer.renderFrame(
      playerView,
      rawDt,
      isMenuDiorama,
      hoveredEnemyId,
      (stepIdx, isBarefoot) => {
        this.soundscape.playFootstep(stepIdx, isBarefoot);
      }
    );

    this.ui.updateLiveHudAndProjections(rawDt, playerView, hoveredEnemyId, (wx, wy, wz) =>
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
