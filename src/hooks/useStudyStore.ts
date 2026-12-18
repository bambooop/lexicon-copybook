import { useCallback, useEffect, useState } from 'react';
import type { AccentType, CopyTier, SpeedPreset, StudyState, ThemeMode } from '../types/vocab';

const STORAGE_KEY = 'lexicon_u1_u7_copybook_v1';

const DEFAULT_STATE: StudyState = {
  theme: 'paper', // 风格 A：瑞士纸本印刷风默认
  speedPreset: 'standard',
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
};

function loadInitialState(): StudyState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StudyState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      progressById: { ...DEFAULT_STATE.progressById, ...(parsed.progressById || {}) },
      tierOverrides: { ...DEFAULT_STATE.tierOverrides, ...(parsed.tierOverrides || {}) },
      mistakesById: { ...DEFAULT_STATE.mistakesById, ...(parsed.mistakesById || {}) },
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

  const setAccent = useCallback((accent: AccentType) => {
    setState((prev) => ({ ...prev, accent }));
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
    setAccent,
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
