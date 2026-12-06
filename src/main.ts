import { GameSettings } from './core/config/settings';
import { globalLogger } from './core/logging/logger';
import { Vec2, clamp } from './core/math/vec2';
import {
  SaveGameSnapshotV1,
  getSaveSummary,
  hydrateWorldSave,
  isValidSaveSnapshotV1,
  serializeWorldSave,
} from './core/persistence/saveSystem';
import { HotbarSlotId } from './core/skills/activeSkillsAndSockets';
import { AppStateMachine } from './core/state/appStateMachine';
import { InteractiveStationKind, PolygonWorld } from './core/world/polygonWorld';
import { DesktopBridge } from './platform/desktopBridge';
import { ProceduralSoundscape } from './render/audio/soundscape';
import { mountAssetInspectionStudio } from './render/debug/assetInspectionStudio';
import { ScreenRenderMode, WorldRenderer } from './render/pipeline/worldRenderer';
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
  private zoomSaveTimer: number | null = null;
  private cachedSaveSnapshot: SaveGameSnapshotV1 | null = null;

  constructor() {
    this.world = new PolygonWorld(4042026, globalLogger);
  }

  private async saveCharacterNow(silent = true): Promise<boolean> {
    const snap = serializeWorldSave(this.world);
    this.cachedSaveSnapshot = snap;
    const ok = await this.bridge.saveCharacterSave(snap);
    this.ui?.setSaveSummary(getSaveSummary(snap));
    if (!silent && ok) {
      this.ui?.spawnFloatingDamage(
        this.world.player.position.x,
        this.world.player.position.z,
        'Сохранено ✓',
        false,
        '#68d391'
      );
    }
    return ok;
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

  private completeZoneTransition(bannerText: string): void {
    this.clearAllInput();
    this.ui.triggerZoneFade();
    this.soundscape.playLevelUpChime();
    void this.world.initNavigation();
    this.renderer.syncEnvironmentMode('GAMEPLAY');
    this.renderer.snapCameraToPlayer();
    this.ui.syncVisibility();
    this.ui.onInventoryMutated();
    this.ui.spawnFloatingDamage(
      this.world.player.position.x,
      this.world.player.position.z,
      bannerText,
      true,
      '#F6AD55'
    );
    void this.saveCharacterNow(true);
  }

  private handleAct1KeyInteraction(): void {
    const res = this.world.interactAct1Nearest();
    if (res.action === 'loot') {
      this.soundscape.playEquipMaterial('iron', true);
      this.ui.onInventoryMutated();
      void this.saveCharacterNow(true);
    } else if (res.action === 'enter_hub') {
      this.completeZoneTransition('Лагерь у частокола');
    } else if (res.action === 'enter_act1') {
      this.completeZoneTransition('Пепельный тракт');
    } else if (res.action === 'stash') {
      this.playStationSound('chest', this.world.chest.isOpen);
      if (this.world.chest.isOpen) {
        this.ui.onWorldStationOpened('chest');
      } else {
        this.ui.syncVisibility();
      }
    } else if (res.action === 'waypoint') {
      this.soundscape.playLevelUpChime();
      this.renderer.environment.spawnLevelUpEffect(
        this.world.player.position.x,
        this.world.player.position.z
      );
      this.ui.spawnFloatingDamage(
        this.world.player.position.x,
        this.world.player.position.z,
        'Обелиск активирован ✓',
        true,
        '#38bdf8'
      );
      void this.saveCharacterNow(true);
    } else if (res.action === 'npc') {
      this.soundscape.playUiClick(true);
      this.ui.renderHubNpcDrawerDom();
      this.ui.syncVisibility();
    }
  }

  public async boot(): Promise<void> {
    globalLogger.recordGameEvent('SESSION_START', 'Bezdari RPG v0.0.1 booting', {
      nativeExe: this.bridge.isNativeExe,
    });

    this.settings = await this.bridge.loadSettings();
    this.soundscape = new ProceduralSoundscape(this.settings.audio);

    const rawSave = await this.bridge.loadCharacterSave();
    if (isValidSaveSnapshotV1(rawSave)) {
      this.cachedSaveSnapshot = rawSave;
    }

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
        onContinueSavedGame: () => {
          this.soundscape.unlockAndStart();
          this.clearAllInput();
          if (this.cachedSaveSnapshot) {
            hydrateWorldSave(this.world, this.cachedSaveSnapshot);
            void this.world.initNavigation();
            this.renderer.rebuildForWorld(this.world);
            this.ui.bindWorld(this.world);
            this.ui.onInventoryMutated();
          }
          this.stateMachine.transitionTo('TEST_POLYGON');
        },
        onOpenClassSelect: () => {
          this.soundscape.unlockAndStart();
          this.clearAllInput();
          this.stateMachine.transitionTo('CLASS_SELECT');
        },
        onStartPrologueHero: (appearanceId) => {
          this.soundscape.unlockAndStart();
          this.clearAllInput();
          this.cachedSaveSnapshot = null;
          void this.bridge.deleteCharacterSave();
          this.world = new PolygonWorld(4042026, globalLogger);
          this.world.startAct1Prologue(appearanceId, true);
          void this.world.initNavigation();
          this.renderer.rebuildForWorld(this.world);
          this.ui.bindWorld(this.world);
          this.ui.setSaveSummary(null);
          this.ui.onInventoryMutated();
          this.stateMachine.transitionTo('TEST_POLYGON');
          void this.saveCharacterNow(true);
        },
        onStartSandboxPolygon: () => {
          this.soundscape.unlockAndStart();
          this.clearAllInput();
          this.cachedSaveSnapshot = null;
          void this.bridge.deleteCharacterSave();
          this.world = new PolygonWorld(4042026, globalLogger);
          void this.world.initNavigation();
          this.renderer.rebuildForWorld(this.world);
          this.ui.bindWorld(this.world);
          this.ui.setSaveSummary(null);
          this.stateMachine.transitionTo('TEST_POLYGON');
        },
        onStartNewGame: () => {
          this.soundscape.unlockAndStart();
          this.clearAllInput();
          this.stateMachine.transitionTo('CLASS_SELECT');
        },
        onHubNpcClicked: (npcId) => {
          this.soundscape.unlockAndStart();
          const res = this.world.requestInteractHubNpc(npcId);
          if (res === 'opened') {
            this.soundscape.playUiClick(true);
            this.ui.renderHubNpcDrawerDom();
          } else if (res === 'closed') {
            this.soundscape.playUiClick(false);
            this.ui.syncVisibility();
          }
        },
        onWaypointClicked: () => {
          this.soundscape.unlockAndStart();
          const res = this.world.interactAct1Nearest();
          if (res.action === 'waypoint') {
            this.soundscape.playLevelUpChime();
            this.renderer.environment.spawnLevelUpEffect(
              this.world.player.position.x,
              this.world.player.position.z
            );
            this.ui.spawnFloatingDamage(
              this.world.player.position.x,
              this.world.player.position.z,
              'Обелиск активирован ✓',
              true,
              '#38bdf8'
            );
            void this.saveCharacterNow(true);
          }
        },
        onPortalTransitionClicked: (targetMode) => {
          this.soundscape.unlockAndStart();
          if (targetMode === 'village_hub' && this.world.villageGateOpen) {
            this.world.enterVillageHub(true);
            this.completeZoneTransition('Лагерь у частокола');
          } else if (targetMode === 'act1_prologue') {
            this.world.returnToAct1FromHub();
            this.completeZoneTransition('Пепельный тракт');
          }
        },
        onHubStashClicked: () => {
          this.soundscape.unlockAndStart();
          this.handleStationInteraction('chest');
        },
        onVendorPurchased: () => {
          void this.saveCharacterNow(true);
        },
        onManualSaveGame: () => {
          void this.saveCharacterNow(false);
        },
        onAutoSaveRequested: () => {
          void this.saveCharacterNow(true);
        },
        onWeaponSetSwapped: () => {
          this.soundscape.unlockAndStart();
          this.soundscape.playWeaponSwap();
          void this.saveCharacterNow(true);
        },
        onGroundLootClicked: (dropId) => {
          this.soundscape.unlockAndStart();
          const res = this.world.requestPickupGroundLoot(dropId);
          if (res.status === 'picked' && res.drop) {
            if (res.drop.kind === 'equipment' && res.drop.item) {
              this.soundscape.playEquipMaterial(res.drop.item.def.audioMaterial, true);
            } else if (res.drop.kind === 'gold_coins') {
              this.soundscape.playEquipMaterial('jewelry', true);
              this.ui.spawnFloatingDamage(
                this.world.player.position.x,
                this.world.player.position.z,
                `+${res.drop.goldAmount ?? 0} 🪙`,
                false,
                '#fde047'
              );
            } else {
              this.soundscape.playLootDrop('gem');
            }
            this.ui.onInventoryMutated();
            void this.saveCharacterNow(true);
          } else if (res.status === 'bag_full') {
            this.soundscape.playUiClick(false);
            this.ui.spawnFloatingDamage(
              this.world.player.position.x,
              this.world.player.position.z,
              'Рюкзак полон!',
              false,
              '#fc8181'
            );
          }
        },
      }
    );

    if (this.cachedSaveSnapshot) {
      this.ui.setSaveSummary(getSaveSummary(this.cachedSaveSnapshot));
    }

    if (this.settings.display.fullscreen) {
      void this.bridge.setFullscreen(true);
    }

    this.bindInputListeners();
    if (new URLSearchParams(window.location.search).get('qa') === '1') {
      (window as unknown as Record<string, unknown>)['__BEZDARI_QA__'] = {
        getWorld: () => this.world,
        getStateMachine: () => this.stateMachine,
        getUi: () => this.ui,
        getRenderer: () => this.renderer,
      };
    }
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
    this.world?.clearInputBuffers();
    this.ui?.setAltInspectHeld(false);
    this.ui?.setTabMapHeld(false);
  }

  private isInteractiveUiEvent(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        '.poe-inventory-drawer, .poe-chest-drawer, .poe-station-drawer, .poe-stats-drawer, .hub-npc-drawer, .build-window-backdrop, .skills-floating-panel, .hotbar-slot-popover, .inspector-drawer, .poe-corner-left, .poe-corner-right, .poe-edge-xp, .poe-level-plaque, .hud-quick-buttons, .loot-label, .modal-backdrop, .menu-screen, .class-select-screen, .debug-overlay'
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
        if (groundHit && this.world.worldMode === 'sandbox') {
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
        if (this.ui.isListeningForKeybind()) {
          return;
        }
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

        // Allow typing cleanly inside vendor keyword search input without firing WASD/hotkeys!
        if (
          e.target instanceof HTMLInputElement &&
          (e.target.type === 'text' || e.target.type === 'search') &&
          e.code !== 'Escape'
        ) {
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
          if (this.world.closeHubNpcModal()) {
            this.soundscape.playUiClick(false);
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
          const kb = this.settings.keybinds;

          if (e.code === kb.flaskLife && !e.repeat) {
            e.preventDefault();
            const res = this.world.useFlask('flaskLife');
            if (res.ok) this.soundscape.playUiClick(true);
            return;
          }

          if (e.code === kb.flaskMana && !e.repeat) {
            e.preventDefault();
            const res = this.world.useFlask('flaskMana');
            if (res.ok) this.soundscape.playUiClick(true);
            return;
          }

          if (e.code === kb.passives && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleBuildWindow('passives');
            return;
          }

          if (e.code === kb.skills && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleBuildWindow('active_tree');
            return;
          }

          if (e.code === kb.sockets && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleBuildWindow('sockets');
            return;
          }

          if (e.code === kb.inventory && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleInventory();
            return;
          }

          if (e.code === kb.swapWeapon && !e.repeat) {
            e.preventDefault();
            this.world.inventory.swapWeaponSet();
            this.world.syncVitalsWithEquipment();
            this.soundscape.playWeaponSwap();
            this.ui.onInventoryMutated();
            void this.saveCharacterNow(true);
            return;
          }

          if (e.code === kb.stats && !e.repeat) {
            e.preventDefault();
            this.soundscape.playUiClick();
            this.ui.toggleStatsSheet();
            return;
          }

          if (e.code === kb.dodge && !e.repeat) {
            e.preventDefault();
            this.dodgeQueuedPulse = true;
            return;
          }

          // Active combat skill hotkeys (remappable Q, R, T, V)
          if (!this.ui.isAnyBuildWindowOpen() && !e.repeat) {
            if (e.code === kb.skillQ) {
              e.preventDefault();
              this.queuedSkillSlot = 'KeyQ';
              return;
            }
            if (e.code === kb.skillR) {
              e.preventDefault();
              this.queuedSkillSlot = 'KeyR';
              return;
            }
            if (e.code === kb.skillT) {
              e.preventDefault();
              this.queuedSkillSlot = 'KeyT';
              return;
            }
            if (e.code === kb.skillV) {
              e.preventDefault();
              this.queuedSkillSlot = 'KeyV';
              return;
            }
          }

          if (e.code === kb.skillE && !e.repeat) {
            e.preventDefault();
            if (!this.ui.isAnyBuildWindowOpen() && this.world.inventory.getHotbarBindings().KeyE) {
              this.queuedSkillSlot = 'KeyE';
              return;
            }
            if (this.world.worldMode === 'act1_prologue' || this.world.worldMode === 'village_hub') {
              this.handleAct1KeyInteraction();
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

          if (e.code === kb.interact && !e.repeat) {
            e.preventDefault();
            if (this.world.worldMode === 'act1_prologue' || this.world.worldMode === 'village_hub') {
              this.handleAct1KeyInteraction();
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

          if (e.code === kb.map) {
            e.preventDefault();
            if (!e.repeat) {
              this.ui.setTabMapHeld(true);
            }
            return;
          }

          if (e.code === 'F2' && !e.repeat) {
            e.preventDefault();
            this.world.closeAllStations();
            this.world.closeHubNpcModal();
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

        const kb = this.settings.keybinds;
        if (
          MOVEMENT_KEY_CODES.has(e.code) ||
          e.code === kb.moveUp ||
          e.code === kb.moveDown ||
          e.code === kb.moveLeft ||
          e.code === kb.moveRight ||
          e.code === kb.sprint ||
          e.code === kb.standStill ||
          e.code === 'ControlLeft' ||
          e.code === 'ControlRight'
        ) {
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
        if (e.code === this.settings.keybinds.map || e.code === 'Tab') {
          e.preventDefault();
          this.ui.setTabMapHeld(false);
        }
        this.keysDown.delete(e.code);
        if (e.key === 'Shift') {
          this.keysDown.delete('ShiftLeft');
          this.keysDown.delete('ShiftRight');
        }
        if (e.key === 'Control') {
          this.keysDown.delete('ControlLeft');
          this.keysDown.delete('ControlRight');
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
        this.renderer.setTargetZoom(this.settings.gameplay.cameraZoom);
        if (this.zoomSaveTimer !== null) {
          window.clearTimeout(this.zoomSaveTimer);
        }
        this.zoomSaveTimer = window.setTimeout(() => {
          this.zoomSaveTimer = null;
          void this.bridge.saveSettings(this.settings);
        }, 350);
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      this.renderer.handleResize();
    });
  }

  private readMovementAxes(): { right: number; forward: number; sprint: boolean; standStill: boolean } {
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) {
      if (this.keysDown.size > 0) this.clearAllInput();
      return { right: 0, forward: 0, sprint: false, standStill: false };
    }

    const kb = this.settings.keybinds;
    const w = this.keysDown.has(kb.moveUp) || this.keysDown.has('ArrowUp') ? 1 : 0;
    const s = this.keysDown.has(kb.moveDown) || this.keysDown.has('ArrowDown') ? 1 : 0;
    const d = this.keysDown.has(kb.moveRight) || this.keysDown.has('ArrowRight') ? 1 : 0;
    const a = this.keysDown.has(kb.moveLeft) || this.keysDown.has('ArrowLeft') ? 1 : 0;
    const sprint =
      this.keysDown.has(kb.sprint) ||
      (kb.sprint === 'ShiftLeft' && this.keysDown.has('ShiftRight'));
    const standStill =
      this.keysDown.has(kb.standStill) ||
      (kb.standStill === 'ControlLeft' && this.keysDown.has('ControlRight'));

    return { right: d - a, forward: w - s, sprint, standStill };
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
      this.renderer.setCursorAimWorld(this.ui.isAnyBuildWindowOpen() ? null : (aimWorld ?? null));

      let safetySteps = 0;
      while (this.simAccumulator >= fixedDt && safetySteps < 6) {
        const slotReq = this.queuedSkillSlot ?? (this.rmbHeld ? 'RMB' : undefined);
        const stepOut = this.world.step(
          {
            moveRight: axes.right,
            moveForward: axes.forward,
            sprint: axes.sprint,
            standStill: axes.standStill,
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
          const px = this.world.player.position.x;
          const pz = this.world.player.position.z;
          this.renderer.impactVfx.spawnFootstepSurface(
            px,
            pz,
            this.world.player.facingAngle,
            0,
            this.world.getGroundSurfaceAt(px, pz),
            true
          );
        }
        if (stepOut.swingTriggered) {
          this.soundscape.playSwingWhoosh(stepOut.swingIsUnarmed);
        }
        for (const burst of stepOut.skillBursts) {
          this.soundscape.playSkillBurst();
          const ringHex = parseInt(burst.colorHex.replace('#', ''), 16) || 0x90cdf4;
          this.renderer.impactVfx.spawnSkillRing(burst.x, burst.z, burst.radius, ringHex);
        }
        if (stepOut.gateBashEvent) {
          this.soundscape.playDummyImpact(true, false);
          this.renderer.spawnAct1Splinters(stepOut.gateBashEvent.x, stepOut.gateBashEvent.z, 10);
        }
        if (stepOut.bossChargeDustEvent) {
          this.renderer.spawnBossChargeDust(
            stepOut.bossChargeDustEvent.x,
            stepOut.bossChargeDustEvent.z
          );
        }
        if (stepOut.bossSlamEvent) {
          this.soundscape.playDummyImpact(true, false);
          this.renderer.spawnBossEarthShatter(
            stepOut.bossSlamEvent.x,
            stepOut.bossSlamEvent.z,
            stepOut.bossSlamEvent.radius,
            stepOut.bossSlamEvent.heavy ?? true
          );
        }
        for (const imp of stepOut.corpseImpulses) {
          this.renderer.applyCorpseImpulse(imp.x, imp.z, imp.radius, imp.force);
        }
        for (const br of stepOut.brokenDestructibles) {
          this.renderer.spawnAct1Splinters(br.x, br.z, br.kind === 'urn' ? 7 : 10);
          this.soundscape.playEquipMaterial(br.kind === 'urn' ? 'jewelry' : 'wood', false);
        }
        for (const hit of stepOut.hits) {
          this.soundscape.playDummyImpact(hit.isCrit, hit.isUnarmed);
          this.renderer.triggerHeroHitRecoil(hit.isCrit);
          this.renderer.spawnCombatImpact(hit);
          if (hit.targetKind === 'dummy') {
            this.renderer.environment.spawnDummyHitSplinters(hit.worldX, hit.worldZ, hit.isCrit);
          } else {
            this.renderer.triggerCameraKick(hit.impactAngle, hit.cameraKickStrength);
            if (
              hit.targetKind === 'goblin' ||
              hit.targetKind === 'zombie_basic' ||
              hit.targetKind === 'zombie_brute'
            ) {
              this.renderer.addHeroBloodSplatter(hit.isKill);
            }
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
            this.renderer.triggerHeroHurtFlinch(
              ph.impactAngle,
              ph.knockedDown || ph.killedPlayer || ph.esBroken
            );
            if (ph.esBroken) {
              this.renderer.impactVfx.spawnShieldBreak(ph.worldX, ph.worldZ);
              this.ui.triggerScreenDamageFlash('es_break');
            } else {
              this.ui.triggerScreenDamageFlash(ph.knockedDown || ph.killedPlayer ? 'heavy' : 'hit');
            }
            this.ui.spawnFloatingDamage(ph.worldX, ph.worldZ, `-${ph.damage}`, false, '#fc8181');
            if (ph.knockedDown) {
              this.renderer.impactVfx.spawnFootstepSurface(
                this.world.player.position.x,
                this.world.player.position.z,
                this.world.player.facingAngle,
                0,
                this.world.getGroundSurfaceAt(this.world.player.position.x, this.world.player.position.z),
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

        for (const lu of stepOut.levelUps) {
          this.soundscape.playLevelUpChime();
          this.renderer.environment.spawnLevelUpEffect(lu.x, lu.z);
          this.ui.spawnFloatingDamage(lu.x, lu.z, `УРОВЕНЬ ${lu.newLevel}!`, true, '#ffd166');
          this.ui.onInventoryMutated();
          void this.saveCharacterNow(true);
        }

        if (stepOut.lootSpawned.length > 0) {
          let bestRarity: 'normal' | 'magic' | 'rare' | 'unique' | 'gem' = 'normal';
          for (const d of stepOut.lootSpawned) {
            if (d.kind === 'uncut_skill_gem' || d.kind === 'skill_level_gem') {
              bestRarity = 'gem';
              break;
            }
            if (d.rarity === 'unique' || d.rarity === 'rare') bestRarity = 'rare';
            else if (d.rarity === 'magic' && bestRarity === 'normal') bestRarity = 'magic';
          }
          this.soundscape.playLootDrop(bestRarity);
        }

        if (stepOut.lootPickedUp.length > 0) {
          const picked = stepOut.lootPickedUp[0]!;
          if (picked.kind === 'equipment' && picked.item) {
            this.soundscape.playEquipMaterial(picked.item.def.audioMaterial, true);
          } else if (picked.kind === 'gold_coins') {
            this.soundscape.playEquipMaterial('jewelry', true);
            this.ui.spawnFloatingDamage(
              this.world.player.position.x,
              this.world.player.position.z,
              `+${picked.goldAmount ?? 0} 🪙`,
              false,
              '#fde047'
            );
          } else {
            this.soundscape.playLootDrop('gem');
          }
          this.ui.onInventoryMutated();
          void this.saveCharacterNow(true);
        }

        if (stepOut.lootPickupFailedBagFull) {
          this.ui.spawnFloatingDamage(
            this.world.player.position.x,
            this.world.player.position.z,
            'Рюкзак полон!',
            false,
            '#fc8181'
          );
        }

        for (const tick of stepOut.ailmentTicks) {
          this.ui.spawnFloatingDamage(
            tick.worldX,
            tick.worldZ,
            tick.target === 'player' ? `-${tick.damage}` : tick.damage,
            false,
            tick.colorHex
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
    const renderMode: ScreenRenderMode =
      screen === 'CLASS_SELECT'
        ? 'CLASS_SELECT'
        : screen === 'MAIN_MENU' || screen === 'STORY_PREVIEW'
          ? 'MAIN_MENU'
          : 'GAMEPLAY';

    if (renderMode === 'CLASS_SELECT') {
      const hoveredSlot = this.renderer.updateClassSelectHover(
        this.pointerScreen.x,
        this.pointerScreen.y
      );
      if (hoveredSlot >= 0) {
        this.ui.setHoveredClassSlot(hoveredSlot);
      } else {
        this.renderer.classSelectDiorama.setHoveredSlot(this.ui.getHoveredClassSlot());
      }
    }

    const hoveredEnemyId =
      simActive && !this.ui.isAnyBuildWindowOpen() && !this.world.isInputLockedByIntro()
        ? this.renderer.pickHoveredEnemy(this.pointerScreen.x, this.pointerScreen.y)
        : null;
    document.body.style.cursor = hoveredEnemyId ? 'crosshair' : '';

    this.renderer.renderFrame(
      playerView,
      rawDt,
      renderMode,
      hoveredEnemyId,
      (stepIdx, isBarefoot) => {
        this.soundscape.playFootstep(stepIdx, isBarefoot);
      }
    );

    if (renderMode === 'CLASS_SELECT') {
      this.ui.updateClassSelectProjections((slotIdx) =>
        this.renderer.getClassSelectPedestalScreenPos(slotIdx)
      );
    } else {
      this.ui.updateLiveHudAndProjections(rawDt, playerView, hoveredEnemyId, (wx, wy, wz) =>
        this.renderer.projectWorldToScreen(wx, wy, wz)
      );
    }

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
