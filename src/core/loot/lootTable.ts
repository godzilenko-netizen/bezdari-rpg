import { ItemRarity } from '../items/itemDefinitions';
import { SeededRandom } from '../math/random';
import type { WorldMode } from '../world/act1Data';

export type LootEnemyRarity = 'normal' | 'magic' | 'rare' | 'boss';

export interface LootBalanceTierProfile {
  normalEquipChance: number;
  normalDryPityThreshold: number;
  normalRarityWeights: { rare: number; magic: number };
  normalSkillGemChance: number;
  normalSupportGemChance: number;
  normalOrbChance: number;
  normalGoldChance: number;
  normalGoldRange: [number, number];

  magicEquipChance: number;
  magicBonusSecondChance: number;
  magicRarityWeights: { rare: number; magic: number };
  magicSkillGemChance: number;
  magicSupportGemChance: number;
  magicOrbChance: number;
  magicGoldChance: number;
  magicGoldRange: [number, number];

  rareFirstItemChance: number;
  rareSecondItemChance: number;
  rareGuaranteedThreeThreshold: number;
  rareFirstRarityRareChance: number;
  rareFirstRarityMagicChance: number;
  rareBonusRareChance: number;
  rareBonusMagicChance: number;
  rareSkillGemChance: number;
  rareSupportGemChance: number;
  rareOrbChance: number;
  rareGoldChance: number;
  rareGoldRange: [number, number];

  bossItemRarityWeights: { rare: number; magic: number };
  bossBonusItemChance: number;
  bossBonusRarityWeights: { rare: number; magic: number };
  bossSkillGemChance: number;
  bossSupportGemChance: number;
  bossOrbChance: number;
  bossGoldRange: [number, number];
}

export const LOOT_BALANCE_PROFILES: Record<'act1_prologue' | 'sandbox', LootBalanceTierProfile> = {
  // Sparse, grounded Prologue loot pacing: even elites and the Gate Boss can drop common (grey/white) gear
  act1_prologue: {
    normalEquipChance: 0.045,
    normalDryPityThreshold: 14,
    normalRarityWeights: { rare: 0.01, magic: 0.13 },
    normalSkillGemChance: 0.008,
    normalSupportGemChance: 0.005,
    normalOrbChance: 0,
    normalGoldChance: 0.22,
    normalGoldRange: [1, 4],

    magicEquipChance: 0.18,
    magicBonusSecondChance: 0,
    magicRarityWeights: { rare: 0.03, magic: 0.32 },
    magicSkillGemChance: 0.03,
    magicSupportGemChance: 0.02,
    magicOrbChance: 0,
    magicGoldChance: 0.45,
    magicGoldRange: [3, 6],

    rareFirstItemChance: 0.55,
    rareSecondItemChance: 0.08,
    rareGuaranteedThreeThreshold: 0,
    rareFirstRarityRareChance: 0.1,
    rareFirstRarityMagicChance: 0.38,
    rareBonusRareChance: 0.0,
    rareBonusMagicChance: 0.18,
    rareSkillGemChance: 0.09,
    rareSupportGemChance: 0.06,
    rareOrbChance: 0.02,
    rareGoldChance: 0.75,
    rareGoldRange: [6, 12],

    bossItemRarityWeights: { rare: 0.15, magic: 0.4 },
    bossBonusItemChance: 0.2,
    bossBonusRarityWeights: { rare: 0, magic: 0.25 },
    bossSkillGemChance: 0.55,
    bossSupportGemChance: 0.4,
    bossOrbChance: 0.05,
    bossGoldRange: [18, 28],
  },
  // Sandbox testing arena keeps higher rare/boss drop density for rapid build/affix inspection
  sandbox: {
    normalEquipChance: 0.28,
    normalDryPityThreshold: 5,
    normalRarityWeights: { rare: 0.05, magic: 0.28 },
    normalSkillGemChance: 0.1,
    normalSupportGemChance: 0.07,
    normalOrbChance: 0.02,
    normalGoldChance: 0.6,
    normalGoldRange: [3, 8],

    magicEquipChance: 1.0,
    magicBonusSecondChance: 0.3,
    magicRarityWeights: { rare: 0.18, magic: 0.62 },
    magicSkillGemChance: 0.35,
    magicSupportGemChance: 0.24,
    magicOrbChance: 0.08,
    magicGoldChance: 0.75,
    magicGoldRange: [9, 15],

    rareFirstItemChance: 1.0,
    rareSecondItemChance: 1.0,
    rareGuaranteedThreeThreshold: 0.45,
    rareFirstRarityRareChance: 1.0,
    rareFirstRarityMagicChance: 0.0,
    rareBonusRareChance: 0.45,
    rareBonusMagicChance: 0.55,
    rareSkillGemChance: 1.0,
    rareSupportGemChance: 0.55,
    rareOrbChance: 0.22,
    rareGoldChance: 0.85,
    rareGoldRange: [16, 26],

    bossItemRarityWeights: { rare: 1.0, magic: 0.0 },
    bossBonusItemChance: 1.0,
    bossBonusRarityWeights: { rare: 0.4, magic: 0.6 },
    bossSkillGemChance: 1.0,
    bossSupportGemChance: 0.8,
    bossOrbChance: 0.28,
    bossGoldRange: [44, 58],
  },
};

export interface EnemyDropPlanInput {
  worldMode: WorldMode;
  enemyRarity: LootEnemyRarity;
  enemyKind: string;
  enemyLevel: number;
  normalDryStreak: number;
  rng: SeededRandom;
}

export interface EnemyDropPlanResult {
  equipRarities: ItemRarity[];
  nextNormalDryStreak: number;
  skillGemKind: 'none' | 'uncut_skill_gem' | 'skill_level_gem';
  skillGemLevelBonus: number;
  dropSupportGem: boolean;
  jewellerOrb:
    | 'none'
    | 'jeweller_orb_lesser'
    | 'jeweller_orb_greater'
    | 'jeweller_orb_perfect';
  goldAmount: number;
}

function rollWeightedEquipRarity(
  rareChance: number,
  magicChance: number,
  rng: SeededRandom
): ItemRarity {
  const r = rng.next();
  if (r < rareChance) return 'rare';
  if (r < rareChance + magicChance) return 'magic';
  return 'normal';
}

function rollJewellerOrbTier(
  enemyLevel: number,
  rng: SeededRandom
): 'jeweller_orb_lesser' | 'jeweller_orb_greater' | 'jeweller_orb_perfect' {
  if (enemyLevel >= 42 && rng.chance(0.14)) return 'jeweller_orb_perfect';
  if (enemyLevel >= 18 && rng.chance(0.32)) return 'jeweller_orb_greater';
  return 'jeweller_orb_lesser';
}

/**
 * Computes deterministic drop counts, rarities, gems, orbs and gold for an enemy kill.
 */
export function rollEnemyDropPlan(input: EnemyDropPlanInput): EnemyDropPlanResult {
  const isAct1 = input.worldMode === 'act1_prologue';
  const prof = LOOT_BALANCE_PROFILES[isAct1 ? 'act1_prologue' : 'sandbox'];
  const { enemyRarity, enemyKind, enemyLevel, normalDryStreak, rng } = input;

  const equipRarities: ItemRarity[] = [];
  let nextNormalDryStreak = normalDryStreak;
  let skillGemKind: EnemyDropPlanResult['skillGemKind'] = 'none';
  let skillGemLevelBonus = 0;
  let dropSupportGem = false;
  let jewellerOrb: EnemyDropPlanResult['jewellerOrb'] = 'none';
  let goldAmount = 0;

  // Act 1 Gate Mini-Boss (Brute): rolls rarity fairly (can drop common/grey, magic, or rare!)
  if (isAct1 && enemyRarity === 'boss' && enemyKind === 'zombie_brute') {
    equipRarities.push(
      rollWeightedEquipRarity(
        prof.bossItemRarityWeights.rare,
        prof.bossItemRarityWeights.magic,
        rng
      )
    );
    if (rng.chance(prof.bossBonusItemChance)) {
      equipRarities.push(
        rollWeightedEquipRarity(
          prof.bossBonusRarityWeights.rare,
          prof.bossBonusRarityWeights.magic,
          rng
        )
      );
    }
    if (rng.chance(prof.bossSkillGemChance)) {
      skillGemKind = rng.chance(0.65) ? 'uncut_skill_gem' : 'skill_level_gem';
      skillGemLevelBonus = 0;
    }
    return {
      equipRarities,
      nextNormalDryStreak,
      skillGemKind,
      skillGemLevelBonus,
      dropSupportGem: rng.chance(prof.bossSupportGemChance),
      jewellerOrb: rng.chance(prof.bossOrbChance) ? 'jeweller_orb_lesser' : 'none',
      goldAmount: rng.int(prof.bossGoldRange[0], prof.bossGoldRange[1]),
    };
  }

  if (enemyRarity === 'normal') {
    const pityTriggered = normalDryStreak >= prof.normalDryPityThreshold;
    if (pityTriggered || rng.chance(prof.normalEquipChance)) {
      equipRarities.push(
        rollWeightedEquipRarity(
          prof.normalRarityWeights.rare,
          prof.normalRarityWeights.magic,
          rng
        )
      );
      nextNormalDryStreak = 0;
    } else {
      nextNormalDryStreak = normalDryStreak + 1;
    }

    if (rng.chance(prof.normalSkillGemChance)) {
      skillGemKind = rng.chance(0.45) ? 'uncut_skill_gem' : 'skill_level_gem';
      skillGemLevelBonus = 0;
    }
    dropSupportGem = rng.chance(prof.normalSupportGemChance);
    if (rng.chance(prof.normalOrbChance)) {
      jewellerOrb = rollJewellerOrbTier(enemyLevel, rng);
    }
    if (rng.chance(prof.normalGoldChance)) {
      goldAmount = rng.int(prof.normalGoldRange[0], prof.normalGoldRange[1]);
    }
  } else if (enemyRarity === 'magic') {
    if (rng.chance(prof.magicEquipChance)) {
      const count = rng.chance(prof.magicBonusSecondChance) ? 2 : 1;
      for (let i = 0; i < count; i++) {
        equipRarities.push(
          rollWeightedEquipRarity(
            prof.magicRarityWeights.rare,
            prof.magicRarityWeights.magic,
            rng
          )
        );
      }
    }
    if (rng.chance(prof.magicSkillGemChance)) {
      skillGemKind = rng.chance(0.45) ? 'uncut_skill_gem' : 'skill_level_gem';
      skillGemLevelBonus = 1;
    }
    dropSupportGem = rng.chance(prof.magicSupportGemChance);
    if (rng.chance(prof.magicOrbChance)) {
      jewellerOrb = rollJewellerOrbTier(enemyLevel, rng);
    }
    if (rng.chance(prof.magicGoldChance)) {
      goldAmount = rng.int(prof.magicGoldRange[0], prof.magicGoldRange[1]);
    }
  } else if (enemyRarity === 'boss') {
    // Non-Act1 / Sandbox Boss
    const count = 4;
    for (let i = 0; i < count; i++) {
      equipRarities.push(i === 0 ? 'rare' : rng.chance(0.55) ? 'rare' : 'magic');
    }
    skillGemKind = rng.chance(0.5) ? 'uncut_skill_gem' : 'skill_level_gem';
    skillGemLevelBonus = 2;
    dropSupportGem = rng.chance(prof.rareSupportGemChance);
    if (rng.chance(prof.bossOrbChance)) {
      jewellerOrb = rollJewellerOrbTier(enemyLevel, rng);
    }
    goldAmount = rng.int(prof.bossGoldRange[0], prof.bossGoldRange[1]);
  } else {
    // Rare Elite
    if (rng.chance(prof.rareFirstItemChance)) {
      equipRarities.push(
        rollWeightedEquipRarity(prof.rareFirstRarityRareChance, prof.rareFirstRarityMagicChance, rng)
      );
      if (rng.chance(prof.rareSecondItemChance)) {
        equipRarities.push(
          rollWeightedEquipRarity(prof.rareBonusRareChance, prof.rareBonusMagicChance, rng)
        );
        if (rng.chance(prof.rareGuaranteedThreeThreshold)) {
          equipRarities.push(
            rollWeightedEquipRarity(prof.rareBonusRareChance, prof.rareBonusMagicChance, rng)
          );
        }
      }
    }
    if (rng.chance(prof.rareSkillGemChance)) {
      skillGemKind = rng.chance(0.5) ? 'uncut_skill_gem' : 'skill_level_gem';
      skillGemLevelBonus = 2;
    }
    dropSupportGem = rng.chance(prof.rareSupportGemChance);
    if (rng.chance(prof.rareOrbChance)) {
      jewellerOrb = rollJewellerOrbTier(enemyLevel, rng);
    }
    if (rng.chance(prof.rareGoldChance)) {
      goldAmount = rng.int(prof.rareGoldRange[0], prof.rareGoldRange[1]);
    }
  }

  return {
    equipRarities,
    nextNormalDryStreak,
    skillGemKind,
    skillGemLevelBonus,
    dropSupportGem,
    jewellerOrb,
    goldAmount,
  };
}
