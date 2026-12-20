"""Rules that turn score markings and analyses into excerpt facts, and the
licence and period tables the excerpt builder filters by."""

import re

from music21 import pitch

# --- Licence -----------------------------------------------------------------

# A work is used when its composer died in 1955 or earlier (public domain in
# the UK, life + 70) and it was published before 1931 (public domain in the
# US). A composer who died before 1931 published every work in time unless it
# appeared posthumously; later composers need a work listed here with its
# first publication.
LATE_COMPOSER_WORKS = {
    ("Ravel,_Maurice", "String Quartet in F major"): "first published 1904 (Durand)",
    (
        "Bartók,_Béla",
        "String Quartet No.1, Op.7 (Sz.40)",
    ): "first published 1911 (Rózsavölgyi)",
    (
        "Bartók,_Béla",
        "String Quartet No.2, Op.17 (Sz.67)",
    ): "first published 1920 (Universal Edition)",
}


def public_domain(died, composer_path, work=None):
    if died > 1955:
        return False
    if died <= 1930:
        return True
    return work is not None and (composer_path, work) in LATE_COMPOSER_WORKS


# When in Rome quartet analyses usable with the OpenScore scores, by When in
# Rome composer folder and opus: (OpenScore composer folder, analyst credit).
# Each needs its own licence; the Op. 20 analyses are Apache-2.0.
QUARTET_ANALYSES = {
    ("Haydn,_Franz_Joseph", "Op20"): (
        "Haydn,_Joseph",
        "Néstor Nápoles López (Apache-2.0)",
    ),
}


def publication_note(composer_path, work):
    note = LATE_COMPOSER_WORKS.get((composer_path, work))
    return f"; {note}" if note else ""


# --- Voices and ids ---------------------------------------------------------


def roles(count):
    """Voice role of each of `count` staves or parts, top to bottom: the first
    is the melody, the lowest the bass, everything else inner."""
    return [
        "melody" if i == 0 else "bass" if i == count - 1 else "inner"
        for i in range(count)
    ]


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


# --- Period ------------------------------------------------------------------

# Composers whose music sits squarely in one period. Composers who straddle two
# (Beethoven, Schubert) are left out so a period answer is never arguable.
PERIOD = {
    "Haydn,_Joseph": "Classical",
    "Mozart,_Wolfgang_Amadeus": "Classical",
    "Boccherini,_Luigi": "Classical",
    "Ditters_von_Dittersdorf,_Carl": "Classical",
    "Saint-Georges,_Joseph_Bologne": "Classical",
    "Mendelssohn,_Felix": "Romantic",
    "Hensel,_Fanny": "Romantic",
    "Schumann,_Robert": "Romantic",
    "Schumann,_Clara": "Romantic",
    "Brahms,_Johannes": "Romantic",
    "Tchaikovsky,_Pyotr": "Romantic",
    "Dvořák,_Antonín": "Romantic",
    "Grieg,_Edvard": "Romantic",
    "Smetana,_Bedřich": "Romantic",
    "Borodin,_Alexander": "Romantic",
    "Franck,_César": "Romantic",
    "Verdi,_Giuseppe": "Romantic",
    "Ravel,_Maurice": "Twentieth century",
    "Bartók,_Béla": "Twentieth century",
    "Janáček,_Leoš": "Twentieth century",
    "Boulanger,_Lili": "Twentieth century",
}

PERIOD_EVIDENCE = {
    "Baroque": "a steady, unbroken rhythmic drive, lines that imitate one another, and a bass that keeps moving",
    "Classical": "clear, balanced phrases that answer each other, a tune over a simple accompaniment, and plain cadences",
    "Romantic": "a long, singing melody, rich chromatic harmony and wide swings of tempo and dynamics",
    "Twentieth century": "harmony that blurs or sidesteps traditional chords, unusual scales, and irregular or shifting rhythms",
}


def period_of(composer_path):
    for prefix, period in PERIOD.items():
        if composer_path.startswith(prefix):
            return {"name": period, "evidence": PERIOD_EVIDENCE[period]}
    return None


# --- Dynamics, tempo and character -------------------------------------------

LEVELS = {"ppp": "p", "pp": "p", "p": "p", "f": "f", "ff": "f", "fff": "f"}
MID_LEVELS = {"mp", "mf"}
CRESC_WORDS = re.compile(r"\b(cresc|decresc|dim)", re.IGNORECASE)
RIT_WORDS = re.compile(
    r"\b(rit|ritard|ritardando|riten|ritenuto|rall|rallentando|allarg|allargando)\b",
    re.IGNORECASE,
)
ACCEL_WORDS = re.compile(r"\b(accel|accelerando|string|stringendo)\b", re.IGNORECASE)
A_TEMPO = re.compile(r"\b(a tempo|tempo i|tempo primo)\b", re.IGNORECASE)


def dynamics_fact(marks, length):
    """A loudness fact for an excerpt: a steady p or f with nothing changing
    it; one crescendo or diminuendo from a marked level; or a sudden change,
    one new level mark of the other kind (p to f or f to p, subito or not)
    with nothing gradual leading to it, far enough in to hear both sides."""
    inside = [(a, v) for a, v in marks["dynamics"] if a > 1e-6]
    at_start = [v for a, v in marks["dynamics"] if a <= 1e-6]
    level = at_start[-1] if at_start else marks["before"]
    texts = [(a, t) for a, t in marks["texts"] if CRESC_WORDS.search(t)]
    hairpins = marks["hairpins"]
    if level not in LEVELS:
        return None
    if not inside and not hairpins and not texts:
        return {"level": LEVELS[level]}
    if not hairpins and not texts and len(inside) == 1:
        a, to = inside[0]
        if (
            to in LEVELS
            and LEVELS[to] != LEVELS[level]
            and length / 4 <= a <= length * 3 / 4
        ):
            return {
                "level": LEVELS[level],
                "change": "sudden",
                "to": LEVELS[to],
                "from": round(a / length, 3),
            }
        return None
    changes = [(a, b, k) for a, b, k in hairpins]
    for a, t in texts:
        changes.append(
            (a, length, "cresc" if re.search(r"\bcresc", t, re.IGNORECASE) else "dim")
        )
    if len(changes) != 1:
        return None
    a, b, kind = changes[0]
    if (b - a) < length / 3 or a > length * 0.6:
        return None
    later = [v for at, v in inside if at < b - 1e-6]
    if later:
        return None
    return {"level": LEVELS[level], "change": kind, "from": round(a / length, 3)}


def tempo_change_fact(marks, length):
    """A ritardando or accelerando marked inside the excerpt, at least a
    quarter of the way in, with no return to tempo after it."""
    found = None
    for a, t in marks["texts"]:
        if RIT_WORDS.search(t):
            kind = "rit"
        elif ACCEL_WORDS.search(t):
            kind = "accel"
        elif A_TEMPO.search(t) and found:
            return None
        else:
            continue
        if found:
            return None
        found = (a, kind)
    if not found:
        return None
    a, kind = found
    if not (length * 0.25 <= a <= length * 0.75):
        return None
    return {
        "change": kind,
        "from": round(a / length, 3),
        "marking": next(t for at, t in marks["texts"] if at == a),
    }


# Headings that name a character, with what the word means.
CHARACTER_WORDS = [
    (
        "march-like",
        re.compile(
            r"\b(alla marcia|tempo di marcia|marcia|marziale|marschm[aä]ssig|im marschtempo)\b",
            re.IGNORECASE,
        ),
        "in the manner of a march",
    ),
    (
        "playful",
        re.compile(
            r"\b(scherzando|giocoso|scherzoso|capriccioso|burlesco|neckisch|schalkhaft|mit humor)\b",
            re.IGNORECASE,
        ),
        "playful, joking",
    ),
    (
        "songful",
        re.compile(r"\b(cantabile|cantando|gesangvoll|singend)\b", re.IGNORECASE),
        "in a singing style",
    ),
    (
        "solemn",
        re.compile(
            r"\b(grave|solenne|feierlich|mesto|lugubre|funebre)\b", re.IGNORECASE
        ),
        "solemn, grave",
    ),
]


def character_fact(text):
    if not text:
        return None
    for word, pattern, meaning in CHARACTER_WORDS:
        m = pattern.search(text)
        if m:
            return {
                "word": word,
                "marking": text,
                "keyword": m.group(1),
                "meaning": meaning,
            }
    return None


TEMPO_WORDS = [
    (r"\bprestissimo\b", 192),
    (r"\bpresto\b", 176),
    (r"\bvivacissimo\b", 168),
    (r"\bvivace\b", 152),
    (r"\ballegro molto\b|\bmolto allegro\b", 144),
    (r"\ballegro\b", 132),
    (r"\ballegretto\b", 112),
    (r"\bmoderato\b", 104),
    (r"\bandantino\b", 92),
    (r"\bandante\b", 84),
    (r"\badagio\b", 66),
    (r"\blarghetto\b", 60),
    (r"\blento\b", 54),
    (r"\blargo\b", 50),
    (r"\bgrave\b", 44),
    (r"\bsehr schnell\b", 160),
    (r"\bschnell\b", 144),
    (r"\blebhaft\b", 132),
    (r"\bbewegt\b", 112),
    (r"\bm[aä]ss?ig\b|\bmäßig\b", 88),
    (r"\bsehr langsam\b", 48),
    (r"\blangsam\b", 60),
    (r"\bruhig\b", 66),
    (r"\bvite\b", 144),
    (r"\banim[ée]\b", 126),
    (r"\bmod[ée]r[ée]\b", 100),
    (r"\blent\b", 56),
]


def is_tempo_heading(text):
    """True for a tempo or character heading, as opposed to other score text."""
    return (
        any(re.search(p, text, re.IGNORECASE) for p, _ in TEMPO_WORDS)
        or character_fact(text) is not None
    )


def tempo_of(text, bpm):
    """The excerpt's tempo: its metronome mark if it has one, otherwise a
    conventional speed for its tempo word, otherwise a moderate 96."""
    if bpm:
        return {"marking": text or "", "bpm": int(round(bpm))}
    if text:
        for pattern, value in TEMPO_WORDS:
            if re.search(pattern, text, re.IGNORECASE):
                return {"marking": text, "bpm": value}
    return {"marking": text or "", "bpm": 96}


# --- Cadences and modulation ---------------------------------------------------


def cadence_type(a, b):
    """The cadence a chord pair (from a Roman-numeral analysis) makes, or None.
    Both chords are in one key; b arrives on a downbeat in root position."""
    an, bn = a["numeral"], b["numeral"]
    if an.upper() == "V" and a["inversion"] == 0 and bn.upper() == "I":
        return "perfect"
    if an.upper() == "V" and a["inversion"] == 0 and bn.upper() == "VI":
        return "interrupted"
    if an.upper() == "IV" and a["inversion"] == 0 and bn.upper() == "I":
        return "plagal"
    if bn == "V" and not b["seventh"] and an.upper() in ("I", "II", "IV", "VI"):
        return "imperfect"
    return None


def relation(k1, m1, k2, m2):
    """How key 2 relates to key 1, for the modulations the tests use."""
    d = (
        pitch.Pitch(k2.replace("b", "-")).pitchClass
        - pitch.Pitch(k1.replace("b", "-")).pitchClass
    ) % 12
    if m1 == "major":
        if m2 == "major" and d == 7:
            return "dominant"
        if m2 == "major" and d == 5:
            return "subdominant"
        if m2 == "minor" and d == 9:
            return "relative minor"
    else:
        if m2 == "major" and d == 3:
            return "relative major"
        if d == 7:  # the dominant major or minor; the exam asks only for "dominant"
            return "dominant"
        if m2 == "minor" and d == 5:
            return "subdominant"
    return None


# --- Clap-back -----------------------------------------------------------------

CLAP_VALUES = {0.5, 1.0, 1.5, 2.0}


def _rhythm_variants(bar):
    """The one-step changes to a bar's rhythm that make the wrong answers of a
    clap-back question (rhythm.js rhythmVariants)."""
    out = []
    for i in range(len(bar) - 1):
        if bar[i] != bar[i + 1]:
            out.append(bar[:i] + [bar[i + 1], bar[i]] + bar[i + 2 :])
        if bar[i] == 0.5 and bar[i + 1] == 0.5:
            out.append(bar[:i] + [1.0] + bar[i + 2 :])
    for i, d in enumerate(bar):
        if d == 1.0:
            out.append(bar[:i] + [0.5, 0.5] + bar[i + 1 :])
    return out


def clappable(clap):
    """Whether a clap fact can make a question: every note value nameable and
    at least two wrong answers to offer (rhythm.js clappable)."""
    bars = clap["bars"]
    return all(d in CLAP_VALUES for bar in bars for d in bar) and (
        sum(len(_rhythm_variants(list(bar))) for bar in bars) >= 2
    )


# --- Features an excerpt answers surely ----------------------------------------

# The features the app asks about one excerpt at a time, and the test each
# fact must pass to answer it beyond doubt (features.js EXCERPT_HAS).
SURE = {
    "dynamics": lambda f: (
        "dynamics" in f
        and (
            f["dynamics"].get("change") in ("cresc", "dim", "sudden")
            or (
                f["dynamics"].get("level") in ("p", "f")
                and not f["dynamics"].get("change")
            )
        )
    ),
    "articulation": lambda f: f.get("articulation") in ("legato", "staccato"),
    "tempoChange": lambda f: "tempoChange" in f,
    "character": lambda f: "character" in f,
    "period": lambda f: "period" in f,
    "texture": lambda f: f.get("texture") in ("single", "accompanied", "twoLines"),
}


def sure_features(ex):
    return [use for use, test in SURE.items() if test(ex["facts"])]


# --- How many excerpts to keep for each use ----------------------------------------

QUOTAS = {
    "metre": 73,
    "dynamics": 60,
    "articulation": 48,
    "tempoChange": 24,
    "character": 36,
    "texture": 36,
    "clap": 73,
    "period": 73,
}
ANALYSED_QUOTAS = {"cadence": 145, "modulation": 60, "tonality": 73}

# Whole test pieces, taken before the per-use quotas. From Grade 4 the exam
# asks about two features of one piece and then has the candidate clap back
# an extract of it (exam.js featurePiece). Each entry takes up to `quota`
# pieces with an excerpt in simple time that answers the feature and one of
# the `partners` a grade pairs with it, and a clap-back extract from the same
# score.
TEST_METRES = {"2/4", "3/4", "4/4"}
TEST_PIECES = {
    "character": (36, ["dynamics", "articulation", "tempoChange"]),
    "period": (48, ["dynamics", "articulation", "tempoChange", "character"]),
    "texture": (36, ["dynamics", "articulation", "tempoChange", "character", "period"]),
}

# Periods with few scores in the corpora: every score from them is scanned
# rather than a sample per composer.
SCAN_ALL_PERIODS = {"Classical", "Twentieth century"}

# Excerpts answering at least RICH_FEATURES features surely, for the Grade 8
# test that asks the candidate to describe a piece's features.
RICH = 48
RICH_FEATURES = 4

PER_PIECE = 2
SONGS_PER_COMPOSER = 3
QUARTETS_PER_COMPOSER = 2
