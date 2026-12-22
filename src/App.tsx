import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coffee } from 'lucide-react';
import { VOCAB_ENTRIES } from './data/vocabUnits1to7';
import type { AppView, CopyTier } from './types/vocab';
import { computeBudgetSummary, getEffectiveTier, getTargetCopies } from './utils/budgetEngine';
import { useStudyStore } from './hooks/useStudyStore';
import { useWakeLock } from './hooks/useWakeLock';
import { HeaderBar } from './components/HeaderBar';
import { WordIndexRail, type KindFilter, type StatusFilter } from './components/WordIndexRail';
import { PaperDesk } from './components/PaperDesk';
import { CopyTableView } from './components/CopyTableView';
import { ShadowingStudio } from './components/ShadowingStudio';
import { DictationStudio } from './components/DictationStudio';
import { PrintCopybook } from './components/PrintCopybook';
import { ScheduleModal } from './components/ScheduleModal';
import { FilteredPoolModal } from './components/FilteredPoolModal';
import { ResetConfirmModal, type ResetScope } from './components/ResetConfirmModal';
import { SleepAudioModal } from './components/SleepAudioModal';

const REST_INTERVAL_SEC = 50 * 60; // 每专注 50 分钟提醒护手微休

export function App() {
  const {
    state,
    setTheme,
    setSpeedPreset,
    setMultiplierPreset,
    setAccent,
    setLastView,
    setLastTier,
    setLastSelectedForTier,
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

  // 断点记忆：URL 参数优先，否则恢复上次离开时的页面、档位和当前词，绝不中途跳回首页
  const [activeView, setActiveViewState] = useState<AppView>(() => {
    if (typeof window === 'undefined') return state.lastView;
    const v = new URLSearchParams(window.location.search).get('view');
    if (v === 'table' || v === 'shadowing' || v === 'dictation' || v === 'print' || v === 'paper') {
      return v;
    }
    return state.lastView;
  });
  const [activeTier, setActiveTierState] = useState<20 | 5 | 1>(() => state.lastTier);
  const [unitFilter, setUnitFilter] = useState<number | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedIdState] = useState<string | null>(
    () => state.lastSelectedByTier[state.lastTier] ?? null
  );
  const lastKnownIndexRef = useRef<number>(0);

  const setActiveView = useCallback(
    (v: AppView) => {
      setActiveViewState(v);
      setLastView(v);
    },
    [setLastView]
  );

  const setActiveTier = useCallback(
    (t: 20 | 5 | 1) => {
      setActiveTierState(t);
      setLastTier(t);
      const savedId = state.lastSelectedByTier[t] ?? null;
      setSelectedIdState(savedId);
    },
    [setLastTier, state.lastSelectedByTier]
  );

  const setSelectedId = useCallback(
    (id: string | null) => {
      setSelectedIdState(id);
      setLastSelectedForTier(activeTier, id);
    },
    [activeTier, setLastSelectedForTier]
  );

  const [timerRunning, setTimerRunning] = useState(false);
  const [wakeLockWanted, setWakeLockWanted] = useState(true);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [sleepAudioOpen, setSleepAudioOpen] = useState(false);
  const [poolOpen, setPoolOpen] = useState(false);
  const [resetModalState, setResetModalState] = useState<{ open: boolean; scope: ResetScope }>({
    open: false,
    scope: 'progress',
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);

  const wakeLock = useWakeLock(
    wakeLockWanted && (activeView === 'paper' || activeView === 'shadowing')
  );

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
        state.speedPreset,
        state.multiplierPreset
      ),
    [state.multiplierPreset, state.progressById, state.speedPreset, state.tierOverrides]
  );

  const activeTargetCopies = getTargetCopies(activeTier, state.multiplierPreset);

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return VOCAB_ENTRIES.filter((entry) => {
      const tier = getEffectiveTier(entry, state.tierOverrides);
      if (tier !== activeTier) return false;
      if (unitFilter !== 'all' && entry.unit !== unitFilter) return false;
      if (kindFilter !== 'all' && entry.kind !== kindFilter) return false;

      const done = state.progressById[entry.id] ?? 0;
      if (statusFilter === 'todo' && done >= activeTargetCopies) return false;
      if (statusFilter === 'done' && done < activeTargetCopies) return false;
      if (statusFilter === 'mistake' && (state.mistakesById[entry.id] ?? 0) === 0) return false;

      if (q) {
        const hay = `${entry.term} ${entry.meaning} u${entry.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeTargetCopies,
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

  // Keep selectedId synced to visible list without ever jumping back to word #1 unexpectedly
  useEffect(() => {
    if (visibleEntries.length === 0) {
      if (selectedId !== null) setSelectedIdState(null);
      return;
    }
    const existingIdx = selectedId ? visibleEntries.findIndex((e) => e.id === selectedId) : -1;
    if (existingIdx >= 0) {
      lastKnownIndexRef.current = existingIdx;
      return;
    }

    // 优先恢复该档位保存的断点词；若是「待抄」筛掉刚抄完的词，平滑落位到紧接着的下一词
    const savedId = state.lastSelectedByTier[activeTier];
    const savedEntry = savedId ? visibleEntries.find((e) => e.id === savedId) : undefined;
    if (savedEntry) {
      setSelectedIdState(savedEntry.id);
      return;
    }

    if (selectedId && lastKnownIndexRef.current > 0) {
      const clampedIdx = Math.min(lastKnownIndexRef.current, visibleEntries.length - 1);
      setSelectedId(visibleEntries[clampedIdx].id);
      return;
    }

    const firstUnfinished = visibleEntries.find(
      (e) => (state.progressById[e.id] ?? 0) < activeTargetCopies
    );
    setSelectedId((firstUnfinished ?? visibleEntries[0]).id);
  }, [activeTargetCopies, activeTier, selectedId, setSelectedId, state.lastSelectedByTier, state.progressById, visibleEntries]);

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

  const handleConfirmReset = useCallback(
    (scope: ResetScope) => {
      setTimerRunning(false);
      if (scope === 'all') {
        resetAll();
        setToastMsg('已彻底恢复出厂默认分级、进度与设置');
      } else {
        resetProgressOnly();
        setToastMsg('已清零全部抄写遍数、错词本与 3 小时倒计时');
      }
      setUnitFilter('all');
      setStatusFilter('all');
      setKindFilter('all');
      setSearchQuery('');
    },
    [resetAll, resetProgressOnly]
  );

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  return (
    <div className="app-shell">
      <HeaderBar
        activeView={activeView}
        onChangeView={setActiveView}
        activeTier={activeTier}
        onChangeTier={setActiveTier}
        multiplierPreset={state.multiplierPreset}
        theme={state.theme}
        onChangeTheme={setTheme}
        summary={summary}
        elapsedSeconds={state.elapsedSeconds}
        timerRunning={timerRunning}
        onToggleTimer={() => setTimerRunning((r) => !r)}
        onOpenSchedule={() => setScheduleOpen(true)}
        onOpenSleepAudio={() => setSleepAudioOpen(true)}
        onOpenReset={() => setResetModalState({ open: true, scope: 'progress' })}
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
            targetCopies={activeTargetCopies}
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
            nextEntry={
              selectedIndex >= 0 && selectedIndex + 1 < visibleEntries.length
                ? visibleEntries[selectedIndex + 1]
                : null
            }
            tier={activeTier}
            multiplierPreset={state.multiplierPreset}
            doneCount={
              selectedEntry ? Math.min(activeTargetCopies, state.progressById[selectedEntry.id] ?? 0) : 0
            }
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
                setWordProgress(selectedEntry.id, cnt, activeTargetCopies);
              }
            }}
            onChangeTier={handleChangeEntryTier}
            onPrev={handlePrev}
            onNext={handleNext}
            onJumpToShadowing={() => setActiveView('shadowing')}
            onJumpToDictation={() => setActiveView('dictation')}
            onEnsureTimerStarted={handleEnsureTimerStarted}
          />
        </main>
      )}

      {activeView === 'shadowing' && (
        <ShadowingStudio
          entries={VOCAB_ENTRIES}
          multiplierPreset={state.multiplierPreset}
          tierOverrides={state.tierOverrides}
          progressById={state.progressById}
          mistakesById={state.mistakesById}
          accent={state.accent}
          soundEnabled={state.soundEnabled}
          showSyllables={state.showSyllables}
          showTraps={state.showTraps}
          wakeLockActive={wakeLock.active}
          wakeLockSupported={wakeLock.supported}
          onToggleWakeLock={() => setWakeLockWanted((w) => !w)}
          onChangeAccent={setAccent}
          onToggleSetting={toggleSetting}
        />
      )}

      {activeView === 'table' && (
        <CopyTableView
          entries={VOCAB_ENTRIES}
          activeTier={activeTier}
          onChangeActiveTier={setActiveTier}
          multiplierPreset={state.multiplierPreset}
          tierOverrides={state.tierOverrides}
          progressById={state.progressById}
          mistakesById={state.mistakesById}
          speedPreset={state.speedPreset}
          accent={state.accent}
          soundEnabled={state.soundEnabled}
          showSyllables={state.showSyllables}
          showTraps={state.showTraps}
          onToggleSetting={toggleSetting}
          onSetWordProgress={setWordProgress}
          onSetWordTier={setWordTier}
          onOpenInPaperDesk={(id, tier) => {
            setActiveTier(tier);
            setUnitFilter('all');
            setKindFilter('all');
            setStatusFilter('all');
            setSearchQuery('');
            setSelectedId(id);
            setActiveView('paper');
          }}
          onJumpToPrint={() => setActiveView('print')}
          onEnsureTimerStarted={handleEnsureTimerStarted}
        />
      )}

      {activeView === 'dictation' && (
        <DictationStudio
          entries={VOCAB_ENTRIES}
          multiplierPreset={state.multiplierPreset}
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
          multiplierPreset={state.multiplierPreset}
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
        onChangeMultiplier={(preset) => {
          setMultiplierPreset(preset);
          setToastMsg(
            preset === 'efficient'
              ? '已切至「高效精简 8/3/1」（已抄进度完整保留）'
              : preset === 'sprint'
              ? '已切至「考前冲刺 6/2/1」（已抄进度完整保留）'
              : preset === 'express'
              ? '已切至「半小时速通 3/1/1」（已抄进度完整保留）'
              : '已切至「经典深度 20/5/1」（已抄进度完整保留）'
          );
        }}
        onRequestReset={(scope) => setResetModalState({ open: true, scope })}
        onImportJson={importStateJson}
      />

      <ResetConfirmModal
        open={resetModalState.open}
        initialScope={resetModalState.scope}
        summary={summary}
        elapsedSeconds={state.elapsedSeconds}
        mistakeCount={Object.keys(state.mistakesById).length}
        onClose={() => setResetModalState((prev) => ({ ...prev, open: false }))}
        onConfirmReset={handleConfirmReset}
      />

      <SleepAudioModal
        open={sleepAudioOpen}
        onClose={() => setSleepAudioOpen(false)}
      />

      <FilteredPoolModal
        open={poolOpen}
        onClose={() => setPoolOpen(false)}
        multiplierPreset={state.multiplierPreset}
        poolEntries={poolEntries}
        onRestoreEntry={(id, t) => setWordTier(id, t)}
      />

      {toastMsg && (
        <div className="editorial-toast no-print" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
