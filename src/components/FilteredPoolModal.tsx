import { Plus, X } from 'lucide-react';
import type { CopyTier, MultiplierPreset, VocabEntry } from '../types/vocab';
import { MULTIPLIER_PRESETS } from '../utils/budgetEngine';

interface FilteredPoolModalProps {
  open: boolean;
  onClose: () => void;
  multiplierPreset: MultiplierPreset;
  poolEntries: VocabEntry[];
  onRestoreEntry: (id: string, targetTier: CopyTier) => void;
}

export function FilteredPoolModal({
  open,
  onClose,
  multiplierPreset,
  poolEntries,
  onRestoreEntry,
}: FilteredPoolModalProps) {
  if (!open) return null;
  const presetCounts = MULTIPLIER_PRESETS[multiplierPreset].counts;

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-title">已过滤词库（{poolEntries.length} 项）</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-tertiary)' }}>
              为保证 3 小时精准高效，以下基础简单词/非粗体拓展词默认不占预算；如有不熟的词可随时一键加入抄写。
            </div>
          </div>
          <button type="button" className="micro-toggle" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {poolEntries.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-tertiary)', fontSize: 13 }}>
              过滤池中所有词条都已加入抄写清单。
            </div>
          ) : (
            poolEntries.map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 4px',
                  borderBottom: '1px solid var(--border-hairline)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="unit-tag">U{entry.unit}</span>
                    <strong style={{ fontSize: 14.5 }}>{entry.term}</strong>
                    {entry.ipa && (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-tertiary)' }}>
                        {entry.ipa}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                    {entry.pos ? `${entry.pos} ` : ''}
                    {entry.meaning}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  {([1, 5, 20] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className="micro-toggle"
                      onClick={() => onRestoreEntry(entry.id, t)}
                    >
                      <Plus size={11} />
                      <span>×{presetCounts[t]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
