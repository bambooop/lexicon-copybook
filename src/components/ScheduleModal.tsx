import { Download, RotateCcw, Upload, X } from 'lucide-react';
import { useRef } from 'react';
import type { MultiplierPreset, SpeedPreset, StudyState } from '../types/vocab';
import {
  MULTIPLIER_ORDER,
  MULTIPLIER_PRESETS,
  SPEED_LABEL,
  type BudgetSummary,
} from '../utils/budgetEngine';

interface ScheduleModalProps {
  open: boolean;
  onClose: () => void;
  summary: BudgetSummary;
  state: StudyState;
  onChangeSpeed: (preset: SpeedPreset) => void;
  onChangeMultiplier: (preset: MultiplierPreset) => void;
  onRequestReset: (scope: 'progress' | 'all') => void;
  onImportJson: (raw: string) => boolean;
}

export function ScheduleModal({
  open,
  onClose,
  summary,
  state,
  onChangeSpeed,
  onChangeMultiplier,
  onRequestReset,
  onImportJson,
}: ScheduleModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const total = Math.max(1, summary.grandTotalMinutes);
  const pct20 = (summary.tiers[20].estimatedMinutes / total) * 100;
  const pct5 = (summary.tiers[5].estimatedMinutes / total) * 100;
  const pct1 = (summary.tiers[1].estimatedMinutes / total) * 100;
  const pctRest = ((summary.restMinutes + summary.dictationMinutes) / total) * 100;

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lexicon-progress-u1-u7.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const ok = onImportJson(reader.result);
        if (!ok) {
          window.alert('进度文件格式有误，请确认选择的是导出的 JSON 文件。');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activePresetCfg = MULTIPLIER_PRESETS[state.multiplierPreset];

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-title">抄写倍率切换与预算排期</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-tertiary)' }}>
              当前方案 <strong>{activePresetCfg.shortLabel}</strong> · 剩余手写约{' '}
              <strong style={{ color: 'var(--accent-primary)' }}>{summary.remainingWritingMinutes} 分钟</strong>
              （全量总计 {summary.grandTotalMinutes} 分钟 · 共 {summary.totalCopies} 遍）
            </div>
          </div>
          <button type="button" className="micro-toggle" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        {/* 抄写倍率方案一键切换（无损保留全部已抄进度） */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>一键切换抄写倍率（已抄进度自动完整保留）：</span>
          </div>
          <div className="multiplier-preset-grid">
            {MULTIPLIER_ORDER.map((id) => {
              const cfg = MULTIPLIER_PRESETS[id];
              const isSelected = state.multiplierPreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`multiplier-card ${isSelected ? 'active' : ''}`}
                  onClick={() => onChangeMultiplier(id)}
                >
                  <div className="multiplier-card-top">
                    <strong>{cfg.name}</strong>
                    <span className="multiplier-badge">
                      ×{cfg.counts[20]} / ×{cfg.counts[5]} / ×{cfg.counts[1]}
                    </span>
                  </div>
                  <div className="multiplier-card-desc">{cfg.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 手写速度校准 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13.5, fontWeight: 500 }}>手写速率校准（自动联动节拍器与预算）：</span>
          <div className="tier-override-group">
            {(['slow', 'standard', 'fast'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                className={`tier-override-btn ${state.speedPreset === preset ? 'active' : ''}`}
                onClick={() => onChangeSpeed(preset)}
              >
                {SPEED_LABEL[preset]}
              </button>
            ))}
          </div>
        </div>

        {/* 预算构成条 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="budget-bar">
            <div style={{ width: `${pct20}%`, backgroundColor: 'var(--accent-primary)' }} title="攻坚档" />
            <div style={{ width: `${pct5}%`, backgroundColor: 'var(--accent-tier5)' }} title="核心档" />
            <div style={{ width: `${pct1}%`, backgroundColor: 'var(--accent-tier1)' }} title="过眼档" />
            <div style={{ width: `${pctRest}%`, backgroundColor: 'var(--border-hairline)' }} title="护手微休与抽测" />
          </div>

          <table className="schedule-table">
            <thead>
              <tr>
                <th>档位</th>
                <th>词量</th>
                <th>总遍数</th>
                <th>剩余预计</th>
                <th>已完成</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong style={{ color: 'var(--accent-primary)' }}>×{summary.tiers[20].targetCopies} 攻坚档</strong></td>
                <td>{summary.tiers[20].count} 词</td>
                <td>{summary.tiers[20].totalCopies} 遍</td>
                <td>{summary.tiers[20].remainingMinutes} 分钟</td>
                <td>{summary.tiers[20].completedWords}/{summary.tiers[20].count}</td>
              </tr>
              <tr>
                <td><strong>×{summary.tiers[5].targetCopies} 核心档</strong></td>
                <td>{summary.tiers[5].count} 项</td>
                <td>{summary.tiers[5].totalCopies} 遍</td>
                <td>{summary.tiers[5].remainingMinutes} 分钟</td>
                <td>{summary.tiers[5].completedWords}/{summary.tiers[5].count}</td>
              </tr>
              <tr>
                <td>×{summary.tiers[1].targetCopies} 过眼档</td>
                <td>{summary.tiers[1].count} 项</td>
                <td>{summary.tiers[1].totalCopies} 遍</td>
                <td>{summary.tiers[1].remainingMinutes} 分钟</td>
                <td>{summary.tiers[1].completedWords}/{summary.tiers[1].count}</td>
              </tr>
              <tr>
                <td>微休 + 听写/跟读</td>
                <td>休 {summary.restMinutes}m + 测 {summary.dictationMinutes}m</td>
                <td>闭环核验</td>
                <td>{summary.restMinutes + summary.dictationMinutes} 分钟</td>
                <td>—</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 推荐执行建议 */}
        <div style={{ padding: '12px 14px', border: '1px solid var(--border-hairline)', backgroundColor: 'var(--bg-page)', borderRadius: 'var(--radius-sm)' }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>高效精简（8/3/1）最佳节奏</div>
          <div style={{ fontSize: 13, color: 'var(--ink-secondary)', display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div>
              <strong>① 攻坚 28 词（×8 · ~24 分钟）</strong>：前 5 遍看音节和易错红线工整写，<strong>后 3 遍强制遮罩默写</strong>，比机械抄 20 遍记得更牢。
            </div>
            <div>
              <strong>② 核心 115 项（×3 · ~38 分钟）</strong>：前 2 遍抄写，第 3 遍遮罩默写；写完直接切「课本跟读」连读巩固，再用「拼写自测」扫尾。
            </div>
          </div>
        </div>

        {/* 进度导出与重置 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--border-hairline)' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="micro-toggle" onClick={handleExport}>
              <Download size={13} />
              <span>导出进度备份</span>
            </button>
            <button type="button" className="micro-toggle" onClick={() => fileRef.current?.click()}>
              <Upload size={13} />
              <span>导入进度</span>
            </button>
            <input ref={fileRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleFileChange} />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="micro-toggle"
              onClick={() => {
                onClose();
                onRequestReset('progress');
              }}
            >
              <RotateCcw size={13} />
              <span>清零进度</span>
            </button>
            <button
              type="button"
              className="micro-toggle"
              onClick={() => {
                onClose();
                onRequestReset('all');
              }}
            >
              恢复默认
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
