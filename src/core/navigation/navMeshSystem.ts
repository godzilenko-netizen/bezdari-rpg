import { NavMesh, NavMeshQuery, init } from 'recast-navigation';
import { generateSoloNavMesh } from 'recast-navigation/generators';
import { Vec2 } from '../math/vec2';

export type NavCollider =
  | {
      kind: 'circle';
      id: string;
      x: number;
      z: number;
      radius: number;
    }
  | {
      kind: 'box';
      id: string;
      x: number;
      z: number;
      halfWidth: number;
      halfDepth: number;
    };

let recastInitPromise: Promise<void> | null = null;

function ensureRecastInitialized(): Promise<void> {
  if (!recastInitPromise) {
    recastInitPromise = init();
  }
  return recastInitPromise;
}

/**
 * Generates an indexed triangle mesh (pure Float32Array / Uint32Array — zero Three.js dependency)
 * representing the walkable Sanctuary floor (+Y normal) and extruded vertical obstacle prisms
 * so Recast carves clean obstacle holes into the NavMesh.
 */
function extrudeColliders(
  pos: number[],
  idx: number[],
  pushVertex: (x: number, y: number, z: number) => number,
  colliders: readonly NavCollider[]
): void {
  const wallH = 2.4;
  const pad = 0.06;

  for (const col of colliders) {
    if (col.kind === 'circle') {
      const segs = 12;
      const r = col.radius + pad;
      const botStart = pos.length / 3;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pushVertex(col.x + Math.cos(a) * r, 0, col.z + Math.sin(a) * r);
      }
      const topStart = pos.length / 3;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pushVertex(col.x + Math.cos(a) * r, wallH, col.z + Math.sin(a) * r);
      }
      const topCenter = pushVertex(col.x, wallH, col.z);

      for (let i = 0; i < segs; i++) {
        const ni = (i + 1) % segs;
        const b0 = botStart + i;
        const b1 = botStart + ni;
        const t0 = topStart + i;
        const t1 = topStart + ni;
        idx.push(b0, t0, b1);
        idx.push(b1, t0, t1);
        idx.push(topCenter, t1, t0);
      }
    } else {
      const hw = col.halfWidth + pad;
      const hd = col.halfDepth + pad;
      const x0 = col.x - hw;
      const x1 = col.x + hw;
      const z0 = col.z - hd;
      const z1 = col.z + hd;

      const b0 = pushVertex(x0, 0, z0);
      const b1 = pushVertex(x1, 0, z0);
      const b2 = pushVertex(x1, 0, z1);
      const b3 = pushVertex(x0, 0, z1);

      const t0 = pushVertex(x0, wallH, z0);
      const t1 = pushVertex(x1, wallH, z0);
      const t2 = pushVertex(x1, wallH, z1);
      const t3 = pushVertex(x0, wallH, z1);

      idx.push(b0, t0, b1, b1, t0, t1);
      idx.push(b1, t1, b2, b2, t1, t2);
      idx.push(b2, t2, b3, b3, t2, t3);
      idx.push(b3, t3, b0, b0, t3, t0);
      idx.push(t0, t3, t2, t0, t2, t1);
    }
  }
}

function buildArenaGeometry(
  arenaRadius: number,
  colliders: readonly NavCollider[]
): { positions: Float32Array; indices: Uint32Array } {
  const pos: number[] = [];
  const idx: number[] = [];

  const pushVertex = (x: number, y: number, z: number): number => {
    const i = pos.length / 3;
    pos.push(x, y, z);
    return i;
  };

  // 1. Circular floor disc at y = 0 with +Y upward normal
  const floorSegs = 36;
  const floorR = Math.max(2, arenaRadius - 0.15);
  const centerIdx = pushVertex(0, 0, 0);
  const ringStart = pos.length / 3;
  for (let i = 0; i < floorSegs; i++) {
    const a = (i / floorSegs) * Math.PI * 2;
    pushVertex(Math.cos(a) * floorR, 0, Math.sin(a) * floorR);
  }
  for (let i = 0; i < floorSegs; i++) {
    const curr = ringStart + i;
    const next = ringStart + ((i + 1) % floorSegs);
    idx.push(centerIdx, next, curr);
  }

  extrudeColliders(pos, idx, pushVertex, colliders);

  return {
    positions: new Float32Array(pos),
    indices: new Uint32Array(idx),
  };
}

function buildRectGeometry(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  colliders: readonly NavCollider[]
): { positions: Float32Array; indices: Uint32Array } {
  const pos: number[] = [];
  const idx: number[] = [];
  const pushVertex = (x: number, y: number, z: number): number => {
    const i = pos.length / 3;
    pos.push(x, y, z);
    return i;
  };

  const v0 = pushVertex(minX, 0, minZ);
  const v1 = pushVertex(maxX, 0, minZ);
  const v2 = pushVertex(maxX, 0, maxZ);
  const v3 = pushVertex(minX, 0, maxZ);
  // +Y upward normal in right-handed XZ plane
  idx.push(v0, v3, v2, v0, v2, v1);

  extrudeColliders(pos, idx, pushVertex, colliders);

  return {
    positions: new Float32Array(pos),
    indices: new Uint32Array(idx),
  };
}

/**
 * Pure simulation NavMesh powered by recast-navigation (WebAssembly Detour/Recast).
 * Safe to run in both Node (Vitest) and Vite/Electron with zero Three.js/DOM dependencies.
 */
export class ArenaNavMesh {
  private navMesh: NavMesh | null = null;
  private query: NavMeshQuery | null = null;
  private ready = false;

  // Scratch query points (zero allocation in hot loops)
  private readonly startScratch = { x: 0, y: 0, z: 0 };
  private readonly endScratch = { x: 0, y: 0, z: 0 };
  private readonly halfExtents = { x: 2.0, y: 2.0, z: 2.0 };

  public isReady(): boolean {
    return this.ready && this.query !== null;
  }

  public async buildFromArena(
    arenaRadius: number,
    colliders: readonly NavCollider[]
  ): Promise<boolean> {
    await ensureRecastInitialized();
    this.dispose();

    const { positions, indices } = buildArenaGeometry(arenaRadius, colliders);
    const result = generateSoloNavMesh(positions, indices, {
      cs: 0.2,
      ch: 0.2,
      walkableSlopeAngle: 45,
      walkableHeight: 8,
      walkableClimb: 1,
      walkableRadius: 2,
      maxEdgeLen: 12,
      maxSimplificationError: 1.1,
      minRegionArea: 4,
      mergeRegionArea: 12,
      maxVertsPerPoly: 6,
      detailSampleDist: 6,
      detailSampleMaxError: 1,
    });

    if (!result.success || !result.navMesh) {
      this.ready = false;
      return false;
    }

    this.navMesh = result.navMesh;
    this.query = new NavMeshQuery(this.navMesh);
    this.ready = true;
    return true;
  }

  public async buildFromRect(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    colliders: readonly NavCollider[],
    cellSize = 0.5
  ): Promise<boolean> {
    await ensureRecastInitialized();
    this.dispose();

    const { positions, indices } = buildRectGeometry(minX, maxX, minZ, maxZ, colliders);
    const result = generateSoloNavMesh(positions, indices, {
      cs: cellSize,
      ch: 0.25,
      walkableSlopeAngle: 45,
      walkableHeight: 6,
      walkableClimb: 1,
      walkableRadius: 1,
      maxEdgeLen: 20,
      maxSimplificationError: 1.3,
      minRegionArea: 4,
      mergeRegionArea: 16,
      maxVertsPerPoly: 6,
      detailSampleDist: 6,
      detailSampleMaxError: 1,
    });

    if (!result.success || !result.navMesh) {
      this.ready = false;
      return false;
    }

    this.navMesh = result.navMesh;
    this.query = new NavMeshQuery(this.navMesh);
    this.ready = true;
    return true;
  }

  public computePath(fromX: number, fromZ: number, toX: number, toZ: number): Vec2[] {
    if (!this.ready || !this.query) return [];
    this.startScratch.x = fromX;
    this.startScratch.y = 0;
    this.startScratch.z = fromZ;
    this.endScratch.x = toX;
    this.endScratch.y = 0;
    this.endScratch.z = toZ;

    const res = this.query.computePath(this.startScratch, this.endScratch, {
      halfExtents: this.halfExtents,
    });
    if (!res.success || !res.path || res.path.length === 0) {
      return [];
    }
    return res.path.map((pt) => ({ x: pt.x, z: pt.z }));
  }

  public computeNextWaypoint(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    out: Vec2
  ): boolean {
    if (!this.ready || !this.query) return false;
    this.startScratch.x = fromX;
    this.startScratch.y = 0;
    this.startScratch.z = fromZ;
    this.endScratch.x = toX;
    this.endScratch.y = 0;
    this.endScratch.z = toZ;

    const res = this.query.computePath(this.startScratch, this.endScratch, {
      halfExtents: this.halfExtents,
    });
    if (!res.success || !res.path || res.path.length === 0) {
      return false;
    }

    const minDistSq = 0.38 * 0.38;
    for (let i = 0; i < res.path.length; i++) {
      const pt = res.path[i]!;
      const dx = pt.x - fromX;
      const dz = pt.z - fromZ;
      if (dx * dx + dz * dz > minDistSq) {
        out.x = pt.x;
        out.z = pt.z;
        return true;
      }
    }
    const last = res.path[res.path.length - 1]!;
    out.x = last.x;
    out.z = last.z;
    return true;
  }

  public dispose(): void {
    if (this.query) {
      this.query.destroy();
      this.query = null;
    }
    if (this.navMesh) {
      this.navMesh.destroy();
      this.navMesh = null;
    }
    this.ready = false;
  }
}
