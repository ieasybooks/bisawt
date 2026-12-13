"""Put mp3quran's v4 timings for a recording in check.ts's shape, checking they are for our files.

    python3 -I scripts/align/mp3quran_v4.py <read> [<read> ...]

mp3quran's v4 API (api.mp3quran.net/v4, release 2026.10.8, published 4
December 2026) times ayat, words, letters and phonemes by its own forced
alignment. Its recitation ids aren't v3's read ids; the folder code is shared:
read 133's folder .../audio/maher-muaiqly/r3/ is v4's "maher-muaiqly/r3". Each
recording's timings are one file on the CDN, with each surah's audio sha256,
which must be the file the builder downloaded into ~/.cache/bisawt/audio/<read>/.

A start there is where the ayah's first word begins, at the voice; ayah 0 is
the basmala. An ayah listed twice (a repeat) keeps its first time. Writes
~/.cache/bisawt/align/v4/<read>.json, and prints per read how many surahs'
audio matches ours and which surahs v4 left out or marked incomplete.
"""
import hashlib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.expanduser("~/.cache/bisawt")
API = "https://api.mp3quran.net/v4"
RELEASE = "2026.10.8"
CDN = f"https://cdn.mp3quran.net/timings/{RELEASE}/recitations"


def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(["curl", "-sSf", "-m", "300", "-o", path + ".part", url], check=True)
        os.rename(path + ".part", path)
    return json.load(open(path))


def main():
    reads = {r["id"]: r for r in json.load(open(os.path.join(ROOT, "mp3quran", "reads.json")))}
    repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    counts = [s["ayat"] for s in json.load(open(os.path.join(repo, "packages", "catalog", "src", "surahs.json")))]
    dl = os.path.join(ROOT, "align", "dl", "v4")
    for read in map(int, sys.argv[1:]):
        code = re.sub(r"^https://[^/]+/audio/|/$", "", reads[read]["folder_url"])
        recitation = fetch(f"{API}/recitations/{code}", os.path.join(dl, f"{code.replace('/', '-')}.recitation.json"))
        rid = recitation.get("data", recitation)["id"]
        surahs = fetch(f"{CDN}/{rid}.json", os.path.join(dl, f"{rid}.json"))["surahs"]
        out, same, notes = {}, 0, []
        for n in range(1, 115):
            file = os.path.join(ROOT, "audio", str(read), f"{n:03d}.mp3")
            entry = surahs.get(str(n))
            if not entry:
                notes.append(f"{n}: not timed")
                continue
            words = entry["word_timings"]
            if words["audio"]["sha256"] == hashlib.sha256(open(file, "rb").read()).hexdigest():
                same += 1
            else:
                notes.append(f"{n}: other audio")
            if words["timings"]["range"]["kind"] != "complete":
                notes.append(f"{n}: {words['timings']['range']['kind']}")
            first = {}
            for ayah, start, _ in entry["ayah_timings"]["ayahs"]:
                first.setdefault(ayah, start)
            missing = [a for a in range(1, counts[n - 1] + 1) if a not in first]
            if missing:
                notes.append(f"{n}: no timing for ayat {missing}")
            out[str(n)] = {"file": file, "basmala": first.get(0), "ayat": [first.get(a) for a in range(1, counts[n - 1] + 1)]}
        target = os.path.join(ROOT, "align", "v4", f"{read}.json")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        json.dump(out, open(target, "w"), indent=1)
        print(f"read {read} = v4 {rid} ({code}): {same} of 114 surahs on our audio; {'; '.join(notes) or 'nothing else'}", flush=True)


if __name__ == "__main__":
    main()
