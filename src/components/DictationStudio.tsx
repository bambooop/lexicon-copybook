import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Headphones, Repeat, RotateCcw, Shuffle, Volume2 } from 'lucide-react';
import type { AccentType, CopyTier, MultiplierPreset, VocabEntry } from '../types/vocab';
import { getEffectiveTier, getTargetCopies, MULTIPLIER_PRESETS } from '../utils/budgetEngine';
import { playTactileTick, preloadEnglish, speakEnglish } from '../utils/speechAndSound';

type TestScope = 'tier20' | 'completed' | 'mistakes' | 'allActive';
type TestStyle = 'meaning' | 'audio';

interface DictationStudioProps {
  entries: VocabEntry[];
  multiplierPreset: MultiplierPreset;
  tierOverrides: Record<string, CopyTier>;
  progressById: Record<string, number>;
  mistakesById: Record<string, number>;
  accent: AccentType;
  soundEnabled: boolean;
  onRecordMistake: (id: string) => void;
  onClearMistake: (id: string) => void;
  onPromoteTo20: (id: string) => void;
}

const ACCEPTED_VARIANTS: Record<string, string[]> = {
  towards: ['toward'],
  humour: ['humor'],
  'per cent': ['percent'],
  organized: ['organised'],
  refrigerator: ['fridge'],
};

function normalizeAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, ' ');
}

function isMatch(userRaw: string, targetTerm: string): boolean {
  const user = normalizeAnswer(userRaw);
  const target = normalizeAnswer(targetTerm);
  if (user === target) return true;
  // 允许省去括号内可选词，例如 "play a role (in)" -> "play a role" 或 "play a role in"
  const withoutParens = normalizeAnswer(targetTerm.replace(/\([^)]*\)/g, ''));
  const expandedParens = normalizeAnswer(targetTerm.replace(/[()]/g, ''));
  if (user === withoutParens || user === expandedParens) return true;
  const variants = ACCEPTED_VARIANTS[target];
  if (variants && variants.includes(user)) return true;
  return false;
}

function shuffleList<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function DictationStudio({
  entries,
  multiplierPreset,
  tierOverrides,
  progressById,
  mistakesById,
  accent,
  soundEnabled,
  onRecordMistake,
  onClearMistake,
  onPromoteTo20,
}: DictationStudioProps) {
  const [scope, setScope] = useState<TestScope>('tier20');
  const [style, setStyle] = useState<TestStyle>('meaning');
  const [seed, setSeed] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [submitted, setSubmitted] = useState<null | { ok: boolean; userText: string }>(null);
  const [sessionStats, setSessionStats] = useState({ right: 0, wrong: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);

  const pool = useMemo(() => {
    const activeEntries = entries.filter((e) => getEffectiveTier(e, tierOverrides) !== 0);
    let filtered: VocabEntry[];

    if (scope === 'tier20') {
      filtered = activeEntries.filter((e) => getEffectiveTier(e, tierOverrides) === 20);
    } else if (scope === 'mistakes') {
      filtered = activeEntries.filter((e) => (mistakesById[e.id] ?? 0) > 0);
    } else if (scope === 'completed') {
      filtered = activeEntries.filter((e) => {
        const t = getEffectiveTier(e, tierOverrides);
        const target = getTargetCopies(t, multiplierPreset);
        return target > 0 && (progressById[e.id] ?? 0) >= target;
      });
    } else {
      filtered = activeEntries;
    }

    return seed === 0 ? filtered : shuffleList(filtered);
  }, [entries, mistakesById, multiplierPreset, progressById, scope, seed, tierOverrides]);

  const current = pool[cursor] ?? null;

  useEffect(() => {
    setCursor(0);
    setInputValue('');
    setSubmitted(null);
    setSessionStats({ right: 0, wrong: 0 });
  }, [scope, seed]);

  useEffect(() => {
    if (current) {
      preloadEnglish({ id: current.id, term: current.term }, accent, true);
      const upcoming = pool[cursor + 1];
      if (upcoming) preloadEnglish({ id: upcoming.id, term: upcoming.term }, accent, true);
      if (style === 'audio') {
        speakEnglish({ id: current.id, term: current.term }, accent, {
          repeat: 2,
          firstGender: 'female',
          secondGender: 'male',
          pauseMs: 650,
          isAutoplay: true,
        });
      }
    }
    inputRef.current?.focus();
  }, [accent, current, cursor, pool, style]);

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return;

    if (submitted) {
      handleNext();
      return;
    }

    const ok = isMatch(inputValue, current.term);
    setSubmitted({ ok, userText: inputValue.trim() });

    if (ok) {
      playTactileTick('complete', soundEnabled);
      setSessionStats((s) => ({ ...s, right: s.right + 1 }));
      if ((mistakesById[current.id] ?? 0) > 0) {
        onClearMistake(current.id);
      }
    } else {
      playTactileTick('error', soundEnabled);
      setSessionStats((s) => ({ ...s, wrong: s.wrong + 1 }));
      onRecordMistake(current.id);
    }
  };

  const handleNext = () => {
    setSubmitted(null);
    setInputValue('');
    if (cursor + 1 < pool.length) {
      setCursor((c) => c + 1);
    } else {
      setCursor(0);
      setSeed((s) => s + 1);
    }
  };

  const presetCounts = MULTIPLIER_PRESETS[multiplierPreset].counts;
  const currentTier = current ? getEffectiveTier(current, tierOverrides) : 1;
  const currentTargetCopies = getTargetCopies(currentTier, multiplierPreset);

  return (
    <section className="dictation-shell" aria-label="拼写与听写自测工作室">
      <div className="dictation-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {(
            [
              { id: 'tier20', label: `×${presetCounts[20]} 攻坚全测` },
              { id: 'mistakes', label: `错词回炉本 (${Object.keys(mistakesById).length})` },
              { id: 'completed', label: '已抄完抽测' },
              { id: 'allActive', label: 'Unit 1–7 综合' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`micro-toggle ${scope === item.id ? 'active' : ''}`}
              onClick={() => setScope(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="tier-override-group">
            <button
              type="button"
              className={`tier-override-btn ${style === 'meaning' ? 'active' : ''}`}
              onClick={() => setStyle('meaning')}
            >
              看中拼英
            </button>
            <button
              type="button"
              className={`tier-override-btn ${style === 'audio' ? 'active' : ''}`}
              onClick={() => setStyle('audio')}
            >
              纯听写模式
            </button>
          </div>

          <button
            type="button"
            className="micro-toggle"
            onClick={() => setSeed((s) => s + 1)}
            title="随机打乱题目顺序"
          >
            <Shuffle size={13} />
            <span>乱序重测</span>
          </button>

          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-tertiary)' }}>
            本轮正确 {sessionStats.right} · 错 {sessionStats.wrong}
          </span>
        </div>
      </div>

      {!current ? (
        <div style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--ink-secondary)' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, marginBottom: 8, color: 'var(--ink-primary)' }}>
            {scope === 'mistakes'
              ? '太棒了，当前错词回炉本为空'
              : scope === 'completed'
              ? '还没有已抄完的词条，先去「纸笔伴侣」抄写几个吧'
              : '当前范围内暂无词条'}
          </div>
          <p style={{ fontSize: 14 }}>可切换上方「×20 攻坚全测」立即抽检最高危的 28 个课标词。</p>
        </div>
      ) : (
        <div className="dictation-stage">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-tertiary)' }}>
            <span>
              QUESTION {String(cursor + 1).padStart(2, '0')} / {String(pool.length).padStart(2, '0')} · UNIT 0{current.unit} · P.{current.page}
            </span>
            <span>当前档位 ×{currentTargetCopies}</span>
          </div>

          <div className="dictation-prompt-card">
            {style === 'meaning' ? (
              <>
                <div className="dictation-meaning">
                  {current.pos && <span className="pos-tag">{current.pos}</span>}
                  {current.meaning}
                </div>
                <div className="phonetic-row">
                  {current.ipa && <span className="ipa-text">{current.ipa}</span>}
                  <button
                    type="button"
                    className="audio-btn"
                    onClick={() =>
                      speakEnglish({ id: current.id, term: current.term }, accent, {
                        repeat: 2,
                        firstGender: 'female',
                        secondGender: 'male',
                        pauseMs: 550,
                      })
                    }
                  >
                    <Volume2 size={15} />
                    <span>听读音提示（女+男）</span>
                  </button>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--ink-secondary)', fontSize: 14 }}>
                  <Headphones size={18} strokeWidth={1.6} />
                  <span>纯听写模拟：请听读音直接拼出完整英文（答完显示中文释义）</span>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-accent"
                    onClick={() =>
                      speakEnglish({ id: current.id, term: current.term }, accent, {
                        repeat: 2,
                        firstGender: 'female',
                        secondGender: 'male',
                        pauseMs: 650,
                      })
                    }
                  >
                    <Repeat size={15} />
                    <span>课本连读 2 遍（女+男）</span>
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() =>
                      speakEnglish({ id: current.id, term: current.term }, accent, {
                        repeat: 1,
                        firstGender: 'male',
                        rate: 1.0,
                      })
                    }
                  >
                    <Volume2 size={15} />
                    <span>男声单遍重播</span>
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() =>
                      speakEnglish({ id: current.id, term: current.term }, accent, {
                        repeat: 2,
                        firstGender: 'female',
                        secondGender: 'male',
                        pauseMs: 700,
                        rate: 0.84,
                      })
                    }
                  >
                    <span>慢速精听（不变调）</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleCheck} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <input
              ref={inputRef}
              type="text"
              className="dictation-input"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={current.kind === 'phrase' ? '输入英文短语后按回车...' : '输入英文单词拼写后按回车...'}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
            />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-outline"
                onClick={() => {
                  setSubmitted({ ok: false, userText: inputValue.trim() || '(未作答)' });
                  onRecordMistake(current.id);
                }}
                disabled={submitted !== null}
              >
                <RotateCcw size={14} />
                <span>不会写，直接看答案</span>
              </button>

              {!submitted ? (
                <button type="submit" className="btn-solid">
                  <Check size={15} />
                  <span>核对拼写 (Enter)</span>
                </button>
              ) : (
                <button type="submit" className="btn-accent">
                  <span>下一题 (Enter)</span>
                  <ArrowRight size={15} />
                </button>
              )}
            </div>
          </form>

          {submitted && (
            <div className={`diff-box ${submitted.ok ? 'correct' : 'wrong'}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14 }}>
                  {submitted.ok ? '拼写完全正确' : '拼写有误，已自动记入「错词回炉本」'}
                </strong>
                {!submitted.ok && currentTier !== 20 && (
                  <button
                    type="button"
                    className="micro-toggle active"
                    onClick={() => onPromoteTo20(current.id)}
                  >
                    升档至 ×{presetCounts[20]} 重点重抄
                  </button>
                )}
              </div>

              <div>
                <div style={{ fontSize: 12, color: 'var(--ink-tertiary)', marginBottom: 4 }}>标准拼写：</div>
                <div className="diff-letters">
                  {current.term.split('').map((ch, idx) => {
                    const typedCh = submitted.userText[idx];
                    const matches =
                      typedCh !== undefined && typedCh.toLowerCase() === ch.toLowerCase();
                    return (
                      <span
                        key={idx}
                        className={submitted.ok || matches ? 'diff-char-ok' : 'diff-char-bad'}
                      >
                        {ch === ' ' ? '\u00A0' : ch}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                {current.pos && <span className="pos-tag">{current.pos}</span>}
                {current.meaning}
                {current.trapNote ? ` · 提示：${current.trapNote}` : ''}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
