import { ArchiveRestore, Search, X } from 'lucide-react';
import type { EntryKind, VocabEntry } from '../types/vocab';

export type StatusFilter = 'all' | 'todo' | 'done' | 'mistake';
export type KindFilter = 'all' | EntryKind;

interface WordIndexRailProps {
  entries: VocabEntry[];
  targetCopies: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  progressById: Record<string, number>;
  mistakesById: Record<string, number>;
  unitFilter: number | 'all';
  onChangeUnitFilter: (u: number | 'all') => void;
  kindFilter: KindFilter;
  onChangeKindFilter: (k: KindFilter) => void;
  statusFilter: StatusFilter;
  onChangeStatusFilter: (s: StatusFilter) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  filteredPoolCount: number;
  onOpenPoolModal: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function WordIndexRail({
  entries,
  targetCopies,
  selectedId,
  onSelect,
  progressById,
  mistakesById,
  unitFilter,
  onChangeUnitFilter,
  kindFilter,
  onChangeKindFilter,
  statusFilter,
  onChangeStatusFilter,
  searchQuery,
  onChangeSearchQuery,
  filteredPoolCount,
  onOpenPoolModal,
  mobileOpen,
  onCloseMobile,
}: WordIndexRailProps) {
  const handleSelectItem = (id: string) => {
    onSelect(id);
    if (mobileOpen) onCloseMobile();
  };

  return (
    <aside className={`index-rail no-print ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="rail-controls">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="rail-search-wrap" style={{ flex: 1 }}>
            <Search size={14} className="rail-search-icon" strokeWidth={1.6} />
            <input
              type="text"
              className="rail-search"
              placeholder="检索单词、短语或中文释义..."
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
            />
          </div>
          {mobileOpen && (
            <button
              type="button"
              className="micro-toggle"
              onClick={onCloseMobile}
              aria-label="关闭目录"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="rail-filter-row" role="group" aria-label="按单元筛选">
          <button
            type="button"
            className={`unit-chip ${unitFilter === 'all' ? 'active' : ''}`}
            onClick={() => onChangeUnitFilter('all')}
          >
            U1–7
          </button>
          {([1, 2, 3, 4, 5, 6, 7] as const).map((u) => (
            <button
              key={u}
              type="button"
              className={`unit-chip ${unitFilter === u ? 'active' : ''}`}
              onClick={() => onChangeUnitFilter(u)}
            >
              U{u}
            </button>
          ))}
        </div>

        <div className="rail-subfilter">
          <div className="rail-subfilter-btns">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'todo', label: '待抄' },
                { id: 'done', label: '已抄' },
                { id: 'mistake', label: '错词' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`text-filter-btn ${statusFilter === f.id ? 'active' : ''}`}
                onClick={() => onChangeStatusFilter(f.id)}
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
                onClick={() => onChangeKindFilter(k.id)}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rail-list">
        {entries.length === 0 ? (
          <div style={{ padding: '28px 18px', textAlign: 'center', color: 'var(--ink-tertiary)', fontSize: 13 }}>
            当前筛选条件下暂无词条
          </div>
        ) : (
          entries.map((entry) => {
            const done = Math.min(targetCopies, progressById[entry.id] ?? 0);
            const isCompleted = done >= targetCopies;
            const isSelected = entry.id === selectedId;
            const hasMistake = (mistakesById[entry.id] ?? 0) > 0;
            const pad = targetCopies >= 10 ? 2 : 1;

            return (
              <button
                key={entry.id}
                type="button"
                className={`rail-item ${isSelected ? 'active' : ''} ${isCompleted ? 'completed' : ''}`}
                onClick={() => handleSelectItem(entry.id)}
              >
                <div className="rail-item-left">
                  <span className="unit-tag">U{entry.unit}</span>
                  <div className="rail-term-block">
                    <span className="rail-term">
                      {entry.term}
                      {hasMistake ? ' · 错' : ''}
                    </span>
                    <span className="rail-meaning-preview">{entry.meaning}</span>
                  </div>
                </div>
                <span className="rail-progress">
                  {String(done).padStart(pad, '0')}/{String(targetCopies).padStart(pad, '0')}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="rail-footer">
        <span>本列共 {entries.length} 项</span>
        <button type="button" className="rail-pool-btn" onClick={onOpenPoolModal}>
          <ArchiveRestore size={13} strokeWidth={1.6} />
          <span>过滤池 ({filteredPoolCount})</span>
        </button>
      </div>
    </aside>
  );
}
