import { useCallback, useEffect, useMemo, useState } from 'react';
import { Coffee } from 'lucide-react';
import { VOCAB_ENTRIES } from './data/vocabUnits1to7';
import type { AppView, CopyTier } from './types/vocab';
import { computeBudgetSummary, getEffectiveTier } from './utils/budgetEngine';
import { useStudyStore } from './hooks/useStudyStore';
import { useWakeLock } from './hooks/useWakeLock';
import { HeaderBar } from './components/HeaderBar';
import { WordIndexRail, type KindFilter, type StatusFilter } from './components/WordIndexRail';
import { PaperDesk } from './components/PaperDesk';
import { DictationStudio } from './components/DictationStudio';
import { PrintCopybook } from './components/PrintCopybook';
import { ScheduleModal } from './components/ScheduleModal';
import { FilteredPoolModal } from './components/FilteredPoolModal';

const REST_INTERVAL_SEC = 50 * 60; // 每专注 50 分钟提醒护手微休

export function App() {
  const {
    state,
    setTheme,
    setSpeedPreset,
    setAccent,
    toggleSetting,
    setWordProgress,
    setWordTier,
    recordMistake,
    clearMistake,
    tickSecond,
    acknowledgeRestReminder,
    resetProgressOnly,
    resetAll,
    importStateJson,
  } = useStudyStore();

  const [activeView, setActiveView] = useState<AppView>('paper');
  const [activeTier, setActiveTier] = useState<20 | 5 | 1>(20);
  const [unitFilter, setUnitFilter] = useState<number | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [timerRunning, setTimerRunning] = useState(false);
  const [wakeLockWanted, setWakeLockWanted] = useState(true);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [poolOpen, setPoolOpen] = useState(false);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);

  const wakeLock = useWakeLock(wakeLockWanted && activeView === 'paper');

  // 3-hour study timer
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      tickSecond();
    }, 1000);
    return () => window.clearInterval(id);
  }, [tickSecond, timerRunning]);

  const showRestReminder =
    state.elapsedSeconds >= REST_INTERVAL_SEC &&
    state.elapsedSeconds - state.lastRestReminderAt >= REST_INTERVAL_SEC;

  const summary = useMemo(
    () =>
      computeBudgetSummary(
        VOCAB_ENTRIES,
        state.tierOverrides,
        state.progressById,
        state.speedPreset
      ),
    [state.progressById, state.speedPreset, state.tierOverrides]
  );

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return VOCAB_ENTRIES.filter((entry) => {
      const tier = getEffectiveTier(entry, state.tierOverrides);
      if (tier !== activeTier) return false;
      if (unitFilter !== 'all' && entry.unit !== unitFilter) return false;
      if (kindFilter !== 'all' && entry.kind !== kindFilter) return false;

      const done = state.progressById[entry.id] ?? 0;
      if (statusFilter === 'todo' && done >= activeTier) return false;
      if (statusFilter === 'done' && done < activeTier) return false;
      if (statusFilter === 'mistake' && (state.mistakesById[entry.id] ?? 0) === 0) return false;

      if (q) {
        const hay = `${entry.term} ${entry.meaning} u${entry.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeTier,
    kindFilter,
    searchQuery,
    state.mistakesById,
    state.progressById,
    state.tierOverrides,
    statusFilter,
    unitFilter,
  ]);

  const poolEntries = useMemo(
    () => VOCAB_ENTRIES.filter((e) => getEffectiveTier(e, state.tierOverrides) === 0),
    [state.tierOverrides]
  );

  // Keep selectedId synced to visible list
  useEffect(() => {
    if (visibleEntries.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !visibleEntries.some((e) => e.id === selectedId)) {
      const firstUnfinished = visibleEntries.find(
        (e) => (state.progressById[e.id] ?? 0) < activeTier
      );
      setSelectedId((firstUnfinished ?? visibleEntries[0]).id);
    }
  }, [activeTier, selectedId, state.progressById, visibleEntries]);

  const selectedIndex = visibleEntries.findIndex((e) => e.id === selectedId);
  const selectedEntry = selectedIndex >= 0 ? visibleEntries[selectedIndex] : null;

  const handlePrev = useCallback(() => {
    if (selectedIndex > 0) {
      setSelectedId(visibleEntries[selectedIndex - 1].id);
    }
  }, [selectedIndex, visibleEntries]);

  const handleNext = useCallback(() => {
    if (selectedIndex >= 0 && selectedIndex + 1 < visibleEntries.length) {
      setSelectedId(visibleEntries[selectedIndex + 1].id);
    }
  }, [selectedIndex, visibleEntries]);

  const handleChangeEntryTier = useCallback(
    (newTier: CopyTier) => {
      if (!selectedEntry) return;
      setWordTier(selectedEntry.id, newTier);
    },
    [selectedEntry, setWordTier]
  );

  const handleEnsureTimerStarted = useCallback(() => {
    setTimerRunning((running) => (running ? running : true));
  }, []);

  return (
    <div className="app-shell">
      <HeaderBar
        activeView={activeView}
        onChangeView={setActiveView}
        activeTier={activeTier}
        onChangeTier={setActiveTier}
        theme={state.theme}
        onChangeTheme={setTheme}
        summary={summary}
        elapsedSeconds={state.elapsedSeconds}
        timerRunning={timerRunning}
        onToggleTimer={() => setTimerRunning((r) => !r)}
        onOpenSchedule={() => setScheduleOpen(true)}
        onOpenMobileRail={() => setMobileRailOpen(true)}
      />

      {showRestReminder && (
        <div className="rest-banner no-print" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Coffee size={16} strokeWidth={1.8} />
            <span>
              你已连续专注抄写 <strong>50 分钟</strong>！建议停笔 5 分钟活动手腕、喝口水，休息完效率翻倍。
            </span>
          </div>
          <button
            type="button"
            className="micro-toggle active"
            onClick={() => {
              setTimerRunning(false);
              acknowledgeRestReminder();
            }}
          >
            暂停并去休息 5 分钟
          </button>
        </div>
      )}

      {activeView === 'paper' && (
        <main className="workspace-grid">
          <WordIndexRail
            entries={visibleEntries}
            activeTier={activeTier}
            selectedId={selectedId}
            onSelect={setSelectedId}
            progressById={state.progressById}
            mistakesById={state.mistakesById}
            unitFilter={unitFilter}
            onChangeUnitFilter={setUnitFilter}
            kindFilter={kindFilter}
            onChangeKindFilter={setKindFilter}
            statusFilter={statusFilter}
            onChangeStatusFilter={setStatusFilter}
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            filteredPoolCount={poolEntries.length}
            onOpenPoolModal={() => setPoolOpen(true)}
            mobileOpen={mobileRailOpen}
            onCloseMobile={() => setMobileRailOpen(false)}
          />

          <PaperDesk
            entry={selectedEntry}
            tier={activeTier}
            doneCount={selectedEntry ? Math.min(activeTier, state.progressById[selectedEntry.id] ?? 0) : 0}
            mistakeCount={selectedEntry ? state.mistakesById[selectedEntry.id] ?? 0 : 0}
            indexInList={Math.max(0, selectedIndex)}
            totalInList={visibleEntries.length}
            speedPreset={state.speedPreset}
            accent={state.accent}
            soundEnabled={state.soundEnabled}
            showSyllables={state.showSyllables}
            showTraps={state.showTraps}
            blindLastFive={state.blindLastFive}
            autoSpeakOnAdvance={state.autoSpeakOnAdvance}
            wakeLockActive={wakeLock.active}
            wakeLockSupported={wakeLock.supported}
            onToggleWakeLock={() => setWakeLockWanted((w) => !w)}
            onChangeAccent={setAccent}
            onToggleSetting={toggleSetting}
            onSetProgress={(cnt) => {
              if (selectedEntry) {
                setWordProgress(selectedEntry.id, cnt, activeTier);
              }
            }}
            onChangeTier={handleChangeEntryTier}
            onPrev={handlePrev}
            onNext={handleNext}
            onJumpToDictation={() => setActiveView('dictation')}
            onEnsureTimerStarted={handleEnsureTimerStarted}
          />
        </main>
      )}

      {activeView === 'dictation' && (
        <DictationStudio
          entries={VOCAB_ENTRIES}
          tierOverrides={state.tierOverrides}
          progressById={state.progressById}
          mistakesById={state.mistakesById}
          accent={state.accent}
          soundEnabled={state.soundEnabled}
          onRecordMistake={recordMistake}
          onClearMistake={clearMistake}
          onPromoteTo20={(id) => setWordTier(id, 20)}
        />
      )}

      {activeView === 'print' && (
        <PrintCopybook
          entries={VOCAB_ENTRIES}
          tierOverrides={state.tierOverrides}
          progressById={state.progressById}
        />
      )}

      <ScheduleModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        summary={summary}
        state={state}
        onChangeSpeed={setSpeedPreset}
        onResetProgress={resetProgressOnly}
        onResetAll={resetAll}
        onImportJson={importStateJson}
      />

      <FilteredPoolModal
        open={poolOpen}
        onClose={() => setPoolOpen(false)}
        poolEntries={poolEntries}
        onRestoreEntry={(id, t) => setWordTier(id, t)}
      />
    </div>
  );
}

export default App;
