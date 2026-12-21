import type { AccentType } from '../types/vocab';

let audioCtx: AudioContext | null = null;
let currentAudio: HTMLAudioElement | null = null;
let playSeq = 0;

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
 * 极克制、温润的拟真纸笔/木质提示音（彻底移除刺耳波形与廉价滑音）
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
    // 温和的木质轻叩声：极短滤波噪声 + 微弱柔和基音
    const bufferSize = Math.floor(ctx.sampleRate * 0.025);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.setValueAtTime(1.8, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.09, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.045);
    oGain.gain.setValueAtTime(0.045, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } else if (kind === 'complete') {
    // 温润木琴感双音（C5 -> G5），加轻微低通柔化
    const notes = [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, start);
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.045, start + 0.012);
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
    g.gain.linearRampToValueAtTime(0.035, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.45);
  } else {
    // 柔和低沉的双拍闷音（不再使用刺耳锯齿波）
    const notes = [246.94, 207.65];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.095;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.048, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.14);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + 0.16);
    });
  }
}

/**
 * 清理短语中的省略号/占位符，使发音自然流畅
 */
function sanitizeForSpeech(term: string): string {
  return term
    .replace(/\(([^)]+)\)/g, '$1')
    .replace(/\bsb['’]s\b/gi, "someone's")
    .replace(/\bsb\b/gi, 'somebody')
    .replace(/\bsth\b/gi, 'something')
    .replace(/…|\.\.\./g, ' ')
    .replace(/\s*\/\s*/g, ' or ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined';
}

function stopCurrentPlayback(): void {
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
}

function pickBestVoice(voices: SpeechSynthesisVoice[], accent: AccentType): SpeechSynthesisVoice | undefined {
  const accentLower = accent.toLowerCase();
  const langPrefix = accentLower.slice(0, 2);

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const lang = v.lang.toLowerCase();
    if (!lang.startsWith(langPrefix)) return -1000;

    let score = lang === accentLower ? 50 : 20;
    const name = v.name.toLowerCase();

    // 优先选择自然/神经/高品质人声
    if (/natural|neural|online|enhanced|premium/.test(name)) score += 60;
    if (/google/.test(name)) score += 45;
    if (/samantha|daniel|serena|kate|oliver|libby|sonia|aria|jenny|ava|allison|moira|tessa/.test(name)) {
      score += 35;
    }

    // 避开老旧生硬机械音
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

function fallbackSpeechSynthesis(text: string, accent: AccentType, rate: number): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = Math.max(0.65, Math.min(1.1, rate));
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const best = pickBestVoice(voices, accent);
    if (best) {
      utterance.voice = best;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // 某些嵌入式 WebView 可能静默拦截语音
  }
}

/**
 * 优先播放词典真人录音（英音 type=1 / 美音 type=2）；
 * 离线或加载失败时平滑回退到优选自然人声的 Web Speech API
 */
export function speakEnglish(
  term: string,
  accent: AccentType = 'en-GB',
  rate = 0.9
): void {
  if (!isSpeechSupported()) return;

  const cleaned = sanitizeForSpeech(term);
  if (!cleaned) return;

  stopCurrentPlayback();
  const seq = ++playSeq;

  const voiceType = accent === 'en-GB' ? 1 : 2;
  const audioUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(cleaned)}&type=${voiceType}`;

  const audio = new Audio(audioUrl);
  audio.preload = 'auto';
  // 常规词典录音语速自然，仅在用户主动点“慢速精听”时适当降速
  audio.playbackRate = rate < 0.8 ? 0.78 : 1.0;
  currentAudio = audio;

  let fellBack = false;
  const triggerFallback = () => {
    if (fellBack || seq !== playSeq) return;
    fellBack = true;
    if (currentAudio === audio) {
      currentAudio = null;
    }
    fallbackSpeechSynthesis(cleaned, accent, rate);
  };

  audio.addEventListener('error', triggerFallback, { once: true });

  const playPromise = audio.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      triggerFallback();
    });
  }
}
