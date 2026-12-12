"""Which recitations everyayah.com has one file per ayah for, and how whole they are.

    python3 -I scripts/align/everyayah_survey.py [folder ...]

For each folder it reads the server's directory listing (one request, kept in
~/.cache/bisawt/align/dl/everyayah/<folder>.index.html), counts the files named
SSSAAA.mp3 against the 6,236 ayat, lists the other files (a separate basmala or
isti'adha), and reads the first 8 KB of three ayat (2:255, 36:1, 114:1) for the
bitrate, sample rate and whether a LAME tag marks the bitrate variable. Prints
a Markdown table.
"""
import json
import os
import re
import subprocess
import sys

BASE = "https://everyayah.com/data"
CACHE = os.path.expanduser("~/.cache/bisawt/align/dl/everyayah")
SAMPLES = ["002255", "036001", "114001"]

KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
RATES = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]}


def ayah_counts():
    path = os.path.join(CACHE, "..", "everyayah-recitations.js")
    return json.load(open(path))["ayahCount"]


def fetch(url, path=None, head=None):
    """curl rather than urllib, which tries the server's IPv6 address first and fails here."""
    command = ["curl", "-sSf", "-m", "120", url] + (["-r", f"0-{head - 1}"] if head else [])
    data = subprocess.run(command, capture_output=True, check=True).stdout
    if path:
        open(path, "wb").write(data)
    return data


def listing(folder):
    path = os.path.join(CACHE, f"{folder}.index.html")
    if not os.path.exists(path):
        fetch(f"{BASE}/{folder}/", path)
    html = open(path, encoding="utf-8", errors="replace").read()
    rows = re.findall(r'<span class="name">([^<]+)</span>.*?<td data-order="(-?\d+)"', html, re.S)
    return {name: int(size) for name, size in rows}


def first_frame(data):
    """Bitrate, sample rate, channels and the LAME tag of the first MPEG frame."""
    at = 0
    if data[:3] == b"ID3":
        at = 10 + ((data[6] & 0x7F) << 21 | (data[7] & 0x7F) << 14 | (data[8] & 0x7F) << 7 | (data[9] & 0x7F))
    while at + 4 < len(data):
        b1, b2 = data[at + 1], data[at + 2]
        version = (b1 >> 3) & 3
        if data[at] == 0xFF and (b1 & 0xE0) == 0xE0 and version != 1 and ((b1 >> 1) & 3) == 1:
            mpeg1 = version == 3
            kbps = (KBPS_V1 if mpeg1 else KBPS_V2)[b2 >> 4]
            rate = RATES[version][(b2 >> 2) & 3] if ((b2 >> 2) & 3) < 3 else 0
            if kbps and rate:
                mono = data[at + 3] >> 6 == 3
                side = (17 if mono else 32) if mpeg1 else (9 if mono else 17)
                tag = data[at + 4 + side: at + 8 + side].decode("latin-1")
                return {"kbps": kbps, "rate": rate, "mono": mono, "tag": tag if tag in ("Xing", "Info") else None}
        at += 1
    return None


def survey(folder, counts):
    files = listing(folder)
    expected = {f"{s:03d}{a:03d}.mp3" for s, n in enumerate(counts, 1) for a in range(1, n + 1)}
    missing = sorted(expected - files.keys())
    extras = sorted(k for k in files if k not in expected)
    frames = []
    for sample in SAMPLES:
        if f"{sample}.mp3" in files:
            frame = first_frame(fetch(f"{BASE}/{folder}/{sample}.mp3", head=8192))
            if frame:
                frames.append(frame)
    return {
        "folder": folder,
        "ayat": len(expected) - len(missing),
        "missing": missing,
        "extras": extras,
        "bytes": sum(files.get(k, 0) for k in expected),
        "frames": frames,
    }


def describe(frames):
    kinds = sorted({f"{f['kbps']} kbps {f['rate'] / 1000:g} kHz {'mono' if f['mono'] else 'stereo'}"
                    f"{', VBR' if f['tag'] == 'Xing' else ''}" for f in frames})
    return "; ".join(kinds) or "?"


def main():
    counts = ayah_counts()
    folders = sys.argv[1:] or sorted(f[: -len(".index.html")] for f in os.listdir(CACHE) if f.endswith(".index.html"))
    results = [survey(folder, counts) for folder in folders]
    json.dump(results, open(os.path.join(CACHE, "..", "everyayah-survey.json"), "w"), indent=1)
    print("| folder | ayat | missing | other files | GB | first frames (2:255, 36:1, 114:1) |")
    print("|---|---|---|---|---|---|")
    for r in results:
        missing = ", ".join(m[:-4] for m in r["missing"][:6]) + (" …" if len(r["missing"]) > 6 else "")
        extras = ", ".join(r["extras"][:4]) + (" …" if len(r["extras"]) > 4 else "")
        print(f"| {r['folder']} | {r['ayat']} | {missing or '—'} | {extras or '—'} | {r['bytes'] / 1e9:.2f} | {describe(r['frames'])} |")


if __name__ == "__main__":
    main()
