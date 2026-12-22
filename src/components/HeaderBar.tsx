import { CalendarClock, Moon, Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { AppView, CopyTier, MultiplierPreset, ThemeMode } from '../types/vocab';
import {
  formatClock,
  MULTIPLIER_PRESETS,
  type BudgetSummary,
} from '../utils/budgetEngine';

interface HeaderBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  activeTier: 20 | 5 | 1;
  onChangeTier: (tier: 20 | 5 | 1) => void;
  multiplierPreset: MultiplierPreset;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  summary: BudgetSummary;
  elapsedSeconds: number;
  timerRunning: boolean;
  onToggleTimer: () => void;
  onOpenSchedule: () => void;
  onOpenSleepAudio: () => void;
  onOpenReset: () => void;
  onOpenMobileRail: () => void;
}

const TIER_ROLES: Array<{ tier: 20 | 5 | 1; role: string }> = [
  { tier: 20, role: '攻坚' },
  { tier: 5, role: '核心' },
  { tier: 1, role: '过眼' },
];

export function HeaderBar({
  activeView,
  onChangeView,
  activeTier,
  onChangeTier,
  multiplierPreset,
  theme,
  onChangeTheme,
  summary,
  elapsedSeconds,
  timerRunning,
  onToggleTimer,
  onOpenSchedule,
  onOpenSleepAudio,
  onOpenReset,
  onOpenMobileRail,
}: HeaderBarProps) {
  const budgetSeconds = summary.grandTotalMinutes * 60;
  const remainingSeconds = Math.max(0, budgetSeconds - elapsedSeconds);
  const presetCfg = MULTIPLIER_PRESETS[multiplierPreset];

  const handleTierClick = (tier: CopyTier) => {
    if (tier === 20 || tier === 5 || tier === 1) {
      onChangeTier(tier);
      if (activeView !== 'paper' && activeView !== 'table') {
        onChangeView('paper');
      }
    }
  };

  return (
    <header className="top-header no-print">
      <div className="header-brand">
        {activeView === 'paper' && (
          <button
            type="button"
            className="micro-toggle mobile-index-trigger"
            onClick={onOpenMobileRail}
            aria-label="打开词表目录"
          >
            <SlidersHorizontal size={14} strokeWidth={1.7} />
            <span>词表</span>
          </button>
        )}
        <div>
          <div className="brand-title">LEXICON · 月考词帖</div>
          <div className="brand-sub">
            UNIT 01–07 · {summary.completedActiveWords}/{summary.totalActiveWords} 词已抄
          </div>
        </div>
      </div>

      <nav className="header-tiers" aria-label="抄写档位切换">
        {TIER_ROLES.map(({ tier, role }) => {
          const info = summary.tiers[tier];
          const isActive = (activeView === 'paper' || activeView === 'table') && activeTier === tier;
          return (
            <button
              key={tier}
              type="button"
              className={`tier-tab ${isActive ? 'active' : ''}`}
              onClick={() => handleTierClick(tier)}
            >
              <span>
                ×{info.targetCopies} {role}
              </span>
              <span className="tier-tab-count">
                {info.completedWords}/{info.count}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="header-right">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className={`timer-pill ${timerRunning ? 'running' : ''}`}
            onClick={onToggleTimer}
            title={timerRunning ? '点击暂停倒计时' : '点击开始倒计时'}
          >
            <span className="timer-dot" />
            {timerRunning ? <Pause size={12} strokeWidth={2} /> : <Play size={12} strokeWidth={2} />}
            <span>{formatClock(remainingSeconds)}</span>
            <span className="timer-budget-total">/ {formatClock(budgetSeconds)}</span>
          </button>

          <button
            type="button"
            className="micro-toggle active"
            onClick={onOpenSchedule}
            title="点击切换抄写倍率（8/3/1 · 6/2/1 · 3/1/1 · 20/5/1）与查看排期"
          >
            <CalendarClock size={13} strokeWidth={1.6} />
            <span>{presetCfg.shortLabel}</span>
          </button>

          <button
            type="button"
            className="micro-toggle"
            onClick={onOpenSleepAudio}
            title="打开睡前磨耳 MP3 音频包（支持睡眠定时与离线下载）"
          >
            <Moon size={13} strokeWidth={1.7} />
            <span>睡前音频</span>
          </button>

          <button
            type="button"
            className="micro-toggle"
            onClick={onOpenReset}
            title="一键重置进度（含二次防误触验证）"
          >
            <RotateCcw size={13} strokeWidth={1.7} />
            <span>重置</span>
          </button>
        </div>

        <div className="mode-switch" role="tablist" aria-label="工作模式">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'paper'}
            className={`mode-btn ${activeView === 'paper' ? 'active' : ''}`}
            onClick={() => onChangeView('paper')}
          >
            纸笔伴侣
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'table'}
            className={`mode-btn ${activeView === 'table' ? 'active' : ''}`}
            onClick={() => onChangeView('table')}
          >
            抄写大表
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'shadowing'}
            className={`mode-btn ${activeView === 'shadowing' ? 'active' : ''}`}
            onClick={() => onChangeView('shadowing')}
          >
            课本跟读
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'dictation'}
            className={`mode-btn ${activeView === 'dictation' ? 'active' : ''}`}
            onClick={() => onChangeView('dictation')}
          >
            拼写自测
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'print'}
            className={`mode-btn ${activeView === 'print' ? 'active' : ''}`}
            onClick={() => onChangeView('print')}
          >
            打印字帖
          </button>
        </div>

        <div className="theme-switcher" aria-label="视觉主题">
          {(
            [
              { id: 'paper', label: '纸本' },
              { id: 'nocturne', label: '深夜' },
              { id: 'bauhaus', label: '黑白' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`theme-btn ${theme === item.id ? 'active' : ''}`}
              onClick={() => onChangeTheme(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
