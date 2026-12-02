import { clamp } from '../math/vec2';

/**
 * Pure Core Fog-of-War exploration grid (zero Three.js / DOM dependencies).
 * Tracks explored cells across an open Act map so the [Tab] PoE/Diablo overlay map
 * permanently reveals contours as the player explores.
 */
export class FogOfWarGrid {
  public readonly cells: Uint8Array;

  constructor(
    public readonly minX: number,
    public readonly maxX: number,
    public readonly minZ: number,
    public readonly maxZ: number,
    public readonly cols = 96,
    public readonly rows = 96
  ) {
    this.cells = new Uint8Array(cols * rows);
  }

  public worldToCell(x: number, z: number): { col: number; row: number } {
    const u = (x - this.minX) / Math.max(1e-4, this.maxX - this.minX);
    const v = (z - this.minZ) / Math.max(1e-4, this.maxZ - this.minZ);
    return {
      col: clamp(Math.floor(u * this.cols), 0, this.cols - 1),
      row: clamp(Math.floor(v * this.rows), 0, this.rows - 1),
    };
  }

  public revealCircle(worldX: number, worldZ: number, radiusMeters = 18.5): void {
    const cellW = (this.maxX - this.minX) / this.cols;
    const cellH = (this.maxZ - this.minZ) / this.rows;
    const center = this.worldToCell(worldX, worldZ);
    const radCols = Math.ceil(radiusMeters / Math.max(0.1, cellW));
    const radRows = Math.ceil(radiusMeters / Math.max(0.1, cellH));
    const rSq = radiusMeters * radiusMeters;

    const cMin = Math.max(0, center.col - radCols);
    const cMax = Math.min(this.cols - 1, center.col + radCols);
    const rMin = Math.max(0, center.row - radRows);
    const rMax = Math.min(this.rows - 1, center.row + radRows);

    for (let r = rMin; r <= rMax; r++) {
      const cz = this.minZ + (r + 0.5) * cellH;
      const dz = cz - worldZ;
      for (let c = cMin; c <= cMax; c++) {
        const cx = this.minX + (c + 0.5) * cellW;
        const dx = cx - worldX;
        if (dx * dx + dz * dz <= rSq) {
          this.cells[r * this.cols + c] = 1;
        }
      }
    }
  }

  public isExploredWorld(worldX: number, worldZ: number): boolean {
    const { col, row } = this.worldToCell(worldX, worldZ);
    return this.cells[row * this.cols + col] === 1;
  }

  public getExploredRatio(): number {
    let lit = 0;
    for (let i = 0; i < this.cells.length; i++) {
      if (this.cells[i]) lit++;
    }
    return lit / Math.max(1, this.cells.length);
  }

  public reset(): void {
    this.cells.fill(0);
  }

  public serializeHex(): string {
    // Pack 4 cells per hex nibble for compact save snapshot storage
    let out = '';
    for (let i = 0; i < this.cells.length; i += 4) {
      const nibble =
        ((this.cells[i] ? 1 : 0) << 3) |
        ((this.cells[i + 1] ? 1 : 0) << 2) |
        ((this.cells[i + 2] ? 1 : 0) << 1) |
        (this.cells[i + 3] ? 1 : 0);
      out += nibble.toString(16);
    }
    return out;
  }

  public restoreHex(hex: string | undefined): void {
    if (!hex || typeof hex !== 'string') return;
    this.cells.fill(0);
    const maxNibbles = Math.min(hex.length, Math.ceil(this.cells.length / 4));
    for (let n = 0; n < maxNibbles; n++) {
      const val = parseInt(hex[n]!, 16);
      if (Number.isNaN(val)) continue;
      const base = n * 4;
      if (base < this.cells.length) this.cells[base] = (val & 8) !== 0 ? 1 : 0;
      if (base + 1 < this.cells.length) this.cells[base + 1] = (val & 4) !== 0 ? 1 : 0;
      if (base + 2 < this.cells.length) this.cells[base + 2] = (val & 2) !== 0 ? 1 : 0;
      if (base + 3 < this.cells.length) this.cells[base + 3] = (val & 1) !== 0 ? 1 : 0;
    }
  }
}
