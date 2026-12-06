import { clamp } from '../math/vec2';

export type ShadowQuality = 'off' | 'medium' | 'high';
export type LightingPresetId = 'valheim_mist' | 'diablo_catacombs' | 'ember_dusk';
export type VisualPresetId =
  | 'gothic_canon'
  | 'diablo_retro'
  | 'crisp_modern'
  | 'ember_dusk'
  | 'performance'
  | 'custom';
export type OverheadBarMode = 'always' | 'damaged' | 'hover' | 'off';

export type KeybindActionId =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'dodge'
  | 'standStill'
  | 'interact'
  | 'flaskLife'
  | 'flaskMana'
  | 'skillQ'
  | 'skillE'
  | 'skillR'
  | 'skillT'
  | 'skillV'
  | 'swapWeapon'
  | 'inventory'
  | 'stats'
  | 'passives'
  | 'skills'
  | 'sockets'
  | 'map';

export type KeybindSettings = Record<KeybindActionId, string>;

export interface KeybindActionMeta {
  id: KeybindActionId;
  label: string;
  hint?: string;
}

export const KEYBIND_ACTION_LIST: readonly KeybindActionMeta[] = [
  { id: 'moveUp', label: 'Движение вверх' },
  { id: 'moveDown', label: 'Движение вниз' },
  { id: 'moveLeft', label: 'Движение влево' },
  { id: 'moveRight', label: 'Движение вправо' },
  { id: 'sprint', label: 'Спринт (удерж.)' },
  { id: 'dodge', label: 'Перекат' },
  {
    id: 'standStill',
    label: 'Атака с места (удерж.)',
    hint: 'Удерживайте, чтобы бить и стрелять по курсору, не сдвигаясь с места.',
  },
  { id: 'interact', label: 'Действие / подбор' },
  { id: 'flaskLife', label: 'Флакон Жизни' },
  { id: 'flaskMana', label: 'Флакон Маны' },
  { id: 'skillQ', label: 'Умение [Q]' },
  { id: 'skillE', label: 'Умение [E]' },
  { id: 'skillR', label: 'Умение [R]' },
  { id: 'skillT', label: 'Умение [T]' },
  { id: 'skillV', label: 'Умение [V]' },
  { id: 'swapWeapon', label: 'Смена оружия (I/II)' },
  { id: 'inventory', label: 'Инвентарь' },
  { id: 'stats', label: 'Характеристики' },
  { id: 'passives', label: 'Древо пассивок' },
  { id: 'skills', label: 'Камни умений' },
  { id: 'sockets', label: 'Сокеты умений' },
  { id: 'map', label: 'Карта (удерж.)' },
];

export function createDefaultKeybinds(): KeybindSettings {
  return {
    moveUp: 'KeyW',
    moveDown: 'KeyS',
    moveLeft: 'KeyA',
    moveRight: 'KeyD',
    sprint: 'ShiftLeft',
    dodge: 'Space',
    standStill: 'ControlLeft',
    interact: 'KeyF',
    flaskLife: 'Digit1',
    flaskMana: 'Digit2',
    skillQ: 'KeyQ',
    skillE: 'KeyE',
    skillR: 'KeyR',
    skillT: 'KeyT',
    skillV: 'KeyV',
    swapWeapon: 'KeyX',
    inventory: 'KeyI',
    stats: 'KeyC',
    passives: 'KeyP',
    skills: 'KeyK',
    sockets: 'KeyG',
    map: 'Tab',
  };
}

export function formatKeyCodeLabel(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  switch (code) {
    case 'Space':
      return 'Пробел';
    case 'ShiftLeft':
      return 'L.Shift';
    case 'ShiftRight':
      return 'R.Shift';
    case 'ControlLeft':
      return 'L.Ctrl';
    case 'ControlRight':
      return 'R.Ctrl';
    case 'AltLeft':
      return 'L.Alt';
    case 'AltRight':
      return 'R.Alt';
    case 'Tab':
      return 'Tab';
    case 'Backquote':
      return '~';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    default:
      return code;
  }
}

/**
 * Rebinds an action to `newCode`. If another action already uses `newCode`, swaps them cleanly.
 */
export function rebindKeyAction(
  keybinds: KeybindSettings,
  action: KeybindActionId,
  newCode: string
): void {
  const prevCode = keybinds[action];
  if (!newCode || prevCode === newCode) return;
  for (const k of Object.keys(keybinds) as KeybindActionId[]) {
    if (k !== action && keybinds[k] === newCode) {
      keybinds[k] = prevCode;
    }
  }
  keybinds[action] = newCode;
}

export interface VisualTuningValues {
  lightingPreset: LightingPresetId;
  shadows: ShadowQuality;
  /** 1 = 100% native crispness, 1.5 = subtle retro crunch, 2.25 = classic D2 pixel crunch */
  pixelStep: number;
  /** 0..1 strength of retro Bayer dithering & vignette */
  retroDither: number;
  /** 0..1.5 Bloom intensity around flames, runes & steel highlights */
  bloomIntensity: number;
  /** 0..2.0 Atmospheric mist density multiplier */
  fogDensity: number;
  /** 0.4..1.8 Torch & Light Radius warmth/intensity */
  torchIntensity: number;
}

export interface VisualPresetMeta {
  id: Exclude<VisualPresetId, 'custom'>;
  label: string;
  description: string;
  values: VisualTuningValues;
}

export const VISUAL_PRESETS: Record<Exclude<VisualPresetId, 'custom'>, VisualPresetMeta> = {
  gothic_canon: {
    id: 'gothic_canon',
    label: 'Мрачный канон',
    description: 'Сбалансированный туман, умеренный ретро-дизеринг и мягкие тени по умолчанию.',
    values: {
      lightingPreset: 'valheim_mist',
      shadows: 'high',
      pixelStep: 1.25,
      retroDither: 0.35,
      bloomIntensity: 0.55,
      fogDensity: 1.0,
      torchIntensity: 1.1,
    },
  },
  diablo_retro: {
    id: 'diablo_retro',
    label: 'Катакомбы D2',
    description: 'Выраженный пиксель, глубокий дизеринг, плотный мрак и тёплый факельный свет.',
    values: {
      lightingPreset: 'diablo_catacombs',
      shadows: 'medium',
      pixelStep: 2.0,
      retroDither: 0.75,
      bloomIntensity: 0.45,
      fogDensity: 1.35,
      torchIntensity: 1.25,
    },
  },
  crisp_modern: {
    id: 'crisp_modern',
    label: 'Чёткий',
    description: 'Нативная чёткость 1.0x без дизеринга и лёгкая дымка для максимальной читаемости.',
    values: {
      lightingPreset: 'valheim_mist',
      shadows: 'high',
      pixelStep: 1.0,
      retroDither: 0.0,
      bloomIntensity: 0.4,
      fogDensity: 0.65,
      torchIntensity: 1.15,
    },
  },
  ember_dusk: {
    id: 'ember_dusk',
    label: 'Багровый закат',
    description: 'Тёплое янтарно-багровое свечение углей и рун сквозь насыщенный вечерний туман.',
    values: {
      lightingPreset: 'ember_dusk',
      shadows: 'high',
      pixelStep: 1.25,
      retroDither: 0.25,
      bloomIntensity: 0.8,
      fogDensity: 1.15,
      torchIntensity: 1.4,
    },
  },
  performance: {
    id: 'performance',
    label: 'Быстрый FPS',
    description: 'Тени и дизеринг отключены, минимум постобработки для стабильной частоты кадров.',
    values: {
      lightingPreset: 'valheim_mist',
      shadows: 'off',
      pixelStep: 1.5,
      retroDither: 0.0,
      bloomIntensity: 0.2,
      fogDensity: 0.45,
      torchIntensity: 1.0,
    },
  },
};

export interface DisplaySettings extends VisualTuningValues {
  fullscreen: boolean;
  visualPreset: VisualPresetId;
  customVisualPreset: VisualTuningValues;
  /** 0.65..1.35 scale of the bottom combat HUD (mirrored with hud.hudScale) */
  hudScale: number;
}

export interface HudSettings {
  /** 0.65..1.35 scale of the bottom combat HUD */
  hudScale: number;
  /** Top-center enemy nameplate when hovering or fighting an enemy */
  topEnemyBar: boolean;
  /** Floating HP bars above enemies' heads */
  overheadEnemyBars: OverheadBarMode;
  /** Crimson highlight + ground target ring when hovering enemies */
  enemyHoverHighlight: boolean;
  /** Floating damage numbers on hit */
  showDamageNumbers: boolean;
  /** In-world dodge & stamina arcs beneath hero's feet */
  showFootArcs: boolean;
  /** Top-left control hint bar */
  showControlsHint: boolean;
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
  hud: HudSettings;
  audio: AudioSettings;
  gameplay: GameplaySettings;
  keybinds: KeybindSettings;
}

function cloneVisualValues(v: VisualTuningValues): VisualTuningValues {
  return {
    lightingPreset: v.lightingPreset,
    shadows: v.shadows,
    pixelStep: v.pixelStep,
    retroDither: v.retroDither,
    bloomIntensity: v.bloomIntensity,
    fogDensity: v.fogDensity,
    torchIntensity: v.torchIntensity,
  };
}

/**
 * Applies either a built-in visual preset or restores the saved `customVisualPreset`.
 */
export function applyVisualPresetToDisplay(display: DisplaySettings, presetId: VisualPresetId): void {
  const src =
    presetId === 'custom'
      ? display.customVisualPreset
      : VISUAL_PRESETS[presetId].values;
  display.visualPreset = presetId;
  display.lightingPreset = src.lightingPreset;
  display.shadows = src.shadows;
  display.pixelStep = src.pixelStep;
  display.retroDither = src.retroDither;
  display.bloomIntensity = src.bloomIntensity;
  display.fogDensity = src.fogDensity;
  display.torchIntensity = src.torchIntensity;
}

/**
 * Marks display visual settings as Custom and persists all 7 visual parameters into `customVisualPreset`.
 */
export function commitCustomVisualOverride(display: DisplaySettings): void {
  display.visualPreset = 'custom';
  display.customVisualPreset = {
    lightingPreset: display.lightingPreset,
    shadows: display.shadows,
    pixelStep: display.pixelStep,
    retroDither: display.retroDither,
    bloomIntensity: display.bloomIntensity,
    fogDensity: display.fogDensity,
    torchIntensity: display.torchIntensity,
  };
}

export function createDefaultSettings(): GameSettings {
  const canon = VISUAL_PRESETS.gothic_canon.values;
  return {
    display: {
      fullscreen: false,
      visualPreset: 'gothic_canon',
      customVisualPreset: cloneVisualValues(canon),
      ...cloneVisualValues(canon),
      hudScale: 1.0,
    },
    hud: {
      hudScale: 1.0,
      topEnemyBar: true,
      overheadEnemyBars: 'always',
      enemyHoverHighlight: true,
      showDamageNumbers: true,
      showFootArcs: true,
      showControlsHint: true,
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
    keybinds: createDefaultKeybinds(),
  };
}

function numOr(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return clamp(val, min, max);
}

function boolOr(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function sanitizeVisualValues(
  raw: Record<string, unknown>,
  fallback: VisualTuningValues
): VisualTuningValues {
  const validShadows: ShadowQuality[] = ['off', 'medium', 'high'];
  const shadows = validShadows.includes(raw.shadows as ShadowQuality)
    ? (raw.shadows as ShadowQuality)
    : fallback.shadows;

  const validLighting: LightingPresetId[] = ['valheim_mist', 'diablo_catacombs', 'ember_dusk'];
  const lightingPreset = validLighting.includes(raw.lightingPreset as LightingPresetId)
    ? (raw.lightingPreset as LightingPresetId)
    : fallback.lightingPreset;

  return {
    lightingPreset,
    shadows,
    pixelStep: numOr(raw.pixelStep, fallback.pixelStep, 1, 3),
    retroDither: numOr(raw.retroDither, fallback.retroDither, 0, 1),
    bloomIntensity: numOr(raw.bloomIntensity, fallback.bloomIntensity, 0, 1.5),
    fogDensity: numOr(raw.fogDensity, fallback.fogDensity, 0, 2.0),
    torchIntensity: numOr(raw.torchIntensity, fallback.torchIntensity, 0.4, 1.8),
  };
}

export function sanitizeSettings(raw: unknown): GameSettings {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== 'object') {
    return def;
  }

  const obj = raw as Record<string, unknown>;
  const d = (obj.display && typeof obj.display === 'object' ? obj.display : {}) as Record<string, unknown>;
  const h = (obj.hud && typeof obj.hud === 'object' ? obj.hud : {}) as Record<string, unknown>;
  const a = (obj.audio && typeof obj.audio === 'object' ? obj.audio : {}) as Record<string, unknown>;
  const g = (obj.gameplay && typeof obj.gameplay === 'object' ? obj.gameplay : {}) as Record<string, unknown>;
  const k = (obj.keybinds && typeof obj.keybinds === 'object' ? obj.keybinds : {}) as Record<string, unknown>;

  const validVisualPresets: VisualPresetId[] = [
    'gothic_canon',
    'diablo_retro',
    'crisp_modern',
    'ember_dusk',
    'performance',
    'custom',
  ];
  const visualPreset = validVisualPresets.includes(d.visualPreset as VisualPresetId)
    ? (d.visualPreset as VisualPresetId)
    : def.display.visualPreset;

  const mainVisual = sanitizeVisualValues(d, def.display);
  const rawCustom =
    d.customVisualPreset && typeof d.customVisualPreset === 'object'
      ? (d.customVisualPreset as Record<string, unknown>)
      : d;
  const customVisualPreset = sanitizeVisualValues(rawCustom, def.display.customVisualPreset);

  const validOverhead: OverheadBarMode[] = ['always', 'damaged', 'hover', 'off'];
  const overheadEnemyBars = validOverhead.includes(h.overheadEnemyBars as OverheadBarMode)
    ? (h.overheadEnemyBars as OverheadBarMode)
    : def.hud.overheadEnemyBars;

  const resolvedHudScale = numOr(
    h.hudScale !== undefined ? h.hudScale : d.hudScale,
    def.hud.hudScale,
    0.65,
    1.35
  );

  return {
    display: {
      fullscreen: boolOr(d.fullscreen, def.display.fullscreen),
      visualPreset,
      customVisualPreset,
      ...mainVisual,
      hudScale: resolvedHudScale,
    },
    hud: {
      hudScale: resolvedHudScale,
      topEnemyBar: boolOr(h.topEnemyBar, def.hud.topEnemyBar),
      overheadEnemyBars,
      enemyHoverHighlight: boolOr(h.enemyHoverHighlight, def.hud.enemyHoverHighlight),
      showDamageNumbers: boolOr(h.showDamageNumbers, def.hud.showDamageNumbers),
      showFootArcs: boolOr(h.showFootArcs, def.hud.showFootArcs),
      showControlsHint: boolOr(
        h.showControlsHint !== undefined ? h.showControlsHint : g.showControlsOverlay,
        def.hud.showControlsHint
      ),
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
    keybinds: (() => {
      const kb = createDefaultKeybinds();
      for (const action of Object.keys(kb) as KeybindActionId[]) {
        const rawCode = k[action];
        if (typeof rawCode === 'string' && rawCode.trim().length > 0 && rawCode.length <= 24) {
          kb[action] = rawCode.trim();
        }
      }
      return kb;
    })(),
  };
}
