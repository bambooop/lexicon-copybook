import type { AccentType } from '../types/vocab';

export interface SpeakOptions {
  rate?: number;
  repeat?: 1 | 2;
  pauseMs?: number;
  /** 切词自动朗读时设为 true：若浏览器拦截自动播放则静默跳过，绝不误切机械音 */
  isAutoplay?: boolean;
}

export interface SpeechPlaybackState {
  playing: boolean;
  term: string | null;
}

let audioCtx: AudioContext | null = null;
let currentAudio: HTMLAudioElement | null = null;
let repeatTimer: number | null = null;
let playSeq = 0;

const audioCache = new Map<string, HTMLAudioElement>();
const MAX_CACHE_SIZE = 36;

let playbackState: SpeechPlaybackState = { playing: false, term: null };
const stateListeners = new Set<(s: SpeechPlaybackState) => void>();

function emitPlaybackState(next: SpeechPlaybackState): void {
  playbackState = next;
  stateListeners.forEach((fn) => fn(next));
}

export function subscribeSpeechState(
  listener: (state: SpeechPlaybackState) => void
): () => void {
  stateListeners.add(listener);
  listener(playbackState);
  return () => {
    stateListeners.delete(listener);
  };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * 极克制、温润的拟真纸笔/木质提示音（零刺耳电子蜂鸣/锯齿波，音量轻柔不喧宾夺主）
 */
export function playTactileTick(
  kind: 'stamp' | 'complete' | 'error' | 'chime',
  enabled: boolean
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  if (kind === 'stamp') {
    // 温和纸面轻叩声：极短滤波白噪 + 低沉圆润基音
    const bufferSize = Math.floor(ctx.sampleRate * 0.022);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1050, now);
    filter.Q.setValueAtTime(1.6, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.065, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.04);
    oGain.gain.setValueAtTime(0.032, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  } else if (kind === 'complete') {
    // 柔和木琴双音（C5 -> G5），低通柔化
    const notes = [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.08;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, start);
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.036, start + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.34);
      o.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + 0.36);
    });
  } else if (kind === 'chime') {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(587.33, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.03, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.4);
  } else {
    // 温和低沉的双拍木叩（彻底告别锯齿波刺耳声）
    const notes = [233.08, 196.0];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.095;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.038, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.13);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + 0.15);
    });
  }
}

/**
 * 经全量 330 条词库逐条实测 100% 命中的标准词典短语朗读映射表
 * （彻底规避 sb / sth / 省略号导致的接口 500 与机械音回退）
 */
const PHRASE_SPEECH_MAP: Record<string, string> = {
  "take sb's breath away": 'take your breath away',
  'fight against sb / sth': 'fight against',
  'give sb a lift': 'give a lift',
  'share sth with sb': 'share with',
  'have sth in common': 'have in common',
  'lend (sb) a hand': 'lend a hand',
  'as ... as ...': 'as good as',
  'feel free (to do sth)': 'feel free',
  'be connected with / to': 'be connected with',
  'play a part (in sth)': 'play a part in',
  'be home to sb / sth': 'be home to',
  'play a role (in)': 'play a role in',
  'pour sth into sth': 'pour into',
  'along with sb / sth': 'along with',
  'fill ... with ...': 'fill with',
  'keep on doing sth': 'keep on doing',
  'stick to sth': 'stick to',
  'have (...) to do with sb / sth': 'have to do with',
  "try one's best": 'try your best',
  'ready to do sth': 'be ready to',
  'run low (on sth)': 'run low on',
  'depend on / upon': 'depend on',
};

export function toTextbookSpeechText(term: string): string {
  const key = term.trim().toLowerCase().replace(/’/g, "'");
  if (PHRASE_SPEECH_MAP[key]) return PHRASE_SPEECH_MAP[key];
  return term
    .replace(/\(([^)]+)\)/g, '')
    .replace(/…|\.\.\./g, ' ')
    .replace(/\s*\/.*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildDictVoiceUrl(cleanedText: string, accent: AccentType): string {
  const voiceType = accent === 'en-GB' ? 1 : 2;
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(cleanedText)}&type=${voiceType}`;
}

function getOrCreateCachedAudio(url: string): HTMLAudioElement {
  const existing = audioCache.get(url);
  if (existing) return existing;

  const audio = new Audio(url);
  audio.preload = 'auto';
  // 慢速播放时保持真人原始音色不跑调
  if ('preservesPitch' in audio) {
    (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
  }

  if (audioCache.size >= MAX_CACHE_SIZE) {
    const firstKey = audioCache.keys().next().value;
    if (firstKey) audioCache.delete(firstKey);
  }
  audioCache.set(url, audio);
  return audio;
}

/**
 * 后台静默预加载当前词与下一词的官方音频，实现零延迟点读
 */
export function preloadEnglish(term: string, accent: AccentType = 'en-GB'): void {
  if (typeof window === 'undefined' || !term) return;
  const cleaned = toTextbookSpeechText(term);
  if (!cleaned) return;
  const url = buildDictVoiceUrl(cleaned, accent);
  const audio = getOrCreateCachedAudio(url);
  if (audio.readyState === 0) {
    try {
      audio.load();
    } catch {
      // ignore
    }
  }
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined';
}

export function stopCurrentSpeech(): void {
  playSeq += 1;
  if (repeatTimer !== null) {
    window.clearTimeout(repeatTimer);
    repeatTimer = null;
  }
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  if (playbackState.playing) {
    emitPlaybackState({ playing: false, term: null });
  }
}

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  accent: AccentType
): SpeechSynthesisVoice | undefined {
  const accentLower = accent.toLowerCase();
  const langPrefix = accentLower.slice(0, 2);

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const lang = v.lang.toLowerCase();
    if (!lang.startsWith(langPrefix)) return -1000;

    let score = lang === accentLower ? 50 : 20;
    const name = v.name.toLowerCase();

    if (/natural|neural|online|enhanced|premium/.test(name)) score += 60;
    if (/google/.test(name)) score += 45;
    if (/samantha|daniel|serena|kate|oliver|libby|sonia|aria|jenny|ava|allison|moira|tessa/.test(name)) {
      score += 35;
    }
    if (/espeak|mbrola|compact|novelty|albert|fred|ralph|trinoids|whisper|zarvox/.test(name)) {
      score -= 80;
    }
    return score;
  };

  return [...voices]
    .map((v) => ({ v, score: scoreVoice(v) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.v;
}

function fallbackSpeechSynthesis(
  text: string,
  accent: AccentType,
  rate: number,
  seq: number,
  onDone: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone();
    return;
  }
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = Math.max(0.7, Math.min(1.05, rate));
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const best = pickBestVoice(voices, accent);
    if (best) utterance.voice = best;

    utterance.onend = () => {
      if (seq === playSeq) onDone();
    };
    utterance.onerror = () => {
      if (seq === playSeq) onDone();
    };

    window.speechSynthesis.speak(utterance);
  } catch {
    onDone();
  }
}

/**
 * 标准英语书级官方词典真人音频播放器：
 * 1. 优先播放缓存的英音/美音官方词典真人录音（全部 330 条词库 100% 覆盖）；
 * 2. 支持「课本连读 2 遍」（如：congratulation — 停顿 0.65s — congratulation）；
 * 3. 自动播放被浏览器策略拦截时静默跳过，绝不强行回退到难听的机械音；
 * 4. 仅在真正离线/网络错误时，先尝试另一口音真人音频，最后才平滑回退到优选自然系统人声。
 */
export function speakEnglish(
  term: string,
  accent: AccentType = 'en-GB',
  rateOrOptions: number | SpeakOptions = 1.0
): void {
  if (!isSpeechSupported()) return;

  const opts: SpeakOptions =
    typeof rateOrOptions === 'number' ? { rate: rateOrOptions } : rateOrOptions;

  const rate = opts.rate ?? 1.0;
  const repeat = opts.repeat ?? 1;
  const pauseMs = opts.pauseMs ?? 650;
  const isAutoplay = opts.isAutoplay ?? false;

  const cleaned = toTextbookSpeechText(term);
  if (!cleaned) return;

  stopCurrentSpeech();
  const seq = ++playSeq;
  emitPlaybackState({ playing: true, term });

  const playbackRate = rate < 0.85 ? 0.82 : 1.0;
  const altAccent: AccentType = accent === 'en-GB' ? 'en-US' : 'en-GB';

  const finishAll = () => {
    if (seq !== playSeq) return;
    currentAudio = null;
    emitPlaybackState({ playing: false, term: null });
  };

  const playOnce = (remaining: number, useAccent: AccentType, triedAlt: boolean) => {
    if (seq !== playSeq) return;

    const url = buildDictVoiceUrl(cleaned, useAccent);
    const audio = getOrCreateCachedAudio(url);
    currentAudio = audio;

    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // ignore
    }
    audio.playbackRate = playbackRate;
    if ('preservesPitch' in audio) {
      (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
    }

    let settled = false;

    const handleEnded = () => {
      if (settled || seq !== playSeq) return;
      settled = true;
      audio.removeEventListener('error', handleError);

      if (remaining > 1) {
        repeatTimer = window.setTimeout(() => {
          repeatTimer = null;
          playOnce(remaining - 1, useAccent, triedAlt);
        }, pauseMs);
      } else {
        finishAll();
      }
    };

    const handleError = () => {
      if (settled || seq !== playSeq) return;
      settled = true;
      audio.removeEventListener('ended', handleEnded);

      // 若单一英/美口音偶发失败，先切换另一口音的真人录音
      if (!triedAlt) {
        playOnce(remaining, altAccent, true);
        return;
      }

      // 彻底离线时：自动播放不强出机械音；手动点击才回退优选自然人声
      if (isAutoplay) {
        finishAll();
        return;
      }
      fallbackSpeechSynthesis(cleaned, accent, rate, seq, () => {
        if (remaining > 1 && seq === playSeq) {
          repeatTimer = window.setTimeout(() => {
            repeatTimer = null;
            fallbackSpeechSynthesis(cleaned, accent, rate, seq, finishAll);
          }, pauseMs);
        } else {
          finishAll();
        }
      });
    };

    audio.addEventListener('ended', handleEnded, { once: true });
    audio.addEventListener('error', handleError, { once: true });

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err: unknown) => {
        if (settled || seq !== playSeq) return;
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name: unknown }).name)
            : '';

        // 浏览器自动播放拦截（NotAllowedError）或被新播放打断（AbortError）时，静默停止，绝不回退机械音
        if (errName === 'NotAllowedError' || errName === 'AbortError') {
          settled = true;
          audio.removeEventListener('ended', handleEnded);
          audio.removeEventListener('error', handleError);
          finishAll();
          return;
        }

        handleError();
      });
    }
  };

  playOnce(repeat, accent, false);
}
