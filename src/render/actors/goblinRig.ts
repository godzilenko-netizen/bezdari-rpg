import * as THREE from 'three';
import { clamp } from '../../core/math/vec2';
import { EnemySimState } from '../../core/world/polygonWorld';
import { PixelMaterialSet } from '../textures/valheimTextureFactory';

/**
 * Low-poly dark-fantasy Goblin rig with full procedural animations
 * (idle breathing, hunched scurry, dagger wind-up & slash, hitstun recoil, death collapse)
 * plus per-instance crimson hover highlight & ground target ring.
 */
export class GoblinRig {
  public readonly root = new THREE.Group();
  public readonly pickHitbox: THREE.Mesh;

  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();

  private readonly targetRing: THREE.Mesh;
  private readonly highlightMats: THREE.MeshStandardMaterial[] = [];
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private idleClock = 0;

  constructor(enemyId: string, mats: PixelMaterialSet) {
    const skinMat = mats.goblinSkin.clone();
    const ragsMat = mats.goblinRags.clone();
    const bladeMat = mats.hammeredIron.clone();
    const woodMat = mats.roughTimber.clone();
    this.highlightMats.push(skinMat, ragsMat, bladeMat, woodMat);

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#ffdd44',
      emissive: '#ffaa11',
      emissiveIntensity: 1.5,
      roughness: 0.3,
      flatShading: true,
    });

    const addShadowMesh = (geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(geom, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // Ground Crimson Target Ring (shown on hover)
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.62, 24),
      new THREE.MeshBasicMaterial({
        color: '#e53e3e',
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.03;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    // Invisible forgiving picking cylinder for cursor raycast
    this.pickHitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 1.32, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.pickHitbox.position.y = 0.66;
    this.pickHitbox.userData['enemyId'] = enemyId;
    this.root.add(this.pickHitbox);

    // Compact hunched goblin body (~0.72 scale of Wanderer)
    this.root.add(this.bodyPivot);
    this.pelvis.position.y = 0.52;
    this.bodyPivot.add(this.pelvis);

    const hipsMesh = addShadowMesh(new THREE.CylinderGeometry(0.17, 0.19, 0.18, 7), ragsMat);
    this.pelvis.add(hipsMesh);

    // Ragged loincloth flap
    const loinFlap = addShadowMesh(new THREE.BoxGeometry(0.24, 0.22, 0.06), ragsMat);
    loinFlap.position.set(0, -0.1, 0.14);
    this.pelvis.add(loinFlap);

    // Hunched Spine & Ribs
    this.spine.position.y = 0.08;
    this.pelvis.add(this.spine);

    const torso = addShadowMesh(new THREE.CylinderGeometry(0.18, 0.15, 0.38, 7), skinMat);
    torso.position.y = 0.2;
    this.spine.add(torso);

    const strap = addShadowMesh(new THREE.BoxGeometry(0.32, 0.1, 0.28), ragsMat);
    strap.position.set(0, 0.24, 0);
    strap.rotation.z = 0.34;
    this.spine.add(strap);

    // Expressive Goblin Head (large pointed ears, hooked nose, glowing eyes)
    this.headGroup.position.set(0, 0.44, 0.06);
    this.spine.add(this.headGroup);

    const cranium = addShadowMesh(new THREE.DodecahedronGeometry(0.17, 0), skinMat);
    cranium.scale.set(1.06, 0.96, 1.08);
    this.headGroup.add(cranium);

    // Long pointed sideways ears
    const earGeo = new THREE.ConeGeometry(0.055, 0.24, 5);
    const earL = addShadowMesh(earGeo, skinMat);
    earL.position.set(-0.22, 0.03, -0.02);
    earL.rotation.z = 1.25;
    earL.rotation.y = -0.25;
    this.headGroup.add(earL);

    const earR = addShadowMesh(earGeo, skinMat);
    earR.position.set(0.22, 0.03, -0.02);
    earR.rotation.z = -1.25;
    earR.rotation.y = 0.25;
    this.headGroup.add(earR);

    // Hooked nose
    const nose = addShadowMesh(new THREE.ConeGeometry(0.04, 0.14, 5), skinMat);
    nose.position.set(0, -0.01, 0.18);
    nose.rotation.x = Math.PI * 0.55;
    this.headGroup.add(nose);

    // Glowing amber eyes
    const eyeGeo = new THREE.BoxGeometry(0.048, 0.03, 0.03);
    const eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeL.position.set(-0.062, 0.035, 0.148);
    const eyeR = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeR.position.set(0.062, 0.035, 0.148);
    this.headGroup.add(eyeL, eyeR);

    // Gangly Arms
    const armGeo = new THREE.CylinderGeometry(0.05, 0.042, 0.44, 6);
    this.armL.position.set(-0.22, 0.34, 0.02);
    const armLMesh = addShadowMesh(armGeo, skinMat);
    armLMesh.position.y = -0.19;
    this.armL.add(armLMesh);
    this.spine.add(this.armL);

    this.armR.position.set(0.22, 0.34, 0.02);
    const armRMesh = addShadowMesh(armGeo, skinMat);
    armRMesh.position.y = -0.19;
    this.armR.add(armRMesh);

    // Jagged Rusted Goblin Shiv / Dagger in Right Hand
    const daggerGroup = new THREE.Group();
    daggerGroup.position.set(0, -0.39, 0.06);
    daggerGroup.rotation.x = Math.PI * 0.42;
    const hilt = addShadowMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 5), woodMat);
    const guard = addShadowMesh(new THREE.BoxGeometry(0.12, 0.025, 0.04), bladeMat);
    guard.position.y = 0.07;
    const blade = addShadowMesh(new THREE.ConeGeometry(0.042, 0.36, 4), bladeMat);
    blade.scale.set(1.2, 1.0, 0.35);
    blade.position.y = 0.25;
    daggerGroup.add(hilt, guard, blade);
    this.armR.add(daggerGroup);
    this.spine.add(this.armR);

    // Bent Scurry Legs
    const legGeo = new THREE.CylinderGeometry(0.065, 0.048, 0.48, 6);
    this.legL.position.set(-0.1, -0.05, 0);
    const legLMesh = addShadowMesh(legGeo, skinMat);
    legLMesh.position.y = -0.23;
    this.legL.add(legLMesh);
    this.pelvis.add(this.legL);

    this.legR.position.set(0.1, -0.05, 0);
    const legRMesh = addShadowMesh(legGeo, skinMat);
    legRMesh.position.y = -0.23;
    this.legR.add(legRMesh);
    this.pelvis.add(this.legR);
  }

  public update(
    enemy: EnemySimState,
    dt: number,
    isHovered: boolean,
    highlightEnabled: boolean
  ): void {
    this.idleClock += dt;
    this.root.position.set(enemy.x, 0, enemy.z);
    this.root.rotation.y = enemy.facingAngle;

    const showHover = isHovered && highlightEnabled && enemy.aiState !== 'dead';
    this.targetRing.visible = showHover;
    if (showHover) {
      const pulse = 1 + Math.sin(this.idleClock * 8) * 0.06;
      this.targetRing.scale.set(pulse, pulse, 1);
    }

    // Per-instance emissive highlight (hit flash overrides hover tint)
    for (const mat of this.highlightMats) {
      if (enemy.hitFlash > 0.04) {
        mat.emissive.set('#ff6b52');
        mat.emissiveIntensity = enemy.hitFlash * 0.9;
      } else if (showHover) {
        mat.emissive.set('#b8231a');
        mat.emissiveIntensity = 0.58;
      } else {
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      }
    }

    // Reset base transforms
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.y = 0.52;
    this.spine.rotation.set(0.28, 0, 0); // characteristic goblin hunch
    this.headGroup.rotation.set(-0.18, 0, 0);
    this.armL.rotation.set(0.2, 0, 0.2);
    this.armR.rotation.set(-0.3, 0, -0.18);
    this.legL.rotation.set(0, 0, 0);
    this.legR.rotation.set(0, 0, 0);

    if (enemy.aiState === 'dead') {
      const t = clamp(enemy.deathTimer / 0.45, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      this.bodyPivot.rotation.x = -ease * (Math.PI * 0.48);
      this.bodyPivot.rotation.z = ease * 0.35;
      this.bodyPivot.position.y = -ease * 0.22;
      this.eyeMat.emissiveIntensity = (1 - ease) * 1.4;
      if (enemy.deathTimer > 1.1) {
        const sink = clamp((enemy.deathTimer - 1.1) / 0.6, 0, 1);
        this.bodyPivot.position.y -= sink * 0.65;
      }
      return;
    }

    this.eyeMat.emissiveIntensity = showHover ? 2.4 : 1.5;

    if (enemy.aiState === 'hitstun') {
      const p = clamp(enemy.stateTimer / 0.2, 0, 1);
      this.spine.rotation.x = -0.35 * p;
      this.headGroup.rotation.x = -0.4 * p;
      this.armL.rotation.x = -0.7 * p;
      this.armR.rotation.x = -0.7 * p;
      return;
    }

    if (enemy.aiState === 'windup') {
      const t = clamp(enemy.stateTimer / enemy.windupDuration, 0, 1);
      this.spine.rotation.x = 0.28 - t * 0.45;
      this.spine.rotation.y = -t * 0.55;
      this.armR.rotation.x = -0.3 - t * 2.15;
      this.armR.rotation.z = -0.18 - t * 0.3;
      this.armL.rotation.x = 0.4 + t * 0.3;
      return;
    }

    if (enemy.aiState === 'attack') {
      const t = clamp(enemy.stateTimer / enemy.attackDuration, 0, 1);
      const snap = Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5);
      this.spine.rotation.x = -0.15 + snap * 0.85;
      this.spine.rotation.y = -0.55 + snap * 1.1;
      this.armR.rotation.x = -2.45 + snap * 2.75;
      this.armR.rotation.z = -0.45 + snap * 0.55;
      this.bodyPivot.position.z = Math.sin(t * Math.PI) * 0.28;
      return;
    }

    if (enemy.aiState === 'chase') {
      const s = Math.sin(enemy.gaitPhase);
      const c = Math.cos(enemy.gaitPhase);
      this.pelvis.position.y = 0.5 + Math.abs(c) * 0.06;
      this.spine.rotation.x = 0.42 + Math.abs(s) * 0.08;
      this.spine.rotation.y = s * 0.18;
      this.legL.rotation.x = s * 0.78;
      this.legR.rotation.x = -s * 0.78;
      this.armL.rotation.x = -s * 0.65 + 0.25;
      this.armR.rotation.x = s * 0.55 - 0.55;
      return;
    }

    // Idle hunched breathing & nervous glancing
    const breath = Math.sin(enemy.gaitPhase * 1.4);
    this.pelvis.position.y = 0.52 + breath * 0.025;
    this.spine.rotation.x = 0.28 + breath * 0.04;
    this.headGroup.rotation.y = Math.sin(this.idleClock * 1.35) * 0.32;
    this.armR.rotation.x = -0.35 + breath * 0.08;
  }

  public dispose(): void {
    this.highlightMats.forEach((m) => m.dispose());
    this.eyeMat.dispose();
    (this.targetRing.material as THREE.Material).dispose();
    this.targetRing.geometry.dispose();
    (this.pickHitbox.material as THREE.Material).dispose();
    this.pickHitbox.geometry.dispose();
  }
}
