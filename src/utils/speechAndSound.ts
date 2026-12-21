import type { AccentType, VoiceGender } from '../types/vocab';

export interface SpeakTarget {
  id?: string;
  term: string;
}

export interface SpeakOptions {
  rate?: number;
  repeat?: 1 | 2;
  /** 第一遍声线（默认女声清亮领读） */
  firstGender?: VoiceGender;
  /** 连读第二遍声线（默认男声沉稳异调二读，复刻英语课本标准双声带） */
  secondGender?: VoiceGender;
  pauseMs?: number;
  /** 切词自动朗读时设为 true：若浏览器拦截自动播放则静默跳过，绝不误切机械音 */
  isAutoplay?: boolean;
}

export interface SpeechPlaybackState {
  playing: boolean;
  entryId: string | null;
  term: string | null;
  gender: VoiceGender | null;
  pass: 1 | 2 | null;
}

let audioCtx: AudioContext | null = null;
let currentAudio: HTMLAudioElement | null = null;
let repeatTimer: number | null = null;
let playSeq = 0;

const audioCache = new Map<string, HTMLAudioElement>();
const MAX_CACHE_SIZE = 48;

let playbackState: SpeechPlaybackState = {
  playing: false,
  entryId: null,
  term: null,
  gender: null,
  pass: null,
};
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
    g.gain.linearRampToValueAtTime(0.028, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.36);
  } else {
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

/**
 * 构建本站自托管的微软播音级神经网络官方课本音频路径
 * uk-f: SoniaNeural (+3Hz) / uk-m: RyanNeural (-7Hz)
 * us-f: JennyNeural (+3Hz) / us-m: AndrewNeural (-7Hz)
 */
function buildStaticTextbookUrl(entryId: string, accent: AccentType, gender: VoiceGender): string {
  const region = accent === 'en-GB' ? 'uk' : 'us';
  const g = gender === 'male' ? 'm' : 'f';
  return `./audio/${region}-${g}/${encodeURIComponent(entryId)}.mp3`;
}

function buildYoudaoFallbackUrl(cleanedText: string, accent: AccentType): string {
  const voiceType = accent === 'en-GB' ? 1 : 2;
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(cleanedText)}&type=${voiceType}`;
}

/**
 * 带断网自愈能力的音频实例缓存：
 * 若曾因瞬时断网进入 error / NETWORK_NO_SOURCE 态，自动剔除并重建全新实例
 */
function getHealthyCachedAudio(url: string): HTMLAudioElement {
  const existing = audioCache.get(url);
  if (existing) {
    const isBroken =
      existing.error !== null || existing.networkState === HTMLMediaElement.NETWORK_NO_SOURCE;
    if (!isBroken) {
      return existing;
    }
    audioCache.delete(url);
  }

  const audio = new Audio(url);
  audio.preload = 'auto';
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

function evictCachedAudio(url: string): void {
  audioCache.delete(url);
}

/**
 * 后台静默预加载当前词与下一词的女声 + 男声官方音频，零延迟跟读连播
 */
export function preloadEnglish(
  target: string | SpeakTarget,
  accent: AccentType = 'en-GB',
  includeMale = true
): void {
  if (typeof window === 'undefined') return;
  const entryId = typeof target === 'string' ? undefined : target.id;
  const term = typeof target === 'string' ? target : target.term;
  if (!term) return;

  const urls: string[] = [];
  if (entryId) {
    urls.push(buildStaticTextbookUrl(entryId, accent, 'female'));
    if (includeMale) {
      urls.push(buildStaticTextbookUrl(entryId, accent, 'male'));
    }
  } else {
    const cleaned = toTextbookSpeechText(term);
    if (cleaned) urls.push(buildYoudaoFallbackUrl(cleaned, accent));
  }

  for (const url of urls) {
    const audio = getHealthyCachedAudio(url);
    if (audio.readyState === 0) {
      try {
        audio.load();
      } catch {
        // ignore
      }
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
    emitPlaybackState({ playing: false, entryId: null, term: null, gender: null, pass: null });
  }
}

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  accent: AccentType,
  gender: VoiceGender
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
    if (gender === 'male') {
      if (/ryan|andrew|guy|daniel|oliver|george|thomas|arthur|alex|davis|christopher/.test(name)) {
        score += 45;
      }
    } else {
      if (/sonia|jenny|libby|samantha|serena|kate|aria|ava|allison|moira|tessa/.test(name)) {
        score += 45;
      }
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

function playFallbackTts(
  text: string,
  accent: AccentType,
  gender: VoiceGender,
  rate: number,
  seq: number
): Promise<'ended' | 'aborted'> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || seq !== playSeq) {
      resolve('aborted');
      return;
    }
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = accent;
      utterance.rate = Math.max(0.7, Math.min(1.05, rate));
      utterance.pitch = gender === 'male' ? 0.86 : 1.04;

      const voices = window.speechSynthesis.getVoices();
      const best = pickBestVoice(voices, accent, gender);
      if (best) utterance.voice = best;

      utterance.onend = () => resolve(seq === playSeq ? 'ended' : 'aborted');
      utterance.onerror = () => resolve('aborted');
      window.speechSynthesis.speak(utterance);
    } catch {
      resolve('aborted');
    }
  });
}

function playSingleAudioUrl(
  url: string,
  playbackRate: number,
  seq: number
): Promise<'ended' | 'blocked' | 'aborted' | 'error'> {
  return new Promise((resolve) => {
    if (seq !== playSeq) {
      resolve('aborted');
      return;
    }

    const audio = getHealthyCachedAudio(url);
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
    const cleanup = () => {
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };

    const onEnded = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(seq === playSeq ? 'ended' : 'aborted');
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      evictCachedAudio(url);
      resolve(seq === playSeq ? 'error' : 'aborted');
    };

    audio.addEventListener('ended', onEnded, { once: true });
    audio.addEventListener('error', onError, { once: true });

    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch((err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name: unknown }).name)
            : '';
        if (errName === 'NotAllowedError') {
          resolve('blocked');
          return;
        }
        if (errName === 'AbortError' || seq !== playSeq) {
          resolve('aborted');
          return;
        }
        evictCachedAudio(url);
        resolve('error');
      });
    }
  });
}

function waitMs(ms: number, seq: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (seq !== playSeq) {
      resolve(false);
      return;
    }
    repeatTimer = window.setTimeout(() => {
      repeatTimer = null;
      resolve(seq === playSeq);
    }, ms);
  });
}

/**
 * 内部单遍播放（供「标准点读 / 课本连读×2 / 课本跟读台」共用）：
 * 优先本站自托管微软神经网络官方录音（女声/男声独立高音质文件），
 * 失败才回退有道词典音频，彻底离线且手动点击时才用优选系统人声。
 */
async function playOnePass(
  target: SpeakTarget,
  accent: AccentType,
  gender: VoiceGender,
  rate: number,
  isAutoplay: boolean,
  passNum: 1 | 2,
  seq: number
): Promise<'ended' | 'blocked' | 'aborted'> {
  if (seq !== playSeq) return 'aborted';

  emitPlaybackState({
    playing: true,
    entryId: target.id ?? null,
    term: target.term,
    gender,
    pass: passNum,
  });

  const playbackRate = rate < 0.88 ? 0.84 : 1.0;
  const cleaned = toTextbookSpeechText(target.term);
  const candidateUrls: string[] = [];

  if (target.id) {
    candidateUrls.push(buildStaticTextbookUrl(target.id, accent, gender));
  }
  if (cleaned) {
    candidateUrls.push(buildYoudaoFallbackUrl(cleaned, accent));
  }

  for (const url of candidateUrls) {
    const outcome = await playSingleAudioUrl(url, playbackRate, seq);
    if (outcome === 'ended') return 'ended';
    if (outcome === 'blocked' || outcome === 'aborted') return outcome;
    // outcome === 'error' -> 顺延到下一个候补源（已自动从缓存剔除损坏项）
  }

  if (isAutoplay || seq !== playSeq) return 'aborted';
  return playFallbackTts(cleaned || target.term, accent, gender, rate, seq);
}

/**
 * 可 await 的单遍指定声线朗读（专为「课本跟读台」连贯带读引擎设计）
 */
export async function playVoiceClipAsync(
  target: SpeakTarget,
  accent: AccentType,
  gender: VoiceGender,
  rate = 1.0,
  passNum: 1 | 2 = 1
): Promise<'ended' | 'blocked' | 'aborted'> {
  if (!isSpeechSupported()) return 'aborted';
  stopCurrentSpeech();
  const seq = ++playSeq;
  const res = await playOnePass(target, accent, gender, rate, false, passNum, seq);
  if (seq === playSeq) {
    currentAudio = null;
    emitPlaybackState({ playing: false, entryId: null, term: null, gender: null, pass: null });
  }
  return res;
}

/**
 * 标准英语书级双声道音频播放：
 * - 单遍读（repeat: 1）：默认清亮标准女声；
 * - 课本连读×2（repeat: 2）：第 1 遍清亮女声领读 → 自然停顿 0.55s → 第 2 遍沉稳男声不同音调定型！
 */
export function speakEnglish(
  targetOrTerm: string | SpeakTarget,
  accent: AccentType = 'en-GB',
  rateOrOptions: number | SpeakOptions = 1.0
): void {
  if (!isSpeechSupported()) return;

  const target: SpeakTarget =
    typeof targetOrTerm === 'string' ? { term: targetOrTerm } : targetOrTerm;
  if (!target.term) return;

  const opts: SpeakOptions =
    typeof rateOrOptions === 'number' ? { rate: rateOrOptions } : rateOrOptions;

  const rate = opts.rate ?? 1.0;
  const repeat = opts.repeat ?? 1;
  const firstGender = opts.firstGender ?? 'female';
  const secondGender = opts.secondGender ?? 'male';
  const pauseMs = opts.pauseMs ?? 560;
  const isAutoplay = opts.isAutoplay ?? false;

  stopCurrentSpeech();
  const seq = ++playSeq;

  void (async () => {
    const firstRes = await playOnePass(target, accent, firstGender, rate, isAutoplay, 1, seq);
    if (firstRes !== 'ended' || seq !== playSeq) {
      if (seq === playSeq) {
        currentAudio = null;
        emitPlaybackState({ playing: false, entryId: null, term: null, gender: null, pass: null });
      }
      return;
    }

    if (repeat >= 2) {
      const stillAlive = await waitMs(pauseMs, seq);
      if (!stillAlive || seq !== playSeq) return;
      await playOnePass(target, accent, secondGender, rate, isAutoplay, 2, seq);
    }

    if (seq === playSeq) {
      currentAudio = null;
      emitPlaybackState({ playing: false, entryId: null, term: null, gender: null, pass: null });
    }
  })();
}
