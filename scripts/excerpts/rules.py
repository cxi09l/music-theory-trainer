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


# Words a direction after a rit. or accel. may be made of without touching
# the tempo: dynamics, bowing, mutes, expression and the words joining them.
PLAYING_WORDS = re.compile(
    r"(?:(?:cresc|decresc|dim|arco|pizz|espr|dolce|marc(?!ia)|legato|stacc|ten|sord|div|unis)\w*"
    r"|p+|f+|mf|mp|sfz?|fz|poco|molto|sempre|più|piu|un|ben|assai|subito|ma|a|e|ed"
    r"|und|et|con|senza|sul|il)\.?",
    re.IGNORECASE,
)


def playing_direction(text):
    return all(PLAYING_WORDS.fullmatch(w) for w in re.findall(r"[^\s,;:()]+", text))


def tempo_change_fact(marks, length):
    """A ritardando or accelerando marked inside the excerpt, at least a
    quarter of the way in. A mark of the same kind may repeat it (on another
    staff, say), but every other text from there on must be a playing
    direction, so nothing returns to tempo or names a new one."""
    kind = lambda t: (
        "rit" if RIT_WORDS.search(t) else "accel" if ACCEL_WORDS.search(t) else None
    )
    marked = [(a, t) for a, t in marks["texts"] if kind(t)]
    if not marked or len({kind(t) for _, t in marked}) > 1:
        return None
    a, marking = marked[0]
    if any(
        at >= a and not kind(t) and not playing_direction(t) for at, t in marks["texts"]
    ):
        return None
    if not (length * 0.25 <= a <= length * 0.75):
        return None
    return {"change": kind(marking), "from": round(a / length, 3), "marking": marking}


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
        return {"marking": text or "", "bpm": round(bpm)}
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
    "tonality": lambda f: (
        "key" in f
        or (bool(f.get("tonality")) and f.get("cadence", {}).get("type") == "perfect")
    ),
    "structure": lambda f: "structure" in f,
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
    "tonality": 73,
    "structure": 60,
}
ANALYSED_QUOTAS = {"cadence": 145, "modulation": 60, "tonality": 73}

# Whole test pieces, taken before the per-use quotas. From Grade 1 the exam
# asks about two features of one piece, and from Grade 4 the candidate then
# claps back an extract of it (exam.js featurePiece). For each pair of
# features, up to PAIR_PIECES scores with an excerpt in simple time that
# answers both, and a clap-back extract from the same score.
TEST_METRES = {"2/4", "3/4", "4/4"}
PAIR_FEATURES = [
    "dynamics",
    "articulation",
    "tempoChange",
    "character",
    "period",
    "texture",
    "tonality",
    "structure",
]
PAIR_PIECES = 12

# Excerpts answering at least RICH_FEATURES features surely, for the Grade 8
# test that asks the candidate to describe a piece's features.
RICH = 48
RICH_FEATURES = 4

PER_PIECE = 2


# --- Key from the notes ------------------------------------------------------------

MAJOR_STEPS = (0, 2, 4, 5, 7, 9, 11)
MINOR_STEPS = (0, 2, 3, 5, 7, 8, 9, 10, 11)  # natural, harmonic and melodic
TONICISING = {"major": {6, 8}, "minor": {6}}
KEY_NAMES = {
    "major": {
        -7: "Cb",
        -6: "Gb",
        -5: "Db",
        -4: "Ab",
        -3: "Eb",
        -2: "Bb",
        -1: "F",
        0: "C",
        1: "G",
        2: "D",
        3: "A",
        4: "E",
        5: "B",
        6: "F#",
        7: "C#",
    },
    "minor": {
        -7: "Ab",
        -6: "Eb",
        -5: "Bb",
        -4: "F",
        -3: "C",
        -2: "G",
        -1: "D",
        0: "A",
        1: "E",
        2: "B",
        3: "F#",
        4: "C#",
        5: "G#",
        6: "D#",
        7: "A#",
    },
}
PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def pc_of_name(name):
    return (PC[name[0]] + name.count("#") - name.count("b")) % 12


def _sounding(cut, start, end):
    return [n for n in cut if n[0] < end and n[0] + n[1] > start]


def chord_fit(cut, start, end, pcs):
    """The share of the sounding time from start to end spent on `pcs`."""
    inside = _sounding(cut, start, end)
    overlap = lambda n: min(n[0] + n[1], end) - max(n[0], start)
    total = sum(overlap(n) for n in inside)
    return sum(overlap(n) for n in inside if n[2] % 12 in pcs) / total if total else 0


def _lowest(cut, at):
    sounding = _sounding(cut, at, at + 1)
    return min(sounding, key=lambda n: n[2]) if sounding else None


def key_fact(cut, bar, beat, sharps):
    """The excerpt's key, when its notes close with a perfect cadence in the
    key its signature names: the final bar opens on a root-position tonic
    triad with its mode's third and not the other one, the bass before it is
    the dominant under a dominant chord with its leading note, the music
    starts on the tonic or dominant chord, and nearly every note is in the
    key's scale. No note may point to a neighbouring key (TONICISING): a
    passage heading for the dominant or, in major, cadencing in a minor
    key's relative major sounds the key's raised 4th or raised 5th. `cut` is
    [onset, length, midi, voice] in ticks."""
    if sharps is None or not -7 <= sharps <= 7:
        return None
    end = max(n[0] + n[1] for n in cut)
    arrival = (end - 1) // bar * bar
    low = _lowest(cut, arrival)
    if not low or low[0] != arrival:
        return None
    tonic = low[2] % 12
    heard = {n[2] % 12 for n in _sounding(cut, arrival, min(arrival + beat, end))}
    major, minor = (tonic + 4) % 12, (tonic + 3) % 12
    if major in heard and minor not in heard:
        mode, third = "major", major
    elif minor in heard and major not in heard:
        mode, third = "minor", minor
    else:
        return None
    name = KEY_NAMES[mode][sharps]
    if pc_of_name(name) != tonic:
        return None
    dominant, leading = (tonic + 7) % 12, (tonic + 11) % 12
    tonic_chord = {tonic, third, dominant}
    dominant_chord = {dominant, leading, (tonic + 2) % 12, (tonic + 5) % 12}
    final = (arrival, min(arrival + beat, end))
    if chord_fit(cut, *final, tonic_chord) < 0.75:
        return None
    before = _lowest(cut, arrival - 1)
    if not before or before[2] % 12 != dominant:
        return None
    approach = (max(before[0], arrival - bar), arrival)
    if _lowest(cut, approach[0])[2] % 12 != dominant:
        return None
    if chord_fit(cut, *approach, dominant_chord) < 0.75 or leading not in {
        n[2] % 12 for n in _sounding(cut, *approach)
    }:
        return None
    scale = {
        (tonic + s) % 12 for s in (MAJOR_STEPS if mode == "major" else MINOR_STEPS)
    }
    if chord_fit(cut, 0, end, scale) < 0.9:
        return None
    if any((n[2] - tonic) % 12 in TONICISING[mode] for n in cut):
        return None
    if (
        max(
            chord_fit(cut, 0, beat, tonic_chord),
            chord_fit(cut, 0, beat, dominant_chord),
        )
        < 0.75
    ):
        return None
    span = lambda at, stop, pcs, bass: {
        "at": at,
        "length": stop - at,
        "pcs": sorted(pcs),
        "bass": bass,
    }
    return {
        "key": name,
        "mode": mode,
        "chords": [
            span(*approach, dominant_chord, dominant),
            span(*final, tonic_chord, tonic),
        ],
    }


# --- Structure -----------------------------------------------------------------------

SAME = 0.75  # share of the melody's notes two statements of A share
DIFFERENT = 0.3  # most a B may share with A at any transposition
MAX_STRUCTURE_SECONDS = 50


def melody_line(cut, start, end):
    """The melody's (onset from start, midi) pairs between start and end,
    the highest note at each onset."""
    top = {}
    for at, _, midi, voice in cut:
        if voice == 0 and start <= at < end and midi > top.get(at, -1):
            top[at] = midi
    return {(at - start, midi) for at, midi in top.items()}


def likeness(a, b, shift=0):
    if not a or not b:
        return 0
    return len(a & {(at, midi + shift) for at, midi in b}) / max(len(a), len(b))


def unlike(a, b):
    return max(likeness(a, b, s) for s in range(-12, 13)) <= DIFFERENT


def form_holds(lines, bar, section_bars, form):
    """Whether melody lines (melody_line), one per section of `section_bars`
    bars, make `form`: every A the same tune, every B unlike every A at any
    transposition, and a melody sounding through each section."""
    for line in lines:
        bars_sung = {at // bar for at, _ in line}
        if len(bars_sung) < section_bars - 1 or len(line) < 2 * section_bars:
            return False
    a = [line for line, s in zip(lines, form) if s == "A"]
    b = [line for line, s in zip(lines, form) if s == "B"]
    return all(likeness(a[0], x) >= SAME for x in a[1:]) and all(
        unlike(x, y) for x in b for y in a
    )


def form_of(cut, bar, section_bars, form):
    """Whether the cut, sections of `section_bars` bars laid end to end, has
    `form` (form_holds)."""
    length = section_bars * bar
    lines = [melody_line(cut, i * length, (i + 1) * length) for i in range(len(form))]
    return form_holds(lines, bar, section_bars, form)
