"""Force-align the Quran's text to whole-surah recordings, to find where each ayah starts.

    python3 -I scripts/align/align.py <read> <surah> [<surah> ...] [--model quran|mms] [--device cuda|cpu]
        [--files <dir with SSS.mp3>] [--out <json>]

A CTC acoustic model (wav2vec2) hears the recording in 30-second windows, each
with 2 s of context either side, and gives every 20 ms frame a probability for
each letter and for silence ("blank"). The surah's text is then laid over those
frames with the Viterbi algorithm, letter by letter in order (forced alignment).
Each ayah starts at the first frame of its first letter, less a short lead into
the pause before it.

What the recitation has and the text doesn't is taken by a "star" that matches
any sound at a fixed cost per frame: one before the basmala (the isti'adha, a
takbir) and one at the end (a takbir, «صدق الله العظيم»), cheap (EDGE_STAR_COST),
and a dearer one between ayat (a repeated phrase or ayah; STAR_COST). Nothing
in the text may be skipped, the basmala included.

A surah's whole text can't be laid over a two-hour recording at once: a table of
frames by letters would take tens of GB. So the alignment keeps only a band of
BAND states around the best one at each frame, which follows the recitation
along; the true path is lost only if it runs three quarters of a band (over a
minute of recitation) ahead of the best, or a quarter behind it.

Models:
- quran: rabah2026/wav2vec2-large-xlsr-53-arabic-quran-v_final, wav2vec2 XLSR-53
  fine-tuned on recited ayat. It writes the Quran in the simple script with its
  marks, as its own quran_text.txt does, and that is the text it is given.
- mms: MahmoudAshraf/mms-300m-1130-forced-aligner, the multilingual MMS model
  Shawared's aligner uses, on DigitalKhatt's text (packages/quran) romanised by uroman.

Writes ~/.cache/bisawt/align/aligned/<read>-<model>.json in check.ts's shape, with
each ayah's voice onset and the mean log-probability of its frames, and what the
model heard in what each star took.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import unicodedata

import numba
import numpy as np

ROOT = os.path.expanduser("~/.cache/bisawt/align")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RATE = 16000
FRAME_MS = 20
WINDOW_S = 30
CONTEXT_S = 2
BAND = 3000
# A star at either end takes the isti'adha, a takbir or «صدق الله العظيم»: seconds of
# speech. At 1 a frame, the blanks between the basmala's letters took the
# isti'adha more cheaply, and the basmala started with it. Between ayat a star
# that cheap takes the start of a long ayah instead.
EDGE_STAR_COST = 0.3
STAR_COST = 1.0
# How far before its first letter's voice an ayah starts: into the pause, as
# mp3quran's and everyayah's cuts do, so a tap on it doesn't clip its first sound.
LEAD_MS = 200
STAR = -2
EDGE_STAR = -3
MODELS = {
    "quran": "rabah2026/wav2vec2-large-xlsr-53-arabic-quran-v_final",
    "mms": "MahmoudAshraf/mms-300m-1130-forced-aligner",
}


def load_audio(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


class Model:
    def __init__(self, name, device):
        import torch
        from transformers import Wav2Vec2ForCTC

        os.environ.setdefault("HF_HOME", os.path.join(ROOT, "models", "hf"))
        self.torch = torch
        self.name = name
        self.device = device
        self.model = Wav2Vec2ForCTC.from_pretrained(MODELS[name], use_safetensors=True).eval().to(device)
        vocab_path = os.path.join(self._snapshot(), "vocab.json")
        self.vocab = json.load(open(vocab_path))
        self.blank = self.model.config.pad_token_id if name == "quran" else self.vocab["<blank>"]

    def _snapshot(self):
        from huggingface_hub import snapshot_download

        return snapshot_download(MODELS[self.name], allow_patterns=["*.json", "*.txt"])

    def emissions(self, audio, batch=4):
        """Log-probabilities, frames x vocabulary, float32."""
        torch = self.torch
        window, context = WINDOW_S * RATE, CONTEXT_S * RATE
        frames_per_window = window // 320
        n = max(1, -(-len(audio) // window))
        padded = np.pad(audio, (context, n * window - len(audio) + context))
        out = []
        with torch.inference_mode():
            for i in range(0, n, batch):
                chunks = np.stack([padded[k * window: k * window + window + 2 * context] for k in range(i, min(n, i + batch))])
                # Each window is normalised alone, as the models' feature extractors do for one input.
                chunks = (chunks - chunks.mean(axis=1, keepdims=True)) / np.sqrt(chunks.var(axis=1, keepdims=True) + 1e-7)
                # float32 even on the GPU: in float16 the large model's activations overflow to NaN.
                x = torch.from_numpy(chunks.astype(np.float32)).to(self.device)
                logits = self.model(x).logits.float()
                c = context // 320
                out.append(torch.log_softmax(logits[:, c: c + frames_per_window], dim=-1).cpu().numpy().reshape(-1, logits.shape[-1]))
        em = np.concatenate(out)[: len(audio) // 320]
        if not np.isfinite(em).all():
            raise RuntimeError("the model gave non-finite log-probabilities")
        return em


# ---------- the text, as each model wants it


def quran_text(name):
    """DigitalKhatt's text in packages/quran: a surah's file (001 to 114), or the basmala."""
    return json.load(open(os.path.join(REPO, "packages", "quran", "text", f"{name}.json"), encoding="utf-8"))


def model_text(model_dir):
    """The quran model's own text: 'surah|ayah|text' per line, in the simple script with marks."""
    text = {}
    for line in open(os.path.join(model_dir, "quran_text.txt"), encoding="utf-8"):
        s, a, t = line.rstrip("\n").split("|", 2)
        text.setdefault(int(s), []).append(t)
    return text


# DigitalKhatt's marks that say how to read a letter, not a sound uroman knows.
WAQF = "\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc\u06de\u06e9\u06ec\u06e2\u06ed\u06e3\u065c\u0653"
OPEN_TANWIN = {"\u08f0": "\u064b", "\u08f1": "\u064c", "\u08f2": "\u064d"}
SMALL_LETTERS = {"\u06e5": "\u0648", "\u06e6": "\u064a", "\u06e7": "\u064a", "\u06e8": "\u0646", "\u08f3": "\u0648"}


def digitalkhatt_for_uroman(ayah):
    t = ayah.replace("\u034f", "")
    t = re.sub(".[\u064b-\u0652\u0670]*[\u06df\u06e0]", "", t)  # a letter marked silent is not said
    t = t.translate({ord(c): None for c in WAQF})
    for a, b in {**OPEN_TANWIN, **SMALL_LETTERS}.items():
        t = t.replace(a, b)
    return unicodedata.normalize("NFC", t.replace("\u0640", ""))


def tokens(model, words_text, uroman=None):
    """Vocabulary ids for an ayah's text, and how many characters were dropped."""
    vocab = model.vocab
    if model.name == "quran":
        chars = list(words_text.replace(" ", "|"))
    else:
        roman = uroman.romanize_string(digitalkhatt_for_uroman(words_text)).lower()
        chars = [c for c in roman if c != " "]
    ids = [vocab[c] for c in chars if c in vocab]
    return ids, len(chars) - len(ids)


def greedy(model, em, frames):
    """What the model hears in these frames, letter by letter: its best guess at each, repeats and blanks dropped."""
    names = {i: c for c, i in model.vocab.items()}
    out, previous = [], None
    for t in frames:
        best = int(np.argmax(em[t]))
        if best != previous and best != model.blank:
            out.append(names.get(best, "?"))
        previous = best
    text = "".join(out)
    return text.replace("|", " ") if model.name == "quran" else text


# ---------- the alignment


@numba.njit
def viterbi(em, labels, extra_from, band, star_lp, edge_lp):
    """The best path through the states (labels: a vocabulary id, STAR or EDGE_STAR) over the
    frames, keeping a band of states that follows the best one. Returns where the
    band started at each frame, how each state was reached there (0: it was
    already in it, 1 or 2: from that many states back, 3: from extra_from), and
    the scores at the last frame."""
    T = em.shape[0]
    S = labels.shape[0]
    W = min(band, S)
    blank = labels[0]
    neg = -1e30
    lo = np.zeros(T, np.int64)
    leader = np.zeros(T, np.int64)
    bp = np.zeros((T, W), np.int8)
    prev = np.full(W, neg)
    cur = np.full(W, neg)
    prev[0] = em[0, blank]
    if S > 1:
        prev[1] = edge_lp if labels[1] == EDGE_STAR else em[0, labels[1]]
    for t in range(1, T):
        best = 0
        for j in range(W):
            if prev[j] > prev[best]:
                best = j
        leader[t - 1] = lo[t - 1] + best
        # The band keeps a quarter of its states behind the best one and three
        # quarters ahead: in a pause, or a letter drawn out, the best path is one
        # that waits in a blank, so the best state lags behind the recitation.
        # It moves on no faster than a path can, two states a frame.
        l = lo[t - 1]
        target = l + best - W // 4
        if target > l:
            l = min(target, l + 2)
        l = max(min(l, S - W), lo[t - 1])
        lo[t] = l
        shift = l - lo[t - 1]
        for j in range(W):
            s = l + j
            p = j + shift  # where state s was in the previous frame's band
            v = neg
            k = 0
            if p < W:
                v = prev[p]
            if 1 <= p <= W and prev[p - 1] > v:
                v = prev[p - 1]
                k = 1
            lab = labels[s]
            if lab != blank and s >= 2 and labels[s - 2] != lab and 2 <= p <= W + 1 and prev[p - 2] > v:
                v = prev[p - 2]
                k = 2
            e = extra_from[s]
            if e >= 0:
                pe = e - lo[t - 1]
                if 0 <= pe < W and prev[pe] > v:
                    v = prev[pe]
                    k = 3
            if v > neg / 2:
                cur[j] = v + (star_lp if lab == STAR else edge_lp if lab == EDGE_STAR else em[t, lab])
            else:
                cur[j] = neg
            bp[t, j] = k
        for j in range(W):
            prev[j] = cur[j]
    return lo, bp, prev, leader


def backtrack(lo, bp, final, labels, extra_from):
    T = len(lo)
    W = bp.shape[1]
    j = int(np.argmax([final[s - lo[-1]] if 0 <= s - lo[-1] < W else -1e30 for s in (len(labels) - 1, len(labels) - 2)]))
    s = len(labels) - 1 - j
    lo = lo.astype(np.int64)
    if not (0 <= s - lo[-1] < W) or final[s - lo[-1]] < -1e29:
        return None
    path = np.empty(T, np.int64)
    for t in range(T - 1, -1, -1):
        path[t] = s
        if t:
            k = int(bp[t, s - lo[t]])
            s = int(extra_from[s]) if k == 3 else s - k
    return path


def align_surah(model, em, surah, texts, uroman, band=BAND):
    """Each part's (basmala, ayah 1, …) voice onset and end, in frames, and mean log-probability; None if skipped."""
    blank = model.blank
    parts = []  # (name, token ids)
    if surah == 1:
        names = [f"{surah}:{i + 1}" for i in range(len(texts))]
        parts = list(zip(names, texts))
    else:
        if surah != 9:
            parts.append(("basmala", BASMALA[model.name]))
        parts += [(f"{surah}:{i + 1}", t) for i, t in enumerate(texts)]
    # The usual CTC states, a blank before and after each letter, with a star
    # first, between ayat and last: [blank, star, blank, letter, blank, …].
    labels = [blank, EDGE_STAR, blank]
    first_state, last_state = {}, {}
    dropped = 0
    for n, (name, text) in enumerate(parts):
        ids, lost = tokens(model, text, uroman)
        dropped += lost
        if n and parts[n - 1][0] != "basmala":
            labels += [STAR, blank]
        first_state[name] = len(labels)
        for i in ids:
            labels += [i, blank]
        last_state[name] = len(labels) - 2
    labels += [EDGE_STAR, blank]
    labels = np.array(labels, np.int64)
    # No state is skipped. A skippable basmala was skipped where the reciter said
    # it (Maher's Al-Kahf): this model gives some long, drawn-out letters little
    # probability, so the blank's frames cost less than the basmala's letters.
    extra_from = np.full(len(labels), -1, np.int64)
    lo, bp, final, _ = viterbi(em.astype(np.float32), labels, extra_from, band, -STAR_COST, -EDGE_STAR_COST)
    path = backtrack(lo, bp, final, labels, extra_from)
    if path is None:
        return None, dropped
    result = {}
    for name, _ in parts:
        a, b = first_state[name], last_state[name]
        inside = np.flatnonzero((path >= a) & (path <= b))
        if not len(inside):
            result[name] = None
            continue
        onset, end = int(inside[0]), int(inside[-1]) + 1
        lab = labels[path[onset:end]]
        score = float(np.mean(em[np.arange(onset, end), np.where(lab < 0, blank, lab)]))
        result[name] = {"onset": onset, "end": end, "score": score}
    # What each star took that wasn't silence: an isti'adha, a takbir, a repeat.
    heard = {}
    for state in np.flatnonzero(labels < 0):
        frames = np.flatnonzero(path == state)
        text = greedy(model, em, frames)
        if text.strip():
            before = [name for name, _ in parts if last_state[name] < state]
            heard[before[-1] if before else "start"] = {"from": int(frames[0]), "to": int(frames[-1]) + 1, "text": text.strip()}
    result["stars"] = heard
    return result, dropped


BASMALA = {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("read")
    ap.add_argument("surahs", nargs="+", type=int)
    ap.add_argument("--model", default="quran", choices=sorted(MODELS))
    ap.add_argument("--device", default="cuda")
    ap.add_argument("--files", help="folder of SSS.mp3 files, for a recording that isn't mp3quran's")
    ap.add_argument("--out")
    ap.add_argument("--band", type=int, default=BAND)
    ap.add_argument("--fresh", action="store_true", help="hear the audio again rather than reuse the kept emissions, to time it")
    a = ap.parse_args()

    started = time.time()
    model = Model(a.model, a.device)
    loaded = time.time() - started
    uroman = None
    if a.model == "quran":
        texts = model_text(model._snapshot())
        BASMALA["quran"] = texts[1][0]
    else:
        import uroman as ur

        uroman = ur.Uroman()
        texts = {surah: quran_text(f"{surah:03d}")["ayat"] for surah in range(1, 115)}
        BASMALA["mms"] = quran_text("basmala")["text"]
    out_path = a.out or os.path.join(ROOT, "aligned", f"{a.read}-{a.model}.json")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    result = json.load(open(out_path)) if os.path.exists(out_path) else {}
    cache = os.path.join(ROOT, "emissions", a.model)
    os.makedirs(cache, exist_ok=True)
    totals = {"audio_s": 0.0, "emissions_s": 0.0, "viterbi_s": 0.0}
    for surah in a.surahs:
        file = os.path.join(a.files, f"{surah:03d}.mp3") if a.files else os.path.expanduser(f"~/.cache/bisawt/audio/{a.read}/{surah:03d}.mp3")
        digest = hashlib.sha256(open(file, "rb").read()).hexdigest()[:16]
        kept = os.path.join(cache, f"{digest}.npy")
        audio_s = None
        t0 = time.time()
        if os.path.exists(kept) and not a.fresh:
            em = np.load(kept).astype(np.float32)
        else:
            audio = load_audio(file)
            audio_s = len(audio) / RATE
            em = model.emissions(audio)
            if not a.fresh:
                np.save(kept, em.astype(np.float16))
        t1 = time.time()
        found, dropped = align_surah(model, em, surah, texts[surah], uroman, a.band)
        t2 = time.time()
        if audio_s:
            totals["audio_s"] += audio_s
            totals["emissions_s"] += t1 - t0
        totals["viterbi_s"] += t2 - t1
        if found is None:
            print(f"{surah:3d}: no path reached the end of the text", flush=True)
            continue
        ayat, onsets, scores = [], [], []
        previous_end = None
        names = [f"{surah}:{i + 1}" for i in range(len(texts[surah]))]
        stars = found.pop("stars")
        for name in (["basmala"] if "basmala" in found else []) + names:
            f = found[name]
            if f is None:
                continue
            onset = f["onset"] * FRAME_MS
            start = max(onset - LEAD_MS, 0 if previous_end is None else (previous_end + onset) // 2)
            previous_end = f["end"] * FRAME_MS
            if name == "basmala":
                basmala = start
                continue
            ayat.append(start)
            onsets.append(onset)
            scores.append(round(f["score"], 3))
        entry = {"file": file, "basmala": basmala if found.get("basmala") else None, "ayat": ayat, "onsets": onsets, "scores": scores,
                 "duration": len(em) * FRAME_MS,
                 "stars": {k: {**v, "from": v["from"] * FRAME_MS, "to": v["to"] * FRAME_MS} for k, v in stars.items()}}
        result[str(surah)] = entry
        weak = [i + 1 for i, s in enumerate(scores) if s < -1.0]
        print(f"{surah:3d}: {len(ayat)} ayat, {len(em) * FRAME_MS / 60000:.1f} min; emissions {t1 - t0:.1f} s, alignment {t2 - t1:.1f} s; "
              f"basmala {'at ' + str(entry['basmala']) if entry['basmala'] is not None else 'none'}; mean log-prob {np.mean(scores):.2f}, "
              f"weakest {min(scores):.2f}{f'; weak: {weak[:10]}' if weak else ''}{f'; {dropped} characters not in the vocabulary' if dropped else ''}",
              flush=True)
        for where, star in entry["stars"].items():
            print(f"     star after {where}, {star['from'] / 1000:.1f}–{star['to'] / 1000:.1f} s: {star['text']}", flush=True)
        json.dump(result, open(out_path, "w"), indent=1)
    if totals["audio_s"]:
        print(f"model load {loaded:.1f} s; emissions {totals['emissions_s']:.1f} s for {totals['audio_s'] / 60:.1f} min of audio "
              f"({totals['emissions_s'] / totals['audio_s'] * 3600 / 60:.1f} min per hour); alignment {totals['viterbi_s']:.1f} s")


if __name__ == "__main__":
    main()
