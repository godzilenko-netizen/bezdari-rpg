import { describe, expect, it } from 'vitest';
import { createDefaultSettings, sanitizeSettings } from '../../src/core/config/settings';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { SeededRandom } from '../../src/core/math/random';
import { lengthVec2, screenInputToIsoWorld, wrapAngle } from '../../src/core/math/vec2';

describe('Core Math & Isometric WASD Mapping', () => {
  it('maps W/A/S/D cleanly onto isometric 45-degree ground axes', () => {
    const az = Math.PI / 4;

    // W (screen up) -> (-0.707, -0.707)
    const up = screenInputToIsoWorld(0, 1, az);
    expect(up.x).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(up.z).toBeCloseTo(-Math.SQRT1_2, 5);

    // S (screen down) -> (+0.707, +0.707)
    const down = screenInputToIsoWorld(0, -1, az);
    expect(down.x).toBeCloseTo(Math.SQRT1_2, 5);
    expect(down.z).toBeCloseTo(Math.SQRT1_2, 5);

    // D (screen right) -> (+0.707, -0.707)
    const right = screenInputToIsoWorld(1, 0, az);
    expect(right.x).toBeCloseTo(Math.SQRT1_2, 5);
    expect(right.z).toBeCloseTo(-Math.SQRT1_2, 5);

    // A (screen left) -> (-0.707, +0.707)
    const left = screenInputToIsoWorld(-1, 0, az);
    expect(left.x).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(left.z).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it('normalizes diagonal WASD input so diagonal speed never exceeds cardinal speed', () => {
    const az = Math.PI / 4;
    const diagWD = screenInputToIsoWorld(1, 1, az);
    expect(lengthVec2(diagWD)).toBeCloseTo(1.0, 6);
    expect(diagWD.x).toBeCloseTo(0, 5);
    expect(diagWD.z).toBeCloseTo(-1, 5);
  });

  it('wraps angles into [-PI, PI]', () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(-Math.PI, 4);
    expect(wrapAngle(0)).toBeCloseTo(0, 6);
  });
});

describe('SeededRandom Determinism', () => {
  it('produces identical sequences for identical seeds', () => {
    const a = new SeededRandom(987654);
    const b = new SeededRandom(987654);
    for (let i = 0; i < 25; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('diverges for different seeds', () => {
    const a = new SeededRandom(111);
    const b = new SeededRandom(222);
    expect(a.next()).not.toBe(b.next());
  });
});

describe('DiagnosticLogger & Settings Sanitizer', () => {
  it('filters technical logs below minimum severity and records gameplay events', () => {
    const logger = new DiagnosticLogger('WARN', 50);
    expect(logger.info('Test', 'IGNORED', 'Should be filtered')).toBeNull();
    const warnEntry = logger.warn('Render', 'SHADER_WARN', 'Precision fallback');
    expect(warnEntry).not.toBeNull();
    expect(logger.getTechnicalLogs()).toHaveLength(1);

    logger.recordGameEvent('SESSION_START', 'Booted test');
    expect(logger.getGameEvents()).toHaveLength(1);
  });

  it('sanitizes corrupted or out-of-bounds settings payloads safely', () => {
    const sanitized = sanitizeSettings({
      display: {
        pixelStep: 999,
        retroDither: -5,
        shadows: 'invalid_mode',
        lightingPreset: 'unknown_preset',
      },
      audio: {
        masterVolume: 'loud',
      },
    });

    const def = createDefaultSettings();
    expect(sanitized.display.pixelStep).toBe(3);
    expect(sanitized.display.retroDither).toBe(0);
    expect(sanitized.display.shadows).toBe(def.display.shadows);
    expect(sanitized.display.lightingPreset).toBe(def.display.lightingPreset);
    expect(sanitized.audio.masterVolume).toBe(def.audio.masterVolume);
  });
});
