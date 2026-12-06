import * as THREE from 'three';
import { createEmptyAilmentState } from '../../core/combat/ailmentSystem';
import { ArmorVisualId } from '../../core/items/itemDefinitions';
import {
  CharacterAppearanceId,
  EnemySimState,
  InterpolatedPlayerView,
} from '../../core/world/polygonWorld';
import { GoblinRig } from '../actors/goblinRig';
import { SkeletonArcherRig } from '../actors/skeletonArcherRig';
import { WandererRig } from '../actors/wandererRig';
import { createValheimMaterialLibrary } from '../textures/valheimTextureFactory';

export type StudioAssetId = 'wanderer' | 'leva_junior' | 'goblin' | 'skeleton_archer';
export type StudioPoseId =
  | 'tpose'
  | 'idle'
  | 'run'
  | 'attack0'
  | 'attack1'
  | 'attack2'
  | 'knockdown'
  | 'ragdoll';

export interface StudioApi {
  setModel: (
    asset: StudioAssetId,
    pose: StudioPoseId,
    withGear?: boolean,
    bloody?: boolean,
    armorSet?: ArmorVisualId
  ) => { asset: StudioAssetId; pose: StudioPoseId; armorSet: ArmorVisualId; minExtremityY: number };
  setTextures: () => { mode: 'textures'; count: number };
}

declare global {
  interface Window {
    __BEZDARI_STUDIO__?: StudioApi;
  }
}

function makeStudioPlayerView(
  appearanceId: CharacterAppearanceId,
  pose: StudioPoseId,
  withGear: boolean,
  armorSet: ArmorVisualId = 't4_str'
): InterpolatedPlayerView {
  const activeArmor: ArmorVisualId = withGear ? armorSet : 'none';
  return {
    appearanceId,
    position: { x: 0, z: 0 },
    groundY: 0,
    velocity: { x: 0, z: 0 },
    speedRatio: pose === 'run' ? 1 : 0,
    facingAngle: 0,
    strideBlend: pose === 'run' ? 1 : 0,
    gaitPhase: pose === 'run' ? 1.1 : 0,
    stepCount: 0,
    isBarefoot: activeArmor === 'none',
    stamina: 100,
    maxStamina: 100,
    isSprinting: pose === 'run',
    isKnockedDown: pose === 'knockdown',
    knockdownProgress: pose === 'knockdown' ? 0.35 : 0,
    knockdownDirAngle: Math.PI,
    isDead: pose === 'ragdoll',
    deathTimer: pose === 'ragdoll' ? 1.6 : 0,
    deathImpactAngle: Math.PI * 0.85,
    qiCharges: 0,
    maxQiCharges: 3,
    activeFidget: 'none',
    fidgetProgress: 0,
    isDodging: false,
    dodgeProgress: 0,
    dodgeCharges: 2,
    dodgeMaxCharges: 2,
    dodgeRechargeProgress: 0,
    isAttacking: pose === 'attack0' || pose === 'attack1' || pose === 'attack2',
    attackProgress: pose === 'attack0' || pose === 'attack1' || pose === 'attack2' ? 0.44 : 0,
    comboIndex: pose === 'attack1' ? 1 : pose === 'attack2' ? 2 : 0,
    isUnarmedSwing: !withGear,
    activeSkillPattern: 'basic_combo',
    hasHelm: activeArmor !== 'none',
    hasChest: activeArmor !== 'none',
    hasGloves: activeArmor !== 'none',
    hasBoots: activeArmor !== 'none',
    helmVisual: activeArmor,
    chestVisual: activeArmor,
    glovesVisual: activeArmor,
    bootsVisual: activeArmor,
    hasCloak: false,
    hasBeltLantern: false,
    hasShield: withGear && activeArmor === 't4_str',
    offHandVisual: withGear && activeArmor === 't4_str' ? 'shield' : 'none',
    offHandTier: activeArmor === 't4_str' ? 4 : 5,
    mainHandVisual: withGear && activeArmor === 't4_str' ? 'sword' : 'none',
    mainHandTier: activeArmor === 't4_str' ? 4 : 5,
  };
}

function makeStudioEnemy(kind: 'goblin' | 'skeleton_archer', pose: StudioPoseId): EnemySimState {
  const isAttack = pose === 'attack0' || pose === 'attack1';
  return {
    id: `studio_${kind}`,
    kind,
    rarity: 'normal',
    mods: [],
    scale: 1.0,
    name: kind === 'goblin' ? 'Пещерный Гоблин' : 'Скелет-Лучник',
    subtitle: 'LookDev Studio',
    level: 1,
    x: 0,
    z: 0,
    prevX: 0,
    prevZ: 0,
    vx: 0,
    vz: 0,
    facingAngle: 0,
    radius: 0.42,
    hp: pose === 'ragdoll' ? 0 : 60,
    maxHp: 60,
    armor: 10,
    resistances: { fire: 0, cold: 0, lightning: 0, chaos: 0, holy: 0 },
    ailments: createEmptyAilmentState(),
    damage: 9,
    attackRange: kind === 'skeleton_archer' ? 7.8 : 1.48,
    aggroRange: 10,
    moveSpeed: 3,
    aiState:
      pose === 'ragdoll'
        ? 'dead'
        : pose === 'run'
          ? 'chase'
          : isAttack
            ? kind === 'skeleton_archer'
              ? 'windup'
              : 'attack'
            : 'idle',
    stateTimer:
      pose === 'attack0' || pose === 'attack1'
        ? kind === 'skeleton_archer'
          ? 0.54
          : 0.2
        : 0,
    windupDuration: kind === 'skeleton_archer' ? 0.62 : 0.44,
    attackDuration: 0.36,
    attackImpactApplied: false,
    attackCooldown: 0,
    gaitPhase: pose === 'run' ? 1.15 : 0.4,
    hitFlash: 0,
    deathTimer: pose === 'ragdoll' ? 1.6 : 0,
    deathImpactAngle: Math.PI * 0.85,
    deathImpulse: 4.1,
    attackVariant: pose === 'attack1' ? 1 : 0,
    hasTargetFocus: true,
    lookTargetX: 0,
    lookTargetZ: 5,
    navRepathTimer: 0,
    navTargetX: 0,
    navTargetZ: 5,
    hasNavWaypoint: false,
  };
}

/**
 * Bright Neutral LookDev Asset & Texture Inspection Studio (?studio=1).
 * Zero bloom, zero fog, zero retro dithering — high-contrast 4-angle turntable
 * (Front / Side Profile / Back / 3/4 Hero) + 1:1 Pixel Texture Atlas Contact Sheet.
 */
export function mountAssetInspectionStudio(
  renderContainer: HTMLElement,
  uiContainer: HTMLElement
): void {
  document.title = 'Bezdari RPG — LookDev Asset & Texture Studio';
  renderContainer.innerHTML = '';
  uiContainer.innerHTML = '';

  const mats = createValheimMaterialLibrary(4042026);

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setScissorTest(true);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderContainer.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#d8dee6');

  // Crisp neutral 3-point studio lighting
  const hemi = new THREE.HemisphereLight('#ffffff', '#94a3b8', 1.35);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#fffdf8', 1.35);
  keyLight.position.set(4.5, 8.5, 5.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 24;
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#dbeafe', 0.65);
  fillLight.position.set(-5.0, 4.5, -4.5);
  scene.add(fillLight);

  // Neutral Ground Floor at EXACT Y = 0.000 + High-Contrast 1m Grid
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.92, metalness: 0.0 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(12, 24, '#475569', '#94a3b8');
  grid.position.y = 0.002;
  scene.add(grid);

  const heroRig = new WandererRig(mats, false);
  const goblinRig = new GoblinRig('studio_goblin', mats, true);
  const archerRig = new SkeletonArcherRig('studio_archer', mats, true);
  scene.add(heroRig.root, goblinRig.root, archerRig.root);

  // 6 Simultaneous Studio Cameras (3x2 Split Turntable: Front, Left, Right, Back, Close-Up, 3/4 Hero)
  const camFront = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  const camLeft = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  const camRight = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  const camBack = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  const camClose = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
  const camIso = new THREE.PerspectiveCamera(34, 1, 0.1, 40);

  // Studio UI Overlay (Top bar + 6 View Labels + Texture Sheet Container)
  uiContainer.style.pointerEvents = 'none';
  uiContainer.innerHTML = `
    <div id="studio-topbar" style="position:fixed;top:0;left:0;right:0;height:42px;background:rgba(15,23,42,0.92);color:#f1f5f9;display:flex;align-items:center;gap:8px;padding:0 14px;font-family:system-ui,sans-serif;font-size:12px;z-index:20;pointer-events:auto;">
      <strong style="color:#fbbf24;margin-right:6px;">LOOKDEV STUDIO (6-ANGLE)</strong>
      <button data-st-asset="skeleton_archer" class="st-btn">Скелет-Лучник</button>
      <button data-st-asset="goblin" class="st-btn">Гоблин</button>
      <button data-st-asset="wanderer" class="st-btn">Герой (Меч)</button>
      <button data-st-asset="leva_junior" class="st-btn">Лёва младший</button>
      <span style="opacity:0.4;">|</span>
      <button data-st-pose="tpose" class="st-btn">T-Pose</button>
      <button data-st-pose="idle" class="st-btn">Idle</button>
      <button data-st-pose="run" class="st-btn">Run</button>
      <button data-st-pose="attack0" class="st-btn">Attack 1</button>
      <button data-st-pose="attack1" class="st-btn">Attack 2</button>
      <button data-st-pose="knockdown" class="st-btn">Knockdown</button>
      <button data-st-pose="ragdoll" class="st-btn">Death Ragdoll</button>
      <span style="opacity:0.4;">|</span>
      <select id="st-armor-select" class="st-btn" style="background:#0f172a;color:#e2e8f0;">
        <option value="none">Без брони</option>
        <option value="t5_str">T5 STR (Броня)</option>
        <option value="t5_dex">T5 DEX (Уворот)</option>
        <option value="t5_int">T5 INT (ЭЩ)</option>
        <option value="t5_str_dex">T5 STR/DEX</option>
        <option value="t5_dex_int">T5 DEX/INT</option>
        <option value="t5_str_int">T5 STR/INT</option>
        <option value="t4_str" selected>T4 STR (Резерв)</option>
      </select>
      <button id="st-btn-bloody" class="st-btn" style="background:#7f1d1d;border-color:#dc2626;">Кровь</button>
      <button id="st-btn-textures" class="st-btn" style="background:#0f766e;border-color:#14b8a6;">Текстуры</button>
      <span id="studio-telemetry" style="margin-left:auto;font-family:monospace;color:#93c5fd;"></span>
    </div>
    <div id="studio-quad-labels" style="position:fixed;inset:42px 0 0 0;pointer-events:none;z-index:10;font-family:monospace;font-weight:700;font-size:11px;color:#0f172a;">
      <div style="position:absolute;top:8px;left:10px;background:rgba(255,255,255,0.85);padding:2px 7px;border-radius:3px;">1. FRONT (СПЕРЕДИ)</div>
      <div style="position:absolute;top:8px;left:calc(33.33% + 10px);background:rgba(255,255,255,0.85);padding:2px 7px;border-radius:3px;">2. LEFT PROFILE (СЛЕВА • Y=0)</div>
      <div style="position:absolute;top:8px;left:calc(66.66% + 10px);background:rgba(255,255,255,0.85);padding:2px 7px;border-radius:3px;">3. RIGHT PROFILE (СПРАВА • Y=0)</div>
      <div style="position:absolute;top:calc(50% + 8px);left:10px;background:rgba(255,255,255,0.85);padding:2px 7px;border-radius:3px;">4. BACK (СЗАДИ)</div>
      <div style="position:absolute;top:calc(50% + 8px);left:calc(33.33% + 10px);background:rgba(255,255,255,0.85);padding:2px 7px;border-radius:3px;">5. CLOSE-UP (КРУПНЫЙ ПЛАН ДЕТАЛЕЙ)</div>
      <div style="position:absolute;top:calc(50% + 8px);left:calc(66.66% + 10px);background:rgba(255,255,255,0.85);padding:2px 7px;border-radius:3px;">6. 3/4 HERO VIEW</div>
      <div style="position:absolute;top:0;bottom:0;left:33.33%;width:1px;background:rgba(15,23,42,0.28);"></div>
      <div style="position:absolute;top:0;bottom:0;left:66.66%;width:1px;background:rgba(15,23,42,0.28);"></div>
      <div style="position:absolute;left:0;right:0;top:50%;height:1px;background:rgba(15,23,42,0.28);"></div>
    </div>
    <div id="studio-textures-sheet" style="display:none;position:fixed;inset:42px 0 0 0;background:#e2e8f0;padding:18px;overflow:auto;z-index:15;pointer-events:auto;font-family:system-ui,sans-serif;"></div>
    <style>
      .st-btn { background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:4px;padding:4px 8px;cursor:pointer;font-size:11px; }
      .st-btn:hover { background:#334155; }
    </style>
  `;

  const telemetryEl = uiContainer.querySelector('#studio-telemetry') as HTMLElement;
  const quadLabelsEl = uiContainer.querySelector('#studio-quad-labels') as HTMLElement;
  const texSheetEl = uiContainer.querySelector('#studio-textures-sheet') as HTMLElement;

  let curAsset: StudioAssetId = 'skeleton_archer';
  let curPose: StudioPoseId = 'tpose';
  let curWithGear = true;
  let curBloody = false;
  let curArmorSet: ArmorVisualId = 't4_str';
  let mode: 'model' | 'textures' = 'model';

  const renderQuadScene = () => {
    const w = window.innerWidth;
    const h = Math.max(200, window.innerHeight - 42);
    renderer.setSize(w, h, false);
    renderer.domElement.style.marginTop = '42px';
    renderer.domElement.style.height = `${h}px`;

    const cw = Math.floor(w / 3);
    const ch = Math.floor(h / 2);
    const aspect = Math.max(0.5, cw / Math.max(1, ch));

    const isRagdoll = curPose === 'ragdoll' || curPose === 'knockdown';
    const targetY = isRagdoll ? 0.25 : curAsset === 'goblin' ? 0.65 : 0.92;
    const torsoY = isRagdoll ? 0.25 : curAsset === 'goblin' ? 0.88 : 1.18;
    const dist = isRagdoll ? 3.2 : curAsset === 'goblin' ? 2.55 : 3.15;
    const closeDist = isRagdoll ? 2.1 : curAsset === 'goblin' ? 1.45 : 1.85;

    const views: Array<{
      cam: THREE.PerspectiveCamera;
      pos: [number, number, number];
      lookY: number;
      vx: number;
      vy: number;
    }> = [
      { cam: camFront, pos: [0, targetY + 0.1, dist], lookY: targetY, vx: 0, vy: ch },
      { cam: camLeft, pos: [-dist, targetY + 0.06, 0], lookY: targetY, vx: cw, vy: ch },
      { cam: camRight, pos: [dist, targetY + 0.06, 0], lookY: targetY, vx: cw * 2, vy: ch },
      { cam: camBack, pos: [0, targetY + 0.1, -dist], lookY: targetY, vx: 0, vy: 0 },
      {
        cam: camClose,
        pos: [closeDist * 0.45, torsoY + 0.48, closeDist * 0.76],
        lookY: torsoY + 0.08,
        vx: cw,
        vy: 0,
      },
      {
        cam: camIso,
        pos: [dist * 0.72, targetY + dist * 0.54, dist * 0.72],
        lookY: targetY,
        vx: cw * 2,
        vy: 0,
      },
    ];

    for (const v of views) {
      v.cam.aspect = aspect;
      v.cam.position.set(v.pos[0], v.pos[1], v.pos[2]);
      v.cam.lookAt(0, v.lookY, 0);
      v.cam.updateProjectionMatrix();
      renderer.setViewport(v.vx, v.vy, cw, ch);
      renderer.setScissor(v.vx, v.vy, cw, ch);
      renderer.render(scene, v.cam);
    }
  };

  const applyModelPose = (
    asset: StudioAssetId,
    pose: StudioPoseId,
    withGear = asset === 'wanderer',
    bloody = curBloody,
    armorSet: ArmorVisualId = curArmorSet
  ) => {
    mode = 'model';
    curAsset = asset;
    curPose = pose;
    curWithGear = withGear;
    curBloody = bloody;
    curArmorSet = armorSet;
    const selEl = uiContainer.querySelector('#st-armor-select') as HTMLSelectElement | null;
    if (selEl) selEl.value = withGear ? armorSet : 'none';
    texSheetEl.style.display = 'none';
    quadLabelsEl.style.display = 'block';

    heroRig.root.visible = asset === 'wanderer' || asset === 'leva_junior';
    goblinRig.root.visible = asset === 'goblin';
    archerRig.root.visible = asset === 'skeleton_archer';

    let minY = 0;

    if (asset === 'wanderer' || asset === 'leva_junior') {
      heroRig.clearBloodStains();
      if (bloody) {
        heroRig.addBloodSplatter(true);
        heroRig.addBloodSplatter(true);
      }
      if (pose === 'tpose') {
        heroRig.setTPose(asset, withGear, armorSet);
      } else {
        const view = makeStudioPlayerView(asset, pose, withGear, armorSet);
        if (pose === 'ragdoll') {
          heroRig.setTPose(asset, withGear, armorSet);
          for (let i = 0; i < 96; i++) {
            heroRig.update(view, 1 / 60, 1);
          }
        } else {
          heroRig.update(view, 1 / 60, 1);
        }
      }
      minY = heroRig.getMinExtremityWorldY();
    } else if (asset === 'goblin') {
      if (pose === 'tpose') {
        goblinRig.setTPose();
      } else {
        const e = makeStudioEnemy('goblin', pose);
        if (pose === 'ragdoll') {
          goblinRig.setTPose();
          for (let i = 0; i < 96; i++) {
            goblinRig.update(e, 1 / 60, false, false);
          }
        } else {
          goblinRig.update(e, 1 / 60, false, false);
        }
      }
      minY = goblinRig.getMinExtremityWorldY();
    } else {
      if (pose === 'tpose') {
        archerRig.setTPose();
      } else {
        const e = makeStudioEnemy('skeleton_archer', pose);
        if (pose === 'ragdoll') {
          archerRig.setTPose();
          for (let i = 0; i < 96; i++) {
            archerRig.update(e, 1 / 60, false, false);
          }
        } else {
          archerRig.update(e, 1 / 60, false, false);
        }
      }
      minY = archerRig.getMinExtremityWorldY();
    }

    renderQuadScene();
    const activeArmorLabel = withGear ? armorSet : 'none';
    telemetryEl.textContent = `${asset.toUpperCase()} • ${pose.toUpperCase()} • ${activeArmorLabel.toUpperCase()} • minY=${minY.toFixed(3)}m`;
    return { asset, pose, armorSet: activeArmorLabel, minExtremityY: Number(minY.toFixed(4)) };
  };

  const showTextureSheet = () => {
    mode = 'textures';
    quadLabelsEl.style.display = 'none';
    texSheetEl.style.display = 'block';
    const list = mats.getInspectableTextures();
    texSheetEl.innerHTML = `
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:16px;">Pixel Texture Atlas Contact Sheet (${list.length} материалов • 1:1 NearestFilter)</h2>
      <div id="studio-tex-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:14px;"></div>
    `;
    const gridEl = texSheetEl.querySelector('#studio-tex-grid') as HTMLElement;
    for (const item of list) {
      const card = document.createElement('div');
      card.style.cssText =
        'background:#ffffff;border:1px solid #94a3b8;border-radius:6px;padding:10px;display:flex;flex-direction:column;align-items:center;gap:6px;box-shadow:0 2px 6px rgba(15,23,42,0.08);';

      const cv = document.createElement('canvas');
      cv.style.cssText = 'width:112px;height:112px;image-rendering:pixelated;border:1px solid #cbd5e1;';
      if (item.map && item.map.image) {
        const img = item.map.image as { width: number; height: number; data: Uint8Array };
        cv.width = img.width;
        cv.height = img.height;
        const ctx = cv.getContext('2d');
        if (ctx) {
          const imgData = ctx.createImageData(img.width, img.height);
          imgData.data.set(img.data);
          ctx.putImageData(imgData, 0, 0);
        }
        const meta = document.createElement('div');
        meta.style.cssText = 'font-size:11px;color:#475569;font-family:monospace;';
        meta.textContent = `${img.width}×${img.height} • ${item.key}`;
        const title = document.createElement('div');
        title.style.cssText = 'font-size:12px;font-weight:700;color:#0f172a;text-align:center;';
        title.textContent = item.label;
        card.append(cv, title, meta);
      } else {
        cv.width = 16;
        cv.height = 16;
        const ctx = cv.getContext('2d');
        if (ctx) {
          ctx.fillStyle = item.colorHex;
          ctx.fillRect(0, 0, 16, 16);
        }
        const title = document.createElement('div');
        title.style.cssText = 'font-size:12px;font-weight:700;color:#0f172a;';
        title.textContent = item.label;
        card.append(cv, title);
      }
      gridEl.appendChild(card);
    }
    telemetryEl.textContent = `TEXTURES • ${list.length} materials`;
    return { mode: 'textures' as const, count: list.length };
  };

  // Interactive button bindings
  uiContainer.querySelectorAll<HTMLButtonElement>('[data-st-asset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = btn.dataset['stAsset'] as StudioAssetId;
      applyModelPose(a, curPose, a === 'wanderer');
    });
  });
  uiContainer.querySelectorAll<HTMLButtonElement>('[data-st-pose]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset['stPose'] as StudioPoseId;
      applyModelPose(curAsset, p, curWithGear);
    });
  });
  uiContainer.querySelector('#st-armor-select')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value as ArmorVisualId;
    curArmorSet = val;
    curWithGear = val !== 'none';
    applyModelPose(curAsset, curPose, curWithGear, curBloody, val);
  });
  uiContainer.querySelector('#st-btn-bloody')?.addEventListener('click', () => {
    curBloody = !curBloody;
    applyModelPose(curAsset, curPose, curWithGear, curBloody, curArmorSet);
  });
  uiContainer.querySelector('#st-btn-textures')?.addEventListener('click', () => {
    showTextureSheet();
  });

  window.addEventListener('resize', () => {
    if (mode === 'model') renderQuadScene();
  });

  window.__BEZDARI_STUDIO__ = {
    setModel: applyModelPose,
    setTextures: showTextureSheet,
  };

  // Initial URL param support
  const params = new URLSearchParams(window.location.search);
  const initMode = params.get('mode');
  const initAsset = (params.get('asset') as StudioAssetId) || 'skeleton_archer';
  const initPose = (params.get('pose') as StudioPoseId) || 'tpose';
  if (initMode === 'textures') {
    showTextureSheet();
  } else {
    applyModelPose(initAsset, initPose, initAsset === 'wanderer');
  }
}
