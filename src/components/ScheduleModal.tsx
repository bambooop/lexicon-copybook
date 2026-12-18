import { Download, RotateCcw, Upload, X } from 'lucide-react';
import { useRef } from 'react';
import type { SpeedPreset, StudyState } from '../types/vocab';
import {
  SPEED_LABEL,
  TOTAL_BUDGET_MINUTES,
  type BudgetSummary,
} from '../utils/budgetEngine';

interface ScheduleModalProps {
  open: boolean;
  onClose: () => void;
  summary: BudgetSummary;
  state: StudyState;
  onChangeSpeed: (preset: SpeedPreset) => void;
  onResetProgress: () => void;
  onResetAll: () => void;
  onImportJson: (raw: string) => boolean;
}

export function ScheduleModal({
  open,
  onClose,
  summary,
  state,
  onChangeSpeed,
  onResetProgress,
  onResetAll,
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

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-title">3 小时预算与周末分段排期</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-tertiary)' }}>
              当前估算总计 <strong>{summary.grandTotalMinutes} 分钟</strong>（目标 {TOTAL_BUDGET_MINUTES} 分钟 · 共 {summary.totalCopies} 遍手写）
            </div>
          </div>
          <button type="button" className="micro-toggle" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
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

        {/* 180 分钟构成条 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="budget-bar">
            <div style={{ width: `${pct20}%`, backgroundColor: 'var(--accent-primary)' }} title="×20 攻坚" />
            <div style={{ width: `${pct5}%`, backgroundColor: 'var(--accent-tier5)' }} title="×5 核心" />
            <div style={{ width: `${pct1}%`, backgroundColor: 'var(--accent-tier1)' }} title="×1 过眼" />
            <div style={{ width: `${pctRest}%`, backgroundColor: 'var(--border-hairline)' }} title="护手微休与抽测" />
          </div>

          <table className="schedule-table">
            <thead>
              <tr>
                <th>阶段</th>
                <th>词量</th>
                <th>总遍数</th>
                <th>预计耗时</th>
                <th>已完成</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong style={{ color: 'var(--accent-primary)' }}>×20 攻坚档</strong></td>
                <td>{summary.tiers[20].count} 词</td>
                <td>{summary.tiers[20].totalCopies} 遍</td>
                <td>{summary.tiers[20].estimatedMinutes} 分钟</td>
                <td>{summary.tiers[20].completedWords}/{summary.tiers[20].count}</td>
              </tr>
              <tr>
                <td><strong>×5 核心档</strong></td>
                <td>{summary.tiers[5].count} 项</td>
                <td>{summary.tiers[5].totalCopies} 遍</td>
                <td>{summary.tiers[5].estimatedMinutes} 分钟</td>
                <td>{summary.tiers[5].completedWords}/{summary.tiers[5].count}</td>
              </tr>
              <tr>
                <td>×1 过眼档</td>
                <td>{summary.tiers[1].count} 项</td>
                <td>{summary.tiers[1].totalCopies} 遍</td>
                <td>{summary.tiers[1].estimatedMinutes} 分钟</td>
                <td>{summary.tiers[1].completedWords}/{summary.tiers[1].count}</td>
              </tr>
              <tr>
                <td>护手微休 + 听写抽测</td>
                <td>3×5m + 15m</td>
                <td>闭环核验</td>
                <td>{summary.restMinutes + summary.dictationMinutes} 分钟</td>
                <td>—</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 推荐周末执行方案 */}
        <div style={{ padding: '14px 16px', border: '1px solid var(--border-hairline)', backgroundColor: 'var(--bg-page)', borderRadius: 'var(--radius-sm)' }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>推荐周末执行方案（防手酸、留存率最高）</div>
          <div style={{ fontSize: 13, color: 'var(--ink-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div>
              <strong>方案 A · 周末两日拆解（强烈推荐）</strong>：周六下午 <strong>90 分钟</strong>（全部 28 个 ×20 攻坚词 + 前半程 ×5 核心词 + 5 分钟休整）→ 周日上午 <strong>90 分钟</strong>（后半程 ×5 核心词 + 全部 ×1 过眼词 + 15 分钟纯听写闭环抽测）。
            </div>
            <div>
              <strong>方案 B · 单日三段冲刺</strong>：3 个 <strong>55 分钟书写 + 5 分钟停笔微休</strong> 番茄块，最后 15 分钟切到「拼写自测」专扫攻坚词与错词本。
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
                if (window.confirm('确认清零所有已抄遍数和倒计时？（自定义调档会保留）')) {
                  onResetProgress();
                }
              }}
            >
              <RotateCcw size={13} />
              <span>清零进度</span>
            </button>
            <button
              type="button"
              className="micro-toggle"
              onClick={() => {
                if (window.confirm('确认恢复全部出厂默认分级与设置？')) {
                  onResetAll();
                }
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
