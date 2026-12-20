"""Cut short public-domain excerpts for the aural questions.

Reads the OpenScore Lieder and String Quartet corpora (CC0 MusicXML), the
When in Rome human Roman-numeral analyses of the Lieder and of Haydn's
Op. 20 quartets (CC BY-SA 4.0) and
CC0 Baroque pieces from the Mutopia Project's LilyPond sources (read through
LilyPond by mutopia.py; see mutopia.json), and writes:

  src/content/aural/excerpts-data.js      excerpts whose facts come from the
                                          scores alone (CC0 notes)
  src/content/aural/excerpts-analysed.js  cadence, modulation and tonality
                                          excerpts whose facts come from the
                                          analyses (CC BY-SA 4.0)

Usage:
  python scripts/excerpts/build.py --corpora DIR [--out src/content/aural]

DIR holds clones of https://github.com/OpenScore/Lieder,
https://github.com/OpenScore/StringQuartets and
https://github.com/MarkGotham/When-in-Rome, plus mutopia/ with the .events
files `mutopia.py dump` writes. Every fact written is re-checked against the notes by
test/excerpts.test.js; this script only proposes them.
"""

import argparse
import bisect
import csv
import json
import os
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict

import music21 as m21
from music21 import converter, dynamics, expressions, roman, spanner, tempo

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import rules

VOICE = {"melody": 0, "inner": 1, "bass": 2}
METRES = {"2/4": (2, 1), "3/4": (3, 1), "4/4": (4, 1), "6/8": (2, 1.5)}


TPQ = 48  # ticks per quarter note in the written data


def q(x):
    """A quarter-length as a float, rounded only to absorb float noise."""
    return round(float(x), 6)


def tick(x):
    return round(x * TPQ)


def on_grid(x):
    return abs(x * TPQ - round(x * TPQ)) < 0.02


# --- Reading a score --------------------------------------------------------


def part_roles(score):
    """Voice role of every part: the sung line (or first violin) is the
    melody, the lowest staff the bass, everything else inner."""
    return rules.roles(len(score.parts))


def movement_spans(part):
    """[{number: (start, length)}] for the part's measures, one table per
    movement, in quarter lengths from the start of the score. A movement
    starts where the bar numbers go back to 0 or 1. A measure's length runs
    to the start of the next one, since a part's written contents can fall
    short of the bar."""
    bars, seen, movement = [], set(), 0  # bars: (number, start, written, movement)
    for m in part.getElementsByClass("Measure"):
        if bars and m.number in (0, 1) and m.number < bars[-1][0]:
            movement += 1
            seen = set()
        if m.number not in seen:
            seen.add(m.number)
            bars.append((m.number, q(m.offset), q(m.duration.quarterLength), movement))
    tables = [{} for _ in range(movement + 1)]
    for i, (number, start, written, k) in enumerate(bars):
        tables[k][number] = (
            start,
            q(bars[i + 1][1] - start) if i + 1 < len(bars) else written,
        )
    return tables


def note_events(score, roles):
    """Every sounding note as (start, length, midi, role), ties merged."""
    events = []
    for p, role in zip(score.parts, roles):
        flat = p.stripTies().flatten()
        for el in flat.notes:
            if el.duration.isGrace or el.duration.quarterLength == 0:
                continue
            for sounded in el.pitches:
                events.append(
                    (
                        q(el.offset),
                        q(el.duration.quarterLength),
                        int(sounded.midi),
                        role,
                    )
                )
    events.sort()
    return events


def slurs_and_staccatos(part):
    """Onsets of the part's slurred notes (a slur starts on it, ends on it
    or spans it) and of its staccato notes."""
    slurred, staccato = set(), set()
    open_slurs = 0
    for n in part.flatten().notes:
        slurs = [sp for sp in n.getSpannerSites() if isinstance(sp, spanner.Slur)]
        starts = sum(1 for sp in slurs if sp.isFirst(n))
        ends = sum(1 for sp in slurs if sp.isLast(n))
        if slurs or open_slurs > 0:
            slurred.add(q(n.offset))
        open_slurs += starts - ends
        if any(
            isinstance(a, (m21.articulations.Staccato, m21.articulations.Staccatissimo))
            for a in n.articulations
        ):
            staccato.add(q(n.offset))
    return slurred, staccato


def markings(score):
    """Dynamics, hairpins, text expressions, headings (rules.tempo_headings)
    and the slurs and staccatos of the melody and of the staff below it,
    with positions in quarter lengths."""
    flat = score.flatten()
    dyns = [(q(d.offset), d.value) for d in flat.getElementsByClass(dynamics.Dynamic)]
    hairpins = []
    for sp in score.spannerBundle.getByClass("DynamicWedge"):
        first, last = sp.getFirst(), sp.getLast()
        if first is None:
            continue
        try:
            start = q(first.getOffsetInHierarchy(score))
            end = q(last.getOffsetInHierarchy(score) + last.duration.quarterLength)
        except m21.sites.SitesException:
            continue
        hairpins.append(
            (start, end, "cresc" if isinstance(sp, dynamics.Crescendo) else "dim")
        )
    texts = [
        (q(t.offset), t.content.strip())
        for t in flat.getElementsByClass(expressions.TextExpression)
        if t.content
    ]
    texts += [
        (q(t.offset), t.text.strip())
        for t in flat.getElementsByClass(tempo.MetronomeMark)
        if t.text
    ]
    texts += [
        (q(t.offset), t.text.strip())
        for t in flat.getElementsByClass(tempo.TempoText)
        if t.text
    ]
    bpm = [
        (q(t.offset), t.getQuarterBPM())
        for t in flat.getElementsByClass(tempo.MetronomeMark)
        if t.number
    ]
    melody = score.parts[0]
    bar_lines = {q(m.offset) for m in melody.getElementsByClass("Measure")}
    headings = [
        (q(t.offset), t.text.strip())
        for t in flat.getElementsByClass((tempo.MetronomeMark, tempo.TempoText))
        if t.text
    ] + [
        (q(t.offset), t.content.strip())
        for t in melody.flatten().getElementsByClass(expressions.TextExpression)
        if t.content and q(t.offset) in bar_lines
    ]
    slurred, staccato = slurs_and_staccatos(melody)
    upper_slurred, upper_staccato = (
        slurs_and_staccatos(score.parts[1]) if len(score.parts) == 3 else (set(), set())
    )
    return {
        "dynamics": sorted(dyns),
        "hairpins": sorted(hairpins),
        "texts": sorted(texts),
        "headings": sorted(headings),
        "bpm": sorted(bpm),
        "slurred": slurred,
        "staccato": staccato,
        "upperSlurred": upper_slurred,
        "upperStaccato": upper_staccato,
    }


def signatures(score):
    """Time-signature and key-signature changes as (offset, value)."""
    flat = score.parts[0].flatten()
    ts = [
        (q(t.offset), t.ratioString)
        for t in flat.getElementsByClass(m21.meter.TimeSignature)
    ]
    ks = [
        (q(k.offset), k.sharps) for k in flat.getElementsByClass(m21.key.KeySignature)
    ]
    return ts, ks


def value_at(changes, offset):
    current = None
    for at, v in changes:
        if at <= offset + 1e-6:
            current = v
        else:
            break
    return current


def constant_between(changes, start, end):
    return not any(start + 1e-6 < at < end - 1e-6 for at, _ in changes)


def score_xml(path):
    """The score document inside a compressed MusicXML file."""
    with zipfile.ZipFile(path) as z:
        return z.read(
            next(
                n
                for n in z.namelist()
                if n.endswith((".xml", ".musicxml")) and not n.startswith("META-INF")
            )
        )


def drop_unnamed_metronomes(root):
    """Drops each metronome mark with an empty beat unit, which music21
    cannot read, and the playback tempo derived from it. The tempo word
    stays."""
    for measure in root.iter("measure"):
        for direction in measure.findall("direction"):
            removed = False
            for kind in direction.findall("direction-type"):
                for m in kind.findall("metronome"):
                    if any(not (b.text or "").strip() for b in m.iter("beat-unit")):
                        kind.remove(m)
                        removed = True
                if not len(kind):
                    direction.remove(kind)
            if removed:
                for sound in direction.findall("sound"):
                    sound.attrib.pop("tempo", None)
            if not direction.findall("direction-type"):
                measure.remove(direction)


def drop_hidden_marks(root):
    """Drops the ornaments and articulations of notations hidden from print.
    They are not marks a reader sees, and music21 fails on a hidden
    ornament's accidental."""
    for notations in root.iter("notations"):
        if notations.get("print-object") == "no":
            for tag in ("ornaments", "articulations"):
                for mark in notations.findall(tag):
                    notations.remove(mark)


def readable_xml(xml):
    root = ET.fromstring(xml)
    drop_unnamed_metronomes(root)
    drop_hidden_marks(root)
    return ET.tostring(root, encoding="unicode")


def within(changes, start, end, carry=False):
    """The (offset, ...) entries from start up to end; with `carry`, the one
    in force at start is restamped there."""
    out = [c for c in changes if start - 1e-6 <= c[0] < end - 1e-6]
    before = [c for c in changes if c[0] < start - 1e-6]
    if carry and before and not (out and abs(out[0][0] - start) < 1e-6):
        out.insert(0, (start, *before[-1][1:]))
    return out


def volta_bars(score):
    """Numbers of the bars under a first- or second-time bracket, which play
    in an order the written bars do not show."""
    bars = set()
    for bracket in score.spannerBundle.getByClass("RepeatBracket"):
        bars |= {(m.number, q(m.offset)) for m in bracket.getSpannedElements()}
    return bars


def read_score(path):
    """A Piece's fields for each movement of a score music21 reads. Each
    movement keeps only its own notes and marks, so a lookup of what was in
    force before a point never reaches into the previous movement."""
    score = converter.parse(readable_xml(score_xml(path)), format="musicxml")
    counts = [len(part.recurse().notes) for part in score.parts]
    for part, count in zip(list(score.parts), counts):
        if count < max(counts) / 100:  # a divisi or ossia staff, not a voice
            score.remove(part)
    roles = part_roles(score)
    ts, ks = signatures(score)
    events, marks = note_events(score, roles), markings(score)
    voltas = volta_bars(score)
    out = []
    for spans in movement_spans(score.parts[0]):
        start = min(s for s, _ in spans.values())
        end = max(s + length for s, length in spans.values())
        out.append(
            {
                "roles": roles,
                "spans": spans,
                "events": within(events, start, end),
                "marks": {
                    **{
                        k: within(v, start, end)
                        for k, v in marks.items()
                        if isinstance(v, list)
                    },
                    **{
                        k: {at for at in v if start - 1e-6 <= at < end - 1e-6}
                        for k, v in marks.items()
                        if isinstance(v, set)
                    },
                },
                "ts": within(ts, start, end, carry=True),
                "ks": within(ks, start, end, carry=True),
                "voltas": {n for n, at in voltas if start - 1e-6 <= at < end - 1e-6},
            }
        )
    return out


class Piece:
    def __init__(self, path, meta, fields):
        self.path = path
        self.meta = meta
        self.roles = fields["roles"]
        self.spans = fields["spans"]
        self.events = fields["events"]
        self.onsets = [e[0] for e in self.events]
        self.melody = [e for e in self.events if e[3] == "melody"]
        self.melody_onsets = [e[0] for e in self.melody]
        self.marks = fields["marks"]
        self.ts, self.ks = fields["ts"], fields["ks"]
        self.voltas = fields.get("voltas")
        self.fields = fields

    def piano(self):
        """The song as its piano plays it, the right hand as the melody, for
        the bars where the voice rests; None for anything but a song for one
        voice and piano. The right hand never stands in while the voice
        sings: the app plays only the melody detached, so a sung line would
        sound staccato."""
        if self.meta.get("corpus") != "lieder" or len(self.roles) != 3:
            return None
        marks = self.marks
        return Piece(
            self.path,
            self.meta,
            dict(
                self.fields,
                events=[
                    (a, d, m, "melody" if r == "inner" else r)
                    for a, d, m, r in self.events
                    if r != "melody"
                ],
                marks=dict(
                    marks,
                    slurred=marks["upperSlurred"],
                    staccato=marks["upperStaccato"],
                ),
                voltas=None,
            ),
        )

    def rests(self, first, last):
        """Whether bars first..last exist and the melody is silent in them."""
        w = self.window(first, last)
        return w is not None and not self.between(*w, melody_only=True)

    def window(self, first, last):
        """(start, end) offsets of measures first..last, or None."""
        if first not in self.spans or last not in self.spans:
            return None
        start = self.spans[first][0]
        end = self.spans[last][0] + self.spans[last][1]
        return start, end

    def full_bars(self, first, last, metre):
        bar_len = METRES[metre][0] * METRES[metre][1]
        return all(
            n in self.spans and abs(self.spans[n][1] - bar_len) < 1e-6
            for n in range(first, last + 1)
        )

    def between(self, start, end, melody_only=False):
        events, onsets = (
            (self.melody, self.melody_onsets)
            if melody_only
            else (self.events, self.onsets)
        )
        return events[
            bisect.bisect_left(onsets, start - 1e-6) : bisect.bisect_left(
                onsets, end - 1e-6
            )
        ]

    def cut(self, start, end):
        """Notes from start to end as [onset, length, midi, voice] in ticks
        from the excerpt's start, or None if a note falls off the tick grid
        (a quintuplet, say)."""
        out = []
        for at, dur, midi, role in self.between(start, end):
            stop = min(at + dur, end)
            if not (on_grid(at - start) and on_grid(stop - start)):
                return None
            out.append(
                [
                    tick(at - start),
                    tick(stop - start) - tick(at - start),
                    midi,
                    VOICE[role],
                ]
            )
        return out

    def marks_in(self, start, end):
        m = self.marks
        rel = lambda x: tick(x - start)
        return {
            "dynamics": [
                [rel(a), v] for a, v in m["dynamics"] if start - 1e-6 <= a < end - 1e-6
            ],
            "before": value_at(
                [(a, v) for a, v in m["dynamics"] if v in rules.LOUDNESS], start
            ),
            "hairpins": [
                [rel(a), rel(min(b, end)), k]
                for a, b, k in m["hairpins"]
                if start - 1e-6 <= a < end - 1e-6
            ],
            "texts": [
                [rel(a), t] for a, t in m["texts"] if start - 1e-6 <= a < end - 1e-6
            ],
            "tempoText": value_at(
                rules.tempo_headings(m["texts"], m["headings"]), start + 1e-6
            ),
            "bpm": value_at(m["bpm"], start + 1e-6),
        }


# --- Facts from the scores --------------------------------------------------


def melody_articulation(piece, start, end):
    """The melody's marks (rules.ARTICULATION_MARKS) from start to end, one
    per onset, and the articulation they make, or None for a melody of
    under six notes."""
    notes = piece.between(start, end, melody_only=True)
    if len(notes) < 6:
        return None
    m = piece.marks
    marks = "".join(
        rules.ARTICULATION_MARKS[(o in m["slurred"], o in m["staccato"])]
        for o in sorted({e[0] for e in notes})
    )
    kind = rules.articulation_of(marks)
    return (kind, marks) if kind else None


def clap_bars(piece, first, metre):
    """The melody's rhythm in bars first and first+1 when every note fits
    the clap-back notation (no rests, ties or small values)."""
    bars = []
    notes = []
    for n in (first, first + 1):
        w = piece.window(n, n)
        if not w:
            return None
        start, end = w
        mel = piece.between(start, end, melody_only=True)
        top = {}
        for e in mel:
            if e[0] not in top or e[2] > top[e[0]][2]:
                top[e[0]] = e
        mel = sorted(top.values())
        if not mel or abs(mel[0][0] - start) > 1e-6:
            return None
        durs = []
        for i, e in enumerate(mel):
            nxt = mel[i + 1][0] if i + 1 < len(mel) else end
            if abs(e[0] + e[1] - nxt) > 1e-6:
                return None
            durs.append(q(e[1]))
            notes.append(e[2])
        if any(d not in rules.CLAP_VALUES for d in durs) or len(durs) < 2:
            return None
        bars.append(durs)
    return {"metre": metre, "bars": bars, "notes": notes}


def texture_of(cut):
    """'single' when one note sounds at a time, 'accompanied' when a melody
    sits over chords, 'twoLines' for two single lines; None otherwise."""
    voices = sorted({e[3] for e in cut})

    def mono(events):
        ends = sorted((e[0], e[0] + e[1]) for e in events)
        return all(ends[i][1] <= ends[i + 1][0] + 1e-6 for i in range(len(ends) - 1))

    if len(voices) == 1 and mono(cut):
        return "single"
    if len(voices) == 2:
        lines = [[e for e in cut if e[3] == v] for v in voices]
        if all(mono(line) and len(line) >= 6 for line in lines):
            a, b = ({e[0] for e in line} for line in lines)
            if len(a ^ b) / len(a | b) >= 0.3:
                return "twoLines"
    others = [e for e in cut if e[3] != 0]
    mel = [e for e in cut if e[3] == 0]
    if mel and others:
        onsets = defaultdict(int)
        for e in others:
            onsets[e[0]] += 1
        chordal = sum(1 for c in onsets.values() if c >= 2) / max(1, len(onsets))
        if mono(mel) and chordal >= 0.6:
            return "accompanied"
    return None


def score_excerpt(piece, first, last, uses, stop=None):
    """The excerpt of bars first..last with the score-derived facts that
    hold for it, or None if it is unusable. `stop`, when given, ends it part
    way through the last bar (at a cadence's final chord)."""
    w = piece.window(first, last)
    if not w:
        return None
    start, end = w
    if stop is not None:
        end = min(end, stop)
    metre = value_at(piece.ts, start)
    if (
        metre not in METRES
        or not constant_between(piece.ts, start, end)
        or not constant_between(piece.ks, start, end)
    ):
        return None
    if not piece.full_bars(first, last - 1 if stop is not None else last, metre):
        return None
    cut = piece.cut(start, end)
    if (
        cut is None
        or len([e for e in cut if e[3] == 0]) < 4
        or min(e[0] for e in cut) != 0
    ):
        return None
    marks = piece.marks_in(start, end)
    facts = {}
    if "metre" in uses:
        facts["metre"] = metre
    if "dynamics" in uses:
        d = rules.dynamics_fact(marks, tick(end - start), tick(METRES[metre][1]))
        if d:
            facts["dynamics"] = d
    if "articulation" in uses:
        art = melody_articulation(piece, start, end)
        if art:
            facts["articulation"], marks["articulation"] = art
    if "tempoChange" in uses:
        t = rules.tempo_change_fact(marks, tick(end - start))
        if t:
            facts["tempoChange"] = t
    if "character" in uses:
        c = rules.character_fact(marks["tempoText"])
        if c:
            facts["character"] = c
    if "texture" in uses:
        t = texture_of(cut)
        if t:
            facts["texture"] = t
    if "clap" in uses:
        c = clap_bars(piece, first, metre)
        if c:
            facts["clap"] = c
    if "tonality" in uses:
        k = rules.key_fact(
            cut,
            tick(METRES[metre][0] * METRES[metre][1]),
            tick(METRES[metre][1]),
            value_at(piece.ks, start),
        )
        if k:
            facts["tonality"] = k["mode"]
            facts["key"] = k
    if "period" in uses and piece.meta.get("period"):
        facts["period"] = piece.meta["period"]
    beats, unit = METRES[metre]
    return {
        "first": first,
        "last": last,
        "metre": metre,
        "beatsPerBar": beats,
        "beatUnit": unit,
        "tempo": rules.tempo_of(marks["tempoText"], marks["bpm"]),
        "marks": {
            k: marks[k]
            for k in ("dynamics", "hairpins", "texts", "before", "articulation")
            if k in marks
        },
        "n": cut,
        "facts": facts,
    }


# --- Facts from the analyses ------------------------------------------------


def load_analysis(path):
    """The chords of a RomanText analysis. A colon after a bar number
    (`m13: I`) leaves that bar's chords without a key in music21, so it is
    dropped."""
    with open(path, encoding="utf-8") as f:
        text = re.sub(r"^(m\d+[a-z]?):", r"\1", f.read(), flags=re.MULTILINE)
    a = converter.parse(text, format="romantext")
    rns = []
    # In a fresh parse, a chord in a bar copied by `m5-6 = m3-4` reports the
    # bar it was copied from as its measureNumber.
    for bar in a.recurse().getElementsByClass(m21.stream.Measure):
        for r in bar.getElementsByClass(roman.RomanNumeral):
            rns.append(
                {
                    "bar": bar.number,
                    "beat": float(r.beat),
                    "ql": float(r.quarterLength),
                    "key": r.key.tonic.name.replace("-", "b"),
                    "mode": r.key.mode,
                    "figure": r.figure,
                    "numeral": r.romanNumeral,
                    "inversion": r.inversion(),
                    "secondary": r.secondaryRomanNumeral is not None,
                    "seventh": r.isSeventh(),
                    "pcs": sorted({p.pitchClass for p in r.pitches}),
                    "bass": r.bass().pitchClass,
                    "root": r.root().pitchClass,
                }
            )
    return rns


def phrase_ends(path):
    """Bars where the analyst marks a phrase ending (a line ending in a bare
    `||`; `||:` and `:||` are repeat signs). music21 drops these marks."""
    ends = set()
    with open(path, encoding="utf-8") as f:
        lines = f.readlines()
    for line in lines:
        line = line.strip()
        m = re.match(r"m(\d+)", line)
        if m and re.search(r"(?<![:|])\|\|\s*$", line):
            ends.add(int(m.group(1)))
    return ends


def cadences(rns, bar_len, ends=None):
    """(index of the arrival chord, type) for each cadence the analysis
    implies: the chord pair, in one key, with the arrival on a downbeat in
    root position. Where the analyst marks phrase endings, the arrival must
    fall in a marked bar; elsewhere it must be held for at least half a bar
    (or end the piece) and come at least two bars after the last cadence."""
    out = []
    last_bar = -10
    for i in range(1, len(rns)):
        a, b = rns[i - 1], rns[i]
        if (
            a["key"] != b["key"]
            or a["mode"] != b["mode"]
            or a["secondary"]
            or b["secondary"]
        ):
            continue
        if b["beat"] != 1.0 or b["inversion"] != 0:
            continue
        if ends:
            if b["bar"] not in ends:
                continue
        elif (b["ql"] < bar_len / 2 and i != len(rns) - 1) or b["bar"] - last_bar < 2:
            continue
        t = rules.cadence_type(a, b)
        if t:
            out.append((i, t))
            last_bar = b["bar"]
    return out


def same_key_from(rns, i, bar):
    """True when every chord from bar `bar` up to index i is in rns[i]'s key."""
    k = (rns[i]["key"], rns[i]["mode"])
    return all((r["key"], r["mode"]) == k for r in rns[: i + 1] if r["bar"] >= bar)


def analysed_excerpts(piece, rns, ends):
    out = []
    metre = value_at(piece.ts, min(start for start, _ in piece.spans.values()))
    if metre not in METRES:
        return out
    bar_len = METRES[metre][0] * METRES[metre][1]
    for i, kind in cadences(rns, bar_len, ends):
        b = rns[i]
        last = b["bar"]
        if last not in piece.spans or rns[i - 1]["bar"] not in piece.spans:
            continue
        first = next(
            (f for f in (last - 3, last - 2) if f >= 1 and same_key_from(rns, i, f)),
            None,
        )
        if first is None:
            continue
        stop = arrival_end(piece, b)
        ex = score_excerpt(piece, first, last, USES_ANALYSED, stop)
        if not ex:
            continue
        a = rns[i - 1]
        start = piece.window(first, last)[0]
        chords = [chord_span(piece, a, start), chord_span(piece, b, start)]
        if not cadence_heard(notes_of(ex["n"]), b["key"], b["mode"], chords, kind):
            continue
        ex["kind"] = "cadence"
        ex["facts"]["cadence"] = {
            "type": kind,
            "key": b["key"],
            "mode": b["mode"],
            "romans": [a["figure"], b["figure"]],
            "chords": chords,
        }
        approach = approach_chord(piece, rns, i, start, ex["n"], chords[0])
        if approach:
            ex["facts"]["cadence"]["approach"] = approach
        if kind == "perfect":
            ex["facts"]["tonality"] = b["mode"]
            ex["facts"]["key"] = {"key": b["key"], "mode": b["mode"], "chords": chords}
        out.append(ex)
    out += modulation_excerpts(piece, rns, bar_len, ends)
    return out


def approach_chord(piece, rns, i, start, cut, first):
    """The chord before the cadence ending at rns[i], for naming all three
    chords of a cadential progression: in the cadence's key, not borrowed
    from another key, sounding as analysed and leading straight into the
    cadence's first chord. None when it is not."""
    if i < 2:
        return None
    r, a = rns[i - 2], rns[i - 1]
    if (r["key"], r["mode"]) != (a["key"], a["mode"]) or r["secondary"]:
        return None
    if r["bar"] not in piece.spans:
        return None
    span = chord_span(piece, r, start)
    if (
        span["at"] < 0
        or span["at"] + span["length"] != first["at"]
        or not chord_sounds(notes_of(cut), span)
    ):
        return None
    return {"roman": r["figure"], **span}


def tonic_triad(key, mode):
    t = rules.pc_of(key)
    return {t, (t + (4 if mode == "major" else 3)) % 12, (t + 7) % 12}


def notes_of(cut):
    return [{"at": at, "length": length, "midi": midi} for at, length, midi, _ in cut]


def sounding(notes, start, end):
    return [n for n in notes if n["at"] < end and n["at"] + n["length"] > start]


def chord_sounds(notes, span):
    """Whether the notes bear out an analysed chord: most of the sounding
    time in the span on its pitch classes, and its bass lowest as it starts."""
    start, end = span["at"], span["at"] + span["length"]
    inside = sounding(notes, start, end)
    overlap = lambda n: min(n["at"] + n["length"], end) - max(n["at"], start)
    total = sum(overlap(n) for n in inside)
    fit = sum(overlap(n) for n in inside if n["midi"] % 12 in span["pcs"])
    first = sounding(notes, start, start + 1)
    return (
        total > 0
        and fit / total >= 0.6
        and bool(first)
        and min(n["midi"] for n in first) % 12 == span["bass"]
    )


def cadence_heard(notes, key, mode, chords, kind):
    """Whether a cadence's two chords sound in the notes as analysed, any V
    has its leading note, and a closing tonic chord has the third of its
    mode and not the other one."""
    if not all(chord_sounds(notes, c) for c in chords):
        return False
    tonic = rules.pc_of(key)
    if any(
        c["bass"] == (tonic + 7) % 12 and (tonic + 11) % 12 not in c["pcs"]
        for c in chords
    ):
        return False
    if kind in ("perfect", "plagal"):
        last = chords[1]
        if not tonic_triad(key, mode) <= set(last["pcs"]):
            return False
        heard = {
            n["midi"] % 12
            for n in sounding(notes, last["at"], last["at"] + last["length"])
        }
        third, other = (
            (tonic + (4 if mode == "major" else 3)) % 12,
            (tonic + (3 if mode == "major" else 4)) % 12,
        )
        if third not in heard or other in heard:
            return False
    return True


def scale_of(key, mode):
    steps = [0, 2, 4, 5, 7, 9, 11] if mode == "major" else [0, 2, 3, 5, 7, 8, 11]
    return {(rules.pc_of(key) + s) % 12 for s in steps}


def arrival_end(piece, r):
    """Where a cadence's final chord stops sounding, in quarter lengths from
    the start of the piece."""
    bar_start, bar_len = piece.spans[r["bar"]]
    return q(min(bar_start + bar_len, bar_start + r["ql"]))


def chord_span(piece, r, start):
    """Where a chord sounds, relative to the excerpt start, with its pitch
    classes and bass, so the test can check the notes against it."""
    bar_start = piece.spans[r["bar"]][0]
    beat_len = 1.0
    ts = value_at(piece.ts, bar_start)
    if ts in METRES:
        beat_len = METRES[ts][1]
    at = bar_start + (r["beat"] - 1) * beat_len
    return {
        "at": tick(at - start),
        "length": tick(r["ql"]),
        "pcs": r["pcs"],
        "bass": r["bass"],
        "inversion": r["inversion"],
    }


def modulation_excerpts(piece, rns, bar_len, ends):
    out = []
    for i in range(1, len(rns)):
        prev, cur = rns[i - 1], rns[i]
        if (prev["key"], prev["mode"]) == (cur["key"], cur["mode"]):
            continue
        relation = rules.relation(prev["key"], prev["mode"], cur["key"], cur["mode"])
        if not relation:
            continue
        change = cur["bar"]
        first = change - 3
        if first < 1 or not same_key_from(rns, i - 1, first):
            continue
        arrival = None
        for j, kind in cadences(rns, bar_len, ends):
            if (
                j > i
                and kind == "perfect"
                and rns[j]["bar"] - change <= 5
                and same_key_from(rns, j, change)
            ):
                arrival = j
                break
        if arrival is None:
            continue
        last = rns[arrival]["bar"]
        if any(rns[k]["bar"] not in piece.spans for k in (i, arrival - 1, arrival)):
            continue
        ex = score_excerpt(
            piece, first, last, USES_ANALYSED, arrival_end(piece, rns[arrival])
        )
        if not ex:
            continue
        start = piece.window(first, last)[0]
        cadence = [
            chord_span(piece, rns[arrival - 1], start),
            chord_span(piece, rns[arrival], start),
        ]
        notes = notes_of(ex["n"])
        if not cadence_heard(notes, cur["key"], cur["mode"], cadence, "perfect"):
            continue
        change_at = chord_span(piece, cur, start)["at"]
        new_notes = scale_of(cur["key"], cur["mode"]) - scale_of(
            prev["key"], prev["mode"]
        )
        if not any(n["midi"] % 12 in new_notes for n in notes if n["at"] >= change_at):
            continue
        ex["kind"] = "modulation"
        ex["facts"]["modulation"] = {
            "from": {"key": prev["key"], "mode": prev["mode"]},
            "to": {"key": cur["key"], "mode": cur["mode"]},
            "relation": relation,
            "changeAt": change_at,
            "cadence": cadence,
        }
        out.append(ex)
    return out


# --- Corpora ----------------------------------------------------------------


def composer_dates(tsv_or_yaml_root, corpus):
    out = {}
    if corpus == "quartets":
        with open(
            os.path.join(tsv_or_yaml_root, "data", "composers.tsv"), encoding="utf-8"
        ) as f:
            for row in csv.DictReader(f, delimiter="\t"):
                out[row["path"]] = {
                    "name": row["name"],
                    "born": int(row["born"]),
                    "died": int(row["died"]),
                }
    else:
        with open(
            os.path.join(tsv_or_yaml_root, "data", "composers.yaml"), encoding="utf-8"
        ) as f:
            text = f.read()
        for block in re.split(r"\n(?=\S)", text):
            path = re.search(r"\n\s+path: (.+)", "\n" + block)
            name = re.search(r"\n\s+name: (.+)", "\n" + block)
            born = re.search(r"\n\s+born: (\d{3,4})", "\n" + block)
            died = re.search(r"\n\s+died: (\d{3,4})", "\n" + block)
            if path and name and born and died:
                out[path.group(1).strip()] = {
                    "name": name.group(1).strip().strip("'\""),
                    "born": int(born.group(1)),
                    "died": int(died.group(1)),
                }
    return out


def pretty(segment):
    s = segment.replace("_", " ")
    s = re.sub(r"^\d+\s+", "", s)
    return s


PACK = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"


def pack_notes(notes):
    """[onset, length, midi, voice] rows as one string of six characters a
    note: the gap since the previous note's onset, the length, and the MIDI
    number plus 128 times the voice, each as two base-64 digits."""
    out = []
    prev = 0
    for at, length, midi, voice in sorted(notes):
        for v in (at - prev, length, midi + 128 * voice):
            if not 0 <= v < 64 * 64:
                raise ValueError(f"{v} does not fit two base-64 digits")
            out.append(PACK[v >> 6] + PACK[v & 63])
        prev = at
    return "".join(out)


def finish(ex, piece):
    meta = piece.meta
    ex["n"] = pack_notes(ex["n"])
    ex["id"] = (
        f"{meta['corpus']}-{rules.slug(meta['composer'])}-{rules.slug(meta.get('idName', meta['work']))}"
        f"-m{ex['first']}-{ex['last']}" + (f"-{ex.pop('kind')}" if "kind" in ex else "")
    )
    ex["composer"] = meta["composer"]
    ex["lifespan"] = f"{meta['born']}-{meta['died']}"
    ex["work"] = meta["work"]
    ex["provenance"] = {
        "corpus": meta["corpusName"],
        "file": meta["file"],
        "licence": meta.get("licence", "CC0-1.0"),
        "publicDomain": meta["publicDomain"],
    }
    if meta.get("url"):
        ex["provenance"]["url"] = meta["url"]
    if meta.get("analyses"):
        ex["provenance"]["analysis"] = WHEN_IN_ROME
    if meta.get("analyst"):
        ex["provenance"]["analyst"] = meta["analyst"]
    return ex


def lieder_pieces(root, wir_root, analysed_only):
    dates = composer_dates(root, "lieder")
    analysed = {}
    if wir_root:
        base = os.path.join(wir_root, "Corpus", "OpenScore-LiederCorpus")
        for dirpath, _, files in os.walk(base):
            if "analysis.txt" in files:
                analysed[os.path.relpath(dirpath, base)] = os.path.join(
                    dirpath, "analysis.txt"
                )
    scores = os.path.join(root, "scores")
    for dirpath, _, files in sorted(os.walk(scores)):
        mxl = [f for f in files if f.endswith(".mxl")]
        if not mxl:
            continue
        rel = os.path.relpath(dirpath, scores)
        if analysed_only and rel not in analysed:
            continue
        parts = rel.split(os.sep)
        c = dates.get(parts[0])
        work = song_set(parts)
        if not c or not rules.public_domain(c["died"], parts[0], work):
            continue
        yield (
            os.path.join(dirpath, mxl[0]),
            {
                "corpus": "lieder",
                "corpusName": "OpenScore Lieder",
                "file": os.path.join("scores", rel, mxl[0]),
                "composer": c["name"],
                "born": c["born"],
                "died": c["died"],
                "work": pretty(parts[-1])
                + (
                    f" ({pretty(parts[1])})"
                    if len(parts) > 2 and pretty(parts[1]).strip(" _")
                    else ""
                ),
                "publicDomain": f"composer died {c['died']}"
                + rules.publication_note(parts[0], work),
                "period": rules.period_of(parts[0], work),
                "analyses": {1: analysed[rel]} if rel in analysed else {},
            },
        )


def song_set(parts):
    """The set a song belongs to, or the song itself when it stands alone
    (in a `_` folder), as rules.LATE_COMPOSER_WORKS and rules.PERIOD_OF_WORK
    name it."""
    named = len(parts) > 2 and pretty(parts[1]).strip(" _")
    return unicodedata.normalize("NFC", pretty(parts[1] if named else parts[-1]))


WHEN_IN_ROME = "When in Rome (Mark Gotham et al.), CC BY-SA 4.0"


def quartet_analyses(wir_root):
    """{(OpenScore composer folder, opus, number): ({movement: analysis.txt},
    analyst)} for the When in Rome quartet analyses in rules.QUARTET_ANALYSES."""
    out = {}
    for (folder, opus), (composer, analyst) in rules.QUARTET_ANALYSES.items():
        base = os.path.join(wir_root, "Corpus", "Quartets", folder)
        for work in sorted(os.listdir(base)) if os.path.isdir(base) else []:
            m = re.fullmatch(rf"{opus}_No(\d+)", work)
            if not m:
                continue
            found = {}
            for movement in os.listdir(os.path.join(base, work)):
                path = os.path.join(base, work, movement, "analysis.txt")
                if movement.isdigit() and os.path.exists(path):
                    found[int(movement)] = path
            out[(composer, opus, m.group(1))] = (found, analyst)
    return out


def quartet_pieces(root, wir_root=None):
    dates = composer_dates(root, "quartets")
    analyses = quartet_analyses(wir_root) if wir_root else {}
    scores = os.path.join(root, "scores")
    for dirpath, _, files in sorted(os.walk(scores)):
        mxl = [f for f in files if f.endswith(".mxl")]
        if not mxl:
            continue
        rel = os.path.relpath(dirpath, scores)
        parts = rel.split(os.sep)
        c = dates.get(parts[0])
        if not c or not rules.public_domain(c["died"], parts[0], pretty(parts[1])):
            continue
        opus = re.search(r"Op\.(\d+)_No\.(\d+)", parts[1])
        found, analyst = (
            opus and analyses.get((parts[0], f"Op{opus[1]}", opus[2]))
        ) or ({}, None)
        yield (
            os.path.join(dirpath, mxl[0]),
            {
                "corpus": "quartets",
                "corpusName": "OpenScore String Quartets",
                "file": os.path.join("scores", rel, mxl[0]),
                "composer": c["name"],
                "born": c["born"],
                "died": c["died"],
                "work": pretty(parts[1]),
                "publicDomain": f"composer died {c['died']}"
                + rules.publication_note(parts[0], pretty(parts[1])),
                "period": rules.period_of(parts[0], pretty(parts[1])),
                "analyses": found,
                "analyst": analyst,
            },
        )


# --- Selection --------------------------------------------------------------

USES_SCORE = {
    "metre",
    "tonality",
    "dynamics",
    "articulation",
    "tempoChange",
    "character",
    "texture",
    "clap",
    "period",
}

# The analysed excerpts take their key from the analysis, not the notes.
USES_ANALYSED = USES_SCORE - {"tonality"}


def candidate_starts(piece, length):
    """Bar numbers where an excerpt of `length` bars may start: the first
    full bar, the bar of each text, dynamic and hairpin, and bars a quarter
    and half the excerpt before each rit. or accel., which put it where the
    tempo-change rule looks."""
    starts = set()
    nums = sorted(n for n in piece.spans if n >= 1)
    if not nums:
        return []
    starts.add(nums[0] if piece.spans[nums[0]][1] > 0 and nums[0] >= 1 else nums[0] + 1)
    offs = {piece.spans[n][0]: n for n in nums}
    for at, text in piece.marks["texts"]:
        if at in offs:
            starts.add(offs[at])
        if rules.RIT_WORDS.search(text) or rules.ACCEL_WORDS.search(text):
            n = max((n for n in nums if piece.spans[n][0] <= at), default=None)
            if n:
                starts |= {n - length // 4, n - length // 2}
    for at, _ in piece.marks["dynamics"]:
        if at in offs:
            starts.add(offs[at])
    for at, _, _ in piece.marks["hairpins"]:
        n = max((n for n in nums if piece.spans[n][0] <= at), default=None)
        if n:
            starts.add(n)
    for n in nums[::8]:
        starts.add(n)
    return sorted(s for s in starts if s + length - 1 in piece.spans)


def melody_of(piece, first, last):
    """The melody line (rules.melody_line) of bars first..last, read straight
    from the piece, or None where a bar is missing."""
    w = piece.window(first, last)
    if not w:
        return None
    start, end = w
    melody = [
        (tick(at - start), 0, midi, 0)
        for at, _, midi, _ in piece.between(start, end, melody_only=True)
    ]
    return rules.melody_line(melody, 0, tick(end - start))


def a_returns(piece, first, last, section):
    """Whether the section before bar `first` or after bar `last` repeats
    the opening section of bars first onwards."""
    a = melody_of(piece, first, first + section - 1)
    around = [melody_of(piece, n, n + section - 1) for n in (first - section, last + 1)]
    return any(x and rules.likeness(a, x) >= rules.SAME for x in around)


def structure_excerpts(piece):
    """Passages of two to four sections of equal length whose melody makes a
    form (rules.form_of). An AB must also close with a perfect cadence in its
    key, and A must not sound in the section before it or after it, so no
    return of A is cut off. Only the first of several overlapping passages
    with one form is kept: where a long stretch returns, the form starts
    where its return does. Pieces whose bracketed repeat endings are unknown
    (piece.voltas None) give none."""
    if piece.voltas is None:
        return []
    out = []
    nums = sorted(n for n in piece.spans if n >= 1)
    metre = value_at(piece.ts, min(start for start, _ in piece.spans.values()))
    if metre not in METRES:
        return out
    bar = tick(METRES[metre][0] * METRES[metre][1])
    for form, section in rules.FORM_SECTIONS:
        length = section * len(form)
        found = set()
        for first in nums:
            last = first + length - 1
            if last not in piece.spans or any(first <= n <= last for n in piece.voltas):
                continue
            lines = [
                melody_of(piece, first + k * section, first + (k + 1) * section - 1)
                for k in range(len(form))
            ]
            if None in lines or not rules.form_holds(lines, bar, section, form):
                continue
            found.add(first)
            if first - 1 in found:
                continue
            ex = score_excerpt(piece, first, last, USES_SCORE)
            if not ex or not rules.form_of(
                ex["n"], tick(ex["beatsPerBar"] * ex["beatUnit"]), section, form
            ):
                continue
            seconds = (
                length * ex["beatsPerBar"] * ex["beatUnit"] * 60 / ex["tempo"]["bpm"]
            )
            if seconds > rules.MAX_STRUCTURE_SECONDS:
                continue
            if form == "AB" and (
                "key" not in ex["facts"] or a_returns(piece, first, last, section)
            ):
                continue
            ex["facts"]["structure"] = {"form": form, "bars": section}
            out.append(ex)
    return out


def scan(job):
    """(score excerpts, analysed excerpts) for one piece."""
    path, meta = job
    try:
        movements = meta.get("read", read_score)(path)
    except Exception as err:  # noqa: BLE001 - unreadable score is skipped
        print("skip", path, err, file=sys.stderr)
        return [], []
    plain, analysed = [], []
    for k, fields in enumerate(movements, 1):
        meta_k = (
            meta
            if len(movements) == 1
            else dict(
                meta,
                work=f"{meta['work']}: movement {k}",
                idName=meta["work"] + (f" m{k}" if k > 1 else ""),
            )
        )
        piece = Piece(path, meta_k, fields)
        analysis = meta.get("analyses", {}).get(k)
        if analysis:
            try:
                rns = load_analysis(analysis)
                analysed += [
                    finish(ex, piece)
                    for ex in analysed_excerpts(piece, rns, phrase_ends(analysis))
                ]
            except Exception as err:  # noqa: BLE001 - unusable analysis is skipped
                print("skip analysis", analysis, err, file=sys.stderr)
        windows = {}
        piano = piece.piano()
        for length in (4, 8):
            for first in candidate_starts(piece, length):
                last = first + length - 1
                ex = score_excerpt(piece, first, last, USES_SCORE)
                if not ex and piano and piece.rests(first, last):
                    ex = score_excerpt(piano, first, last, USES_SCORE)
                if ex and ex["facts"]:
                    windows[(ex["first"], ex["last"])] = ex
        for ex in structure_excerpts(piece):
            known = windows.get((ex["first"], ex["last"]))
            if known:
                known["facts"]["structure"] = ex["facts"]["structure"]
            else:
                windows[(ex["first"], ex["last"])] = ex
        plain += [finish(ex, piece) for _, ex in sorted(windows.items())]
    return plain, analysed


def build(corpora, limit, analysed_only=False, workers=1, candidates=None):
    from select_excerpts import Selector

    scope = {"limit": limit, "analysedOnly": analysed_only}
    cached = None
    if candidates:
        try:
            with open(candidates, encoding="utf-8") as f:
                cached = json.load(f)
        except FileNotFoundError:
            pass
    if cached and cached["scope"] != scope:
        sys.exit(f"{candidates} was scanned with {cached['scope']}, not {scope}")
    if cached:
        plain, analysed = cached["plain"], cached["analysed"]
    else:
        plain, analysed = scan_all(corpora, limit, analysed_only, workers)
        if candidates:
            with open(candidates, "w", encoding="utf-8") as f:
                json.dump({"scope": scope, "plain": plain, "analysed": analysed}, f)
    unique = lambda items: list({ex["id"]: ex for ex in items}.values())
    return Selector(rules.QUOTAS, rules.PAIR_PIECES, rules.RICH).choose_all(
        unique(plain)
    ), Selector(rules.ANALYSED_QUOTAS).choose_all(unique(analysed))


def scan_all(corpora, limit, analysed_only, workers):
    """Every candidate excerpt in the corpora: (score excerpts, analysed
    excerpts)."""
    from multiprocessing import Pool

    lieder = os.path.join(corpora, "Lieder")
    wir = os.path.join(corpora, "When-in-Rome")
    quartets = os.path.join(corpora, "StringQuartets")
    songs = list(lieder_pieces(lieder, wir, analysed_only))
    works = list(quartet_pieces(quartets, wir))
    if limit:
        songs, works = songs[:limit], works[:limit]
    import mutopia

    jobs = songs + works + mutopia.jobs(os.path.join(corpora, "mutopia"))
    plain, analysed = [], []
    with Pool(workers) as pool:
        for i, (p, a) in enumerate(pool.imap_unordered(scan, jobs)):
            plain += p
            analysed += a
            if i % 25 == 0:
                print(f"{i + 1}/{len(jobs)} pieces", file=sys.stderr)
    return plain, analysed


def write(path, header, excerpts):
    import hashlib

    body = json.dumps(excerpts, ensure_ascii=False, separators=(",", ":"))
    version = hashlib.sha1(body.encode("utf-8")).hexdigest()[:12]
    with open(path, "w", encoding="utf-8") as f:
        f.write(header)
        f.write(f'const VERSION = "{version}";\n\nconst EXCERPTS = ')
        f.write(body)
        f.write(";\n\nexport default { VERSION, EXCERPTS };\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--corpora", required=True)
    ap.add_argument(
        "--out", default=os.path.join(HERE, "..", "..", "src", "content", "aural")
    )
    ap.add_argument(
        "--limit",
        type=int,
        default=0,
        help="scan at most this many pieces per corpus (for trial runs)",
    )
    ap.add_argument(
        "--analysed-only",
        action="store_true",
        help="scan only the analysed songs (for trial runs)",
    )
    ap.add_argument("--workers", type=int, default=os.cpu_count() or 1)
    ap.add_argument(
        "--candidates",
        help="a JSON file of scanned candidates: read if it exists, else written"
        " after scanning (to retune the selection without scanning again)",
    )
    args = ap.parse_args()
    plain, analysed = build(
        args.corpora, args.limit, args.analysed_only, args.workers, args.candidates
    )
    write(
        os.path.join(args.out, "excerpts-data.js"),
        "/* content/aural/excerpts-data.js - generated by scripts/excerpts/build.py; do not edit by hand.\n"
        " * Notes from the OpenScore Lieder and String Quartet corpora (CC0 1.0) and from\n"
        " * Mutopia Project editions (licence per excerpt in its provenance). */\n\n",
        plain,
    )
    write(
        os.path.join(args.out, "excerpts-analysed.js"),
        "/* content/aural/excerpts-analysed.js - generated by scripts/excerpts/build.py; do not edit by hand.\n"
        " * Notes from the OpenScore Lieder and String Quartet corpora (CC0 1.0). Cadence,\n"
        " * modulation and key facts derive from the When in Rome analyses by Mark Gotham et al.,\n"
        " * https://github.com/MarkGotham/When-in-Rome, licensed CC BY-SA 4.0, which include\n"
        " * Néstor Nápoles López's Haydn Op. 20 analyses (Apache-2.0); this file is licensed\n"
        " * CC BY-SA 4.0 in turn. See THIRD_PARTY_NOTICES.md. */\n\n",
        analysed,
    )
    print(f"{len(plain)} score excerpts, {len(analysed)} analysed excerpts")


if __name__ == "__main__":
    main()
