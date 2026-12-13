"""Find where each of everyayah.com's ayah files sits inside mp3quran's whole-surah file.

    python3 -I scripts/align/locate.py <everyayah folder> <read> <surah> [<surah> ...]

Where everyayah's files were cut from the same recording as mp3quran's (Husary's
Husary_128kbps and read 118, Minshawi's Minshawy_Murattal_128kbps and read 112),
each ayah's file is found in the surah's file by normalised cross-correlation of
the two waveforms (one 8 kHz channel above 100 Hz, as the pause check hears
them), searching from where the previous ayah's file ended. The ayah starts where
its file's first sample lands: the cut everyayah made, inside the pause.

Writes ~/.cache/bisawt/align/located/<folder>-<read>.json in the shape check.ts
reads, with each ayah's correlation, 1 for an identical waveform; under 0.6
the ayah is reported as not found and left out of the surah.
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy.signal import fftconvolve

ROOT = os.path.expanduser("~/.cache/bisawt/align")
RATE = 8000
FOUND = 0.6
# How far past the end of the previous ayah's file to look for the next one.
AHEAD_S = 60
BEHIND_S = 5

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from everyayah_join import ayah_counts, download  # noqa: E402


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", str(RATE),
                          "-af", "highpass=f=100", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def best_match(whole, clip, lo, hi):
    """The offset in [lo, hi] where `clip` correlates best with `whole`, and how well (normalised, -1 to 1)."""
    lo, hi = max(0, lo), min(len(whole) - len(clip), hi)
    if hi < lo:
        return None, 0.0
    segment = whole[lo: hi + len(clip)]
    c = fftconvolve(segment, clip[::-1], mode="valid")
    energy = np.sqrt(np.maximum(fftconvolve(segment ** 2, np.ones(len(clip)), mode="valid"), 1e-12))
    ncc = c / (energy * (np.linalg.norm(clip) + 1e-12))
    i = int(np.argmax(ncc))
    return lo + i, float(ncc[i])


def main():
    folder, read, surahs = sys.argv[1], int(sys.argv[2]), [int(s) for s in sys.argv[3:]]
    counts = ayah_counts()
    out_path = os.path.join(ROOT, "located", f"{folder}-{read}.json")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    result = json.load(open(out_path)) if os.path.exists(out_path) else {}
    for surah in surahs:
        file = os.path.expanduser(f"~/.cache/bisawt/audio/{read}/{surah:03d}.mp3")
        whole = load(file)
        starts, scores, missing = [], [], []
        expected = 0
        for ayah in range(1, counts[surah - 1] + 1):
            clip = load(download(folder, f"{surah:03d}{ayah:03d}.mp3"))
            at, score = best_match(whole, clip, expected - BEHIND_S * RATE, expected + AHEAD_S * RATE)
            if score < FOUND:
                at, score = best_match(whole, clip, 0, len(whole))
            if score < FOUND:
                missing.append(ayah)
                starts.append(None)
            else:
                starts.append(round(at * 1000 / RATE))
                expected = at + len(clip)
            scores.append(round(score, 3))
        found = [s for s in starts if s is not None]
        order = all(b > a for a, b in zip(found, found[1:]))
        result[str(surah)] = {"file": file, "basmala": None, "ayat": starts, "ncc": scores, "duration": round(len(whole) * 1000 / RATE)}
        print(f"{surah:3d}: {len(found)} of {len(starts)} ayat found, correlation {min(scores):.2f}–{max(scores):.2f} "
              f"(median {np.median(scores):.2f}){'' if order else ', OUT OF ORDER'}{f', not found: {missing}' if missing else ''}", flush=True)
        json.dump(result, open(out_path, "w"), indent=1)


if __name__ == "__main__":
    main()
