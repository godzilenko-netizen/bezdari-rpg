import { GameSettings, createDefaultSettings, sanitizeSettings } from '../core/config/settings';
import { globalLogger } from '../core/logging/logger';

export interface NativeDesktopAPI {
  isDesktopExe: boolean;
  quitApp: () => Promise<void>;
  setFullscreen: (enabled: boolean) => Promise<boolean>;
  loadSettings: () => Promise<unknown | null>;
  saveSettings: (data: GameSettings) => Promise<void>;
  appendLog: (line: string) => void;
}

declare global {
  interface Window {
    bezdariNative?: NativeDesktopAPI;
  }
}

const STORAGE_KEY = 'bezdari_rpg_settings_v1';

export class DesktopBridge {
  public readonly isNativeExe: boolean;

  constructor() {
    this.isNativeExe = Boolean(window.bezdariNative?.isDesktopExe);

    globalLogger.addSink((line) => {
      if (window.bezdariNative?.appendLog) {
        window.bezdariNative.appendLog(line);
      }
    });
  }

  public async loadSettings(): Promise<GameSettings> {
    try {
      if (window.bezdariNative?.loadSettings) {
        const raw = await window.bezdariNative.loadSettings();
        if (raw) {
          return sanitizeSettings(raw);
        }
      }
      const local = window.localStorage.getItem(STORAGE_KEY);
      if (local) {
        return sanitizeSettings(JSON.parse(local));
      }
    } catch (err) {
      globalLogger.warn('Platform', 'SETTINGS_LOAD_FALLBACK', 'Failed to read stored settings, using defaults', {
        error: String(err),
      });
    }
    return createDefaultSettings();
  }

  public async saveSettings(settings: GameSettings): Promise<void> {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      if (window.bezdariNative?.saveSettings) {
        await window.bezdariNative.saveSettings(settings);
      }
    } catch (err) {
      globalLogger.warn('Platform', 'SETTINGS_SAVE_ERR', 'Could not persist settings', {
        error: String(err),
      });
    }
  }

  public async setFullscreen(enabled: boolean): Promise<boolean> {
    try {
      if (window.bezdariNative?.setFullscreen) {
        return await window.bezdariNative.setFullscreen(enabled);
      }
      if (enabled && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        return true;
      }
      if (!enabled && document.fullscreenElement) {
        await document.exitFullscreen();
        return false;
      }
      return Boolean(document.fullscreenElement);
    } catch {
      return false;
    }
  }

  public async quitApplication(): Promise<void> {
    globalLogger.recordGameEvent('SESSION_END', 'User requested application exit');
    if (window.bezdariNative?.quitApp) {
      await window.bezdariNative.quitApp();
      return;
    }
    window.close();
  }
}
