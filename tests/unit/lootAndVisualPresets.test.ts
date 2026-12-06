import { describe, expect, it } from 'vitest';
import {
  VISUAL_PRESETS,
  applyVisualPresetToDisplay,
  commitCustomVisualOverride,
  createDefaultSettings,
  sanitizeSettings,
} from '../../src/core/config/settings';
import {
  generateProceduralItem,
  rollRareAffixCount,
} from '../../src/core/crafting/craftingAndGenerator';
import { rollEnemyDropPlan } from '../../src/core/loot/lootTable';
import { SeededRandom } from '../../src/core/math/random';

describe('VS-061 Lean Prologue Loot & Early 5-6 Affix Jackpots', () => {
  it('keeps Act 1 normal, elite and boss drops very sparse and allows common gear even on boss/elites', () => {
    const rng = new SeededRandom(20261206);
    let streak = 0;
    let equipDrops = 0;
    let rareCount = 0;
    let magicCount = 0;
    let normalCount = 0;
    let gemCount = 0;

    const totalKills = 1000;
    for (let i = 0; i < totalKills; i++) {
      const plan = rollEnemyDropPlan({
        worldMode: 'act1_prologue',
        enemyRarity: 'normal',
        enemyKind: 'zombie_basic',
        enemyLevel: 1,
        normalDryStreak: streak,
        rng,
      });
      streak = plan.nextNormalDryStreak;
      expect(plan.jewellerOrb).toBe('none');
      if (plan.equipRarities.length > 0) {
        equipDrops += plan.equipRarities.length;
        for (const r of plan.equipRarities) {
          if (r === 'rare') rareCount++;
          else if (r === 'magic') magicCount++;
          else normalCount++;
        }
      }
      if (plan.skillGemKind !== 'none' || plan.dropSupportGem) gemCount++;
    }

    // ~4.5% base + 14-kill pity stays genuinely sparse
    expect(equipDrops).toBeGreaterThanOrEqual(35);
    expect(equipDrops).toBeLessThanOrEqual(130);
    expect(normalCount).toBeGreaterThan(magicCount);
    expect(rareCount).toBeLessThanOrEqual(Math.ceil(equipDrops * 0.06));
    expect(gemCount).toBeLessThan(32);

    // Verify 14-kill pity guarantees 1 item drop on streak >= 14
    const pityPlan = rollEnemyDropPlan({
      worldMode: 'act1_prologue',
      enemyRarity: 'normal',
      enemyKind: 'goblin',
      enemyLevel: 1,
      normalDryStreak: 14,
      rng: new SeededRandom(999),
    });
    expect(pityPlan.equipRarities.length).toBe(1);
    expect(pityPlan.nextNormalDryStreak).toBe(0);

    // Elites (magic & rare) do NOT always rain magic/rare items and often drop white gear or nothing
    const eliteRng = new SeededRandom(314159);
    let magicEliteWithItem = 0;
    let rareEliteWithItem = 0;
    let rareEliteWhiteDrops = 0;
    for (let i = 0; i < 200; i++) {
      const mp = rollEnemyDropPlan({
        worldMode: 'act1_prologue',
        enemyRarity: 'magic',
        enemyKind: 'zombie_basic',
        enemyLevel: 1,
        normalDryStreak: 0,
        rng: eliteRng,
      });
      if (mp.equipRarities.length > 0) magicEliteWithItem++;

      const rp = rollEnemyDropPlan({
        worldMode: 'act1_prologue',
        enemyRarity: 'rare',
        enemyKind: 'zombie_basic',
        enemyLevel: 1,
        normalDryStreak: 0,
        rng: eliteRng,
      });
      if (rp.equipRarities.length > 0) {
        rareEliteWithItem++;
        if (rp.equipRarities[0] === 'normal') rareEliteWhiteDrops++;
      }
    }
    expect(magicEliteWithItem).toBeLessThan(65);
    expect(rareEliteWithItem).toBeGreaterThan(70);
    expect(rareEliteWithItem).toBeLessThan(150);
    expect(rareEliteWhiteDrops).toBeGreaterThan(25);

    // Brute mini-boss can drop normal (common/grey), magic OR rare gear + gold
    const bossRng = new SeededRandom(77);
    let bossNormal = 0;
    let bossMagic = 0;
    let bossRare = 0;
    for (let i = 0; i < 120; i++) {
      const bp = rollEnemyDropPlan({
        worldMode: 'act1_prologue',
        enemyRarity: 'boss',
        enemyKind: 'zombie_brute',
        enemyLevel: 1,
        normalDryStreak: 0,
        rng: bossRng,
      });
      expect(bp.equipRarities.length).toBeGreaterThanOrEqual(1);
      expect(bp.goldAmount).toBeGreaterThanOrEqual(18);
      if (bp.equipRarities[0] === 'normal') bossNormal++;
      else if (bp.equipRarities[0] === 'magic') bossMagic++;
      else bossRare++;
    }
    expect(bossNormal).toBeGreaterThan(25);
    expect(bossMagic).toBeGreaterThan(25);
    expect(bossRare).toBeGreaterThan(5);
    expect(bossRare).toBeLessThan(35);
  });

  it('skews Lv 1 Rare items to 3-4 affixes while keeping a tiny 5-6 affix jackpot chance', () => {
    const rng = new SeededRandom(88421);
    let mods3or4 = 0;
    let mods5 = 0;
    let mods6 = 0;
    const samples = 800;

    for (let i = 0; i < samples; i++) {
      const { craftMeta } = generateProceduralItem(
        `test_rare_${i}`,
        i % 2 === 0 ? 'chest' : 'main_sword_1h',
        1,
        'rare',
        rng
      );
      const count = craftMeta.rolledAffixes.length;
      expect(count).toBeGreaterThanOrEqual(3);
      expect(count).toBeLessThanOrEqual(6);
      if (count <= 4) mods3or4++;
      else if (count === 5) mods5++;
      else mods6++;
    }

    expect(mods3or4).toBeGreaterThan(samples * 0.9);
    expect(mods5 + mods6).toBeGreaterThanOrEqual(6);
    expect(mods5 + mods6).toBeLessThanOrEqual(samples * 0.08);

    // Direct roll helper must produce at least one 6-affix jackpot across 1000 iLvl-1 rolls
    let sawSix = false;
    const r2 = new SeededRandom(5150);
    for (let i = 0; i < 1000; i++) {
      if (rollRareAffixCount(1, r2) === 6) {
        sawSix = true;
        break;
      }
    }
    expect(sawSix).toBe(true);
  });
});

describe('VS-061 Visual Presets & Custom Slot Persistence', () => {
  it('switches built-in presets, records Custom overrides and restores them cleanly', () => {
    const s = createDefaultSettings();
    expect(s.display.visualPreset).toBe('gothic_canon');
    expect(s.display.fogDensity).toBe(VISUAL_PRESETS.gothic_canon.values.fogDensity);

    applyVisualPresetToDisplay(s.display, 'diablo_retro');
    expect(s.display.visualPreset).toBe('diablo_retro');
    expect(s.display.lightingPreset).toBe('diablo_catacombs');
    expect(s.display.pixelStep).toBe(2.0);
    expect(s.display.retroDither).toBe(0.75);

    // Tweaking any visual control enters 'custom' and stores customVisualPreset
    s.display.fogDensity = 0.25;
    s.display.bloomIntensity = 1.1;
    s.display.torchIntensity = 1.65;
    commitCustomVisualOverride(s.display);
    expect(s.display.visualPreset).toBe('custom');
    expect(s.display.customVisualPreset.fogDensity).toBe(0.25);

    // Inspecting another preset and switching back to 'custom' restores the saved custom sliders
    applyVisualPresetToDisplay(s.display, 'performance');
    expect(s.display.shadows).toBe('off');
    applyVisualPresetToDisplay(s.display, 'custom');
    expect(s.display.visualPreset).toBe('custom');
    expect(s.display.fogDensity).toBe(0.25);
    expect(s.display.bloomIntensity).toBe(1.1);
    expect(s.display.torchIntensity).toBe(1.65);

    // Roundtrip through sanitizeSettings clamps out-of-range values cleanly
    const clean = sanitizeSettings({
      display: {
        visualPreset: 'custom',
        pixelStep: 1.5,
        customVisualPreset: { fogDensity: 99, torchIntensity: -1, pixelStep: 2.25 },
      },
    });
    expect(clean.display.visualPreset).toBe('custom');
    expect(clean.display.customVisualPreset.fogDensity).toBe(2.0);
    expect(clean.display.customVisualPreset.torchIntensity).toBe(0.4);
    expect(clean.display.customVisualPreset.pixelStep).toBe(2.25);
  });
});
