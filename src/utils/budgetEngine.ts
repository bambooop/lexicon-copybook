import type { CopyTier, SpeedPreset, VocabEntry } from '../types/vocab';

export const TOTAL_BUDGET_MINUTES = 180;
export const REST_BUFFER_MINUTES = 15; // 3 × 5 min hand rest
export const DICTATION_BUFFER_MINUTES = 15; // 15 min active dictation check

export const SPEED_MULTIPLIER: Record<SpeedPreset, number> = {
  slow: 1.18, // 工整慢写
  standard: 1.0, // 标准初中生手写速率
  fast: 0.84, // 偏快熟练书写
};

export const SPEED_LABEL: Record<SpeedPreset, string> = {
  slow: '工整慢写',
  standard: '标准速率',
  fast: '熟练快写',
};

/**
 * 估算单次手写该词/短语所需秒数（不含首次审题）
 */
export function estimateSingleCopySeconds(
  entry: VocabEntry,
  speedPreset: SpeedPreset = 'standard'
): number {
  const lettersOnly = entry.term.replace(/[^a-zA-Z]/g, '').length;
  const spaces = (entry.term.match(/\s+/g) || []).length;
  // 每字母约 0.48s + 词间停顿 0.35s + 遍间换行微顿 1.05s
  const baseSec = lettersOnly * 0.48 + spaces * 0.35 + 1.05;
  return baseSec * SPEED_MULTIPLIER[speedPreset];
}

/**
 * 估算完成该词当前档位全部遍数的总秒数
 */
export function estimateEntryTotalSeconds(
  entry: VocabEntry,
  tier: CopyTier,
  speedPreset: SpeedPreset = 'standard'
): number {
  if (tier === 0) return 0;
  const perCopy = estimateSingleCopySeconds(entry, speedPreset);
  const setupSec = tier === 20 ? 11 : tier === 5 ? 6 : 7.5;
  return Math.round(perCopy * tier + setupSec * SPEED_MULTIPLIER[speedPreset]);
}

/**
 * 估算该词剩余未抄遍数的秒数
 */
export function estimateEntryRemainingSeconds(
  entry: VocabEntry,
  tier: CopyTier,
  doneCount: number,
  speedPreset: SpeedPreset = 'standard'
): number {
  if (tier === 0) return 0;
  const remaining = Math.max(0, tier - doneCount);
  if (remaining === 0) return 0;
  const perCopy = estimateSingleCopySeconds(entry, speedPreset);
  const setupSec = doneCount === 0 ? (tier === 20 ? 10 : 5) : 0;
  return Math.round(perCopy * remaining + setupSec * SPEED_MULTIPLIER[speedPreset]);
}

export interface TierSummary {
  tier: 20 | 5 | 1;
  count: number;
  completedWords: number;
  totalCopies: number;
  completedCopies: number;
  estimatedMinutes: number;
  remainingMinutes: number;
}

export interface BudgetSummary {
  tiers: Record<20 | 5 | 1, TierSummary>;
  activeWritingMinutes: number;
  remainingWritingMinutes: number;
  restMinutes: number;
  dictationMinutes: number;
  grandTotalMinutes: number;
  totalActiveWords: number;
  completedActiveWords: number;
  totalCopies: number;
  completedCopies: number;
  filteredCount: number;
}

export function getEffectiveTier(
  entry: VocabEntry,
  overrides: Record<string, CopyTier>
): CopyTier {
  return overrides[entry.id] !== undefined ? overrides[entry.id] : entry.defaultTier;
}

export function computeBudgetSummary(
  entries: VocabEntry[],
  overrides: Record<string, CopyTier>,
  progressById: Record<string, number>,
  speedPreset: SpeedPreset
): BudgetSummary {
  const tiers: Record<20 | 5 | 1, TierSummary> = {
    20: { tier: 20, count: 0, completedWords: 0, totalCopies: 0, completedCopies: 0, estimatedMinutes: 0, remainingMinutes: 0 },
    5: { tier: 5, count: 0, completedWords: 0, totalCopies: 0, completedCopies: 0, estimatedMinutes: 0, remainingMinutes: 0 },
    1: { tier: 1, count: 0, completedWords: 0, totalCopies: 0, completedCopies: 0, estimatedMinutes: 0, remainingMinutes: 0 },
  };

  let filteredCount = 0;
  const secAcc: Record<20 | 5 | 1, number> = { 20: 0, 5: 0, 1: 0 };
  const remAcc: Record<20 | 5 | 1, number> = { 20: 0, 5: 0, 1: 0 };

  for (const entry of entries) {
    const tier = getEffectiveTier(entry, overrides);
    if (tier === 0) {
      filteredCount += 1;
      continue;
    }
    const rawDone = progressById[entry.id] ?? 0;
    const done = Math.min(tier, Math.max(0, rawDone));
    const bucket = tiers[tier];
    bucket.count += 1;
    if (done >= tier) bucket.completedWords += 1;
    bucket.totalCopies += tier;
    bucket.completedCopies += done;
    secAcc[tier] += estimateEntryTotalSeconds(entry, tier, speedPreset);
    remAcc[tier] += estimateEntryRemainingSeconds(entry, tier, done, speedPreset);
  }

  for (const t of [20, 5, 1] as const) {
    tiers[t].estimatedMinutes = Math.round(secAcc[t] / 60);
    tiers[t].remainingMinutes = Math.round(remAcc[t] / 60);
  }

  const activeWritingMinutes = Math.round((secAcc[20] + secAcc[5] + secAcc[1]) / 60);
  const remainingWritingMinutes = Math.round((remAcc[20] + remAcc[5] + remAcc[1]) / 60);

  return {
    tiers,
    activeWritingMinutes,
    remainingWritingMinutes,
    restMinutes: REST_BUFFER_MINUTES,
    dictationMinutes: DICTATION_BUFFER_MINUTES,
    grandTotalMinutes: activeWritingMinutes + REST_BUFFER_MINUTES + DICTATION_BUFFER_MINUTES,
    totalActiveWords: tiers[20].count + tiers[5].count + tiers[1].count,
    completedActiveWords:
      tiers[20].completedWords + tiers[5].completedWords + tiers[1].completedWords,
    totalCopies: tiers[20].totalCopies + tiers[5].totalCopies + tiers[1].totalCopies,
    completedCopies:
      tiers[20].completedCopies + tiers[5].completedCopies + tiers[1].completedCopies,
    filteredCount,
  };
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function formatMinSec(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
