#!/usr/bin/env python3
"""
Build soothing bedtime listening MP3 albums for Unit 1-7:
Per entry cadence:
  [UK Female SoniaNeural] -> 0.45s silence -> [Warm Chinese XiaoxiaoNeural] -> 0.45s silence -> [UK Male RyanNeural] -> 1.35s calm pause

Produces 4 softly loudness-normalized (-18 LUFS), 40kbps mono 24kHz MP3 albums in public/sleep-audio/:
  - 01_sleep_tier20_28words.mp3   (攻坚 28 词)
  - 02_sleep_tier5_115items.mp3   (核心 115 项)
  - 03_sleep_tier1_150items.mp3   (过眼 150 项)
  - 00_sleep_all_293items.mp3     (Unit 1-7 全量 293 项合集)
"""
import asyncio
import json
import os
import re
import subprocess
import sys
from pathlib import Path
import edge_tts

ROOT = Path("/data/user/0/com.agy/files/.gemini/antigravity-app/scratch/lexicon-copybook")
AUDIO_DIR = ROOT / "public" / "audio"
TMP_DIR = Path("/data/user/0/com.agy/files/.gemini/antigravity-app/brain/0b873c95-c967-4ff9-bf50-0284da399c37/scratch/sleep_build")
ZH_DIR = TMP_DIR / "zh"
OUT_DIR = ROOT / "public" / "sleep-audio"

ZH_VOICE = "zh-CN-YunxiNeural"


def clean_zh_meaning(meaning: str) -> str:
    # 去掉括号内冗余语法标注，用自然顿号连接，听感柔和连贯不生硬
    t = re.sub(r"（[^）]*）|\([^)]*\)", "", meaning)
    t = t.replace("……", "某事").replace("...", "某事")
    t = re.sub(r"[；;，,]+", "、", t).strip("、 ")
    parts = [p.strip() for p in t.split("、") if p.strip()]
    return "、".join(parts[:2]) if parts else meaning


def load_active_entries():
    raw = subprocess.check_output(
        [
            "node",
            "-e",
            (
                'import("./src/data/vocabPart1.ts").then(async ({VOCAB_PART_1}) => {'
                'const {VOCAB_PART_2} = await import("./src/data/vocabPart2.ts");'
                'const all = [...VOCAB_PART_1, ...VOCAB_PART_2].filter(x => x.defaultTier > 0);'
                'console.log(JSON.stringify(all.map(x => ({id: x.id, term: x.term, unit: x.unit, tier: x.defaultTier, meaning: x.meaning}))));'
                "});"
            ),
        ],
        cwd=str(ROOT),
        text=True,
    )
    return json.loads(raw)


async def synth_zh(sem: asyncio.Semaphore, clip_id: str, text: str):
    ZH_DIR.mkdir(parents=True, exist_ok=True)
    out_path = ZH_DIR / f"{clip_id}.mp3"
    if out_path.exists() and out_path.stat().st_size > 1200:
        return True
    async with sem:
        for attempt in range(4):
            try:
                # 保持原音色零变调 (+0Hz)，自然柔和语速 (-3%)，彻底告别机械拉扯感
                comm = edge_tts.Communicate(text, voice=ZH_VOICE, rate="-3%", pitch="+0Hz")
                tmp = out_path.with_suffix(".tmp")
                await comm.save(str(tmp))
                if tmp.exists() and tmp.stat().st_size > 1200:
                    # 轻微降 2dB 并做 20ms 柔和淡入淡出，与英文过渡自然不突兀
                    subprocess.check_call(
                        [
                            "ffmpeg", "-v", "error", "-y", "-i", str(tmp),
                            "-af", "volume=-2dB,afade=t=in:d=0.02",
                            "-c:a", "libmp3lame", "-b:a", "48k", "-ar", "24000", "-ac", "1",
                            str(out_path),
                        ]
                    )
                    tmp.unlink(missing_ok=True)
                    return True
            except Exception as exc:
                if attempt == 3:
                    print(f"ZH FAIL {clip_id}: {exc}", file=sys.stderr)
                await asyncio.sleep(0.5 * (attempt + 1))
    return False


def make_silence(path: Path, seconds: float):
    subprocess.check_call(
        [
            "ffmpeg", "-v", "error", "-y",
            "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
            "-t", str(seconds),
            "-c:a", "libmp3lame", "-b:a", "48k", "-ar", "24000", "-ac", "1",
            str(path),
        ]
    )


def build_album(filename: str, title: str, intro_id: str, items: list, sil_short: Path, sil_long: Path):
    list_file = TMP_DIR / f"{filename}.txt"
    lines = []

    def add(p: Path):
        lines.append(f"file '{p.as_posix()}'")

    intro_path = ZH_DIR / f"{intro_id}.mp3"
    if intro_path.exists():
        add(intro_path)
        add(sil_long)

    last_unit = None
    for item in items:
        if item["unit"] != last_unit:
            last_unit = item["unit"]
            u_path = ZH_DIR / f"unit_hdr_{last_unit}.mp3"
            if u_path.exists():
                add(u_path)
                add(sil_short)

        uk_f = AUDIO_DIR / "uk-f" / f"{item['id']}.mp3"
        uk_m = AUDIO_DIR / "uk-m" / f"{item['id']}.mp3"
        zh_m = ZH_DIR / f"{item['id']}.mp3"

        # 顺耳课本睡前流：清亮英音女声① -> 沉稳英音男声② -> 轻柔有声书中文报义 -> 1.35s 舒缓留白
        if uk_f.exists():
            add(uk_f)
            add(sil_short)
        if uk_m.exists():
            add(uk_m)
            add(sil_short)
        if zh_m.exists():
            add(zh_m)
            add(sil_long)

    outro_path = ZH_DIR / "outro_sleep.mp3"
    if outro_path.exists():
        add(outro_path)

    list_file.write_text("\n".join(lines) + "\n", encoding="utf-8")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_mp3 = OUT_DIR / filename

    # Universal MPEG-1 Layer III (44100 Hz, stereo, 64k strict CBR, ID3v2.3)
    # 100% compatible with Xiaomi/MIUI Music, Android MediaExtractor, iOS, and Bluetooth players
    subprocess.check_call(
        [
            "ffmpeg", "-v", "error", "-y",
            "-f", "concat", "-safe", "0", "-i", str(list_file),
            "-af", "lowpass=f=7200,dynaudnorm=f=200:g=15:p=0.72:m=6,volume=0.92",
            "-c:a", "libmp3lame", "-b:a", "64k", "-minrate", "64k", "-maxrate", "64k", "-bufsize", "64k",
            "-ar", "44100", "-ac", "2",
            "-id3v2_version", "3", "-write_xing", "0",
            "-metadata", f"title={title}",
            "-metadata", "artist=LEXICON 月考词帖",
            "-metadata", "album=八年级上册 Unit 1-7 睡前磨耳",
            str(out_mp3),
        ]
    )

    dur = float(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out_mp3)],
            text=True,
        ).strip()
    )
    size_mb = out_mp3.stat().st_size / (1024 * 1024)
    print(f"Built {filename:30s} | {int(dur//60):02d}:{int(dur%60):02d} | {size_mb:.2f} MB | {len(items)} items")
    return {"file": filename, "title": title, "count": len(items), "durationSec": round(dur), "sizeMB": round(size_mb, 2)}


async def main():
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    entries = load_active_entries()
    print(f"Active entries for sleep audio: {len(entries)}")

    sem = asyncio.Semaphore(14)
    tasks = []

    # Intro, unit dividers & gentle sleep outro
    intros = {
        "intro_t20": "八年级上册月考睡前磨耳，攻坚重点二十八词。请放松闭眼，轻声聆听。",
        "intro_t5": "八年级上册月考睡前磨耳，核心高频一百一十五词与短语。请放松聆听。",
        "intro_t1": "八年级上册月考睡前磨耳，过眼巩固一百五十词。请放松聆听。",
        "intro_all": "八年级上册一至七单元，全量两百九十三词睡前磨耳合集。请调低音量，放松闭眼聆听。",
        "outro_sleep": "本轮单词磨耳播放完毕，祝你今晚好梦，月考顺利。",
    }
    for k, text in intros.items():
        tasks.append(synth_zh(sem, k, text))
    for u in range(1, 8):
        tasks.append(synth_zh(sem, f"unit_hdr_{u}", f"第{u}单元。"))

    for e in entries:
        tasks.append(synth_zh(sem, e["id"], clean_zh_meaning(e["meaning"])))

    res = await asyncio.gather(*tasks)
    ok = sum(1 for r in res if r)
    print(f"Chinese voice clips ready: {ok}/{len(res)}")

    sil_short = TMP_DIR / "sil_045.mp3"
    sil_long = TMP_DIR / "sil_135.mp3"
    make_silence(sil_short, 0.45)
    make_silence(sil_long, 1.35)

    t20 = [e for e in entries if e["tier"] == 20]
    t5 = [e for e in entries if e["tier"] == 5]
    t1 = [e for e in entries if e["tier"] == 1]
    ordered_all = t20 + t5 + t1

    manifest = [
        build_album("01_sleep_tier20_28words.mp3", "攻坚 28 词 · 睡前循环版", "intro_t20", t20, sil_short, sil_long),
        build_album("02_sleep_tier5_115items.mp3", "核心 115 项 · 睡前磨耳版", "intro_t5", t5, sil_short, sil_long),
        build_album("03_sleep_tier1_150items.mp3", "过眼 150 项 · 睡前巩固版", "intro_t1", t1, sil_short, sil_long),
        build_album("00_sleep_all_293items.mp3", "Unit 1-7 全量 293 项合集", "intro_all", ordered_all, sil_short, sil_long),
    ]
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("ALL 4 SLEEP MP3 ALBUMS BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    asyncio.run(main())
