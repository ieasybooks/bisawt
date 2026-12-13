"""Join everyayah.com's one-file-per-ayah recordings into one constant-bitrate MP3 per surah.

    python3 -I scripts/align/everyayah_join.py <folder> <surah> [<surah> ...] [--kbps 128]

Each ayah's file is downloaded once into ~/.cache/bisawt/align/dl/everyayah/<folder>/
(three at a time). A surah is its basmala (the folder's SSS000.mp3, else
bismillah.mp3, else 001001.mp3; none in Al-Fatihah, where it is ayah 1, or in
At-Tawbah) and then its ayat, decoded with ffmpeg, put end to end and encoded
once with LAME at a constant bitrate. Each ayah starts where its file does, so
its time in the joined file is exact by construction.

Writes ~/.cache/bisawt/align/joined/<folder>/SSS.mp3 and timings.json, in the
catalog's shape (ms from the start of the file), and prints what each join
looks like: the silence either side of it and the jump between the last sample
of one file and the first of the next (a click if the step is loud against the
silence around it).
"""
import argparse
import concurrent.futures
import json
import os
import subprocess
import sys

import numpy as np

BASE = "https://everyayah.com/data"
ROOT = os.path.expanduser("~/.cache/bisawt/align")
RATE = 44100
FRAME = RATE // 100  # 10 ms
# Quieter than this, a 10 ms frame is silence. Recitation sits around -20 dBFS;
# the files' room noise between words around -60.
SILENCE_DB = -45


def ayah_counts():
    return json.load(open(os.path.join(ROOT, "dl", "everyayah-recitations.js")))["ayahCount"]


def listing(folder):
    survey = json.load(open(os.path.join(ROOT, "dl", "everyayah-survey.json")))
    entry = next((r for r in survey if r["folder"] == folder), None)
    if not entry:
        sys.exit(f"{folder} is not in everyayah-survey.json: run everyayah_survey.py {folder} first")
    return set(entry["extras"])


def download(folder, name):
    path = os.path.join(ROOT, "dl", "everyayah", folder, name)
    if os.path.exists(path):
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for attempt in range(3):
        r = subprocess.run(["curl", "-sSf", "-m", "120", "-o", path + ".part", f"{BASE}/{folder}/{name}"], capture_output=True)
        if r.returncode == 0:
            os.rename(path + ".part", path)
            return path
    raise RuntimeError(f"{folder}/{name}: {r.stderr.decode().strip()}")


def decode(path):
    """Stereo float32 at 44.1 kHz. ffmpeg drops the encoder's delay and padding when a LAME tag gives them."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-map", "0:a:0", "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)


def levels(pcm):
    """dBFS of each 10 ms frame, both channels together."""
    n = len(pcm) // FRAME
    power = (pcm[: n * FRAME] ** 2).reshape(n, FRAME * 2).mean(axis=1)
    return 10 * np.log10(power + 1e-12)


def edges(pcm):
    """How long each end stays silent, in ms, and how loud its outermost 10 ms are."""
    db = levels(pcm)
    loud = np.flatnonzero(db > SILENCE_DB)
    if not len(loud):
        return {"lead": len(db) * 10, "trail": len(db) * 10, "first_db": float(db[0]), "last_db": float(db[-1])}
    return {"lead": int(loud[0]) * 10, "trail": int(len(db) - 1 - loud[-1]) * 10,
            "first_db": float(db[0]), "last_db": float(db[-1])}


def basmala_file(surah, extras):
    if surah in (1, 9):
        return None
    for name in (f"{surah:03d}000.mp3", "bismillah.mp3"):
        if name in extras:
            return name
    return "001001.mp3"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("surahs", nargs="+", type=int)
    ap.add_argument("--kbps", type=int, default=128)
    a = ap.parse_args()

    counts = ayah_counts()
    extras = listing(a.folder)
    out_dir = os.path.join(ROOT, "joined", a.folder)
    os.makedirs(out_dir, exist_ok=True)
    timings_path = os.path.join(out_dir, "timings.json")
    timings = json.load(open(timings_path)) if os.path.exists(timings_path) else {}

    for surah in a.surahs:
        names = [basmala_file(surah, extras)] + [f"{surah:03d}{n:03d}.mp3" for n in range(1, counts[surah - 1] + 1)]
        with concurrent.futures.ThreadPoolExecutor(3) as pool:
            paths = list(pool.map(lambda name: name and download(a.folder, name), names))
        pieces, starts, joins = [], [], []
        at = 0
        for name, path in zip(names, paths):
            if not path:
                starts.append(None)
                continue
            pcm = decode(path)
            e = edges(pcm)
            if pieces:
                previous = pieces[-1]
                step = float(np.abs(pcm[0] - previous[-1]).max())
                joins.append({"before": name, "gap": previous_edges["trail"] + e["lead"], "step_db": 20 * np.log10(step + 1e-9),
                              "end_db": previous_edges["last_db"], "start_db": e["first_db"]})
            starts.append(round(at * 1000 / RATE))
            pieces.append(pcm)
            previous_edges = e
            at += len(pcm)
        joined = np.concatenate(pieces)
        mp3 = os.path.join(out_dir, f"{surah:03d}.mp3")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-",
                        "-c:a", "libmp3lame", "-b:a", f"{a.kbps}k", mp3], input=joined.tobytes(), check=True)
        timings[str(surah)] = {"file": mp3, "basmala": starts[0], "ayat": starts[1:], "duration": round(len(joined) * 1000 / RATE)}
        gaps = [j["gap"] for j in joins]
        clicks = [j for j in joins if j["step_db"] > max(j["end_db"], j["start_db"]) + 20 and j["step_db"] > -50]
        loud_edges = [j for j in joins if j["end_db"] > SILENCE_DB or j["start_db"] > SILENCE_DB]
        print(f"{surah:3d}: {len(names) - (names[0] is None)} files, {len(joined) / RATE:7.1f} s; silence at the joins "
              f"{min(gaps)}–{max(gaps)} ms (median {int(np.median(gaps))}); voice at a join: {len(loud_edges)}; clicks: {len(clicks)}")
        for j in loud_edges + clicks:
            print(f"     before {j['before']}: ends at {j['end_db']:.0f} dB, starts at {j['start_db']:.0f} dB, step {j['step_db']:.0f} dB")
    json.dump(timings, open(timings_path, "w"), indent=1)


if __name__ == "__main__":
    main()
