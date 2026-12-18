import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { formatClock, type BudgetSummary } from '../utils/budgetEngine';

export type ResetScope = 'progress' | 'all';

interface ResetConfirmModalProps {
  open: boolean;
  initialScope?: ResetScope;
  summary: BudgetSummary;
  elapsedSeconds: number;
  mistakeCount: number;
  onClose: () => void;
  onConfirmReset: (scope: ResetScope) => void;
}

const VALID_TOKENS = ['reset', '确认重置'];

export function ResetConfirmModal({
  open,
  initialScope = 'progress',
  summary,
  elapsedSeconds,
  mistakeCount,
  onClose,
  onConfirmReset,
}: ResetConfirmModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [scope, setScope] = useState<ResetScope>(initialScope);
  const [confirmInput, setConfirmInput] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setStep(1);
      setScope(initialScope);
      setConfirmInput('');
    }
  }, [initialScope, open]);

  useEffect(() => {
    if (open && step === 2) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open, step]);

  if (!open) return null;

  const normalized = confirmInput.trim().toLowerCase();
  const isVerified = VALID_TOKENS.includes(normalized);

  const handleFinalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerified) return;
    onConfirmReset(scope);
    onClose();
  };

  return (
    <div className="modal-backdrop no-print" onClick={onClose} role="dialog" aria-modal="true" aria-label="一键重置二次验证">
      <div className="modal-card reset-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step === 1 ? (
              <RotateCcw size={18} strokeWidth={1.8} style={{ color: 'var(--accent-primary)' }} />
            ) : (
              <ShieldAlert size={18} strokeWidth={1.8} style={{ color: 'var(--accent-primary)' }} />
            )}
            <div>
              <div className="modal-title">
                {step === 1 ? '一键重置 · 第一步（确认范围）' : '二次验证 · 防止手滑误清空'}
              </div>
              <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--ink-tertiary)' }}>
                STEP 0{step} / 02
              </div>
            </div>
          </div>

          <button type="button" className="micro-toggle" onClick={onClose} aria-label="关闭弹窗">
            <X size={16} />
          </button>
        </div>

        {/* 当前已有记录摘要，避免盲目误删 */}
        <div className="reset-snapshot-strip">
          <div>
            <span className="reset-stat-label">已抄完成</span>
            <strong className="reset-stat-val">
              {summary.completedActiveWords} 词 · {summary.completedCopies} 遍
            </strong>
          </div>
          <div>
            <span className="reset-stat-label">已累计用时</span>
            <strong className="reset-stat-val">{formatClock(elapsedSeconds)}</strong>
          </div>
          <div>
            <span className="reset-stat-label">错词回炉本</span>
            <strong className="reset-stat-val">{mistakeCount} 词</strong>
          </div>
        </div>

        {step === 1 ? (
          <>
            <div className="reset-option-list" role="radiogroup" aria-label="选择重置范围">
              <button
                type="button"
                role="radio"
                aria-checked={scope === 'progress'}
                className={`reset-option-card ${scope === 'progress' ? 'active' : ''}`}
                onClick={() => setScope('progress')}
              >
                <div className="reset-option-head">
                  <span className="reset-radio-dot" />
                  <strong>仅重置抄写进度与倒计时（推荐）</strong>
                </div>
                <p className="reset-option-desc">
                  将全部已抄遍数、错词本与 3 小时计时器归零，重新开始一轮复习；<strong>保留</strong>你手动升降过的档位、过滤池捞回词及界面主题设置。
                </p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={scope === 'all'}
                className={`reset-option-card ${scope === 'all' ? 'active' : ''}`}
                onClick={() => setScope('all')}
              >
                <div className="reset-option-head">
                  <span className="reset-radio-dot" />
                  <strong>彻底恢复出厂默认</strong>
                </div>
                <p className="reset-option-desc">
                  清除全部进度、计时、错词本，并将所有自定义调档、速率校准与主题偏好还原为初始状态（Unit 1–7 标准 3 小时排期）。
                </p>
              </button>
            </div>

            <div className="reset-modal-footer">
              <button type="button" className="btn-outline" onClick={onClose}>
                取消
              </button>
              <button type="button" className="btn-accent" onClick={() => setStep(2)}>
                <span>继续，进入二次验证 →</span>
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleFinalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="reset-warning-box">
              <AlertTriangle size={16} strokeWidth={1.8} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                即将执行：
                <strong>
                  {scope === 'progress' ? '清零全部抄写进度、错词本与倒计时' : '彻底恢复出厂默认设置与初始分级'}
                </strong>
                。该操作会立即覆写浏览器本地存档且无法撤销（如需留档，建议先取消并在「排期」中导出 JSON 备份）。
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label htmlFor="reset-verify-input" style={{ fontSize: 13.5, color: 'var(--ink-primary)' }}>
                请输入 <code className="inline-code-pill">RESET</code> 或{' '}
                <code className="inline-code-pill">确认重置</code> 以解锁按钮：
              </label>
              <input
                ref={inputRef}
                id="reset-verify-input"
                type="text"
                className="reset-verify-input"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="在此输入 RESET 或 确认重置"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
              />
            </div>

            <div className="reset-modal-footer">
              <button type="button" className="btn-outline" onClick={() => setStep(1)}>
                <ArrowLeft size={14} />
                <span>返回上一步</span>
              </button>
              <button type="submit" className="btn-accent" disabled={!isVerified}>
                <RotateCcw size={14} />
                <span>确认立即重置</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
