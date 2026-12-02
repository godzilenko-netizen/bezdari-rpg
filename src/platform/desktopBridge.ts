import { GameSettings, createDefaultSettings, sanitizeSettings } from '../core/config/settings';
import { globalLogger } from '../core/logging/logger';

export interface NativeDesktopAPI {
  isDesktopExe: boolean;
  quitApp: () => Promise<void>;
  setFullscreen: (enabled: boolean) => Promise<boolean>;
  loadSettings: () => Promise<unknown | null>;
  saveSettings: (data: GameSettings) => Promise<void>;
  loadCharacterSave?: () => Promise<unknown | null>;
  saveCharacterSave?: (snapshot: unknown) => Promise<{ ok: boolean }>;
  deleteCharacterSave?: () => Promise<{ ok: boolean }>;
  appendLog: (line: string) => void;
}

declare global {
  interface Window {
    bezdariNative?: NativeDesktopAPI;
  }
}

const STORAGE_KEY = 'bezdari_rpg_settings_v1';
const CHARACTER_SAVE_KEY = 'bezdari_rpg_save_v1';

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

  public async loadCharacterSave(): Promise<unknown | null> {
    try {
      if (window.bezdariNative?.loadCharacterSave) {
        const raw = await window.bezdariNative.loadCharacterSave();
        if (raw) return raw;
      }
      const local = window.localStorage.getItem(CHARACTER_SAVE_KEY);
      if (local) {
        return JSON.parse(local);
      }
    } catch (err) {
      globalLogger.warn('Platform', 'SAVE_LOAD_ERR', 'Failed to load character save', {
        error: String(err),
      });
    }
    return null;
  }

  public async saveCharacterSave(snapshot: unknown): Promise<boolean> {
    try {
      window.localStorage.setItem(CHARACTER_SAVE_KEY, JSON.stringify(snapshot));
      if (window.bezdariNative?.saveCharacterSave) {
        const res = await window.bezdariNative.saveCharacterSave(snapshot);
        return Boolean(res?.ok);
      }
      return true;
    } catch (err) {
      globalLogger.warn('Platform', 'SAVE_WRITE_ERR', 'Failed to persist character save', {
        error: String(err),
      });
      return false;
    }
  }

  public async deleteCharacterSave(): Promise<void> {
    try {
      window.localStorage.removeItem(CHARACTER_SAVE_KEY);
      if (window.bezdariNative?.deleteCharacterSave) {
        await window.bezdariNative.deleteCharacterSave();
      }
    } catch {
      // Ignore delete error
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
