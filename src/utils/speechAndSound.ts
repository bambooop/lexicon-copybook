import type { AccentType } from '../types/vocab';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
 * 轻柔的拟真笔尖/木质节拍滴答声，绝不刺耳
 */
export function playTactileTick(kind: 'stamp' | 'complete' | 'error' | 'chime', enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  if (kind === 'stamp') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } else if (kind === 'complete') {
    // 温和双音和弦，代表一个词抄写完成
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, now + idx * 0.065);
      g.gain.setValueAtTime(0.06, now + idx * 0.065);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.22);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(now + idx * 0.065);
      o.stop(now + idx * 0.065 + 0.24);
    });
  } else if (kind === 'chime') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  } else {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.linearRampToValueAtTime(150, now + 0.12);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }
}

/**
 * 清理短语中的省略号/占位符，使 TTS 朗读自然流畅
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
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakEnglish(
  term: string,
  accent: AccentType = 'en-GB',
  rate = 0.9
): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(sanitizeForSpeech(term));
    utterance.lang = accent;
    utterance.rate = rate;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const exactVoice =
      voices.find((v) => v.lang.toLowerCase() === accent.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(accent.slice(0, 2).toLowerCase()));
    if (exactVoice) {
      utterance.voice = exactVoice;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // 某些嵌入式 WebView 可能静默拦截语音
  }
}
