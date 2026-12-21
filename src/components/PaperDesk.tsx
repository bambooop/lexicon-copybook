import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  Eye,
  EyeOff,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AccentType, CopyTier, SpeedPreset, VocabEntry } from '../types/vocab';
import {
  estimateEntryRemainingSeconds,
  estimateSingleCopySeconds,
  formatMinSec,
} from '../utils/budgetEngine';
import {
  playTactileTick,
  preloadEnglish,
  speakEnglish,
  subscribeSpeechState,
} from '../utils/speechAndSound';

interface PaperDeskProps {
  entry: VocabEntry | null;
  nextEntry?: VocabEntry | null;
  tier: 20 | 5 | 1;
  doneCount: number;
  mistakeCount: number;
  indexInList: number;
  totalInList: number;
  speedPreset: SpeedPreset;
  accent: AccentType;
  soundEnabled: boolean;
  showSyllables: boolean;
  showTraps: boolean;
  blindLastFive: boolean;
  autoSpeakOnAdvance: boolean;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  onToggleWakeLock: () => void;
  onChangeAccent: (a: AccentType) => void;
  onToggleSetting: (
    key: 'soundEnabled' | 'showSyllables' | 'showTraps' | 'blindLastFive' | 'autoSpeakOnAdvance'
  ) => void;
  onSetProgress: (count: number) => void;
  onChangeTier: (newTier: CopyTier) => void;
  onPrev: () => void;
  onNext: () => void;
  onJumpToShadowing: () => void;
  onJumpToDictation: () => void;
  onEnsureTimerStarted: () => void;
}

/**
 * 精准渲染带「音节拆分点」与「易错字母下划线」的英文词条
 */
function renderSpecimenTerm(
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

  // 把不含 '·' 的原始下标映射到 trap 区间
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

function buildBlindSlots(term: string): string {
  return term
    .split('')
    .map((ch) => {
      if (ch === ' ') return '   ';
      if (/[-/'’().]/.test(ch)) return ch;
      return '_';
    })
    .join(' ');
}

export function PaperDesk({
  entry,
  nextEntry,
  tier,
  doneCount,
  mistakeCount,
  indexInList,
  totalInList,
  speedPreset,
  accent,
  soundEnabled,
  showSyllables,
  showTraps,
  blindLastFive,
  autoSpeakOnAdvance,
  wakeLockActive,
  wakeLockSupported,
  onToggleWakeLock,
  onChangeAccent,
  onToggleSetting,
  onSetProgress,
  onChangeTier,
  onPrev,
  onNext,
  onJumpToShadowing,
  onJumpToDictation,
  onEnsureTimerStarted,
}: PaperDeskProps) {
  const [peeking, setPeeking] = useState(false);
  const [manualHide, setManualHide] = useState(false);
  const [autoPaceOn, setAutoPaceOn] = useState(false);
  const [paceProgress, setPaceProgress] = useState(0); // 0..100
  const [speakingPass, setSpeakingPass] = useState<null | { gender: 'female' | 'male'; pass: 1 | 2 }>(null);

  const autoPaceRef = useRef(autoPaceOn);
  autoPaceRef.current = autoPaceOn;

  useEffect(() => {
    return subscribeSpeechState((s) => {
      if (entry && s.playing && s.term === entry.term && s.gender && s.pass) {
        setSpeakingPass({ gender: s.gender, pass: s.pass });
      } else {
        setSpeakingPass(null);
      }
    });
  }, [entry]);

  // 预加载当前词与下一词官方双声带（女声+男声）音频，点读零延迟
  useEffect(() => {
    if (entry) preloadEnglish({ id: entry.id, term: entry.term }, accent, true);
    if (nextEntry) preloadEnglish({ id: nextEntry.id, term: nextEntry.term }, accent, true);
  }, [accent, entry, nextEntry]);

  // Reset transient peek / pace progress when switching words
  useEffect(() => {
    setPeeking(false);
    setManualHide(false);
    setPaceProgress(0);
    if (entry && autoSpeakOnAdvance) {
      speakEnglish({ id: entry.id, term: entry.term }, accent, { isAutoplay: true });
    }
  }, [entry?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const singleCopySec = useMemo(
    () => (entry ? Math.max(2.6, estimateSingleCopySeconds(entry, speedPreset)) : 5),
    [entry, speedPreset]
  );

  const remainingSec = useMemo(
    () => (entry ? estimateEntryRemainingSeconds(entry, tier, doneCount, speedPreset) : 0),
    [entry, tier, doneCount, speedPreset]
  );

  // 判断当前是否进入「末段遮罩默写期」
  const blindThreshold = tier === 20 ? 15 : tier === 5 ? 3 : 99;
  const isInAutoBlindZone = blindLastFive && doneCount >= blindThreshold && doneCount < tier;
  const isWordMasked = (manualHide || isInAutoBlindZone) && !peeking;

  const stampAdvance = useCallback(
    (step: number) => {
      if (!entry) return;
      onEnsureTimerStarted();
      const nextCount = Math.min(tier, doneCount + step);
      onSetProgress(nextCount);

      if (nextCount >= tier) {
        playTactileTick('complete', soundEnabled);
      } else {
        playTactileTick('stamp', soundEnabled);
      }
    },
    [doneCount, entry, onEnsureTimerStarted, onSetProgress, soundEnabled, tier]
  );

  // 免动手自动节拍引擎：双手专心拿笔手写，屏幕自动匀速盖章、朗读并推进下一词
  useEffect(() => {
    if (!autoPaceOn || !entry) {
      setPaceProgress(0);
      return;
    }

    onEnsureTimerStarted();

    if (doneCount >= tier) {
      const nextTimer = window.setTimeout(() => {
        if (indexInList + 1 < totalInList) {
          onNext();
        } else {
          setAutoPaceOn(false);
        }
      }, 900);
      return () => window.clearTimeout(nextTimer);
    }

    const durationMs = singleCopySec * 1000;
    const startTs = performance.now();

    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startTs;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setPaceProgress(pct);

      if (elapsed >= durationMs) {
        window.clearInterval(interval);
        const nextVal = Math.min(tier, doneCount + 1);
        onSetProgress(nextVal);
        if (nextVal >= tier) {
          playTactileTick('complete', soundEnabled);
        } else {
          playTactileTick('stamp', soundEnabled);
          // 每隔 2 遍或刚进入遮罩默写区时轻声播报一次，帮助听音写形（偶数遍女声、进入默写区用男声换调提示）
          if (nextVal % 2 === 0 || nextVal === blindThreshold) {
            speakEnglish({ id: entry.id, term: entry.term }, accent, {
              isAutoplay: true,
              firstGender: nextVal >= blindThreshold ? 'male' : 'female',
            });
          }
        }
      }
    }, 80);

    return () => window.clearInterval(interval);
  }, [
    accent,
    autoPaceOn,
    blindThreshold,
    doneCount,
    entry,
    indexInList,
    onEnsureTimerStarted,
    onNext,
    onSetProgress,
    singleCopySec,
    soundEnabled,
    tier,
    totalInList,
  ]);

  // 键盘快捷键：Space (+1), Shift+Space (+5), R (朗读), H (遮罩), ←/→ (切词)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!entry) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (doneCount >= tier) {
          onNext();
        } else {
          stampAdvance(e.shiftKey ? 5 : 1);
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        speakEnglish({ id: entry.id, term: entry.term }, accent, {
          repeat: 2,
          firstGender: 'female',
          secondGender: 'male',
          pauseMs: 550,
        });
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        if (isInAutoBlindZone) {
          setPeeking((p) => !p);
        } else {
          setManualHide((h) => !h);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrev();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accent, doneCount, entry, isInAutoBlindZone, onNext, onPrev, stampAdvance, tier]);

  if (!entry) {
    return (
      <section className="paper-desk" style={{ alignItems: 'center', justifyContent: 'center', padding: 48 }}>
        <div style={{ textAlign: 'center', maxWidth: 380 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginBottom: 8 }}>
            当前列表已全部清空
          </div>
          <p style={{ color: 'var(--ink-secondary)', fontSize: 14, marginBottom: 18 }}>
            可切换顶部抄写档位，或点击下方直接进入听写自测检验成果。
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn-accent" onClick={onJumpToShadowing}>
              去课本跟读巩固 →
            </button>
            <button type="button" className="btn-solid" onClick={onJumpToDictation}>
              进入拼写自测 →
            </button>
          </div>
        </div>
      </section>
    );
  }

  const stageGuideText =
    tier === 20
      ? doneCount < 5
        ? '阶段一（01–05）：看音节慢写，记住易错字母位置'
        : doneCount < 10
        ? '阶段二（06–10）：提速连写，边写边在心里默读读音'
        : doneCount < 15
        ? '阶段三（11–15）：尽量少抬头看屏，凭音节节奏连贯写'
        : doneCount < 20
        ? '阶段四（16–20 · 默写冲刺）：不看拼写，在纸上盲写定型'
        : '本词 20 遍已圆满达成，可按空格直接进入下一词'
      : tier === 5
      ? doneCount < 3
        ? '核心巩固（01–03）：规范抄写 3 遍建立词形记忆'
        : doneCount < 5
        ? '默写定型（04–05）：合眼/遮罩在纸上默写最后 2 遍'
        : '本项 5 遍已完成'
      : doneCount >= 1
      ? '本项已过眼手写确认'
      : '快速过眼：工整手写 1 遍确认拼写与释义无误即可';

  const handleTileClick = (targetNum: number) => {
    onEnsureTimerStarted();
    // 若刚好点击当前已完成的那一格，允许减 1（误点撤回）
    const nextVal = targetNum === doneCount ? targetNum - 1 : targetNum;
    onSetProgress(nextVal);
    playTactileTick(nextVal >= tier ? 'complete' : 'stamp', soundEnabled);
  };

  return (
    <section className="paper-desk" aria-label="纸笔抄写主工作台">
      {/* Top Plate Metadata & Quick Customization Bar */}
      <div className="plate-meta-bar">
        <div className="plate-meta-left">
          <span>
            INDEX {String(indexInList + 1).padStart(2, '0')}/{String(totalInList).padStart(2, '0')}
          </span>
          <span>·</span>
          <span>UNIT 0{entry.unit}</span>
          <span>·</span>
          <span>P.{entry.page}</span>
          {entry.isSyllabusCore && <span className="meta-syllabus-badge">课标重点</span>}
          {mistakeCount > 0 && <span className="meta-mistake-badge">抽测错 {mistakeCount} 次</span>}
        </div>

        <div className="plate-meta-actions">
          {wakeLockSupported && (
            <button
              type="button"
              className={`micro-toggle ${wakeLockActive ? 'active' : ''}`}
              onClick={onToggleWakeLock}
              title="抄写时保持手机/平板屏幕常亮不息屏"
            >
              <Sun size={13} strokeWidth={1.6} />
              <span>{wakeLockActive ? '常亮中' : '防息屏'}</span>
            </button>
          )}

          {entry.syllables && (
            <button
              type="button"
              className={`micro-toggle ${showSyllables ? 'active' : ''}`}
              onClick={() => onToggleSetting('showSyllables')}
            >
              音节
            </button>
          )}

          {entry.trapSubstring && (
            <button
              type="button"
              className={`micro-toggle ${showTraps ? 'active' : ''}`}
              onClick={() => onToggleSetting('showTraps')}
            >
              标陷阱
            </button>
          )}

          {tier >= 5 && (
            <button
              type="button"
              className={`micro-toggle ${blindLastFive ? 'active' : ''}`}
              onClick={() => onToggleSetting('blindLastFive')}
              title={tier === 20 ? '最后 5 遍自动遮罩英文，强迫脱稿默写' : '最后 2 遍自动遮罩英文'}
            >
              {blindLastFive ? <EyeOff size={12} /> : <Eye size={12} />}
              <span>末段默写</span>
            </button>
          )}

          <button
            type="button"
            className="micro-toggle"
            onClick={() => onToggleSetting('soundEnabled')}
            title={soundEnabled ? '关闭笔触提示音' : '开启笔触提示音'}
          >
            {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
          </button>

          <div className="tier-override-group" title="动态调整此词抄写遍数并重算3小时预算">
            {([20, 5, 1] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`tier-override-btn ${tier === t ? 'active' : ''}`}
                onClick={() => onChangeTier(t)}
              >
                ×{t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Editorial Word Specimen Stage */}
      <div className="plate-body">
        {entry.trapNote && (
          <div className="trap-callout">
            <strong>拼写要点</strong>
            <span>{entry.trapNote}</span>
          </div>
        )}

        <div className="word-display-wrap">
          {isWordMasked ? (
            <div className="word-blind-box">
              <div className="word-blind-slots">{buildBlindSlots(entry.term)}</div>
              <div className="word-blind-hint">
                <span>
                  {isInAutoBlindZone
                    ? `进入最后 ${tier - doneCount} 遍默写定型——请先在纸上盲写，写完再核对`
                    : '已手动遮罩拼写（按 H 恢复）'}
                </span>
                <button
                  type="button"
                  className="peek-btn"
                  onMouseDown={() => setPeeking(true)}
                  onMouseUp={() => setPeeking(false)}
                  onMouseLeave={() => setPeeking(false)}
                  onTouchStart={() => setPeeking(true)}
                  onTouchEnd={() => setPeeking(false)}
                  onClick={() => setPeeking((p) => !p)}
                >
                  <Eye size={13} />
                  <span>点按/按住核对拼写</span>
                </button>
              </div>
            </div>
          ) : (
            <div className={`word-display ${entry.kind === 'phrase' ? 'is-phrase' : ''}`}>
              {renderSpecimenTerm(entry, showSyllables, showTraps)}
            </div>
          )}
        </div>

        {/* Phonetic & Audio Controls */}
        <div className="phonetic-row">
          {entry.ipa && <span className="ipa-text">{entry.ipa}</span>}

          <button
            type="button"
            className={`audio-btn ${speakingPass?.pass === 1 ? 'accent-active' : ''}`}
            onClick={() => speakEnglish({ id: entry.id, term: entry.term }, accent)}
            title="播放英语书标准女声发音"
          >
            <Volume2 size={15} strokeWidth={1.7} />
            <span>
              {speakingPass?.pass === 1
                ? '女声朗读中…'
                : accent === 'en-GB'
                ? '英音标准读'
                : '美音标准读'}
            </span>
          </button>

          <button
            type="button"
            className={`micro-toggle ${speakingPass?.pass === 2 ? 'active' : ''}`}
            onClick={() =>
              speakEnglish({ id: entry.id, term: entry.term }, accent, {
                repeat: 2,
                firstGender: 'female',
                secondGender: 'male',
                pauseMs: 550,
              })
            }
            title="复刻官方英语课本录音：第 1 遍女声清亮领读，第 2 遍男声沉稳异调二读 (快捷键 R)"
          >
            <Repeat size={12} strokeWidth={1.7} />
            <span>{speakingPass?.pass === 2 ? '男声二读中…' : '课本连读×2（女+男）'}</span>
          </button>

          <button
            type="button"
            className="micro-toggle"
            onClick={() => {
              const nextAccent = accent === 'en-GB' ? 'en-US' : 'en-GB';
              onChangeAccent(nextAccent);
              speakEnglish({ id: entry.id, term: entry.term }, nextAccent, {
                repeat: 2,
                firstGender: 'female',
                secondGender: 'male',
                pauseMs: 550,
              });
            }}
          >
            切{accent === 'en-GB' ? '美音' : '英音'}
          </button>

          <button
            type="button"
            className={`audio-btn ${autoPaceOn ? 'accent-active' : ''}`}
            onClick={() => setAutoPaceOn((v) => !v)}
            title="开启后无需碰手机或键盘，系统按你的书写速率匀速盖章并自动读音推进"
          >
            {autoPaceOn ? <Pause size={14} strokeWidth={1.8} /> : <Play size={14} strokeWidth={1.8} />}
            <span>{autoPaceOn ? '暂停自动节拍' : '免动手自动节拍'}</span>
          </button>

          {!isInAutoBlindZone && (
            <button
              type="button"
              className="micro-toggle"
              onClick={() => setManualHide((h) => !h)}
            >
              {manualHide ? <Eye size={13} /> : <EyeOff size={13} />}
              <span>{manualHide ? '显示英文' : '遮罩练默写'}</span>
            </button>
          )}
        </div>

        {/* Chinese Meaning + Collocation + Grammar Notes */}
        <div className="meaning-block">
          <div className="meaning-main">
            {entry.pos && <span className="pos-tag">{entry.pos}</span>}
            <span>{entry.meaning}</span>
          </div>
          {(entry.collocation || entry.grammarNote) && (
            <div className="meaning-extra">
              {entry.collocation && (
                <span>
                  <span className="collocation-label">搭配</span>
                  <strong>{entry.collocation}</strong>
                </span>
              )}
              {entry.grammarNote && (
                <span>
                  <span className="collocation-label">变形</span>
                  <span>{entry.grammarNote}</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Auto-Pace Visual Metronome Bar */}
        {autoPaceOn && (
          <div className="autopace-strip active">
            <div className="autopace-top">
              <span>
                免动手节拍运行中 · 约 <strong>{singleCopySec.toFixed(1)} 秒 / 遍</strong>（双手专心在本子上写即可）
              </span>
              <span>
                第 {Math.min(tier, doneCount + 1)} / {tier} 遍
              </span>
            </div>
            <div className="autopace-track">
              <div className="autopace-fill" style={{ width: `${paceProgress}%` }} />
            </div>
          </div>
        )}

        {/* Tactile Ink-Stamp Repetition Matrix */}
        <div className="tally-section">
          <div className="tally-stage-guide">
            <span className="stage-phase-label">{stageGuideText}</span>
            <span>直接点任意编号可快速跳至该遍（例如写满 5 遍直点 05）</span>
          </div>

          {tier === 20 && (
            <div className="tally-grid-20" role="group" aria-label="20遍抄写盖章格">
              {Array.from({ length: 20 }, (_, i) => {
                const num = i + 1;
                const stamped = num <= doneCount;
                const isBlindSlot = blindLastFive && num > 15;
                return (
                  <button
                    key={num}
                    type="button"
                    className={`tally-cell ${stamped ? 'stamped' : ''} ${isBlindSlot ? 'blind-zone' : ''}`}
                    onClick={() => handleTileClick(num)}
                    aria-label={`标记已抄第 ${num} 遍`}
                  >
                    <span>{String(num).padStart(2, '0')}</span>
                    {isBlindSlot && !stamped && <span className="tally-cell-sub">默写</span>}
                  </button>
                );
              })}
            </div>
          )}

          {tier === 5 && (
            <div className="tally-grid-5" role="group" aria-label="5遍抄写盖章格">
              {Array.from({ length: 5 }, (_, i) => {
                const num = i + 1;
                const stamped = num <= doneCount;
                const isBlindSlot = blindLastFive && num > 3;
                return (
                  <button
                    key={num}
                    type="button"
                    className={`tally-cell ${stamped ? 'stamped' : ''} ${isBlindSlot ? 'blind-zone' : ''}`}
                    onClick={() => handleTileClick(num)}
                    aria-label={`标记已抄第 ${num} 遍`}
                  >
                    <span>0{num}</span>
                    {isBlindSlot && !stamped && <span className="tally-cell-sub">默写</span>}
                  </button>
                );
              })}
            </div>
          )}

          {tier === 1 && (
            <div>
              <button
                type="button"
                className={`tally-single-btn ${doneCount >= 1 ? 'stamped' : ''}`}
                onClick={() => handleTileClick(1)}
              >
                <Check size={18} strokeWidth={2.2} />
                <span>{doneCount >= 1 ? '已手写确认 1 遍（再次点击撤销）' : '在纸上工整写完 1 遍 · 点此盖章'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Ergonomic Control Strip (Fixed Thumb Bar on Mobile) */}
      <div className="plate-footer">
        <div className="plate-status-text">
          按 <strong>Space</strong> 记 +1 遍 · <strong>Shift+Space</strong> 记 +5 遍 · 已抄{' '}
          <strong>
            {doneCount} / {tier}
          </strong>{' '}
          遍 · 本词预计剩余 <strong>{formatMinSec(remainingSec)}</strong>
        </div>

        <div className="plate-action-group">
          <button
            type="button"
            className="btn-outline"
            onClick={onPrev}
            disabled={indexInList <= 0}
            title="上一个词 (←)"
          >
            <ArrowLeft size={15} />
            <span>上一词</span>
          </button>

          {doneCount > 0 && doneCount < tier && (
            <button
              type="button"
              className="btn-outline"
              onClick={() => onSetProgress(0)}
              title="清零本词遍数"
            >
              <RotateCcw size={14} />
            </button>
          )}

          {doneCount < tier ? (
            <>
              <button
                type="button"
                className="btn-accent"
                onClick={() => stampAdvance(1)}
              >
                <span>+1 遍</span>
              </button>

              {tier >= 5 && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => stampAdvance(5)}
                  title="本子上一行写完 5 遍后一键连盖 5 格"
                >
                  <CheckCheck size={15} />
                  <span>{tier === 5 ? '写完 5 遍' : '+5 遍'}</span>
                </button>
              )}
            </>
          ) : (
            <button type="button" className="btn-solid" onClick={onNext}>
              <span>下一词</span>
              <ArrowRight size={15} />
            </button>
          )}

          {doneCount < tier && (
            <button
              type="button"
              className="btn-solid"
              onClick={onNext}
              disabled={indexInList + 1 >= totalInList}
              title="跳过到下一个词 (→)"
            >
              <span>下一词</span>
              <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
