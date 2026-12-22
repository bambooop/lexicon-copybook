import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import type { CopyTier, MultiplierPreset, VocabEntry } from '../types/vocab';
import { getEffectiveTier, getTargetCopies, MULTIPLIER_PRESETS } from '../utils/budgetEngine';

interface PrintCopybookProps {
  entries: VocabEntry[];
  multiplierPreset: MultiplierPreset;
  tierOverrides: Record<string, CopyTier>;
  progressById: Record<string, number>;
}

export function PrintCopybook({
  entries,
  multiplierPreset,
  tierOverrides,
  progressById,
}: PrintCopybookProps) {
  const presetCfg = MULTIPLIER_PRESETS[multiplierPreset];
  const [includeTiers, setIncludeTiers] = useState<Record<20 | 5 | 1, boolean>>({
    20: true,
    5: true,
    1: false,
  });
  const [unitFilter, setUnitFilter] = useState<number | 'all'>('all');
  const [onlyUnfinished, setOnlyUnfinished] = useState(false);
  const [lineStyle, setLineStyle] = useState<'plain' | 'four-line'>('four-line');

  const toggleTier = (t: 20 | 5 | 1) => {
    setIncludeTiers((prev) => ({ ...prev, [t]: !prev[t] }));
  };

  const sections = useMemo(() => {
    return ([20, 5, 1] as const)
      .filter((t) => includeTiers[t])
      .map((tier) => {
        const target = getTargetCopies(tier, multiplierPreset);
        const items = entries.filter((e) => {
          if (getEffectiveTier(e, tierOverrides) !== tier) return false;
          if (unitFilter !== 'all' && e.unit !== unitFilter) return false;
          if (onlyUnfinished && (progressById[e.id] ?? 0) >= target) return false;
          return true;
        });
        return { tier, target, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [entries, includeTiers, multiplierPreset, onlyUnfinished, progressById, tierOverrides, unitFilter]);

  const totalEntries = sections.reduce((sum, s) => sum + s.items.length, 0);

  return (
    <section className="print-shell" aria-label="A4 极简抄写字帖导出">
      <div className="print-controls no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>包含档位：</span>
          {([20, 5, 1] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={`micro-toggle ${includeTiers[t] ? 'active' : ''}`}
              onClick={() => toggleTier(t)}
            >
              ×{presetCfg.counts[t]} 档
            </button>
          ))}

          <span style={{ fontSize: 13, fontWeight: 600, marginLeft: 6 }}>单元：</span>
          <select
            value={unitFilter}
            onChange={(e) =>
              setUnitFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            style={{
              padding: '4px 8px',
              fontSize: 12.5,
              border: '1px solid var(--border-hairline)',
              backgroundColor: 'var(--bg-page)',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            <option value="all">Unit 1–7 全部</option>
            {[1, 2, 3, 4, 5, 6, 7].map((u) => (
              <option key={u} value={u}>
                仅 Unit {u}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`micro-toggle ${onlyUnfinished ? 'active' : ''}`}
            onClick={() => setOnlyUnfinished((v) => !v)}
          >
            仅印未抄完
          </button>

          <div className="tier-override-group">
            <button
              type="button"
              className={`tier-override-btn ${lineStyle === 'four-line' ? 'active' : ''}`}
              onClick={() => setLineStyle('four-line')}
            >
              四线三格
            </button>
            <button
              type="button"
              className={`tier-override-btn ${lineStyle === 'plain' ? 'active' : ''}`}
              onClick={() => setLineStyle('plain')}
            >
              极简横线
            </button>
          </div>
        </div>

        <button
          type="button"
          className="btn-solid"
          onClick={() => window.print()}
          disabled={totalEntries === 0}
        >
          <Printer size={15} />
          <span>打印 / 存为 A4 PDF（共 {totalEntries} 项）</span>
        </button>
      </div>

      <article className="print-sheet">
        <div className="print-sheet-header">
          <div>
            <div className="print-sheet-title">LEXICON · 八年级上册月考分级抄写字帖</div>
            <div style={{ fontSize: 12, color: '#555555', marginTop: 2 }}>
              人教版 2022 课标重点词汇精选 · Unit 1–7 · 倍率方案：{presetCfg.shortLabel}
            </div>
          </div>
          <div className="print-sheet-meta">
            范围：{unitFilter === 'all' ? 'UNIT 01–07' : `UNIT 0${unitFilter}`} · 共 {totalEntries} 项
          </div>
        </div>

        {sections.length === 0 ? (
          <div style={{ padding: '40px 0', textAlign: 'center', color: '#666666', fontSize: 14 }}>
            请至少勾选一个抄写档位以生成字帖预览。
          </div>
        ) : (
          sections.map(({ tier, target, items }) => (
            <div key={tier}>
              <div className="print-section-title">
                {tier === 20
                  ? `第一部分 · ×${target} 攻坚高频易错词（${items.length} 词 · 建议最后 ${presetCfg.blindLast[20]} 格折纸默写）`
                  : tier === 5
                  ? `第二部分 · ×${target} 核心词与必考短语（${items.length} 项）`
                  : `第三部分 · ×${target} 过眼速抄巩固（${items.length} 项）`}
              </div>

              {items.map((entry, idx) => {
                const isPhrase = entry.kind === 'phrase' || entry.term.length > 14;
                const gridClass =
                  target === 1
                    ? 'print-lines-grid cols-1'
                    : target <= 3 || isPhrase
                    ? 'print-lines-grid cols-3'
                    : 'print-lines-grid';

                return (
                  <div key={entry.id} className="print-entry">
                    <div className="print-entry-head">
                      <div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#777777', marginRight: 8 }}>
                          {String(idx + 1).padStart(2, '0')} · U{entry.unit} P.{entry.page}
                        </span>
                        <span className="print-term">{entry.term}</span>
                        {entry.ipa && <span className="print-ipa">{entry.ipa}</span>}
                      </div>
                      <div className="print-meaning">
                        {entry.pos ? `${entry.pos} ` : ''}
                        {entry.meaning}
                        {entry.trapNote ? ` 〔${entry.trapNote}〕` : ''}
                      </div>
                    </div>

                    <div className={gridClass}>
                      {Array.from({ length: target }, (_, i) => (
                        <div
                          key={i}
                          className={`print-slot ${lineStyle === 'four-line' ? 'four-line' : ''}`}
                        >
                          <span className="print-slot-num">{String(i + 1).padStart(2, '0')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </article>
    </section>
  );
}
