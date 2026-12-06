import * as THREE from 'three';
import type { EnemySurfaceKind } from '../../core/combat/impactProfile';
import type { CombatHitFeedback } from '../../core/world/polygonWorld';
import type { DamageType } from '../../core/combat/arpgManualStats';
import type { GroundSurfaceKind } from '../../core/world/surfaceResolver';

interface FlashSlot {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  baseScale: number;
  endScale: number;
}

interface ParticleSlot {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  bounce: number;
  rotVx: number;
  rotVz: number;
  age: number;
  maxAge: number;
  startScale: number;
}

interface DecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  active: boolean;
  age: number;
  growDuration: number;
  lifeSec: number;
  targetScaleX: number;
  targetScaleZ: number;
  baseOpacity: number;
}

interface RingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

function getElementColorHex(type: DamageType): number {
  switch (type) {
    case 'cold':
      return 0x7dd3fc;
    case 'fire':
      return 0xfb923c;
    case 'lightning':
      return 0xfde047;
    case 'chaos':
      return 0xc084fc;
    case 'holy':
      return 0xfef3c7;
    default:
      return 0xfff1d0;
  }
}

export class ImpactVfxPool {
  public readonly group = new THREE.Group();

  private readonly flashes: FlashSlot[] = [];
  private flashCursor = 0;

  private readonly particles: ParticleSlot[] = [];
  private particleCursor = 0;

  private readonly decals: DecalSlot[] = [];
  private decalCursor = 0;

  private readonly rings: RingSlot[] = [];
  private ringCursor = 0;

  private readonly dropletGeo: THREE.BufferGeometry;
  private readonly flashPlaneGeo: THREE.BufferGeometry;
  private readonly decalCircleGeo: THREE.BufferGeometry;
  private readonly ringGeo: THREE.BufferGeometry;

  private readonly matFlesh: THREE.MeshStandardMaterial;
  private readonly matIchor: THREE.MeshStandardMaterial;
  private readonly matBone: THREE.MeshStandardMaterial;
  private readonly matSpark: THREE.MeshBasicMaterial;
  private readonly matFrost: THREE.MeshBasicMaterial;
  private readonly matFire: THREE.MeshBasicMaterial;
  private readonly matChaos: THREE.MeshBasicMaterial;
  private readonly matWaterDrop: THREE.MeshBasicMaterial;
  private readonly matMud: THREE.MeshStandardMaterial;
  private readonly matDust: THREE.MeshStandardMaterial;
  private readonly matShieldShard: THREE.MeshBasicMaterial;

  private rngState = 0x51a79d1;

  constructor() {
    this.dropletGeo = new THREE.DodecahedronGeometry(0.052, 0);
    // Sharp tapered 4-point rhombus spark (zero rectangular quad edges!)
    const diamond = new THREE.BufferGeometry();
    diamond.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          -0.28, 0, 0,
           0, 0.042, 0,
           0.28, 0, 0,
          -0.28, 0, 0,
           0.28, 0, 0,
           0, -0.042, 0,
        ]),
        3
      )
    );
    diamond.computeVertexNormals();
    this.flashPlaneGeo = diamond;
    this.decalCircleGeo = new THREE.CircleGeometry(0.55, 11);
    this.decalCircleGeo.rotateX(-Math.PI * 0.5);
    this.ringGeo = new THREE.RingGeometry(0.18, 0.28, 22);
    this.ringGeo.rotateX(-Math.PI * 0.5);

    this.matFlesh = new THREE.MeshStandardMaterial({
      color: '#6e1118',
      roughness: 0.35,
      metalness: 0.08,
      flatShading: true,
    });
    this.matIchor = new THREE.MeshStandardMaterial({
      color: '#341825',
      roughness: 0.42,
      metalness: 0.06,
      flatShading: true,
    });
    this.matBone = new THREE.MeshStandardMaterial({
      color: '#d6cfc2',
      roughness: 0.78,
      flatShading: true,
    });
    this.matSpark = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    this.matFrost = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
    this.matFire = new THREE.MeshBasicMaterial({ color: '#fb923c' });
    this.matChaos = new THREE.MeshBasicMaterial({ color: '#c084fc' });
    this.matWaterDrop = new THREE.MeshBasicMaterial({ color: '#c4e3f8' });
    this.matMud = new THREE.MeshStandardMaterial({
      color: '#2b241c',
      roughness: 0.92,
      flatShading: true,
    });
    this.matDust = new THREE.MeshStandardMaterial({
      color: '#6b6258',
      roughness: 0.95,
      flatShading: true,
    });
    this.matShieldShard = new THREE.MeshBasicMaterial({ color: '#63b3ed' });

    // Pre-allocate 12 crossed-plane contact flashes
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#fff1d0',
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const g = new THREE.Group();
      const a = new THREE.Mesh(this.flashPlaneGeo, mat);
      const b = new THREE.Mesh(this.flashPlaneGeo, mat);
      b.rotation.z = Math.PI * 0.5;
      const c = new THREE.Mesh(this.flashPlaneGeo, mat);
      c.rotation.y = Math.PI * 0.5;
      g.add(a, b, c);
      g.visible = false;
      this.group.add(g);
      this.flashes.push({
        group: g,
        mat,
        active: false,
        age: 0,
        maxAge: 0.08,
        baseScale: 1,
        endScale: 1.5,
      });
    }

    // Pre-allocate 96 directional impact droplets / chips / shards
    for (let i = 0; i < 96; i++) {
      const mesh = new THREE.Mesh(this.dropletGeo, this.matFlesh);
      mesh.visible = false;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 14,
        bounce: 0.3,
        rotVx: 0,
        rotVz: 0,
        age: 0,
        maxAge: 0.45,
        startScale: 1,
      });
    }

    // Pre-allocate 36 ground blood/ichor pools & drag streaks
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#4a0d12',
        roughness: 0.24,
        metalness: 0.1,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(this.decalCircleGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.decals.push({
        mesh,
        mat,
        active: false,
        age: 0,
        growDuration: 0.5,
        lifeSec: 18,
        targetScaleX: 1,
        targetScaleZ: 1,
        baseOpacity: 0.78,
      });
    }

    // Pre-allocate 12 expanding shock/ripple rings (water splashes, skills, dodge dust, ES break)
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#90cdf4',
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({
        mesh,
        mat,
        active: false,
        age: 0,
        maxAge: 0.45,
        startScale: 0.8,
        endScale: 3.0,
        baseOpacity: 0.65,
      });
    }
  }

  private nextRand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x | 0;
    return ((x >>> 0) % 10000) / 10000;
  }

  private spawnFlash(x: number, y: number, z: number, angle: number, colorHex: number, scale: number): void {
    const slot = this.flashes[this.flashCursor]!;
    this.flashCursor = (this.flashCursor + 1) % this.flashes.length;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.085;
    slot.baseScale = scale;
    slot.endScale = scale * 1.65;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.8;
    slot.group.position.set(x, y, z);
    slot.group.rotation.set(0, angle, (this.nextRand() - 0.5) * 0.6);
    slot.group.scale.setScalar(scale);
    slot.group.visible = true;
  }

  private emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    mat: THREE.Material,
    scale: number,
    maxAge: number,
    gravity = 14.5,
    bounce = 0.25
  ): void {
    const p = this.particles[this.particleCursor]!;
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.age = 0;
    p.maxAge = maxAge;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.gravity = gravity;
    p.bounce = bounce;
    p.startScale = scale;
    p.rotVx = (this.nextRand() - 0.5) * 14;
    p.rotVz = (this.nextRand() - 0.5) * 14;
    p.mesh.material = mat;
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(scale);
    p.mesh.visible = true;
  }

  private pickSurfaceMat(surface: EnemySurfaceKind | 'wood'): THREE.Material {
    if (surface === 'bone') return this.matBone;
    if (surface === 'ichor') return this.matIchor;
    if (surface === 'armor') return this.matSpark;
    return this.matFlesh;
  }

  private pickElementMat(type: DamageType): THREE.Material | null {
    if (type === 'cold') return this.matFrost;
    if (type === 'fire') return this.matFire;
    if (type === 'lightning') return this.matSpark;
    if (type === 'chaos') return this.matChaos;
    return null;
  }

  public spawnHit(hit: CombatHitFeedback): void {
    const flashScale =
      (hit.weaponWeight === 'heavy' ? 1.15 : hit.weaponWeight === 'medium' ? 0.9 : 0.72) *
      (hit.isCrit ? 1.25 : 1.0);
    const hitY = hit.targetKind === 'zombie_brute' ? 1.38 : 0.98;
    const ox = Math.sin(hit.impactAngle) * 0.16;
    const oz = Math.cos(hit.impactAngle) * 0.16;
    this.spawnFlash(
      hit.worldX - ox,
      hitY,
      hit.worldZ - oz,
      hit.impactAngle,
      getElementColorHex(hit.dominantType),
      flashScale
    );

    if (hit.targetKind === 'dummy') return;

    const baseCount = hit.weaponWeight === 'heavy' ? 8 : hit.weaponWeight === 'medium' ? 6 : 5;
    const count = baseCount + (hit.isCrit ? 2 : 0) + (hit.isKill ? 3 : 0);
    const surfMat = this.pickSurfaceMat(hit.surfaceKind);
    const elemMat = this.pickElementMat(hit.dominantType);

    for (let i = 0; i < count; i++) {
      const ang = hit.impactAngle + (this.nextRand() - 0.5) * 1.15;
      const spd = (hit.isKill ? 2.6 : 1.9) + this.nextRand() * (hit.isCrit ? 3.2 : 2.1);
      const vy = 1.5 + this.nextRand() * (hit.isKill ? 3.0 : 2.0);
      const useElem = elemMat !== null && i % 3 === 0;
      const mat = useElem ? elemMat! : i % 4 === 1 && hit.surfaceKind === 'bone' ? this.matSpark : surfMat;
      const sc = (0.58 + this.nextRand() * 0.55) * (hit.isCrit ? 1.15 : 1.0);
      this.emitParticle(
        hit.worldX + (this.nextRand() - 0.5) * 0.18,
        hitY + (this.nextRand() - 0.5) * 0.25,
        hit.worldZ + (this.nextRand() - 0.5) * 0.18,
        Math.sin(ang) * spd,
        vy,
        Math.cos(ang) * spd,
        mat,
        sc,
        0.38 + this.nextRand() * 0.25,
        14.8,
        hit.surfaceKind === 'bone' ? 0.42 : 0.18
      );
    }
  }

  public spawnWallImpact(x: number, z: number, wallNormalAngle: number, surface: EnemySurfaceKind): void {
    this.spawnFlash(x, 0.55, z, wallNormalAngle, 0xffeedd, 0.85);
    const mat = this.pickSurfaceMat(surface);
    for (let i = 0; i < 6; i++) {
      const ang = wallNormalAngle + (this.nextRand() - 0.5) * 1.4;
      const spd = 1.4 + this.nextRand() * 2.2;
      this.emitParticle(
        x,
        0.48 + this.nextRand() * 0.25,
        z,
        Math.sin(ang) * spd,
        1.4 + this.nextRand() * 1.9,
        Math.cos(ang) * spd,
        mat,
        0.6 + this.nextRand() * 0.45,
        0.42 + this.nextRand() * 0.2,
        14.5,
        0.32
      );
    }
  }

  public spawnFreezeShatter(x: number, z: number, scale: number): void {
    this.spawnFlash(x, 0.9 * scale, z, 0, 0x7dd3fc, 1.45 * scale);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + this.nextRand() * 0.4;
      const spd = 2.0 + this.nextRand() * 3.4;
      this.emitParticle(
        x + (this.nextRand() - 0.5) * 0.35,
        (0.5 + this.nextRand() * 0.9) * scale,
        z + (this.nextRand() - 0.5) * 0.35,
        Math.sin(ang) * spd,
        2.0 + this.nextRand() * 3.2,
        Math.cos(ang) * spd,
        this.matFrost,
        (0.7 + this.nextRand() * 0.7) * Math.min(1.4, scale),
        0.55 + this.nextRand() * 0.3,
        13.5,
        0.45
      );
    }
  }

  public spawnIgniteChar(x: number, z: number, scale: number): void {
    this.spawnFlash(x, 0.8 * scale, z, 0, 0xfb923c, 1.15 * scale);
    for (let i = 0; i < 10; i++) {
      const ang = this.nextRand() * Math.PI * 2;
      const spd = 0.45 + this.nextRand() * 1.1;
      this.emitParticle(
        x + (this.nextRand() - 0.5) * 0.4,
        0.35 + this.nextRand() * 0.7,
        z + (this.nextRand() - 0.5) * 0.4,
        Math.sin(ang) * spd,
        0.9 + this.nextRand() * 1.3,
        Math.cos(ang) * spd,
        this.matFire,
        0.5 + this.nextRand() * 0.45,
        0.65 + this.nextRand() * 0.35,
        -1.6,
        0
      );
    }
  }

  public spawnBloodPool(
    x: number,
    z: number,
    angle: number,
    surface: EnemySurfaceKind,
    scale = 1.0
  ): void {
    if (surface !== 'flesh' && surface !== 'ichor') return;
    const slot = this.decals[this.decalCursor]!;
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    slot.active = true;
    slot.age = 0;
    slot.growDuration = 0.55;
    slot.lifeSec = 18.0;
    slot.baseOpacity = surface === 'ichor' ? 0.74 : 0.82;
    slot.targetScaleX = (0.95 + this.nextRand() * 0.32) * scale;
    slot.targetScaleZ = (1.05 + this.nextRand() * 0.38) * scale;
    slot.mat.color.setHex(surface === 'ichor' ? 0x26131c : 0x4a0d12);
    slot.mat.opacity = slot.baseOpacity;
    slot.mesh.position.set(x, 0.028, z);
    slot.mesh.rotation.set(0, angle + (this.nextRand() - 0.5) * 0.8, 0);
    slot.mesh.scale.set(0.12 * scale, 1, 0.12 * scale);
    slot.mesh.visible = true;
  }

  public spawnDragStreak(x: number, z: number, angle: number, surface: EnemySurfaceKind): void {
    if (surface !== 'flesh' && surface !== 'ichor') return;
    const slot = this.decals[this.decalCursor]!;
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    slot.active = true;
    slot.age = 0;
    slot.growDuration = 0.14;
    slot.lifeSec = 14.0;
    slot.baseOpacity = 0.58;
    slot.targetScaleX = 0.24 + this.nextRand() * 0.08;
    slot.targetScaleZ = 0.65 + this.nextRand() * 0.2;
    slot.mat.color.setHex(surface === 'ichor' ? 0x26131c : 0x4a0d12);
    slot.mat.opacity = slot.baseOpacity;
    slot.mesh.position.set(x, 0.026, z);
    slot.mesh.rotation.set(0, angle, 0);
    slot.mesh.scale.set(slot.targetScaleX * 0.6, 1, slot.targetScaleZ * 0.6);
    slot.mesh.visible = true;
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    startScale: number,
    endScale: number,
    maxAge: number,
    colorHex: number,
    baseOpacity: number
  ): void {
    const r = this.rings[this.ringCursor]!;
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.active = true;
    r.age = 0;
    r.maxAge = maxAge;
    r.startScale = startScale;
    r.endScale = endScale;
    r.baseOpacity = baseOpacity;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = baseOpacity;
    r.mesh.position.set(x, y, z);
    r.mesh.scale.setScalar(startScale);
    r.mesh.visible = true;
  }

  public spawnFootstepSurface(
    x: number,
    z: number,
    facingAngle: number,
    stepIndex: number,
    surface: GroundSurfaceKind,
    heavy = false
  ): void {
    const side = stepIndex % 2 === 0 ? 1 : -1;
    const fx = x + Math.cos(facingAngle) * 0.14 * side;
    const fz = z - Math.sin(facingAngle) * 0.14 * side;

    if (surface === 'shallow_water') {
      this.spawnRing(
        fx,
        0.045,
        fz,
        heavy ? 1.05 : 0.7,
        heavy ? 4.4 : 2.8,
        heavy ? 0.56 : 0.42,
        0x90cdf4,
        heavy ? 0.65 : 0.48
      );
      const dropCount = heavy ? 10 : 4;
      for (let i = 0; i < dropCount; i++) {
        const ang = (i / dropCount) * Math.PI * 2 + this.nextRand() * 0.55;
        const spd = (heavy ? 2.4 : 1.1) + this.nextRand() * 1.4;
        this.emitParticle(
          fx + (this.nextRand() - 0.5) * 0.14,
          0.08,
          fz + (this.nextRand() - 0.5) * 0.14,
          Math.sin(ang) * spd,
          (heavy ? 2.8 : 1.7) + this.nextRand() * 1.4,
          Math.cos(ang) * spd,
          this.matWaterDrop,
          (heavy ? 0.85 : 0.58) + this.nextRand() * 0.35,
          0.34 + this.nextRand() * 0.16,
          12.0,
          0.1
        );
      }
      return;
    }

    if (surface === 'mud') {
      const count = heavy ? 7 : 3;
      for (let i = 0; i < count; i++) {
        const ang = this.nextRand() * Math.PI * 2;
        const spd = (heavy ? 1.8 : 0.8) + this.nextRand() * 0.9;
        this.emitParticle(
          fx + (this.nextRand() - 0.5) * 0.18,
          0.06,
          fz + (this.nextRand() - 0.5) * 0.18,
          Math.sin(ang) * spd,
          (heavy ? 1.9 : 1.1) + this.nextRand() * 0.8,
          Math.cos(ang) * spd,
          this.matMud,
          0.5 + this.nextRand() * 0.35,
          0.28 + this.nextRand() * 0.14,
          11.0,
          0.15
        );
      }
      if (heavy) {
        this.spawnRing(fx, 0.04, fz, 0.75, 2.7, 0.32, 0x5c4b39, 0.4);
      }
      return;
    }

    const dustCount = heavy ? 7 : 2;
    for (let i = 0; i < dustCount; i++) {
      const ang = this.nextRand() * Math.PI * 2;
      const spd = (heavy ? 1.9 : 0.65) + this.nextRand() * 0.85;
      this.emitParticle(
        fx + (this.nextRand() - 0.5) * 0.16,
        surface === 'wood' ? 0.16 : 0.06,
        fz + (this.nextRand() - 0.5) * 0.16,
        Math.sin(ang) * spd,
        (heavy ? 1.45 : 0.75) + this.nextRand() * 0.65,
        Math.cos(ang) * spd,
        this.matDust,
        (heavy ? 0.75 : 0.48) + this.nextRand() * 0.32,
        0.26 + this.nextRand() * 0.14,
        4.2,
        0.08
      );
    }
    if (heavy) {
      this.spawnRing(fx, surface === 'wood' ? 0.14 : 0.04, fz, 0.75, 3.0, 0.28, 0xa89b88, 0.42);
    }
  }

  public spawnShieldBreak(x: number, z: number): void {
    this.spawnRing(x, 0.08, z, 1.0, 6.2, 0.36, 0x63b3ed, 0.82);
    this.spawnFlash(x, 1.05, z, 0, 0x63b3ed, 1.4);
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + (this.nextRand() - 0.5) * 0.3;
      const spd = 2.6 + this.nextRand() * 2.4;
      this.emitParticle(
        x + Math.sin(ang) * 0.28,
        0.95 + (this.nextRand() - 0.5) * 0.4,
        z + Math.cos(ang) * 0.28,
        Math.sin(ang) * spd,
        1.5 + this.nextRand() * 2.2,
        Math.cos(ang) * spd,
        this.matShieldShard,
        0.65 + this.nextRand() * 0.45,
        0.38 + this.nextRand() * 0.18,
        8.5,
        0.28
      );
    }
  }

  public spawnSkillRing(x: number, z: number, radius: number, colorHex: number): void {
    this.spawnRing(x, 0.06, z, 0.85, Math.max(1.8, radius * 3.5), 0.32, colorHex, 0.7);
  }

  public clearAll(): void {
    for (let i = 0; i < this.flashes.length; i++) {
      this.flashes[i]!.active = false;
      this.flashes[i]!.group.visible = false;
    }
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i]!.active = false;
      this.particles[i]!.mesh.visible = false;
    }
    for (let i = 0; i < this.decals.length; i++) {
      this.decals[i]!.active = false;
      this.decals[i]!.mesh.visible = false;
    }
    for (let i = 0; i < this.rings.length; i++) {
      this.rings[i]!.active = false;
      this.rings[i]!.mesh.visible = false;
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;

    for (let i = 0; i < this.flashes.length; i++) {
      const f = this.flashes[i]!;
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.maxAge) {
        f.active = false;
        f.group.visible = false;
        continue;
      }
      const u = f.age / f.maxAge;
      const sc = f.baseScale + (f.endScale - f.baseScale) * u;
      f.group.scale.setScalar(sc);
      f.mat.opacity = 0.82 * (1 - u);
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rotVx * dt;
      p.mesh.rotation.z += p.rotVz * dt;

      if (p.mesh.position.y < 0.035) {
        p.mesh.position.y = 0.035;
        if (p.vy < -0.5) {
          p.vy = -p.vy * p.bounce;
          p.vx *= 0.65;
          p.vz *= 0.65;
        } else {
          p.vy = 0;
          p.vx *= 0.85;
          p.vz *= 0.85;
        }
      }

      const u = p.age / p.maxAge;
      const sc = p.startScale * (1 - u * u);
      p.mesh.scale.setScalar(Math.max(0.05, sc));
    }

    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i]!;
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.lifeSec) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const g = Math.min(1, d.age / d.growDuration);
      const ease = 1 - (1 - g) * (1 - g);
      d.mesh.scale.set(
        Math.max(0.05, d.targetScaleX * ease),
        1,
        Math.max(0.05, d.targetScaleZ * ease)
      );
      if (d.age > d.lifeSec - 2.5) {
        d.mat.opacity = d.baseOpacity * Math.max(0, (d.lifeSec - d.age) / 2.5);
      } else {
        d.mat.opacity = d.baseOpacity;
      }
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i]!;
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.maxAge;
      const ease = 1 - (1 - u) * (1 - u);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      r.mat.opacity = r.baseOpacity * (1 - u);
    }
  }

  public dispose(): void {
    this.dropletGeo.dispose();
    this.flashPlaneGeo.dispose();
    this.decalCircleGeo.dispose();
    this.ringGeo.dispose();
    this.matFlesh.dispose();
    this.matIchor.dispose();
    this.matBone.dispose();
    this.matSpark.dispose();
    this.matFrost.dispose();
    this.matFire.dispose();
    this.matChaos.dispose();
    this.matWaterDrop.dispose();
    this.matMud.dispose();
    this.matDust.dispose();
    this.matShieldShard.dispose();
    for (const f of this.flashes) f.mat.dispose();
    for (const d of this.decals) d.mat.dispose();
    for (const r of this.rings) r.mat.dispose();
  }
}
