import * as THREE from 'three';
import { InterpolatedPlayerView } from '../../core/world/polygonWorld';
import { createValheimMaterialLibrary, PixelMaterialSet } from '../textures/valheimTextureFactory';
import { WandererRig } from './wandererRig';

/**
 * Enlarged 360-degree rotatable 3D Character Pedestal (276x380) for the Stats Window [C].
 * Renders both the default Wanderer and Leva Jr (Monk) with live height & face comparison!
 */
export class CharacterPreviewViewport {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mats: PixelMaterialSet;
  private readonly rig: WandererRig;
  private readonly pedestalGroup = new THREE.Group();

  private yawRad = 0.22;
  private angularVelocity = 0;
  private isDragging = false;
  private lastDragX = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    this.renderer.setSize(276, 380, false);

    this.camera = new THREE.PerspectiveCamera(31, 276 / 380, 0.3, 20);
    this.camera.position.set(0, 1.18, 3.62);
    this.camera.lookAt(0, 0.92, 0);

    const hemi = new THREE.HemisphereLight('#a2bce0', '#261d16', 1.25);
    const keyLight = new THREE.DirectionalLight('#ffdbb0', 1.85);
    keyLight.position.set(2.2, 3.5, 3.4);
    const rimLight = new THREE.DirectionalLight('#6ba0e3', 0.95);
    rimLight.position.set(-2.5, 2.2, -2.5);
    this.scene.add(hemi, keyLight, rimLight);

    this.mats = createValheimMaterialLibrary(2026);
    this.rig = new WandererRig(this.mats, false);

    const stoneDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.78, 0.14, 10),
      this.mats.carvedStone
    );
    stoneDisc.position.y = -0.07;
    const bronzeRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.7, 0.03, 10),
      this.mats.agedBronze
    );
    bronzeRim.position.y = -0.01;
    this.pedestalGroup.add(stoneDisc, bronzeRim, this.rig.root);
    this.scene.add(this.pedestalGroup);

    this.bindDragRotation();
  }

  private bindDragRotation(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.isDragging = true;
      this.lastDragX = e.clientX;
      this.angularVelocity = 0;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or non-capturable pointer
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      const deltaRad = dx * 0.016;
      this.yawRad += deltaRad;
      this.angularVelocity = deltaRad * 35;
    });

    const stopDrag = (e: PointerEvent) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
  }

  public render(sourceView: InterpolatedPlayerView, dt: number): void {
    if (!this.isDragging) {
      this.yawRad += this.angularVelocity * dt;
      this.angularVelocity *= Math.exp(-5.5 * dt);
    }

    const studioView: InterpolatedPlayerView = {
      ...sourceView,
      position: { x: 0, z: 0 },
      groundY: 0,
      facingAngle: 0,
      strideBlend: 0,
      isDodging: false,
      isAttacking: false,
      isSprinting: false,
      activeFidget: 'none',
      fidgetProgress: 0,
    };

    this.rig.update(studioView, dt, 0.6);
    this.pedestalGroup.rotation.y = this.yawRad;
    this.renderer.render(this.scene, this.camera);
  }
}
