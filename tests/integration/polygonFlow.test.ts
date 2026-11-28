import { describe, expect, it } from 'vitest';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { lengthVec2 } from '../../src/core/math/vec2';
import { AppStateMachine } from '../../src/core/state/appStateMachine';
import { PolygonWorld } from '../../src/core/world/polygonWorld';

describe('Integration: AppStateMachine + PolygonWorld Locomotion & Collisions', () => {
  it('transitions cleanly across Main Menu, Story Preview, Test Polygon, and Pause', () => {
    const logger = new DiagnosticLogger('DEBUG');
    const fsm = new AppStateMachine(logger);

    expect(fsm.getState()).toBe('MAIN_MENU');

    fsm.transitionTo('STORY_PREVIEW');
    expect(fsm.getState()).toBe('STORY_PREVIEW');
    fsm.handleEscapeKey();
    expect(fsm.getState()).toBe('MAIN_MENU');

    fsm.transitionTo('TEST_POLYGON');
    expect(fsm.getState()).toBe('TEST_POLYGON');

    fsm.handleEscapeKey();
    expect(fsm.getState()).toBe('PAUSED');

    fsm.setSettingsOpen(true);
    fsm.handleEscapeKey(); // Esc closes settings modal first while staying paused
    expect(fsm.isSettingsOpen()).toBe(false);
    expect(fsm.getState()).toBe('PAUSED');

    fsm.handleEscapeKey();
    expect(fsm.getState()).toBe('TEST_POLYGON');
  });

  it('accelerates on WASD, increments step counter, slides past central runestone, and stays inside arena', () => {
    const logger = new DiagnosticLogger('INFO');
    const world = new PolygonWorld(4042026, logger);

    const startZ = world.player.position.z;
    expect(startZ).toBeGreaterThan(2.5);

    // Offset slightly on X so approaching the central runestone at (0, -1.8) slides smoothly around its curved flank
    world.player.position.x = 0.45;
    world.player.prevPosition.x = 0.45;

    // Hold W+D (moves toward -Z in world space when camera azimuth = 45 deg)
    for (let i = 0; i < 240; i++) {
      world.step({
        moveRight: 1,
        moveForward: 1,
        sprint: false,
        cameraAzimuthRad: Math.PI / 4,
      });

      // Verify player never penetrates central runestone collider at (0, -1.8), radius 0.95
      const distToRunestone = Math.hypot(
        world.player.position.x - 0,
        world.player.position.z - -1.8
      );
      expect(distToRunestone).toBeGreaterThanOrEqual(0.95 + world.player.radius - 1e-4);
    }

    // Player should have slid past the monolith (z < -2.5) and logged crisp footsteps
    expect(world.player.position.z).toBeLessThan(-2.5);
    expect(world.player.stepCount).toBeGreaterThan(8);

    // Keep running far north-west for 400 ticks — must clamp inside arenaRadius
    for (let i = 0; i < 400; i++) {
      world.step({
        moveRight: 0,
        moveForward: 1,
        sprint: true,
        cameraAzimuthRad: Math.PI / 4,
      });
    }

    const radialDist = lengthVec2(world.player.position);
    expect(radialDist).toBeLessThanOrEqual(world.arenaRadius - world.player.radius + 1e-4);

    // Release keys -> comes to a full stop cleanly
    for (let i = 0; i < 120; i++) {
      world.step({
        moveRight: 0,
        moveForward: 0,
        cameraAzimuthRad: Math.PI / 4,
      });
    }
    expect(lengthVec2(world.player.velocity)).toBe(0);
  });
});
