import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  ListMusic,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import type { AccentType, CopyTier, MultiplierPreset, VocabEntry } from '../types/vocab';
import { getEffectiveTier, getTargetCopies, MULTIPLIER_PRESETS } from '../utils/budgetEngine';
import {
  playTactileTick,
  playVoiceClipAsync,
  preloadEnglish,
  speakEnglish,
  stopCurrentSpeech,
} from '../utils/speechAndSound';

type ShadowScope = 'completed' | 'tier20' | 'tier5' | 'tier1' | 'mistakes' | 'all';
type RhythmMode = 'textbook' | 'echo' | 'listen';
type PhaseState = 'idle' | 'female' | 'pauseBetween' | 'male' | 'shadowGap';

interface ShadowingStudioProps {
  entries: VocabEntry[];
  multiplierPreset: MultiplierPreset;
  tierOverrides: Record<string, CopyTier>;
  progressById: Record<string, number>;
  mistakesById: Record<string, number>;
  accent: AccentType;
  soundEnabled: boolean;
  showSyllables: boolean;
  showTraps: boolean;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  onToggleWakeLock: () => void;
  onChangeAccent: (a: AccentType) => void;
  onToggleSetting: (key: 'showSyllables' | 'showTraps') => void;
}

function renderShadowTerm(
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
      <span key={idx} className="trap-char">
        {ch}
      </span>
    ) : (
      <span key={idx}>{ch}</span>
    );
  });
}

export function ShadowingStudio({
  entries,
  multiplierPreset,
  tierOverrides,
  progressById,
  mistakesById,
  accent,
  soundEnabled,
  showSyllables,
  showTraps,
  wakeLockActive,
  wakeLockSupported,
  onToggleWakeLock,
  onChangeAccent,
  onToggleSetting,
}: ShadowingStudioProps) {
  const presetCounts = MULTIPLIER_PRESETS[multiplierPreset].counts;
  const completedCount = useMemo(
    () =>
      entries.filter((e) => {
        const t = getEffectiveTier(e, tierOverrides);
        const target = getTargetCopies(t, multiplierPreset);
        return target > 0 && (progressById[e.id] ?? 0) >= target;
      }).length,
    [entries, multiplierPreset, progressById, tierOverrides]
  );

  const [scope, setScope] = useState<ShadowScope>(() =>
    completedCount > 0 ? 'completed' : 'tier20'
  );
  const [unitFilter, setUnitFilter] = useState<number | 'all'>('all');
  const [rhythm, setRhythm] = useState<RhythmMode>('textbook');
  const [gapSec, setGapSec] = useState<number>(2.2);
  const [slowMode, setSlowMode] = useState(false);
  const [loopList, setLoopList] = useState(true);
  const [maskEnglish, setMaskEnglish] = useState(false);
  const [mobileListOpen, setMobileListOpen] = useState(false);

  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [phase, setPhase] = useState<PhaseState>('idle');
  const [gapProgress, setGapProgress] = useState(0);

  // 可选本地麦克风跟读对比录音
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const compareAudioRef = useRef<HTMLAudioElement | null>(null);

  const runTokenRef = useRef(0);

  const playlist = useMemo(() => {
    const active = entries.filter((e) => getEffectiveTier(e, tierOverrides) !== 0);
    return active.filter((e) => {
      if (unitFilter !== 'all' && e.unit !== unitFilter) return false;
      const t = getEffectiveTier(e, tierOverrides);
      if (scope === 'completed') {
        const target = getTargetCopies(t, multiplierPreset);
        return target > 0 && (progressById[e.id] ?? 0) >= target;
      }
      if (scope === 'tier20') return t === 20;
      if (scope === 'tier5') return t === 5;
      if (scope === 'tier1') return t === 1;
      if (scope === 'mistakes') return (mistakesById[e.id] ?? 0) > 0;
      return true;
    });
  }, [entries, mistakesById, multiplierPreset, progressById, scope, tierOverrides, unitFilter]);

  const current = playlist[cursor] ?? null;

  // Keep cursor in bounds when filter changes
  useEffect(() => {
    setCursor(0);
    setIsPlaying(false);
    setPhase('idle');
    setGapProgress(0);
    stopCurrentSpeech();
  }, [scope, unitFilter]);

  // Clear local recording when changing words
  useEffect(() => {
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    setMicError(null);
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Preload current + next 2 entries (both female & male neural voices!)
  useEffect(() => {
    for (let offset = 0; offset <= 2; offset++) {
      const item = playlist[cursor + offset];
      if (item) {
        preloadEnglish({ id: item.id, term: item.term }, accent, true);
      }
    }
  }, [accent, cursor, playlist]);

  // Stop speech cleanly on unmount
  useEffect(() => {
    return () => {
      runTokenRef.current += 1;
      stopCurrentSpeech();
      if (compareAudioRef.current) {
        compareAudioRef.current.pause();
      }
    };
  }, []);

  const stopPlayback = useCallback(() => {
    runTokenRef.current += 1;
    setIsPlaying(false);
    setPhase('idle');
    setGapProgress(0);
    stopCurrentSpeech();
  }, []);

  const runWaitWithProgress = useCallback(
    (durationMs: number, token: number, showBar: boolean): Promise<boolean> => {
      return new Promise((resolve) => {
        if (token !== runTokenRef.current) {
          resolve(false);
          return;
        }
        const start = performance.now();
        const tick = () => {
          if (token !== runTokenRef.current) {
            resolve(false);
            return;
          }
          const elapsed = performance.now() - start;
          if (showBar) {
            setGapProgress(Math.min(100, (elapsed / durationMs) * 100));
          }
          if (elapsed >= durationMs) {
            if (showBar) setGapProgress(100);
            resolve(true);
            return;
          }
          window.requestAnimationFrame(tick);
        };
        window.requestAnimationFrame(tick);
      });
    },
    []
  );

  // 核心：官方英语课本连读带读主循环
  // 女声①领读 -> (短停/留白) -> 男声②异调二读 -> 跟读留白 -> 自动推进下一词！
  useEffect(() => {
    if (!isPlaying || !current) return;

    const token = ++runTokenRef.current;
    const rate = slowMode ? 0.84 : 1.0;
    // 短语适当增加一点跟读留白时间，保证学生读得完
    const phraseExtraMs = current.kind === 'phrase' ? 750 : 0;
    const shadowGapMs = Math.round(gapSec * 1000) + phraseExtraMs;

    void (async () => {
      // 第 1 遍：清亮女声标准领读
      setPhase('female');
      setGapProgress(0);
      const r1 = await playVoiceClipAsync(
        { id: current.id, term: current.term },
        accent,
        'female',
        rate,
        1
      );
      if (r1 !== 'ended' || token !== runTokenRef.current) {
        if (r1 === 'blocked' && token === runTokenRef.current) {
          setIsPlaying(false);
          setPhase('idle');
        }
        return;
      }

      if (rhythm === 'echo') {
        // 逐遍跟读：女声读完先留一次跟读窗口
        setPhase('shadowGap');
        const alive = await runWaitWithProgress(shadowGapMs, token, true);
        if (!alive) return;
      } else {
        // 标准课本连读：女声与男声之间自然气口停顿 520ms
        setPhase('pauseBetween');
        const alive = await runWaitWithProgress(520, token, false);
        if (!alive) return;
      }

      // 第 2 遍：沉稳男声不同音调定型读
      setPhase('male');
      setGapProgress(0);
      const r2 = await playVoiceClipAsync(
        { id: current.id, term: current.term },
        accent,
        'male',
        rate,
        2
      );
      if (r2 !== 'ended' || token !== runTokenRef.current) return;

      // 跟读留白（或纯听磨耳短停顿）
      if (rhythm === 'listen') {
        setPhase('pauseBetween');
        const alive = await runWaitWithProgress(820, token, false);
        if (!alive) return;
      } else {
        setPhase('shadowGap');
        const alive = await runWaitWithProgress(shadowGapMs, token, true);
        if (!alive) return;
      }

      if (token !== runTokenRef.current) return;

      // 自动丝滑推进到下一词
      if (cursor + 1 < playlist.length) {
        setCursor((c) => c + 1);
      } else if (loopList && playlist.length > 0) {
        playTactileTick('complete', soundEnabled);
        setCursor(0);
      } else {
        playTactileTick('complete', soundEnabled);
        setIsPlaying(false);
        setPhase('idle');
        setGapProgress(0);
      }
    })();

    return () => {
      runTokenRef.current += 1;
      stopCurrentSpeech();
    };
  }, [
    accent,
    current,
    cursor,
    gapSec,
    isPlaying,
    loopList,
    playlist.length,
    rhythm,
    runWaitWithProgress,
    slowMode,
    soundEnabled,
  ]);

  // Keyboard shortcuts: Space toggle play/pause, Left/Right switch word
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (isPlaying) stopPlayback();
        else if (current) setIsPlaying(true);
      } else if (e.key === 'ArrowRight' && cursor + 1 < playlist.length) {
        e.preventDefault();
        setCursor((c) => c + 1);
      } else if (e.key === 'ArrowLeft' && cursor > 0) {
        e.preventDefault();
        setCursor((c) => c - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, cursor, isPlaying, playlist.length, stopPlayback]);

  // 本地麦克风录音自检
  const handleToggleRecord = async () => {
    setMicError(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    stopPlayback();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError('当前浏览器不支持麦克风录音，可直接大声跟读。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      recChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(recChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setIsRecording(true);
    } catch {
      setMicError('未获得麦克风权限，你仍可正常使用课本连读跟读。');
    }
  };

  const handleComparePlayback = async () => {
    if (!current || !recordedUrl) return;
    stopPlayback();
    // 先播一遍官方女声，再立刻回放你的录音对比
    await playVoiceClipAsync({ id: current.id, term: current.term }, accent, 'female', 1.0, 1);
    await new Promise((r) => window.setTimeout(r, 420));
    const mine = new Audio(recordedUrl);
    compareAudioRef.current = mine;
    mine.play().catch(() => {});
  };

  const voiceLabel =
    accent === 'en-GB'
      ? '英音双声带（女声 Sonia + 男声 Ryan）'
      : '美音双声带（女声 Jenny + 男声 Andrew）';

  return (
    <main className="workspace-grid shadow-workspace" aria-label="课本标准连读跟读台">
      {/* Left Playlist Rail */}
      <aside className={`index-rail no-print ${mobileListOpen ? 'mobile-open' : ''}`}>
        <div className="rail-controls">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>跟读播放列表</span>
            {mobileListOpen && (
              <button
                type="button"
                className="micro-toggle"
                onClick={() => setMobileListOpen(false)}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="rail-filter-row">
            {(
              [
                { id: 'completed', label: `刚抄完 (${completedCount})` },
                { id: 'tier20', label: `×${presetCounts[20]} 攻坚` },
                { id: 'tier5', label: `×${presetCounts[5]} 核心` },
                { id: 'tier1', label: `×${presetCounts[1]} 过眼` },
                { id: 'mistakes', label: `错词 (${Object.keys(mistakesById).length})` },
                { id: 'all', label: '全词表' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`unit-chip ${scope === item.id ? 'active' : ''}`}
                onClick={() => setScope(item.id)}
              >
                {item.label}
              </button>
            ))}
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

        <div className="rail-list">
          {playlist.length === 0 ? (
            <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--ink-tertiary)', fontSize: 13 }}>
              {scope === 'completed'
                ? '还没有已抄完的词条，可先点上方「×20 攻坚」开始跟读。'
                : '当前筛选下暂无词条。'}
            </div>
          ) : (
            playlist.map((item, idx) => {
              const isCurrent = idx === cursor;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`rail-item ${isCurrent ? 'active' : ''}`}
                  onClick={() => {
                    setCursor(idx);
                    setIsPlaying(true);
                    if (mobileListOpen) setMobileListOpen(false);
                  }}
                >
                  <div className="rail-item-left">
                    <span className="unit-tag">U{item.unit}</span>
                    <div className="rail-term-block">
                      <span className="rail-term">{item.term}</span>
                      <span className="rail-meaning-preview">{item.meaning}</span>
                    </div>
                  </div>
                  <span className="rail-progress">
                    {isCurrent && isPlaying ? '播放中' : String(idx + 1).padStart(2, '0')}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="rail-footer">
          <span>共 {playlist.length} 项待跟读</span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>点任意词即从此连播</span>
        </div>
      </aside>

      {/* Main Official Textbook Shadowing Stage */}
      <section className="paper-desk">
        <div className="plate-meta-bar">
          <div className="plate-meta-left">
            <button
              type="button"
              className="micro-toggle mobile-index-trigger"
              onClick={() => setMobileListOpen(true)}
            >
              <ListMusic size={14} />
              <span>歌单 ({playlist.length})</span>
            </button>
            {current && (
              <>
                <span>
                  TRACK {String(cursor + 1).padStart(2, '0')}/{String(playlist.length).padStart(2, '0')}
                </span>
                <span>·</span>
                <span>UNIT 0{current.unit}</span>
                <span>·</span>
                <span>P.{current.page}</span>
              </>
            )}
          </div>

          <div className="plate-meta-actions">
            {wakeLockSupported && (
              <button
                type="button"
                className={`micro-toggle ${wakeLockActive ? 'active' : ''}`}
                onClick={onToggleWakeLock}
              >
                <Sun size={13} />
                <span>{wakeLockActive ? '常亮中' : '防息屏'}</span>
              </button>
            )}

            <button
              type="button"
              className="micro-toggle"
              onClick={() => onChangeAccent(accent === 'en-GB' ? 'en-US' : 'en-GB')}
            >
              {accent === 'en-GB' ? '英音双声' : '美音双声'}
            </button>

            <button
              type="button"
              className={`micro-toggle ${slowMode ? 'active' : ''}`}
              onClick={() => setSlowMode((s) => !s)}
            >
              {slowMode ? '0.84× 慢速' : '1.0× 标准'}
            </button>

            <button
              type="button"
              className={`micro-toggle ${loopList ? 'active' : ''}`}
              onClick={() => setLoopList((v) => !v)}
            >
              <Repeat size={12} />
              <span>循环</span>
            </button>

            <button
              type="button"
              className={`micro-toggle ${maskEnglish ? 'active' : ''}`}
              onClick={() => setMaskEnglish((v) => !v)}
            >
              {maskEnglish ? <Eye size={12} /> : <EyeOff size={12} />}
              <span>{maskEnglish ? '显示英文' : '盲听跟读'}</span>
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
          </div>
        </div>

        {/* Textbook Rhythm Config Bar */}
        <div className="shadow-config-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="shadow-cfg-label">带读节奏</span>
            <div className="tier-override-group">
              {(
                [
                  { id: 'textbook', label: '课本连读（女→男→跟读）' },
                  { id: 'echo', label: '逐遍跟读（女→读→男→读）' },
                  { id: 'listen', label: '纯听磨耳（女→男连播）' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`tier-override-btn table-scope-btn ${rhythm === m.id ? 'active' : ''}`}
                  onClick={() => setRhythm(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {rhythm !== 'listen' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="shadow-cfg-label">跟读留白</span>
              <div className="tier-override-group">
                {[
                  { val: 1.5, label: '1.5s 紧凑' },
                  { val: 2.2, label: '2.2s 标准' },
                  { val: 3.5, label: '3.5s 从容' },
                ].map((g) => (
                  <button
                    key={g.val}
                    type="button"
                    className={`tier-override-btn ${gapSec === g.val ? 'active' : ''}`}
                    onClick={() => setGapSec(g.val)}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {!current ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, textAlign: 'center' }}>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, marginBottom: 8 }}>
                暂无可跟读词条
              </div>
              <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)', marginBottom: 16 }}>
                可先切换到「×20 攻坚」或「全词表」立即开始课本连读跟读。
              </p>
              <button
                type="button"
                className="btn-solid"
                onClick={() => setScope('tier20')}
              >
                跟读 ×20 攻坚 28 词
              </button>
            </div>
          </div>
        ) : (
          <div className="plate-body">
            {/* 3-Step Official Textbook Audio Phase Strip */}
            <div className="shadow-phase-grid">
              <div className={`shadow-phase-card ${phase === 'female' ? 'active' : ''}`}>
                <span className="shadow-phase-num">01</span>
                <div>
                  <div className="shadow-phase-title">女声标准领读</div>
                  <div className="shadow-phase-sub">清亮上扬 · 辨认音节重音</div>
                </div>
              </div>

              <div className={`shadow-phase-card ${phase === 'male' ? 'active male' : ''}`}>
                <span className="shadow-phase-num">02</span>
                <div>
                  <div className="shadow-phase-title">男声异调二读</div>
                  <div className="shadow-phase-sub">沉稳微降 · 强化语调定型</div>
                </div>
              </div>

              <div className={`shadow-phase-card ${phase === 'shadowGap' ? 'active gap' : ''}`}>
                <span className="shadow-phase-num">03</span>
                <div style={{ flex: 1 }}>
                  <div className="shadow-phase-title">
                    {phase === 'shadowGap' ? '请大声跟读…' : rhythm === 'listen' ? '自动下一词' : '跟读留白窗口'}
                  </div>
                  <div className="shadow-gap-track">
                    <div
                      className="shadow-gap-fill"
                      style={{ width: `${phase === 'shadowGap' ? gapProgress : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Active Word Display */}
            <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--ink-tertiary)' }}>
              {voiceLabel}
            </div>

            <div className="word-display-wrap">
              {maskEnglish ? (
                <div className="word-blind-box">
                  <div style={{ fontSize: 15, color: 'var(--accent-primary)', fontWeight: 500 }}>
                    盲听跟读中 — 专注听女声与男声的读音和重音，大声复述
                  </div>
                  <button
                    type="button"
                    className="peek-btn"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => setMaskEnglish(false)}
                  >
                    <Eye size={13} />
                    <span>显示拼写核对</span>
                  </button>
                </div>
              ) : (
                <div className={`word-display ${current.kind === 'phrase' ? 'is-phrase' : ''}`}>
                  {renderShadowTerm(current, showSyllables, showTraps)}
                </div>
              )}
            </div>

            <div className="phonetic-row">
              {current.ipa && <span className="ipa-text">{current.ipa}</span>}
              <button
                type="button"
                className="micro-toggle"
                onClick={() => {
                  stopPlayback();
                  speakEnglish({ id: current.id, term: current.term }, accent, {
                    repeat: 1,
                    firstGender: 'female',
                    rate: slowMode ? 0.84 : 1.0,
                  });
                }}
              >
                <Volume2 size={13} />
                <span>单听女声</span>
              </button>
              <button
                type="button"
                className="micro-toggle"
                onClick={() => {
                  stopPlayback();
                  speakEnglish({ id: current.id, term: current.term }, accent, {
                    repeat: 1,
                    firstGender: 'male',
                    rate: slowMode ? 0.84 : 1.0,
                  });
                }}
              >
                <Volume2 size={13} />
                <span>单听男声</span>
              </button>
            </div>

            <div className="meaning-block">
              <div className="meaning-main">
                {current.pos && <span className="pos-tag">{current.pos}</span>}
                <span>{current.meaning}</span>
              </div>
              {current.collocation && (
                <div className="meaning-extra">
                  <span>
                    <span className="collocation-label">搭配</span>
                    <strong>{current.collocation}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* Optional Local Mic Self-Check */}
            <div className="shadow-mic-bar">
              <button
                type="button"
                className={`micro-toggle ${isRecording ? 'active' : ''}`}
                onClick={handleToggleRecord}
              >
                {isRecording ? <Square size={12} /> : <Mic size={13} />}
                <span>{isRecording ? '停止录音' : '录我读一遍（本地纠音）'}</span>
              </button>

              {recordedUrl && (
                <button
                  type="button"
                  className="micro-toggle active"
                  onClick={handleComparePlayback}
                >
                  <Volume2 size={13} />
                  <span>原声 → 我的读音对比</span>
                </button>
              )}

              {micError && (
                <span style={{ fontSize: 12, color: 'var(--ink-tertiary)' }}>{micError}</span>
              )}
            </div>
          </div>
        )}

        {/* Bottom Transport Bar */}
        <div className="plate-footer">
          <div className="plate-status-text">
            按 <strong>Space</strong> 开始/暂停课本连读 · <strong>←/→</strong> 切词 · 自动连播不中断
          </div>

          <div className="plate-action-group">
            <button
              type="button"
              className="btn-outline"
              disabled={cursor <= 0}
              onClick={() => setCursor((c) => Math.max(0, c - 1))}
            >
              <ArrowLeft size={15} />
              <span>上一词</span>
            </button>

            <button
              type="button"
              className={isPlaying ? 'btn-solid' : 'btn-accent'}
              disabled={!current}
              onClick={() => {
                if (isPlaying) stopPlayback();
                else setIsPlaying(true);
              }}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              <span>{isPlaying ? '暂停连读' : '开始课本连读'}</span>
            </button>

            <button
              type="button"
              className="btn-outline"
              disabled={!current}
              onClick={() => {
                if (!current) return;
                stopPlayback();
                speakEnglish({ id: current.id, term: current.term }, accent, {
                  repeat: 2,
                  firstGender: 'female',
                  secondGender: 'male',
                  pauseMs: 520,
                  rate: slowMode ? 0.84 : 1.0,
                });
              }}
              title="女声 + 男声重读当前词两遍"
            >
              <RotateCcw size={14} />
              <span>重读本词</span>
            </button>

            <button
              type="button"
              className="btn-outline"
              disabled={cursor + 1 >= playlist.length}
              onClick={() => setCursor((c) => Math.min(playlist.length - 1, c + 1))}
            >
              <span>下一词</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
