import { useEffect, useRef, useState } from 'react';
import { Download, Moon, Pause, Play, Repeat, Timer, X } from 'lucide-react';
import { formatClock } from '../utils/budgetEngine';

interface SleepAlbum {
  id: string;
  file: string;
  downloadName: string;
  title: string;
  subtitle: string;
  count: number;
  estDuration: string;
}

const SLEEP_ALBUMS: SleepAlbum[] = [
  {
    id: 'tier20',
    file: './sleep-audio/01_sleep_tier20_28words.mp3',
    downloadName: '01_睡前攻坚28词_Unit1-7.mp3',
    title: '01 · 攻坚 28 词（睡前单曲循环版）',
    subtitle: '英音女声领读 → 温柔中文报义 → 沉稳男声异调二读',
    count: 28,
    estDuration: '04:26 · 1.3 MB',
  },
  {
    id: 'tier5',
    file: './sleep-audio/02_sleep_tier5_115items.mp3',
    downloadName: '02_睡前核心115项_Unit1-7.mp3',
    title: '02 · 核心 115 词与短语（睡前磨耳版）',
    subtitle: '覆盖 Unit 1–7 全部核心高频词与必考固定搭配',
    count: 115,
    estDuration: '16:54 · 4.8 MB',
  },
  {
    id: 'tier1',
    file: './sleep-audio/03_sleep_tier1_150items.mp3',
    downloadName: '03_睡前过眼150项_Unit1-7.mp3',
    title: '03 · 过眼 150 项（已抄巩固回顾版）',
    subtitle: '温和复习已经手写过的 150 项基础与拓展词',
    count: 150,
    estDuration: '21:17 · 6.1 MB',
  },
  {
    id: 'all',
    file: './sleep-audio/00_sleep_all_293items.mp3',
    downloadName: '00_Unit1-7全量293项_睡前磨耳合集.mp3',
    title: '00 · Unit 1–7 全量 293 项完整合集',
    subtitle: '按攻坚 → 核心 → 过眼编排，配合睡眠定时闭眼听完',
    count: 293,
    estDuration: '42:09 · 12.1 MB',
  },
];

interface SleepAudioModalProps {
  open: boolean;
  onClose: () => void;
}

export function SleepAudioModal({ open, onClose }: SleepAudioModalProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [selectedId, setSelectedId] = useState<string>('tier20');
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopOne, setLoopOne] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  // 睡眠定时（秒），null 表示不限时
  const [sleepTimerSec, setSleepTimerSec] = useState<number | null>(20 * 60);

  const activeAlbum = SLEEP_ALBUMS.find((a) => a.id === selectedId) ?? SLEEP_ALBUMS[0];

  // MediaSession 锁屏通知栏控制支持（手机锁屏也能切停、看专辑名）
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeAlbum.title,
        artist: 'LEXICON · 月考词帖',
        album: '八年级上册 Unit 1–7 睡前磨耳',
      });
    } catch {
      // ignore unsupported MediaMetadata
    }
  }, [activeAlbum]);

  // 睡眠定时倒计时 + 最后 5 秒柔和音量淡出
  useEffect(() => {
    if (!isPlaying || sleepTimerSec === null) return;
    const id = window.setInterval(() => {
      setSleepTimerSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          const el = audioRef.current;
          if (el) {
            el.pause();
            el.volume = 1;
          }
          setIsPlaying(false);
          return null;
        }
        // 最后 5 秒平滑渐弱音量，避免突然戛然而止惊醒
        if (prev <= 6 && audioRef.current) {
          audioRef.current.volume = Math.max(0.15, (prev - 1) / 5);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying, sleepTimerSec]);

  const handleSelectAlbum = (album: SleepAlbum, autoPlay = false) => {
    setSelectedId(album.id);
    setCurrentTime(0);
    setDuration(0);
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.src = album.file;
    el.volume = 1;
    el.load();
    if (autoPlay) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      setIsPlaying(false);
    }
  };

  const handleTogglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.volume = 1;
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  return (
    <>
      {/* 始终挂载的 audio 标签：哪怕关闭弹窗继续切回词表，或者手机锁屏，睡前音频也不会中断！ */}
      <audio
        ref={audioRef}
        src={activeAlbum.file}
        loop={loopOne}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          if (!loopOne) setIsPlaying(false);
        }}
      />

      {open && (
        <div className="modal-backdrop no-print" onClick={onClose} role="dialog" aria-modal="true" aria-label="睡前磨耳音频包">
          <div className="modal-card sleep-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Moon size={18} strokeWidth={1.7} style={{ color: 'var(--accent-primary)' }} />
                <div>
                  <div className="modal-title">睡前磨耳 MP3 音频包</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-tertiary)' }}>
                    柔和母带处理（女声英音 → 温柔中文报义 → 沉稳男声二读）· 支持锁屏听或下载离线 MP3
                  </div>
                </div>
              </div>
              <button type="button" className="micro-toggle" onClick={onClose} aria-label="关闭">
                <X size={16} />
              </button>
            </div>

            {/* 嵌入式极简黑胶/磁带风格播放器 */}
            <div className="sleep-player-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                    {activeAlbum.title}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                    {activeAlbum.subtitle}
                  </div>
                </div>

                <button
                  type="button"
                  className={isPlaying ? 'btn-solid' : 'btn-accent'}
                  onClick={handleTogglePlay}
                  style={{ flexShrink: 0 }}
                >
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                  <span>{isPlaying ? '暂停' : '锁屏试听'}</span>
                </button>
              </div>

              {/* 进度条 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="sleep-time-mono">{formatClock(currentTime)}</span>
                <input
                  type="range"
                  className="sleep-scrubber"
                  min={0}
                  max={Math.max(1, duration)}
                  step={1}
                  value={Math.min(currentTime, duration || 1)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (audioRef.current) audioRef.current.currentTime = v;
                    setCurrentTime(v);
                  }}
                />
                <span className="sleep-time-mono">
                  {duration > 0 ? formatClock(duration) : activeAlbum.estDuration}
                </span>
              </div>

              {/* 定时关闭与循环控制 */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ink-secondary)' }}>
                    <Timer size={13} />
                    <span>睡眠定时：</span>
                  </span>
                  {[
                    { label: '10分钟', sec: 10 * 60 },
                    { label: '20分钟', sec: 20 * 60 },
                    { label: '30分钟', sec: 30 * 60 },
                    { label: '不限', sec: null },
                  ].map((opt) => {
                    const isActive =
                      opt.sec === null
                        ? sleepTimerSec === null
                        : sleepTimerSec !== null &&
                          Math.abs(sleepTimerSec - opt.sec) <= 59 &&
                          !isPlaying;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        className={`unit-chip ${isActive ? 'active' : ''}`}
                        onClick={() => setSleepTimerSec(opt.sec)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                  {sleepTimerSec !== null && (
                    <span className="sleep-countdown-pill">
                      {formatClock(sleepTimerSec)} 后渐弱停止
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className={`micro-toggle ${loopOne ? 'active' : ''}`}
                  onClick={() => setLoopOne((v) => !v)}
                >
                  <Repeat size={12} />
                  <span>{loopOne ? '单辑循环中' : '播完即停'}</span>
                </button>
              </div>
            </div>

            {/* 4 个 MP3 专辑选择与直接下载 */}
            <div className="sleep-album-list">
              {SLEEP_ALBUMS.map((album) => {
                const isCurrent = album.id === activeAlbum.id;
                return (
                  <div
                    key={album.id}
                    className={`sleep-album-row ${isCurrent ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="sleep-album-main"
                      onClick={() => handleSelectAlbum(album, true)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="unit-tag">{album.count}词</span>
                        <strong style={{ fontSize: 13.5 }}>{album.title}</strong>
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--ink-tertiary)' }}>
                        {album.estDuration} · 点击立即播放
                      </span>
                    </button>

                    <a
                      href={album.file}
                      download={album.downloadName}
                      className="micro-toggle"
                      style={{ textDecoration: 'none', flexShrink: 0 }}
                      title={`下载 ${album.downloadName} 到手机本地音乐`}
                    >
                      <Download size={13} />
                      <span>下载 MP3</span>
                    </a>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: 12, color: 'var(--ink-tertiary)', lineHeight: 1.5 }}>
              提示：点右上角「下载 MP3」可存到手机本地音乐/网易云/系统播放器离线听；若直接在网页里点「锁屏试听」，建议同时把右上角主题切到「<strong>深夜</strong>」，关闭此弹窗后音频仍会继续播放。
            </div>
          </div>
        </div>
      )}
    </>
  );
}
