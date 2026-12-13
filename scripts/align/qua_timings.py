"""Put Quranic Universal Audio's published timings for an mp3quran recording in check.ts's shape.

    python3 -I scripts/align/qua_timings.py <release zip> <read>

QUA (github.com/QUD-Technologies/quranic-universal-audio) force-aligns many
recordings, mp3quran's among them, and publishes each one's timings as a zip:
catalog.json (the surah files' addresses) and verse_timestamps.json.gz, rows of
[surah:ayah, start ms, end ms, canonical, silence after]. A start there is where
the ayah's voice begins. An ayah the reciter repeats has a row per time; the
first is kept. This checks that the zip's files are the recording's folder on
mp3quran, and writes ~/.cache/bisawt/align/qua/<read>.json, its files being
the builder's downloads in ~/.cache/bisawt/audio/<read>/.
"""
import gzip
import io
import json
import os
import sys
import zipfile
from collections import Counter

ROOT = os.path.expanduser("~/.cache/bisawt")


def main():
    path, read = sys.argv[1], int(sys.argv[2])
    archive = zipfile.ZipFile(path)
    name = lambda suffix: next(n for n in archive.namelist() if n.endswith(suffix))
    catalog = json.load(archive.open(name("catalog.json")))
    reads = json.load(open(os.path.join(ROOT, "mp3quran", "reads.json")))
    folder = next(r["folder_url"] for r in reads if r["id"] == read)
    urls = catalog["audio"]["chapter_urls"]
    if not all(u.startswith(folder) for u in urls.values()):
        sys.exit(f"{path} is not read {read} ({folder}): {next(iter(urls.values()))}")
    rows = json.load(gzip.open(io.BytesIO(archive.read(name("verse_timestamps.json.gz")))))["rows"]
    first = {}
    for ref, start, *_ in rows:
        first.setdefault(ref, start)
    counts = json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                                         "packages", "catalog", "src", "surahs.json")))
    out = {}
    for surah, info in enumerate(counts, 1):
        out[str(surah)] = {
            "file": os.path.join(ROOT, "audio", str(read), f"{surah:03d}.mp3"),
            "basmala": None,
            "ayat": [first.get(f"{surah}:{ayah}") for ayah in range(1, info["ayat"] + 1)],
        }
    os.makedirs(os.path.join(ROOT, "align", "qua"), exist_ok=True)
    target = os.path.join(ROOT, "align", "qua", f"{read}.json")
    json.dump(out, open(target, "w"), indent=1)
    missing = [f"{s}:{i + 1}" for s, v in out.items() for i, at in enumerate(v["ayat"]) if at is None]
    print(f"wrote {target}; {sum(len(v['ayat']) for v in out.values()) - len(missing)} ayat, missing {missing or 'none'}; "
          f"repeated: {sorted(ref for ref, n in Counter(r[0] for r in rows).items() if n > 1) or 'none'}")


if __name__ == "__main__":
    main()
