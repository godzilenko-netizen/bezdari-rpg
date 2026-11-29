import { clamp } from '../math/vec2';

export type ShadowQuality = 'off' | 'medium' | 'high';
export type LightingPresetId = 'valheim_mist' | 'diablo_catacombs' | 'ember_dusk';

export interface DisplaySettings {
  fullscreen: boolean;
  /** 1 = 100% native crispness, 1.5 = subtle retro crunch, 2.25 = classic D2 pixel crunch */
  pixelStep: number;
  /** 0..1 strength of Diablo-style Bayer retro dithering & vignette */
  retroDither: number;
  shadows: ShadowQuality;
  /** 0..1.5 Bloom intensity around flames, runes & steel highlights */
  bloomIntensity: number;
  /** 0..2.0 Valheim atmospheric mist density multiplier */
  fogDensity: number;
  /** 0.5..1.6 Torch & Light Radius warmth/intensity */
  torchIntensity: number;
  lightingPreset: LightingPresetId;
  /** 0.65..1.35 scale of the bottom combat HUD (orbs, hotbar, level plaque) */
  hudScale: number;
}

export interface AudioSettings {
  masterVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export interface GameplaySettings {
  cameraZoom: number;
  cameraAzimuthDeg: number;
  showControlsOverlay: boolean;
}

export interface GameSettings {
  display: DisplaySettings;
  audio: AudioSettings;
  gameplay: GameplaySettings;
}

export function createDefaultSettings(): GameSettings {
  return {
    display: {
      fullscreen: false,
      pixelStep: 1.25,
      retroDither: 0.35,
      shadows: 'high',
      bloomIntensity: 0.55,
      fogDensity: 1.0,
      torchIntensity: 1.1,
      lightingPreset: 'valheim_mist',
      hudScale: 1.0,
    },
    audio: {
      masterVolume: 0.65,
      ambientVolume: 0.5,
      sfxVolume: 0.7,
      muted: false,
    },
    gameplay: {
      cameraZoom: 13.5,
      cameraAzimuthDeg: 45,
      showControlsOverlay: true,
    },
  };
}

function numOr(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return clamp(val, min, max);
}

function boolOr(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

export function sanitizeSettings(raw: unknown): GameSettings {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== 'object') {
    return def;
  }

  const obj = raw as Record<string, unknown>;
  const d = (obj.display && typeof obj.display === 'object' ? obj.display : {}) as Record<string, unknown>;
  const a = (obj.audio && typeof obj.audio === 'object' ? obj.audio : {}) as Record<string, unknown>;
  const g = (obj.gameplay && typeof obj.gameplay === 'object' ? obj.gameplay : {}) as Record<string, unknown>;

  const validShadows: ShadowQuality[] = ['off', 'medium', 'high'];
  const shadows = validShadows.includes(d.shadows as ShadowQuality)
    ? (d.shadows as ShadowQuality)
    : def.display.shadows;

  const validPresets: LightingPresetId[] = ['valheim_mist', 'diablo_catacombs', 'ember_dusk'];
  const lightingPreset = validPresets.includes(d.lightingPreset as LightingPresetId)
    ? (d.lightingPreset as LightingPresetId)
    : def.display.lightingPreset;

  return {
    display: {
      fullscreen: boolOr(d.fullscreen, def.display.fullscreen),
      pixelStep: numOr(d.pixelStep, def.display.pixelStep, 1, 3),
      retroDither: numOr(d.retroDither, def.display.retroDither, 0, 1),
      shadows,
      bloomIntensity: numOr(d.bloomIntensity, def.display.bloomIntensity, 0, 1.5),
      fogDensity: numOr(d.fogDensity, def.display.fogDensity, 0, 2.0),
      torchIntensity: numOr(d.torchIntensity, def.display.torchIntensity, 0.4, 1.8),
      lightingPreset,
      hudScale: numOr(d.hudScale, def.display.hudScale, 0.65, 1.35),
    },
    audio: {
      masterVolume: numOr(a.masterVolume, def.audio.masterVolume, 0, 1),
      ambientVolume: numOr(a.ambientVolume, def.audio.ambientVolume, 0, 1),
      sfxVolume: numOr(a.sfxVolume, def.audio.sfxVolume, 0, 1),
      muted: boolOr(a.muted, def.audio.muted),
    },
    gameplay: {
      cameraZoom: numOr(g.cameraZoom, def.gameplay.cameraZoom, 6.5, 22),
      cameraAzimuthDeg: numOr(g.cameraAzimuthDeg, def.gameplay.cameraAzimuthDeg, -180, 180),
      showControlsOverlay: boolOr(g.showControlsOverlay, def.gameplay.showControlsOverlay),
    },
  };
}
