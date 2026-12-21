import { useMemo, useState, type ReactNode } from 'react';
import {
  Check,
  CheckCheck,
  Eye,
  EyeOff,
  ExternalLink,
  Printer,
  Search,
  Volume2,
} from 'lucide-react';
import type { AccentType, CopyTier, EntryKind, SpeedPreset, VocabEntry } from '../types/vocab';
import {
  estimateEntryRemainingSeconds,
  estimateEntryTotalSeconds,
  getEffectiveTier,
} from '../utils/budgetEngine';
import { playTactileTick, speakEnglish } from '../utils/speechAndSound';

type TableTierScope = 20 | 5 | 1 | 'all';
type TableStatusFilter = 'all' | 'todo' | 'done' | 'mistake';
type TableKindFilter = 'all' | EntryKind;

interface CopyTableViewProps {
  entries: VocabEntry[];
  activeTier: 20 | 5 | 1;
  onChangeActiveTier: (tier: 20 | 5 | 1) => void;
  tierOverrides: Record<string, CopyTier>;
  progressById: Record<string, number>;
  mistakesById: Record<string, number>;
  speedPreset: SpeedPreset;
  accent: AccentType;
  soundEnabled: boolean;
  showSyllables: boolean;
  showTraps: boolean;
  onToggleSetting: (key: 'showSyllables' | 'showTraps') => void;
  onSetWordProgress: (id: string, count: number, maxTier: number) => void;
  onSetWordTier: (id: string, tier: CopyTier) => void;
  onOpenInPaperDesk: (id: string, tier: 20 | 5 | 1) => void;
  onJumpToPrint: () => void;
  onEnsureTimerStarted: () => void;
}

function renderTableTerm(
  entry: VocabEntry,
  showSyllables: boolean,
  showTraps: boolean
): ReactNode {
  const displaySource = showSyllables && entry.syllables ? entry.syllables : entry.term;
  const trap = showTraps && entry.trapSubstring ? entry.trapSubstring.toLowerCase() : '';

  if (!trap) {
    if (!displaySource.includes('·')) return displaySource;
    return displaySource.split('·').map((part, idx, arr) => (
      <span key={idx}>
        {part}
        {idx < arr.length - 1 && <span className="syllable-dot">·</span>}
      </span>
    ));
  }

  const plainChars: string[] = [];
  const sourceToPlainIdx: number[] = [];
  for (let i = 0; i < displaySource.length; i++) {
    const ch = displaySource[i];
    if (ch === '·') {
      sourceToPlainIdx.push(-1);
    } else {
      sourceToPlainIdx.push(plainChars.length);
      plainChars.push(ch);
    }
  }
  const plainLower = plainChars.join('').toLowerCase();
  const matchStart = plainLower.indexOf(trap);
  const matchEnd = matchStart >= 0 ? matchStart + trap.length : -1;

  return displaySource.split('').map((ch, idx) => {
    if (ch === '·') {
      return (
        <span key={idx} className="syllable-dot">
          ·
        </span>
      );
    }
    const pIdx = sourceToPlainIdx[idx];
    const isTrap = matchStart >= 0 && pIdx >= matchStart && pIdx < matchEnd;
    return isTrap ? (
      <span key={idx} className="table-trap-char">
        {ch}
      </span>
    ) : (
      <span key={idx}>{ch}</span>
    );
  });
}

export function CopyTableView({
  entries,
  activeTier,
  onChangeActiveTier,
  tierOverrides,
  progressById,
  mistakesById,
  speedPreset,
  accent,
  soundEnabled,
  showSyllables,
  showTraps,
  onToggleSetting,
  onSetWordProgress,
  onSetWordTier,
  onOpenInPaperDesk,
  onJumpToPrint,
  onEnsureTimerStarted,
}: CopyTableViewProps) {
  const [showAllTiers, setShowAllTiers] = useState(false);
  const [unitFilter, setUnitFilter] = useState<number | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<TableKindFilter>('all');
  const [statusFilter, setStatusFilter] = useState<TableStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [maskEnglish, setMaskEnglish] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const scope: TableTierScope = showAllTiers ? 'all' : activeTier;

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = entries
      .map((entry) => ({
        entry,
        tier: getEffectiveTier(entry, tierOverrides),
      }))
      .filter(({ entry, tier }) => {
        if (tier === 0) return false;
        if (scope !== 'all' && tier !== scope) return false;
        if (unitFilter !== 'all' && entry.unit !== unitFilter) return false;
        if (kindFilter !== 'all' && entry.kind !== kindFilter) return false;

        const done = Math.min(tier, progressById[entry.id] ?? 0);
        if (statusFilter === 'todo' && done >= tier) return false;
        if (statusFilter === 'done' && done < tier) return false;
        if (statusFilter === 'mistake' && (mistakesById[entry.id] ?? 0) === 0) return false;

        if (q) {
          const hay = `${entry.term} ${entry.meaning} u${entry.unit} ${entry.trapNote || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    if (scope === 'all') {
      // 全档位总表按 ×20 -> ×5 -> ×1 再按单元排序
      return list.sort((a, b) => {
        if (b.tier !== a.tier) return b.tier - a.tier;
        if (a.entry.unit !== b.entry.unit) return a.entry.unit - b.entry.unit;
        return a.entry.page - b.entry.page;
      });
    }
    return list;
  }, [
    entries,
    kindFilter,
    mistakesById,
    progressById,
    scope,
    searchQuery,
    statusFilter,
    tierOverrides,
    unitFilter,
  ]);

  const stats = useMemo(() => {
    let totalCopies = 0;
    let doneCopies = 0;
    let doneWords = 0;
    let totalSec = 0;
    let remSec = 0;
    for (const { entry, tier } of rows) {
      if (tier === 0) continue;
      const done = Math.min(tier, progressById[entry.id] ?? 0);
      totalCopies += tier;
      doneCopies += done;
      if (done >= tier) doneWords += 1;
      totalSec += estimateEntryTotalSeconds(entry, tier, speedPreset);
      remSec += estimateEntryRemainingSeconds(entry, tier, done, speedPreset);
    }
    return {
      count: rows.length,
      doneWords,
      totalCopies,
      doneCopies,
      totalMinutes: Math.round(totalSec / 60),
      remainingMinutes: Math.round(remSec / 60),
    };
  }, [progressById, rows, speedPreset]);

  const handleStamp = (id: string, target: number, maxTier: 20 | 5 | 1) => {
    onEnsureTimerStarted();
    const cur = Math.min(maxTier, progressById[id] ?? 0);
    const next = target === cur ? target - 1 : target;
    onSetWordProgress(id, next, maxTier);
    playTactileTick(next >= maxTier ? 'complete' : 'stamp', soundEnabled);
  };

  const handleBatchAdd = (id: string, delta: number, maxTier: 20 | 5 | 1) => {
    onEnsureTimerStarted();
    const cur = Math.min(maxTier, progressById[id] ?? 0);
    const next = Math.min(maxTier, cur + delta);
    onSetWordProgress(id, next, maxTier);
    playTactileTick(next >= maxTier ? 'complete' : 'stamp', soundEnabled);
  };

  const toggleRevealRow = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelectScope = (nextScope: TableTierScope) => {
    if (nextScope === 'all') {
      setShowAllTiers(true);
    } else {
      setShowAllTiers(false);
      onChangeActiveTier(nextScope);
    }
  };

  const scopeHeadline =
    scope === 20
      ? '×20 攻坚高危词抄写大表（每行 2×10 印章格 · 末 5 格建议遮罩默写）'
      : scope === 5
      ? '×5 核心词与高频短语大表（每行 5 格印章 · 写满一行可直点 05）'
      : scope === 1
      ? '×1 过眼速抄总表（高密度快速过一遍 · 单击打卡）'
      : 'Unit 1–7 全档位抄写总表（按 ×20 → ×5 → ×1 自动分组适应格数）';

  return (
    <section className="table-shell" aria-label="自适应档位抄写大表">
      {/* Top Tier & Filter Toolbar */}
      <div className="table-toolbar">
        <div className="table-toolbar-row">
          <div className="tier-override-group" role="tablist" aria-label="大表档位视图">
            {(
              [
                { id: 20, label: '×20 攻坚表' },
                { id: 5, label: '×5 核心表' },
                { id: 1, label: '×1 过眼表' },
                { id: 'all', label: '全档位总表' },
              ] as const
            ).map((item) => (
              <button
                key={String(item.id)}
                type="button"
                role="tab"
                aria-selected={scope === item.id}
                className={`tier-override-btn table-scope-btn ${scope === item.id ? 'active' : ''}`}
                onClick={() => handleSelectScope(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="table-toolbar-actions">
            <button
              type="button"
              className={`micro-toggle ${maskEnglish ? 'active' : ''}`}
              onClick={() => {
                setMaskEnglish((v) => !v);
                setRevealedIds({});
              }}
              title="整表遮盖英文只留音标与中文，点击单行即可偷看核对"
            >
              {maskEnglish ? <Eye size={13} /> : <EyeOff size={13} />}
              <span>{maskEnglish ? '取消整表遮罩' : '整表遮罩默写'}</span>
            </button>

            <button
              type="button"
              className={`micro-toggle ${showSyllables ? 'active' : ''}`}
              onClick={() => onToggleSetting('showSyllables')}
            >
              音节
            </button>

            <button
              type="button"
              className={`micro-toggle ${showTraps ? 'active' : ''}`}
              onClick={() => onToggleSetting('showTraps')}
            >
              标陷阱
            </button>

            <button type="button" className="micro-toggle" onClick={onJumpToPrint}>
              <Printer size={13} />
              <span>打印 A4 字帖</span>
            </button>
          </div>
        </div>

        <div className="table-toolbar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div className="rail-search-wrap" style={{ width: 210 }}>
              <Search size={13} className="rail-search-icon" strokeWidth={1.6} />
              <input
                type="text"
                className="rail-search"
                placeholder="搜词条 / 释义 / 陷阱..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="rail-filter-row">
              <button
                type="button"
                className={`unit-chip ${unitFilter === 'all' ? 'active' : ''}`}
                onClick={() => setUnitFilter('all')}
              >
                U1–7
              </button>
              {([1, 2, 3, 4, 5, 6, 7] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  className={`unit-chip ${unitFilter === u ? 'active' : ''}`}
                  onClick={() => setUnitFilter(u)}
                >
                  U{u}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div className="rail-subfilter-btns">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'todo', label: '仅看未完' },
                  { id: 'done', label: '已抄完' },
                  { id: 'mistake', label: '错词' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`text-filter-btn ${statusFilter === f.id ? 'active' : ''}`}
                  onClick={() => setStatusFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="rail-subfilter-btns">
              {(
                [
                  { id: 'all', label: '全' },
                  { id: 'word', label: '词' },
                  { id: 'phrase', label: '短语' },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  className={`text-filter-btn ${kindFilter === k.id ? 'active' : ''}`}
                  onClick={() => setKindFilter(k.id)}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Summary Strip */}
        <div className="table-summary-strip">
          <span>{scopeHeadline}</span>
          <span className="table-summary-metrics">
            共 <strong>{stats.count}</strong> 项 · 已完 <strong>{stats.doneWords}</strong> 项 ·{' '}
            遍数 <strong>{stats.doneCopies}/{stats.totalCopies}</strong> · 剩余约{' '}
            <strong>{stats.remainingMinutes} 分钟</strong>（总计 {stats.totalMinutes} 分钟）
          </span>
        </div>
      </div>

      {/* Adaptive Editorial Ledger Table */}
      <div className="ledger-scroll-wrap">
        {rows.length === 0 ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--ink-tertiary)', fontSize: 14 }}>
            当前筛选条件下暂无词条，可切换「全部」或放宽单元筛选。
          </div>
        ) : (
          <table className={`ledger-table tier-mode-${scope}`}>
            <thead>
              <tr>
                <th className="col-idx">#</th>
                <th className="col-unit">单元</th>
                <th className="col-term">英文词条 / 音标</th>
                <th className="col-meaning">中文释义与拼写要点</th>
                <th className="col-tally">
                  {scope === 20
                    ? '抄写打卡（20 遍 · 点击直跳或点 +5）'
                    : scope === 5
                    ? '抄写打卡（5 遍 · 点击直跳）'
                    : scope === 1
                    ? '抄写打卡（1 遍）'
                    : '自适应档位抄写进度'}
                </th>
                <th className="col-ops">调档</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ entry, tier }, idx) => {
                if (tier === 0) return null;
                const done = Math.min(tier, progressById[entry.id] ?? 0);
                const isDone = done >= tier;
                const isRevealed = !maskEnglish || Boolean(revealedIds[entry.id]);
                const mistakeCnt = mistakesById[entry.id] ?? 0;

                return (
                  <tr
                    key={entry.id}
                    className={`ledger-row ${isDone ? 'is-completed' : ''}`}
                  >
                    <td className="col-idx">
                      <span className="ledger-num">{String(idx + 1).padStart(2, '0')}</span>
                    </td>

                    <td className="col-unit">
                      <div className="ledger-unit-cell">
                        <span className="unit-tag">U{entry.unit}</span>
                        <span className="ledger-page">P.{entry.page}</span>
                        {scope === 'all' && (
                          <span className={`ledger-tier-pill t-${tier}`}>×{tier}</span>
                        )}
                      </div>
                    </td>

                    <td className="col-term">
                      <div className="ledger-term-cell">
                        <div className="ledger-term-top">
                          {isRevealed ? (
                            <span
                              className={`ledger-word ${entry.kind === 'phrase' ? 'is-phrase' : ''}`}
                              onClick={() => maskEnglish && toggleRevealRow(entry.id)}
                            >
                              {renderTableTerm(entry, showSyllables, showTraps)}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="ledger-mask-btn"
                              onClick={() => toggleRevealRow(entry.id)}
                              title="点击核对英文拼写"
                            >
                              <Eye size={13} />
                              <span>点此核对（{entry.term.length} 字符）</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="ledger-icon-btn"
                            onClick={() =>
                              speakEnglish({ id: entry.id, term: entry.term }, accent, {
                                repeat: 2,
                                firstGender: 'female',
                                secondGender: 'male',
                                pauseMs: 520,
                              })
                            }
                            title="课本连读两遍（女声 + 男声）"
                            aria-label={`课本连读 ${entry.term}`}
                          >
                            <Volume2 size={14} strokeWidth={1.7} />
                          </button>

                          <button
                            type="button"
                            className="ledger-icon-btn"
                            onClick={() => onOpenInPaperDesk(entry.id, tier)}
                            title="打开纸笔伴侣大字精抄"
                            aria-label={`在大字模式打开 ${entry.term}`}
                          >
                            <ExternalLink size={13} strokeWidth={1.7} />
                          </button>
                        </div>

                        <div className="ledger-term-sub">
                          {entry.ipa && <span className="ledger-ipa">{entry.ipa}</span>}
                          {entry.isSyllabusCore && <span className="ledger-core-dot">课标重点</span>}
                          {mistakeCnt > 0 && (
                            <span className="ledger-mistake-tag">错 {mistakeCnt}</span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="col-meaning">
                      <div className="ledger-meaning-main">
                        {entry.pos && <span className="pos-tag">{entry.pos}</span>}
                        <span>{entry.meaning}</span>
                      </div>
                      {(entry.trapNote || entry.collocation || entry.grammarNote) && (
                        <div className="ledger-meaning-note">
                          {entry.trapNote && (
                            <span className="ledger-trap-text">{entry.trapNote}</span>
                          )}
                          {!entry.trapNote && entry.collocation && (
                            <span>搭配：{entry.collocation}</span>
                          )}
                          {entry.grammarNote && <span> · {entry.grammarNote}</span>}
                        </div>
                      )}
                    </td>

                    <td className="col-tally">
                      {tier === 20 && (
                        <div className="mini-tally-20-wrap">
                          <div className="mini-grid-20">
                            {Array.from({ length: 20 }, (_, i) => {
                              const n = i + 1;
                              const stamped = n <= done;
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  className={`mini-cell ${stamped ? 'stamped' : ''} ${n > 15 ? 'blind-zone' : ''}`}
                                  onClick={() => handleStamp(entry.id, n, 20)}
                                  title={`标记已抄 ${n}/20 遍`}
                                >
                                  {n}
                                </button>
                              );
                            })}
                          </div>
                          <div className="mini-tally-side">
                            <span className="mini-count-mono">
                              {String(done).padStart(2, '0')}/20
                            </span>
                            <button
                              type="button"
                              className="mini-batch-btn"
                              disabled={isDone}
                              onClick={() => handleBatchAdd(entry.id, 5, 20)}
                              title="一次连盖 5 格"
                            >
                              +5
                            </button>
                          </div>
                        </div>
                      )}

                      {tier === 5 && (
                        <div className="mini-tally-5-wrap">
                          <div className="mini-grid-5">
                            {Array.from({ length: 5 }, (_, i) => {
                              const n = i + 1;
                              const stamped = n <= done;
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  className={`mini-cell-5 ${stamped ? 'stamped' : ''} ${n > 3 ? 'blind-zone' : ''}`}
                                  onClick={() => handleStamp(entry.id, n, 5)}
                                  title={`标记已抄 ${n}/5 遍`}
                                >
                                  0{n}
                                </button>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            className={`mini-batch-btn ${isDone ? 'done' : ''}`}
                            onClick={() =>
                              handleStamp(entry.id, isDone ? 0 : 5, 5)
                            }
                            title={isDone ? '撤销全部 5 遍' : '一键标记写完 5 遍'}
                          >
                            <CheckCheck size={12} />
                            <span>{isDone ? '满' : '全5'}</span>
                          </button>
                        </div>
                      )}

                      {tier === 1 && (
                        <button
                          type="button"
                          className={`mini-single-stamp ${isDone ? 'stamped' : ''}`}
                          onClick={() => handleStamp(entry.id, 1, 1)}
                        >
                          <Check size={13} strokeWidth={2.2} />
                          <span>{isDone ? '已抄 1 遍' : '记 1 遍'}</span>
                        </button>
                      )}
                    </td>

                    <td className="col-ops">
                      <div className="tier-override-group">
                        {([20, 5, 1] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            className={`tier-override-btn ${tier === t ? 'active' : ''}`}
                            onClick={() => onSetWordTier(entry.id, t)}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
