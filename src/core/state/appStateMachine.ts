import { DiagnosticLogger } from '../logging/logger';

export type AppScreenState =
  | 'MAIN_MENU'
  | 'CLASS_SELECT'
  | 'STORY_PREVIEW'
  | 'TEST_POLYGON'
  | 'PAUSED';

export type StateChangeListener = (next: AppScreenState, prev: AppScreenState) => void;

export class AppStateMachine {
  private current: AppScreenState = 'MAIN_MENU';
  private settingsModalOpen = false;
  private polygonInspectorOpen = false;
  private debugOverlayOpen = false;
  private readonly listeners = new Set<StateChangeListener>();
  private readonly settingsListeners = new Set<(open: boolean) => void>();

  constructor(private readonly logger: DiagnosticLogger) {}

  public getState(): AppScreenState {
    return this.current;
  }

  public isSettingsOpen(): boolean {
    return this.settingsModalOpen;
  }

  public isPolygonInspectorOpen(): boolean {
    return this.polygonInspectorOpen;
  }

  public isDebugOverlayOpen(): boolean {
    return this.debugOverlayOpen;
  }

  public setSettingsOpen(open: boolean): void {
    if (this.settingsModalOpen === open) return;
    this.settingsModalOpen = open;
    this.logger.debug('AppState', 'SETTINGS_MODAL', `Settings modal ${open ? 'opened' : 'closed'}`);
    for (const fn of this.settingsListeners) fn(open);
  }

  public togglePolygonInspector(): boolean {
    this.polygonInspectorOpen = !this.polygonInspectorOpen;
    return this.polygonInspectorOpen;
  }

  public setPolygonInspectorOpen(open: boolean): void {
    this.polygonInspectorOpen = open;
  }

  public toggleDebugOverlay(): boolean {
    this.debugOverlayOpen = !this.debugOverlayOpen;
    return this.debugOverlayOpen;
  }

  public transitionTo(next: AppScreenState): void {
    if (this.current === next) return;
    const prev = this.current;
    this.current = next;

    if (next === 'MAIN_MENU') {
      this.polygonInspectorOpen = false;
    }

    this.logger.info('AppState', 'TRANSITION', `${prev} -> ${next}`);
    this.logger.recordGameEvent('STATE_TRANSITION', `Screen changed from ${prev} to ${next}`, {
      from: prev,
      to: next,
    });

    for (const fn of this.listeners) {
      fn(next, prev);
    }
  }

  public handleEscapeKey(): void {
    if (this.settingsModalOpen) {
      this.setSettingsOpen(false);
      return;
    }

    if (this.current === 'STORY_PREVIEW' || this.current === 'CLASS_SELECT') {
      this.transitionTo('MAIN_MENU');
      return;
    }

    if (this.current === 'TEST_POLYGON') {
      this.transitionTo('PAUSED');
      return;
    }

    if (this.current === 'PAUSED') {
      this.transitionTo('TEST_POLYGON');
    }
  }

  public onStateChange(listener: StateChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public onSettingsToggle(listener: (open: boolean) => void): () => void {
    this.settingsListeners.add(listener);
    return () => this.settingsListeners.delete(listener);
  }
}
