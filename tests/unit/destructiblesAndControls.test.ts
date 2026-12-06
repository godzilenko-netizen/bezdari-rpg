import { describe, expect, it } from 'vitest';
import {
  createDefaultKeybinds,
  formatKeyCodeLabel,
  rebindKeyAction,
  sanitizeSettings,
} from '../../src/core/config/settings';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { PolygonWorld } from '../../src/core/world/polygonWorld';

describe('VS-062 Destructible Props & Stand-Still / Keybind Controls', () => {
  it('breaks Act 1 crates, barrels and urns via melee strikes and dodge roll without duplicate breaks', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('wanderer', false);

    expect(world.destructibles.length).toBeGreaterThanOrEqual(15);
    const crate = world.destructibles.find((d) => d.kind === 'crate')!;
    const barrel = world.destructibles.find(
      (d) => d.kind === 'barrel' && Math.hypot(d.x - crate.x, d.z - crate.z) > 5
    )!;
    expect(crate).toBeDefined();
    expect(barrel).toBeDefined();
    expect(crate.broken).toBe(false);
    expect(barrel.broken).toBe(false);

    // 1. Smash crate via melee attack
    world.player.position = { x: crate.x, z: crate.z - 1.1 };
    world.player.prevPosition = { x: crate.x, z: crate.z - 1.1 };
    let brokeCrate = false;
    for (let i = 0; i < 40; i++) {
      const fb = world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: crate.x, z: crate.z },
          attackRequested: i === 0,
        },
        PolygonWorld.FIXED_DT
      );
      if (fb.brokenDestructibles.some((b) => b.id === crate.id)) {
        brokeCrate = true;
        break;
      }
    }
    expect(brokeCrate).toBe(true);
    expect(crate.broken).toBe(true);

    // 1b. Re-attacking the broken crate must not emit duplicate break events
    let duplicateCrateBreaks = 0;
    for (let i = 0; i < 70; i++) {
      const fb = world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: crate.x, z: crate.z },
          attackRequested: i === 15,
        },
        PolygonWorld.FIXED_DT
      );
      duplicateCrateBreaks += fb.brokenDestructibles.filter((b) => b.id === crate.id).length;
    }
    expect(duplicateCrateBreaks).toBe(0);

    // 2. Smash barrel by dodge-rolling straight toward it (aimWorldPoint drives dodgeDir)
    world.player.position = { x: barrel.x, z: barrel.z + 1.2 };
    world.player.prevPosition = { x: barrel.x, z: barrel.z + 1.2 };
    let brokeBarrel = false;
    for (let i = 0; i < 30; i++) {
      const fb = world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: barrel.x, z: barrel.z },
          dodgeRequested: i === 0,
        },
        PolygonWorld.FIXED_DT
      );
      if (fb.brokenDestructibles.some((b) => b.id === barrel.id)) {
        brokeBarrel = true;
        break;
      }
    }
    expect(brokeBarrel).toBe(true);
    expect(barrel.broken).toBe(true);
  });

  it('locks hero position during standStill attack while rotating toward cursor', () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger('ERROR'));
    world.startAct1Prologue('wanderer', false);
    const startX = -15.0;
    const startZ = 56.0;
    world.player.position = { x: startX, z: startZ };
    world.player.prevPosition = { x: startX, z: startZ };
    world.player.velocity = { x: 0, z: 0 };

    for (let i = 0; i < 30; i++) {
      world.step(
        {
          moveRight: 1,
          moveForward: 1,
          sprint: true,
          standStill: true,
          cameraAzimuthRad: 0,
          aimWorldPoint: { x: startX + 5, z: startZ },
          attackRequested: i === 0,
        },
        PolygonWorld.FIXED_DT
      );
    }

    const drift = Math.hypot(world.player.position.x - startX, world.player.position.z - startZ);
    expect(drift).toBeLessThan(0.02);
    expect(world.player.isSprinting).toBe(false);
    // Facing angle rotated toward +X (~Math.PI / 2)
    expect(Math.abs(world.player.facingAngle - Math.PI * 0.5)).toBeLessThan(0.25);
  });

  it('rebinds keys with automatic conflict swap and sanitizes keybind settings cleanly', () => {
    const kb = createDefaultKeybinds();
    expect(kb.standStill).toBe('ControlLeft');
    expect(formatKeyCodeLabel('ControlLeft')).toBe('L.Ctrl');
    expect(formatKeyCodeLabel('Space')).toBe('Пробел');
    expect(formatKeyCodeLabel('KeyE')).toBe('E');

    // Swapping standStill onto Space swaps dodge to ControlLeft cleanly
    rebindKeyAction(kb, 'standStill', 'Space');
    expect(kb.standStill).toBe('Space');
    expect(kb.dodge).toBe('ControlLeft');

    const clean = sanitizeSettings({
      keybinds: {
        standStill: 'KeyZ',
        dodge: '',
        inventory: 12345,
      },
    });
    expect(clean.keybinds.standStill).toBe('KeyZ');
    expect(clean.keybinds.dodge).toBe('Space');
    expect(clean.keybinds.inventory).toBe('KeyI');
  });
});
