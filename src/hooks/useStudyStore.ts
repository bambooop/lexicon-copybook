import { useCallback, useEffect, useState } from 'react';
import type {
  AccentType,
  AppView,
  CopyTier,
  MultiplierPreset,
  SpeedPreset,
  StudyState,
  ThemeMode,
} from '../types/vocab';

const STORAGE_KEY = 'lexicon_u1_u7_copybook_v1';

const DEFAULT_STATE: StudyState = {
  theme: 'paper', // 风格 A：瑞士纸本印刷风默认
  speedPreset: 'standard',
  multiplierPreset: 'efficient', // 高效精简 8 / 3 / 1 默认
  accent: 'en-GB',
  soundEnabled: true,
  showSyllables: true,
  showTraps: true,
  blindLastFive: true,
  autoSpeakOnAdvance: true,
  progressById: {},
  tierOverrides: {},
  mistakesById: {},
  elapsedSeconds: 0,
  lastRestReminderAt: 0,
  lastView: 'paper',
  lastTier: 20,
  lastSelectedByTier: {},
};

const VALID_VIEWS: AppView[] = ['paper', 'table', 'shadowing', 'dictation', 'print'];
const VALID_TIERS: Array<20 | 5 | 1> = [20, 5, 1];
const VALID_MULTIPLIERS: MultiplierPreset[] = ['efficient', 'sprint', 'express', 'standard'];

function loadInitialState(): StudyState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StudyState>;
    const safeView =
      parsed.lastView && VALID_VIEWS.includes(parsed.lastView)
        ? parsed.lastView
        : DEFAULT_STATE.lastView;
    const safeTier =
      parsed.lastTier && VALID_TIERS.includes(parsed.lastTier)
        ? parsed.lastTier
        : DEFAULT_STATE.lastTier;
    const safeMultiplier =
      parsed.multiplierPreset && VALID_MULTIPLIERS.includes(parsed.multiplierPreset)
        ? parsed.multiplierPreset
        : DEFAULT_STATE.multiplierPreset;

    return {
      ...DEFAULT_STATE,
      ...parsed,
      multiplierPreset: safeMultiplier,
      lastView: safeView,
      lastTier: safeTier,
      progressById: { ...DEFAULT_STATE.progressById, ...(parsed.progressById || {}) },
      tierOverrides: { ...DEFAULT_STATE.tierOverrides, ...(parsed.tierOverrides || {}) },
      mistakesById: { ...DEFAULT_STATE.mistakesById, ...(parsed.mistakesById || {}) },
      lastSelectedByTier: {
        ...DEFAULT_STATE.lastSelectedByTier,
        ...(parsed.lastSelectedByTier || {}),
      },
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function useStudyStore() {
  const [state, setState] = useState<StudyState>(loadInitialState);

  // Sync theme to document root & meta theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        state.theme === 'nocturne' ? '#121311' : state.theme === 'bauhaus' ? '#F8F8F8' : '#F6F3EC'
      );
    }
  }, [state.theme]);

  // Persist to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const setSpeedPreset = useCallback((speedPreset: SpeedPreset) => {
    setState((prev) => ({ ...prev, speedPreset }));
  }, []);

  const setMultiplierPreset = useCallback((multiplierPreset: MultiplierPreset) => {
    setState((prev) => ({ ...prev, multiplierPreset }));
  }, []);

  const setAccent = useCallback((accent: AccentType) => {
    setState((prev) => ({ ...prev, accent }));
  }, []);

  const setLastView = useCallback((lastView: AppView) => {
    setState((prev) => (prev.lastView === lastView ? prev : { ...prev, lastView }));
  }, []);

  const setLastTier = useCallback((lastTier: 20 | 5 | 1) => {
    setState((prev) => (prev.lastTier === lastTier ? prev : { ...prev, lastTier }));
  }, []);

  const setLastSelectedForTier = useCallback((tier: 20 | 5 | 1, id: string | null) => {
    setState((prev) => {
      const current = prev.lastSelectedByTier[tier];
      if (!id) {
        if (current === undefined) return prev;
        const copy = { ...prev.lastSelectedByTier };
        delete copy[tier];
        return { ...prev, lastSelectedByTier: copy };
      }
      if (current === id) return prev;
      return {
        ...prev,
        lastSelectedByTier: {
          ...prev.lastSelectedByTier,
          [tier]: id,
        },
      };
    });
  }, []);

  const toggleSetting = useCallback(
    (key: 'soundEnabled' | 'showSyllables' | 'showTraps' | 'blindLastFive' | 'autoSpeakOnAdvance') => {
      setState((prev) => ({ ...prev, [key]: !prev[key] }));
    },
    []
  );

  const setWordProgress = useCallback((id: string, count: number, maxTier: number) => {
    const clamped = Math.max(0, Math.min(maxTier, count));
    setState((prev) => ({
      ...prev,
      progressById: {
        ...prev.progressById,
        [id]: clamped,
      },
    }));
  }, []);

  const incrementWordProgress = useCallback((id: string, delta: number, maxTier: number) => {
    setState((prev) => {
      const current = prev.progressById[id] ?? 0;
      const next = Math.max(0, Math.min(maxTier, current + delta));
      return {
        ...prev,
        progressById: {
          ...prev.progressById,
          [id]: next,
        },
      };
    });
  }, []);

  const setWordTier = useCallback((id: string, newTier: CopyTier) => {
    setState((prev) => {
      const currentDone = prev.progressById[id] ?? 0;
      const clampedDone = newTier === 0 ? 0 : Math.min(currentDone, newTier);
      return {
        ...prev,
        tierOverrides: {
          ...prev.tierOverrides,
          [id]: newTier,
        },
        progressById: {
          ...prev.progressById,
          [id]: clampedDone,
        },
      };
    });
  }, []);

  const recordMistake = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      mistakesById: {
        ...prev.mistakesById,
        [id]: (prev.mistakesById[id] ?? 0) + 1,
      },
    }));
  }, []);

  const clearMistake = useCallback((id: string) => {
    setState((prev) => {
      const copy = { ...prev.mistakesById };
      delete copy[id];
      return { ...prev, mistakesById: copy };
    });
  }, []);

  const tickSecond = useCallback(() => {
    setState((prev) => ({ ...prev, elapsedSeconds: prev.elapsedSeconds + 1 }));
  }, []);

  const acknowledgeRestReminder = useCallback(() => {
    setState((prev) => ({ ...prev, lastRestReminderAt: prev.elapsedSeconds }));
  }, []);

  const resetProgressOnly = useCallback(() => {
    setState((prev) => ({
      ...prev,
      progressById: {},
      mistakesById: {},
      elapsedSeconds: 0,
      lastRestReminderAt: 0,
      lastSelectedByTier: {},
    }));
  }, []);

  const resetAll = useCallback(() => {
    setState(DEFAULT_STATE);
  }, []);

  const importStateJson = useCallback((jsonStr: string): boolean => {
    try {
      const parsed = JSON.parse(jsonStr) as Partial<StudyState>;
      if (typeof parsed !== 'object' || parsed === null) return false;
      setState((prev) => ({
        ...prev,
        ...parsed,
        progressById: parsed.progressById || {},
        tierOverrides: parsed.tierOverrides || {},
        mistakesById: parsed.mistakesById || {},
        lastSelectedByTier: parsed.lastSelectedByTier || {},
      }));
      return true;
    } catch {
      return false;
    }
  }, []);

  return {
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
    incrementWordProgress,
    setWordTier,
    recordMistake,
    clearMistake,
    tickSecond,
    acknowledgeRestReminder,
    resetProgressOnly,
    resetAll,
    importStateJson,
  };
}
