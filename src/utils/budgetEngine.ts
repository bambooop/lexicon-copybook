import type { CopyTier, MultiplierPreset, SpeedPreset, VocabEntry } from '../types/vocab';

export const REST_BUFFER_MINUTES = 10; // 护手微休
export const DICTATION_BUFFER_MINUTES = 15; // 15 min active dictation check

export interface MultiplierConfig {
  id: MultiplierPreset;
  name: string;
  shortLabel: string;
  desc: string;
  counts: Record<20 | 5 | 1, number>;
  /** 末段自动遮罩默写遍数（如 ×8 的最后 3 遍自动遮罩） */
  blindLast: Record<20 | 5 | 1, number>;
  restMinutes: number;
}

export const MULTIPLIER_PRESETS: Record<MultiplierPreset, MultiplierConfig> = {
  efficient: {
    id: 'efficient',
    name: '高效精简（推荐）',
    shortLabel: '高效 8/3/1',
    desc: '攻坚 ×8（前5抄+后3默写）· 核心 ×3（前2抄+后1默写）· 过眼 ×1，省一半时间且留存率极高',
    counts: { 20: 8, 5: 3, 1: 1 },
    blindLast: { 20: 3, 5: 1, 1: 0 },
    restMinutes: 10,
  },
  sprint: {
    id: 'sprint',
    name: '考前冲刺',
    shortLabel: '冲刺 6/2/1',
    desc: '攻坚 ×6（前4抄+后2默写）· 核心 ×2（1抄+1默写）· 过眼 ×1，约 45 分钟速攻剩余词库',
    counts: { 20: 6, 5: 2, 1: 1 },
    blindLast: { 20: 2, 5: 1, 1: 0 },
    restMinutes: 5,
  },
  express: {
    id: 'express',
    name: '半小时速通',
    shortLabel: '速通 3/1/1',
    desc: '攻坚 ×3（1抄+2默写）· 核心 ×1 · 过眼 ×1，极限半小时过完高频考点',
    counts: { 20: 3, 5: 1, 1: 1 },
    blindLast: { 20: 2, 5: 0, 1: 0 },
    restMinutes: 5,
  },
  standard: {
    id: 'standard',
    name: '经典深度（3小时）',
    shortLabel: '深度 20/5/1',
    desc: '原 3 小时全量强化方案：攻坚 ×20 · 核心 ×5 · 过眼 ×1',
    counts: { 20: 20, 5: 5, 1: 1 },
    blindLast: { 20: 5, 5: 2, 1: 0 },
    restMinutes: 15,
  },
};

export const MULTIPLIER_ORDER: MultiplierPreset[] = [
  'efficient',
  'sprint',
  'express',
  'standard',
];

export function getTargetCopies(
  tier: CopyTier,
  preset: MultiplierPreset = 'efficient'
): number {
  if (tier === 0) return 0;
  return MULTIPLIER_PRESETS[preset].counts[tier];
}

export function getBlindThreshold(
  tier: CopyTier,
  preset: MultiplierPreset = 'efficient'
): number {
  if (tier === 0) return 999;
  const target = MULTIPLIER_PRESETS[preset].counts[tier];
  const blind = MULTIPLIER_PRESETS[preset].blindLast[tier];
  if (blind <= 0) return 999;
  return Math.max(1, target - blind);
}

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
  const baseSec = lettersOnly * 0.48 + spaces * 0.35 + 1.05;
  return baseSec * SPEED_MULTIPLIER[speedPreset];
}

/**
 * 估算完成该词当前档位目标遍数的总秒数
 */
export function estimateEntryTotalSeconds(
  entry: VocabEntry,
  tier: CopyTier,
  speedPreset: SpeedPreset = 'standard',
  multiplierPreset: MultiplierPreset = 'efficient'
): number {
  const target = getTargetCopies(tier, multiplierPreset);
  if (target === 0) return 0;
  const perCopy = estimateSingleCopySeconds(entry, speedPreset);
  const setupSec = target >= 10 ? 11 : target >= 5 ? 6 : target >= 2 ? 4.5 : 6;
  return Math.round(perCopy * target + setupSec * SPEED_MULTIPLIER[speedPreset]);
}

/**
 * 估算该词剩余未抄遍数的秒数
 */
export function estimateEntryRemainingSeconds(
  entry: VocabEntry,
  tier: CopyTier,
  doneCount: number,
  speedPreset: SpeedPreset = 'standard',
  multiplierPreset: MultiplierPreset = 'efficient'
): number {
  const target = getTargetCopies(tier, multiplierPreset);
  if (target === 0) return 0;
  const remaining = Math.max(0, target - doneCount);
  if (remaining === 0) return 0;
  const perCopy = estimateSingleCopySeconds(entry, speedPreset);
  const setupSec = doneCount === 0 ? (target >= 10 ? 10 : 4.5) : 0;
  return Math.round(perCopy * remaining + setupSec * SPEED_MULTIPLIER[speedPreset]);
}

export interface TierSummary {
  tier: 20 | 5 | 1;
  targetCopies: number;
  count: number;
  completedWords: number;
  totalCopies: number;
  completedCopies: number;
  estimatedMinutes: number;
  remainingMinutes: number;
}

export interface BudgetSummary {
  multiplierPreset: MultiplierPreset;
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
  speedPreset: SpeedPreset,
  multiplierPreset: MultiplierPreset = 'efficient'
): BudgetSummary {
  const cfg = MULTIPLIER_PRESETS[multiplierPreset];
  const tiers: Record<20 | 5 | 1, TierSummary> = {
    20: { tier: 20, targetCopies: cfg.counts[20], count: 0, completedWords: 0, totalCopies: 0, completedCopies: 0, estimatedMinutes: 0, remainingMinutes: 0 },
    5: { tier: 5, targetCopies: cfg.counts[5], count: 0, completedWords: 0, totalCopies: 0, completedCopies: 0, estimatedMinutes: 0, remainingMinutes: 0 },
    1: { tier: 1, targetCopies: cfg.counts[1], count: 0, completedWords: 0, totalCopies: 0, completedCopies: 0, estimatedMinutes: 0, remainingMinutes: 0 },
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
    const target = cfg.counts[tier];
    const rawDone = progressById[entry.id] ?? 0;
    const done = Math.min(target, Math.max(0, rawDone));
    const bucket = tiers[tier];
    bucket.count += 1;
    if (done >= target) bucket.completedWords += 1;
    bucket.totalCopies += target;
    bucket.completedCopies += done;
    secAcc[tier] += estimateEntryTotalSeconds(entry, tier, speedPreset, multiplierPreset);
    remAcc[tier] += estimateEntryRemainingSeconds(entry, tier, done, speedPreset, multiplierPreset);
  }

  for (const t of [20, 5, 1] as const) {
    tiers[t].estimatedMinutes = Math.round(secAcc[t] / 60);
    tiers[t].remainingMinutes = Math.round(remAcc[t] / 60);
  }

  const activeWritingMinutes = Math.round((secAcc[20] + secAcc[5] + secAcc[1]) / 60);
  const remainingWritingMinutes = Math.round((remAcc[20] + remAcc[5] + remAcc[1]) / 60);

  return {
    multiplierPreset,
    tiers,
    activeWritingMinutes,
    remainingWritingMinutes,
    restMinutes: cfg.restMinutes,
    dictationMinutes: DICTATION_BUFFER_MINUTES,
    grandTotalMinutes: activeWritingMinutes + cfg.restMinutes + DICTATION_BUFFER_MINUTES,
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
