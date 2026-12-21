#!/usr/bin/env python3
"""
Generate broadcast-grade official textbook audio for all Unit 1-7 entries:
- uk-f: en-GB-SoniaNeural (bright clear British female lead-in, 1st read)
- uk-m: en-GB-RyanNeural  (calm deeper British male falling tone, 2nd read)
- us-f: en-US-JennyNeural (bright clear American female lead-in, 1st read)
- us-m: en-US-AndrewNeural (warm deeper American male falling tone, 2nd read)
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
OUT_BASE = ROOT / "public" / "audio"

PHRASE_SPEECH_MAP = {
    "take sb's breath away": "take someone's breath away",
    "fight against sb / sth": "fight against",
    "give sb a lift": "give someone a lift",
    "share sth with sb": "share something with someone",
    "have sth in common": "have something in common",
    "lend (sb) a hand": "lend a hand",
    "as ... as ...": "as soon as",
    "feel free (to do sth)": "feel free to do something",
    "be connected with / to": "be connected with",
    "play a part (in sth)": "play a part in",
    "be home to sb / sth": "be home to",
    "play a role (in)": "play a role in",
    "pour sth into sth": "pour something into something",
    "along with sb / sth": "along with",
    "fill ... with ...": "fill with",
    "keep on doing sth": "keep on doing something",
    "stick to sth": "stick to something",
    "have (...) to do with sb / sth": "have to do with",
    "try one's best": "try one's best",
    "ready to do sth": "ready to do something",
    "run low (on sth)": "run low on something",
    "depend on / upon": "depend on",
}

VOICES = {
    "uk-f": {"voice": "en-GB-SoniaNeural", "rate": "-4%", "pitch": "+3Hz"},
    "uk-m": {"voice": "en-GB-RyanNeural", "rate": "-9%", "pitch": "-7Hz"},
    "us-f": {"voice": "en-US-JennyNeural", "rate": "-4%", "pitch": "+3Hz"},
    "us-m": {"voice": "en-US-AndrewNeural", "rate": "-9%", "pitch": "-7Hz"},
}


def to_speech_text(term: str) -> str:
    key = term.strip().lower().replace("’", "'")
    if key in PHRASE_SPEECH_MAP:
        return PHRASE_SPEECH_MAP[key]
    t = re.sub(r"\(([^)]+)\)", r"\1", term)
    t = re.sub(r"…|\.\.\.", " ", t)
    t = re.sub(r"\s*/.*$", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


def load_entries():
    raw = subprocess.check_output(
        [
            "node",
            "-e",
            (
                'import("./src/data/vocabPart1.ts").then(async ({VOCAB_PART_1}) => {'
                'const {VOCAB_PART_2} = await import("./src/data/vocabPart2.ts");'
                'console.log(JSON.stringify([...VOCAB_PART_1, ...VOCAB_PART_2].map(x => ({id: x.id, term: x.term}))));'
                "});"
            ),
        ],
        cwd=str(ROOT),
        text=True,
    )
    return json.loads(raw)


async def synth_one(sem: asyncio.Semaphore, entry_id: str, text: str, slot: str, cfg: dict):
    out_dir = OUT_BASE / slot
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{entry_id}.mp3"
    if out_path.exists() and out_path.stat().st_size > 1500:
        return True

    async with sem:
        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(
                    text,
                    voice=cfg["voice"],
                    rate=cfg["rate"],
                    pitch=cfg["pitch"],
                )
                tmp_path = out_path.with_suffix(".tmp")
                await comm.save(str(tmp_path))
                if tmp_path.exists() and tmp_path.stat().st_size > 1500:
                    tmp_path.replace(out_path)
                    return True
            except Exception as exc:
                if attempt == 3:
                    print(f"FAIL [{slot}] {entry_id} ({text}): {exc}", file=sys.stderr)
                await asyncio.sleep(0.6 * (attempt + 1))
    return False


async def main():
    entries = load_entries()
    print(f"Loaded {len(entries)} entries -> generating {len(entries) * len(VOICES)} textbook audio clips...")
    sem = asyncio.Semaphore(16)
    tasks = []
    for item in entries:
        text = to_speech_text(item["term"])
        for slot, cfg in VOICES.items():
            tasks.append(synth_one(sem, item["id"], text, slot, cfg))

    results = await asyncio.gather(*tasks)
    ok = sum(1 for r in results if r)
    fail = len(results) - ok
    total_bytes = sum(p.stat().st_size for p in OUT_BASE.rglob("*.mp3"))
    print(f"Done: {ok}/{len(results)} succeeded, {fail} failed. Total size: {total_bytes / (1024*1024):.2f} MB")
    if fail > 0:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
