export type CopyTier = 20 | 5 | 1 | 0; // 0 = 过滤池（默认不计入3小时预算，可随时捞回）
export type EntryKind = 'word' | 'phrase';
export type ThemeMode = 'paper' | 'nocturne' | 'bauhaus';
export type AppView = 'paper' | 'table' | 'shadowing' | 'dictation' | 'print';
export type SpeedPreset = 'slow' | 'standard' | 'fast';
export type MultiplierPreset = 'efficient' | 'sprint' | 'express' | 'standard';
export type AccentType = 'en-GB' | 'en-US';
export type VoiceGender = 'female' | 'male';

export interface VocabEntry {
  id: string;
  term: string;
  kind: EntryKind;
  unit: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  page: number;
  isSyllabusCore: boolean; // 教材粗体 2022 课标重点词汇
  ipa?: string;
  syllables?: string; // 如 "con·grat·u·la·tion"
  trapSubstring?: string; // 如 "a" in separate, "pp" in disappointed
  trapNote?: string; // 易错拼写提示
  pos?: string; // n. / v. / adj. 等
  meaning: string; // 中文释义
  collocation?: string; // 教材原句搭配/拓展提示
  grammarNote?: string; // 不规则变化、复数、同源混词提醒
  defaultTier: CopyTier;
}

export interface StudyState {
  theme: ThemeMode;
  speedPreset: SpeedPreset;
  multiplierPreset: MultiplierPreset;
  accent: AccentType;
  soundEnabled: boolean;
  showSyllables: boolean;
  showTraps: boolean;
  blindLastFive: boolean; // ×20 末5遍 / ×5 末2遍自动遮罩默写
  autoSpeakOnAdvance: boolean;
  progressById: Record<string, number>; // 已手写遍数
  tierOverrides: Record<string, CopyTier>; // 用户自定义调档
  mistakesById: Record<string, number>; // 听写/自测错误次数
  elapsedSeconds: number; // 累计已学习秒数
  lastRestReminderAt: number; // 上次护手微休提醒时的秒数
  // 断点记忆：防止手机后台重载或刷新后跳回默认档位/第一词
  lastView: AppView;
  lastTier: 20 | 5 | 1;
  lastSelectedByTier: Partial<Record<20 | 5 | 1, string>>;
}
