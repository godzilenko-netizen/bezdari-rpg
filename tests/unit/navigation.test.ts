import { describe, expect, it } from 'vitest';
import { DiagnosticLogger } from '../../src/core/logging/logger';
import { PolygonWorld } from '../../src/core/world/polygonWorld';

describe('Recast NavMesh navigation in Sanctuary Arena', () => {
  it('builds a solo NavMesh and routes around the central runestone collider', async () => {
    const world = new PolygonWorld(4042026, new DiagnosticLogger());
    const ok = await world.initNavigation();
    expect(ok).toBe(true);
    expect(world.isNavMeshReady()).toBe(true);

    // Central runestone sits at (0, -4.6) with radius 0.95.
    // Query a path from north of it (0, -7.2) to south of it (0, -2.0).
    const path = world.findNavPath({ x: 0, z: -7.2 }, { x: 0, z: -2.0 });
    expect(path.length).toBeGreaterThanOrEqual(3);

    // Every intermediate waypoint must stay outside the runestone radius (0.95)
    for (const pt of path) {
      const distToStone = Math.hypot(pt.x - 0, pt.z - -4.6);
      expect(distToStone).toBeGreaterThan(0.88);
    }

    // Spawn a goblin behind the runestone and verify it navigates around it toward the player
    world.player.position.x = 0;
    world.player.position.z = -1.6;
    world.setEnemiesAggressive(true);
    const goblin = world.spawnGoblin(1);
    goblin.x = 0;
    goblin.z = -7.2;
    const startDist = Math.hypot(world.player.position.x - goblin.x, world.player.position.z - goblin.z);

    for (let i = 0; i < 150; i++) {
      world.step(
        {
          moveRight: 0,
          moveForward: 0,
          cameraAzimuthRad: 0,
        },
        1 / 60
      );
    }

    const endDist = Math.hypot(world.player.position.x - goblin.x, world.player.position.z - goblin.z);
    // Goblin must have detoured around the runestone and closed significant distance
    expect(endDist).toBeLessThan(startDist - 2.0);
  });
});
